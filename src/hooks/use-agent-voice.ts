import { getAmendments } from "../sdk/constitution-prefs";
import { modulesSnapshot } from "../lib/ap-modules";
import { useEffect, useRef, useState } from "react";
import { getDisabledSkills, getEnabledSkills } from "../sdk/skills-prefs";
import { getActiveStylePayload } from "../sdk/response-style-prefs";
import { preferencesForTurn } from "../sdk/preferences-profile";
import { skillsForTurn } from "../lib/own-skills";
import { googleSnapshot } from "../lib/google-workspace";
import { whatsappSnapshot } from "../lib/whatsapp";
import { tendersSnapshot } from "../lib/tenders";
import { financeSnapshot } from "../lib/finance";
import { teamSnapshot } from "../sdk/agent-team";
import { phoneNotificationsSnapshot } from "../lib/phone-notifications";
import { recordAnswer } from "../lib/reflex-stats";
import { isOffline } from "../lib/offline-queue";
import { onNativeEvent } from "../platform/native-bridge";
import { strategiesSnapshot } from "../lib/strategies";
import { grantsLines, grantsSummary } from "../lib/device-grants";
import { BROWSER_VOICE_FALLBACK, VOICE_LIVE_ONLY } from "../voice-hybrid/voice-mode";
import type { AgentAction, MemoryItem, Reminder, Routine, Task } from "../lib/agent-types";
import { EnergyVadEngine, type VadMetrics } from "../lib/energy-vad";
import { createDuplexGateState, evaluateDuplexFrame } from "../sdk/duplex-audio-gate";
import {
  createVoiceController,
  type VoiceController,
  type VoiceMachineStateName,
} from "../sdk/voice-machine";
import {
  BARGE_IN_MIN_SPEECH_MS,
  END_OF_TURN_SILENCE_MS,
  MAX_CONTINUATIONS,
  endsWithContinuation,
  isStopCommand,
  mergeContinuation,
} from "../voice-hybrid/turn-policy";

const SILENT_WAV_DATA_URI =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

function pickSupportedMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return undefined;
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.includes(",") ? base64.split(",").pop() || "" : base64;
  const bin = atob(clean.trim().replace(/\s/g, ""));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function encodePcmWavBlob(
  chunks: Float32Array[],
  sourceSampleRate: number,
  targetSampleRate = 16000
): { blob: Blob; durationSec: number; maxPeak: number } {
  const totalSamples = chunks.reduce((acc, c) => acc + c.length, 0);
  if (totalSamples === 0 || !Number.isFinite(sourceSampleRate) || sourceSampleRate <= 0) {
    return { blob: new Blob([], { type: "audio/wav" }), durationSec: 0, maxPeak: 0 };
  }

  const merged = new Float32Array(totalSamples);
  let offset = 0;
  let maxPeak = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
    for (let i = 0; i < chunk.length; i++) {
      const abs = Math.abs(chunk[i]!);
      if (abs > maxPeak) maxPeak = abs;
    }
  }

  const ratio = sourceSampleRate / targetSampleRate;
  const outLength = Math.max(1, Math.floor(totalSamples / ratio));
  const wavBuffer = new ArrayBuffer(44 + outLength * 2);
  const view = new DataView(wavBuffer);

  const writeStr = (pos: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(pos + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + outLength * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM
  view.setUint16(22, 1, true); // NumChannels = 1 (mono)
  view.setUint32(24, targetSampleRate, true);
  view.setUint32(28, targetSampleRate * 2, true);
  view.setUint16(32, 2, true); // BlockAlign
  view.setUint16(34, 16, true); // BitsPerSample
  writeStr(36, "data");
  view.setUint32(40, outLength * 2, true);

  let byteOffset = 44;
  for (let i = 0; i < outLength; i++) {
    const srcIdx = Math.min(totalSamples - 1, Math.floor(i * ratio));
    const clamped = Math.max(-1, Math.min(1, merged[srcIdx]!));
    view.setInt16(byteOffset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    byteOffset += 2;
  }

  return {
    blob: new Blob([wavBuffer], { type: "audio/wav" }),
    durationSec: outLength / targetSampleRate,
    maxPeak,
  };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const payload = result.split(",")[1] || "";
      if (!payload) reject(new Error("Nu s-au putut citi datele audio."));
      else resolve(payload);
    };
    reader.onerror = () => reject(new Error("Eroare la citirea fișierului audio."));
    reader.readAsDataURL(blob);
  });
}

function cleanTextForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#*_`>|]/g, "")
    .replace(/\[(.*?)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function splitSpeechChunks(text: string, maxLen = 175): string[] {
  const sentences = text
    .split(/(?<=[.!?…;:\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const sentence of sentences) {
    if (sentence.length <= maxLen) {
      chunks.push(sentence);
      continue;
    }
    const words = sentence.split(" ");
    let current = "";
    for (const w of words) {
      if ((current + " " + w).trim().length > maxLen) {
        if (current.trim()) chunks.push(current.trim());
        current = w;
      } else {
        current = current ? `${current} ${w}` : w;
      }
    }
    if (current.trim()) chunks.push(current.trim());
  }
  return chunks.length > 0 ? chunks : [text];
}

export function useAgentVoice({
  onText,
  onAudioResult,
  onError,
  onInfo,
  language = "ro-RO",
  rate = 1,
  assistantName = "AP Agent",
  voiceName = "Charon",
  memory = [],
  tasks = [],
  reminders = [],
  routines = [],
  history = [],
  autoStopOnSilence = true,
  externalMicBusy = false,
  preferLocal = true,
  interceptUtterance,
}: {
  onText: (text: string) => void;
  onAudioResult?: (
    transcript: string,
    reply: string,
    audioBase64?: string | null,
    actions?: AgentAction[],
    ttsUnavailable?: boolean,
    sources?: Array<{ title: string; url: string }>,
    degraded?: boolean
  ) => void;
  onError: (text: string) => void;
  onInfo?: (text: string) => void;
  language?: string;
  rate?: number;
  assistantName?: string;
  voiceName?: string;
  memory?: MemoryItem[];
  tasks?: Task[];
  reminders?: Reminder[];
  routines?: Routine[];
  history?: Array<{ role: "user" | "model"; text: string }>;
  autoStopOnSilence?: boolean;
  externalMicBusy?: boolean;
  preferLocal?: boolean;
  /**
   * Interceptează o replică înainte de model (ex. „confirm”/„anulează” pentru acțiuni în așteptare).
   * Întoarce textul de rostit dacă a tratat-o, altfel null.
   */
  interceptUtterance?: (text: string) => string | null;
}) {
  const [listening, setListening] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceState, setVoiceState] = useState<VoiceMachineStateName>("idle");
  const [micLevel, setMicLevel] = useState(0);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [wakeWordEnabled, setWakeWordEnabled] = useState(() => {
    try {
      return localStorage.getItem("ap_wake_word_enabled") === "true";
    } catch {
      return false;
    }
  });
  const [continuousConversation, setContinuousConversation] = useState(() => {
    try {
      return localStorage.getItem("ap_continuous_conv") !== "false";
    } catch {
      return true;
    }
  });
  const continuousConversationRef = useRef(true);
  continuousConversationRef.current = continuousConversation;
  const externalMicBusyRef = useRef(false);
  externalMicBusyRef.current = externalMicBusy;
  const preferLocalRef = useRef(true);
  preferLocalRef.current = preferLocal;
  const voiceTurnActiveRef = useRef(false);
  const userCanceledSpeechRef = useRef(false);
  const startingMicRef = useRef(false);
  const [vadMetrics, setVadMetrics] = useState<VadMetrics | null>(null);
  const lastMicUiUpdateRef = useRef(0);
  const lastVadUiUpdateRef = useRef(0);
  const setMicLevelThrottled = (value: number) => {
    const now = performance.now();
    if (value === 0 || now - lastMicUiUpdateRef.current >= 100) {
      lastMicUiUpdateRef.current = now;
      setMicLevel(value);
    }
  };
  const setVadMetricsThrottled = (m: VadMetrics | null) => {
    const now = performance.now();
    if (m === null || now - lastVadUiUpdateRef.current >= 100) {
      lastVadUiUpdateRef.current = now;
      setVadMetrics(m);
    }
  };

  const listeningRef = useRef(false);
  listeningRef.current = listening;
  const speakingRef = useRef(false);
  speakingRef.current = speaking;
  const wakeWordEnabledRef = useRef(false);
  wakeWordEnabledRef.current = wakeWordEnabled;

  const voiceCtrlRef = useRef<VoiceController | null>(null);
  if (!voiceCtrlRef.current) {
    voiceCtrlRef.current = createVoiceController({
      wakeWordEnabled,
      continuousConversation,
      externalMicBusy,
    });
  }

  const engineRef = useRef<EnergyVadEngine | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const pcmChunksRef = useRef<Float32Array[]>([]);
  const pcmNodeRef = useRef<ScriptProcessorNode | null>(null);
  const pcmGainRef = useRef<GainNode | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const speechRunIdRef = useRef(0);
  const keepAliveTimerRef = useRef<number | null>(null);
  const vadRafRef = useRef<number | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const ttsUnlockedRef = useRef(false);
  const processingHandsFreeRef = useRef(false);

  // Ture de conversație: fiecare cerere poartă numărul turei. La STOP sau la întrerupere numărul
  // crește, cererile în curs se anulează, iar orice răspuns întârziat (text sau audio) e ignorat.
  const turnIdRef = useRef(0);
  const inflightAbortRef = useRef<AbortController | null>(null);
  const discardRecordingRef = useRef(false);
  // Idee neterminată („…și”, „…pentru că”): fragmentul se păstrează și se lipește de continuare.
  const pendingPrefixRef = useRef("");
  const continuationCountRef = useRef(0);
  // Ascultare în timpul redării, pentru întrerupere (doar în conversația continuă).
  const bargeStreamRef = useRef<MediaStream | null>(null);
  const bargeRafRef = useRef<number | null>(null);
  // Text provizoriu cât vorbești: sesiunea de înregistrare curentă și ultimul text primit.
  const recSessionRef = useRef(0);
  const interimTextRef = useRef("");
  const interimTimerRef = useRef<number | null>(null);
  const interimBusyRef = useRef(false);
  const interimDisabledRef = useRef(false);

  const cancelTurn = () => {
    turnIdRef.current += 1;
    try {
      inflightAbortRef.current?.abort();
    } catch {}
    inflightAbortRef.current = null;
    pendingPrefixRef.current = "";
    continuationCountRef.current = 0;
  };

  const stopBargeMonitor = () => {
    if (bargeRafRef.current !== null) {
      cancelAnimationFrame(bargeRafRef.current);
      bargeRafRef.current = null;
    }
    bargeStreamRef.current?.getTracks().forEach((t) => t.stop());
    bargeStreamRef.current = null;
  };

  const contextRef = useRef({ memory, tasks, reminders, routines, history });
  contextRef.current = { memory, tasks, reminders, routines, history };

  const callbacks = useRef({ onText, onAudioResult, onError, onInfo, interceptUtterance });
  callbacks.current = { onText, onAudioResult, onError, onInfo, interceptUtterance };

  const assistantConfigRef = useRef({ assistantName, voiceName });
  assistantConfigRef.current = { assistantName, voiceName };

  const clearVadAndTimers = () => {
    if (vadRafRef.current !== null) {
      cancelAnimationFrame(vadRafRef.current);
      vadRafRef.current = null;
    }
    if (recTimerRef.current !== null) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (interimTimerRef.current !== null) {
      clearInterval(interimTimerRef.current);
      interimTimerRef.current = null;
    }
    recSessionRef.current += 1;
    setMicLevel(0);
    setRecordingSeconds(0);
  };

  const revokeCurrentObjectUrl = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  };

  useEffect(() => {
    const audio = new Audio();
    audio.preload = "auto";
    audioElRef.current = audio;

    const loadVoices = () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        voicesRef.current = window.speechSynthesis.getVoices();
      }
    };
    loadVoices();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }

    const sub = voiceCtrlRef.current?.actor.subscribe((snap) => {
      setVoiceState(snap.value as VoiceMachineStateName);
    });

    return () => {
      sub?.unsubscribe();
      voiceCtrlRef.current?.stop();
      clearVadAndTimers();
      if (keepAliveTimerRef.current !== null) {
        clearInterval(keepAliveTimerRef.current);
      }
      window.speechSynthesis?.cancel();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      try {
        activeSourceRef.current?.stop();
      } catch {}
      audio.pause();
      audio.src = "";
      revokeCurrentObjectUrl();
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        void audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    voiceCtrlRef.current?.send({
      type: "SET_CONFIG",
      wakeWordEnabled,
      continuousConversation,
      externalMicBusy,
    });
  }, [wakeWordEnabled, continuousConversation, externalMicBusy]);

  const getOrCreateAudioContext = (): AudioContext | null => {
    if (typeof window === "undefined") return null;
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
      audioCtxRef.current = new Ctx();
    }
    if (audioCtxRef.current.state === "suspended") {
      void audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  };

  const unlockAudio = (unlockSpeechSynthesis = false) => {
    try {
      const targetAudio = audioElRef.current ?? new Audio();
      audioElRef.current = targetAudio;
      if (!targetAudio.src || targetAudio.src === window.location.href) {
        targetAudio.src = SILENT_WAV_DATA_URI;
        targetAudio.volume = 0.01;
        void targetAudio.play().then(() => targetAudio.pause()).catch(() => {});
      }

      const ctx = getOrCreateAudioContext();
      if (ctx && ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }

      // Only unlock SpeechSynthesis when explicitly initiating speech playback (not mic recording,
      // because calling speechSynthesis.speak on Android steals AudioFocus during getUserMedia)
      if (
        unlockSpeechSynthesis &&
        !ttsUnlockedRef.current &&
        typeof window !== "undefined" &&
        "speechSynthesis" in window &&
        !window.speechSynthesis.speaking
      ) {
        ttsUnlockedRef.current = true;
        const u = new SpeechSynthesisUtterance(" ");
        u.volume = 0;
        u.lang = language;
        window.speechSynthesis.speak(u);
      }
    } catch {
      // Ignore unlock failures
    }
  };

  // Telefonul a terminat de citit răspunsul (vocea fără internet).
  useEffect(
    () =>
      onNativeEvent((ev) => {
        if (ev.type !== "offline_voice" || (ev.phase !== "spoken" && ev.phase !== "speak_error")) return;
        speakingRef.current = false;
        setSpeaking(false);
        if (ev.phase === "speak_error") callbacks.current.onError(ev.text);
      }),
    []
  );

  const stopSpeaking = (fromUser = true) => {
    window.APNative?.offlineVoiceStop?.();
    stopBargeMonitor();
    if (fromUser) {
      // STOP de la utilizator: anulează și răspunsul în curs, nu doar vocea.
      cancelTurn();
      userCanceledSpeechRef.current = true;
      voiceTurnActiveRef.current = false;
      voiceCtrlRef.current?.send({ type: "INTERRUPT_SPEECH", resumeListening: false });
      voiceCtrlRef.current?.send(wakeWordEnabledRef.current ? { type: "ARM_WAKE" } : { type: "DISARM_WAKE" });
    }
    speechRunIdRef.current += 1;
    if (keepAliveTimerRef.current !== null) {
      clearInterval(keepAliveTimerRef.current);
      keepAliveTimerRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.onended = null;
      audioElRef.current.onerror = null;
      audioElRef.current.pause();
      audioElRef.current.currentTime = 0;
    }
    revokeCurrentObjectUrl();
    try {
      activeSourceRef.current?.stop();
      activeSourceRef.current = null;
    } catch {}
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  };

  const handleHandsFreeUtterance = async (spokenText: string) => {
    const clean = spokenText.trim();
    if (
      !clean ||
      listeningRef.current ||
      externalMicBusyRef.current ||
      processingHandsFreeRef.current
    ) {
      return;
    }

    if (isStopCommand(clean)) {
      stopSpeaking(true);
      callbacks.current.onInfo?.("M-am oprit. Spune-mi când continuăm.");
      return;
    }

    const intercepted = callbacks.current.interceptUtterance?.(clean);
    if (intercepted) {
      callbacks.current.onInfo?.(intercepted);
      void speakText(intercepted);
      return;
    }

    processingHandsFreeRef.current = true;
    voiceTurnActiveRef.current = false;
    userCanceledSpeechRef.current = false;
    setProcessing(true);
    callbacks.current.onText(clean);
    const turn = turnIdRef.current;
    const controller = new AbortController();
    inflightAbortRef.current = controller;

    try {
      const ctx = contextRef.current;
      const cfg = assistantConfigRef.current;
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: clean,
          history: (ctx.history || []).slice(-30),
          memory: ctx.memory || [],
          tasks: ctx.tasks || [],
          reminders: ctx.reminders || [],
          routines: ctx.routines || [],
          assistantName: cfg.assistantName,
          includeAudio: false,
          voiceName: cfg.voiceName,
          fastVoice: true,
          disabledSkills: getDisabledSkills(),
          enabledSkills: getEnabledSkills(),
          preferences: [...grantsLines(), ...preferencesForTurn(), ...skillsForTurn(clean)].filter(Boolean),
          modulesContext: modulesSnapshot(),
          googleContext: [googleSnapshot(), whatsappSnapshot(), tendersSnapshot(), financeSnapshot(), teamSnapshot(), phoneNotificationsSnapshot(), strategiesSnapshot()].filter(Boolean).join("\n\n"),
          constitutionAmendments: getAmendments(),
          responseStyle: getActiveStylePayload(),
          clientTime: new Date().toISOString(),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (turnIdRef.current !== turn) return;
      if (!res.ok || data.error) {
        callbacks.current.onError(data.error || `Eroare server (${res.status}).`);
        return;
      }
      recordAnswer(/ap-local-rules|deterministic/i.test(String(data.provider || "")) ? "gratuit" : "cloud");
      engineRef.current?.markConversationActive(150_000);
      if (data.reply && callbacks.current.onAudioResult) {
        callbacks.current.onAudioResult(
          clean,
          data.reply,
          data.audioBase64,
          Array.isArray(data.actions) ? data.actions : [],
          Boolean(data.ttsUnavailable),
          Array.isArray(data.sources) ? data.sources : [],
          Boolean(data.degraded)
        );
      }
    } catch (err: any) {
      if (err?.name === "AbortError" || turnIdRef.current !== turn) return;
      callbacks.current.onError(
        "Eroare comunicare: " + (err?.message || "necunoscută")
      );
    } finally {
      if (inflightAbortRef.current === controller) inflightAbortRef.current = null;
      processingHandsFreeRef.current = false;
      setProcessing(false);
      // If speech playback didn't take over, immediately re-arm hands-free listening
      setTimeout(() => {
        if (
          wakeWordEnabledRef.current &&
          !speakingRef.current &&
          !listeningRef.current &&
          !externalMicBusyRef.current
        ) {
          armWakeSafely();
        }
      }, 300);
    }
  };

  const armWakeSafely = () => {
    if (!engineRef.current || !voiceCtrlRef.current?.canTriggerWakeWord()) return;
    voiceCtrlRef.current?.send({ type: "ARM_WAKE" });
    engineRef.current.armWakeWord(
      (kw) => {
        if (!voiceCtrlRef.current?.canTriggerWakeWord()) return;
        voiceCtrlRef.current?.send({ type: "WAKE_TRIGGERED", keyword: kw });
        if (!listeningRef.current && !externalMicBusyRef.current) void toggleListening();
      },
      (utterance) => {
        void handleHandsFreeUtterance(utterance);
      }
    );
  };

  const maybeContinueConversation = () => {
    voiceCtrlRef.current?.send({ type: "FINISH_SPEAKING" });
    if (
      voiceTurnActiveRef.current &&
      continuousConversationRef.current &&
      !userCanceledSpeechRef.current &&
      !listeningRef.current &&
      !externalMicBusyRef.current
    ) {
      // Short acoustic echo-tail cooldown before re-opening mic
      setTimeout(() => {
        if (
          voiceTurnActiveRef.current &&
          continuousConversationRef.current &&
          !userCanceledSpeechRef.current &&
          !listeningRef.current &&
          !externalMicBusyRef.current
        ) {
          void toggleListening();
        }
      }, 350);
    } else if (
      wakeWordEnabledRef.current &&
      engineRef.current &&
      !listeningRef.current &&
      !externalMicBusyRef.current
    ) {
      setTimeout(() => {
        if (
          wakeWordEnabledRef.current &&
          !listeningRef.current &&
          !speakingRef.current &&
          !externalMicBusyRef.current &&
          voiceCtrlRef.current?.canTriggerWakeWord()
        ) {
          armWakeSafely();
        }
      }, 300);
    }
  };

  /** Utilizatorul a început să vorbească peste agent: oprim vocea imediat și ascultăm. */
  const interruptByUser = () => {
    stopBargeMonitor();
    stopSpeaking(false);
    userCanceledSpeechRef.current = false;
    voiceTurnActiveRef.current = true;
    callbacks.current.onInfo?.("Te ascult...");
    if (!listeningRef.current && !externalMicBusyRef.current) void toggleListening();
  };

  /**
   * Ascultă cât timp agentul vorbește. Dacă utilizatorul vorbește
   * peste agent mai mult de BARGE_IN_MIN_SPEECH_MS, redarea se oprește. Pragul se calibrează
   * în primele 400 ms pe ecoul rămas după anularea ecoului din browser.
   */
  const startBargeMonitor = async () => {
    // Întreruperea prin voce: în conversația continuă mereu; altfel, dacă e pornită în Setări → Voce (implicit da).
    if ((!continuousConversationRef.current && !bargeInEnabled()) || bargeStreamRef.current || externalMicBusyRef.current) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return;
    const runAtStart = speechRunIdRef.current;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      return;
    }
    if (speechRunIdRef.current !== runAtStart || !speakingRef.current || bargeStreamRef.current) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    bargeStreamRef.current = stream;
    const ctx = getOrCreateAudioContext();
    if (!ctx) {
      stopBargeMonitor();
      return;
    }
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    const floatFrame = new Float32Array(analyser.fftSize);
    const gateState = createDuplexGateState();
    const startedAt = Date.now();

    const tick = () => {
      if (bargeStreamRef.current !== stream) {
        try {
          source.disconnect();
        } catch {}
        return;
      }
      analyser.getByteTimeDomainData(data);
      for (let i = 0; i < data.length; i++) {
        floatFrame[i] = (data[i]! - 128) / 128;
      }
      const now = Date.now();
      const evalRes = evaluateDuplexFrame(floatFrame, gateState, {
        isOutputPlaying: speakingRef.current,
        nowMs: now,
        minBargeInRms: 0.038,
        requiredOnsetFrames: Math.max(2, Math.round(BARGE_IN_MIN_SPEECH_MS / 60)),
      });
      if (now - startedAt >= 320 && evalRes.isBargeIn) {
        try {
          source.disconnect();
        } catch {}
        interruptByUser();
        return;
      }
      bargeRafRef.current = requestAnimationFrame(tick);
    };
    bargeRafRef.current = requestAnimationFrame(tick);
  };

  const speakWithBrowserFallback = (text: string) => {
    // Fără internet, Mihai și Gemini nu pot vorbi: citește telefonul (doar în aplicația Android).
    if (isOffline() && window.APNative?.offlineSpeak) {
      const say = cleanTextForSpeech(text);
      setSpeaking(Boolean(say));
      speakingRef.current = Boolean(say);
      if (say) window.APNative.offlineSpeak(say);
      return;
    }
    // Vocea telefonului e suspendată în modul „doar Gemini Live”.
    if (VOICE_LIVE_ONLY || !BROWSER_VOICE_FALLBACK) {
      stopBargeMonitor();
      speakingRef.current = false;
      setSpeaking(false);
      voiceCtrlRef.current?.send({ type: "FINISH_SPEAKING" });
      callbacks.current.onError(
        "Redarea vocală nu a putut porni (verifică sunetul, permisiunea audio sau apasă „Ascultă” pe mesaj)."
      );
      return;
    }
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSpeaking(false);
      callbacks.current.onError("Redarea vocală nu este disponibilă în acest browser.");
      return;
    }

    const clean = cleanTextForSpeech(text);
    if (!clean) {
      setSpeaking(false);
      maybeContinueConversation();
      return;
    }

    stopSpeaking(false);
    userCanceledSpeechRef.current = false;
    const runId = ++speechRunIdRef.current;
    const chunks = splitSpeechChunks(clean, 175);

    const pickVoice = () => {
      const all =
        voicesRef.current.length > 0
          ? voicesRef.current
          : window.speechSynthesis.getVoices();
      const target = language.toLowerCase();
      return (
        all.find(
          (v) =>
            (v.name.includes("Natural") ||
              v.name.includes("Google") ||
              v.name.includes("Alina") ||
              v.name.includes("Emil") ||
              v.name.includes("Carmen")) &&
            v.lang.toLowerCase().startsWith("ro")
        ) ||
        all.find((v) => v.lang.replace("_", "-").toLowerCase() === target) ||
        all.find((v) => v.lang.toLowerCase().startsWith(target.slice(0, 2))) ||
        null
      );
    };

    voiceCtrlRef.current?.send({ type: "START_SPEAKING" });
    engineRef.current?.disarmWakeWord();
    setSpeaking(true);

    // Chrome Android resume keep-alive
    keepAliveTimerRef.current = window.setInterval(() => {
      if (speechRunIdRef.current !== runId) {
        if (keepAliveTimerRef.current !== null) {
          clearInterval(keepAliveTimerRef.current);
          keepAliveTimerRef.current = null;
        }
        return;
      }
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
    }, 5000);

    const speakChunk = (idx: number) => {
      if (speechRunIdRef.current !== runId) return;
      if (idx >= chunks.length) {
        if (keepAliveTimerRef.current !== null) {
          clearInterval(keepAliveTimerRef.current);
          keepAliveTimerRef.current = null;
        }
        setSpeaking(false);
        maybeContinueConversation();
        return;
      }

      const utterance = new SpeechSynthesisUtterance(chunks[idx]!);
      utterance.lang = language;
      utterance.pitch = 1.04;
      utterance.rate = Math.min(Math.max(rate * 1.02, 0.85), 1.25);
      const voice = pickVoice();
      if (voice) utterance.voice = voice;

      utterance.onend = () => {
        if (speechRunIdRef.current === runId) {
          speakChunk(idx + 1);
        }
      };
      utterance.onerror = () => {
        if (speechRunIdRef.current === runId) {
          if (keepAliveTimerRef.current !== null) {
            clearInterval(keepAliveTimerRef.current);
            keepAliveTimerRef.current = null;
          }
          speakingRef.current = false;
          setSpeaking(false);
          maybeContinueConversation();
        }
      };

      window.speechSynthesis.speak(utterance);
    };

    // Delay slightly after cancel() so Chrome Android does not cancel the new utterance
    setTimeout(() => {
      if (speechRunIdRef.current === runId) {
        speakChunk(0);
      }
    }, 65);
  };

  const playWithAudioContext = async (bytes: Uint8Array): Promise<boolean> => {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return false;
    try {
      if (ctx.state === "suspended") {
        await ctx.resume().catch(() => {});
      }
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const decoded = await new Promise<AudioBuffer>((resolve, reject) => {
        const res = ctx.decodeAudioData(copy.buffer, resolve, reject);
        if (res && typeof (res as any).then === "function") {
          (res as any).then(resolve).catch(reject);
        }
      });
      const source = ctx.createBufferSource();
      source.buffer = decoded;
      source.playbackRate.value = rate;
      source.connect(ctx.destination);
      const runId = speechRunIdRef.current;
      activeSourceRef.current = source;
      voiceCtrlRef.current?.send({ type: "START_SPEAKING" });
      engineRef.current?.disarmWakeWord();
      setSpeaking(true);
      speakingRef.current = true;
      source.onended = () => {
        // O redare oprită (STOP sau întrerupere) nu mai pornește nimic după ea.
        if (speechRunIdRef.current !== runId) return;
        stopBargeMonitor();
        activeSourceRef.current = null;
        setSpeaking(false);
        maybeContinueConversation();
      };
      source.start(0);
      void startBargeMonitor();
      return true;
    } catch {
      return false;
    }
  };

  const playBase64Wav = async (audioBase64: string, fallbackText?: string) => {
    if (externalMicBusyRef.current) return;
    stopSpeaking(false);
    userCanceledSpeechRef.current = false;
    const runId = ++speechRunIdRef.current;

    try {
      const bytes = base64ToBytes(audioBase64);

      // Always try Web AudioContext first (highest reliability, immune to iframe tag autoplay blocks)
      const playedCtx = await playWithAudioContext(bytes);
      if (playedCtx) return;

      const blob = new Blob([bytes as any], { type: "audio/wav" });
      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;

      const audio = audioElRef.current ?? new Audio();
      audioElRef.current = audio;
      audio.src = url;
      audio.volume = 1;
      audio.playbackRate = rate;

      voiceCtrlRef.current?.send({ type: "START_SPEAKING" });
      engineRef.current?.disarmWakeWord();
      setSpeaking(true);
      audio.onended = () => {
        if (speechRunIdRef.current === runId) {
          stopBargeMonitor();
          revokeCurrentObjectUrl();
          setSpeaking(false);
          maybeContinueConversation();
        }
      };
      audio.onerror = async () => {
        if (speechRunIdRef.current !== runId) return;
        revokeCurrentObjectUrl();
        setSpeaking(false);
        if (fallbackText) speakWithBrowserFallback(fallbackText);
      };

      await audio.play();
      void startBargeMonitor();
    } catch {
      revokeCurrentObjectUrl();
      try {
        const bytes = base64ToBytes(audioBase64);
        const playedCtx = await playWithAudioContext(bytes);
        if (playedCtx) return;
      } catch {}

      setSpeaking(false);
      if (fallbackText) {
        speakWithBrowserFallback(fallbackText);
      } else {
        callbacks.current.onError(
          "Browserul a blocat redarea automată. Apasă „Ascultă” pe mesaj."
        );
      }
    }
  };

  /** Redă un fragment audio și așteaptă să se termine. false = oprit (STOP/întrerupere) sau eroare. */
  const playChunk = async (bytes: Uint8Array, runId: number): Promise<boolean> => {
    const staleWatch = new Promise<boolean>((resolve) => {
      const t = window.setInterval(() => {
        if (speechRunIdRef.current !== runId) {
          clearInterval(t);
          resolve(false);
        }
      }, 100);
    });
    const ctx = getOrCreateAudioContext();
    if (ctx) {
      try {
        if (ctx.state === "suspended") await ctx.resume().catch(() => {});
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        const decoded = await new Promise<AudioBuffer>((resolve, reject) => {
          const r = ctx.decodeAudioData(copy.buffer, resolve, reject);
          if (r && typeof (r as any).then === "function") (r as any).then(resolve).catch(reject);
        });
        if (speechRunIdRef.current !== runId) return false;
        const ended = new Promise<boolean>((resolve) => {
          const source = ctx.createBufferSource();
          source.buffer = decoded;
          source.playbackRate.value = rate;
          source.connect(ctx.destination);
          activeSourceRef.current = source;
          source.onended = () => {
            if (activeSourceRef.current === source) activeSourceRef.current = null;
            resolve(speechRunIdRef.current === runId);
          };
          source.start(0);
        });
        return await Promise.race([ended, staleWatch]);
      } catch {
        // continuăm cu elementul <audio>
      }
    }
    try {
      const url = URL.createObjectURL(new Blob([bytes as any], { type: "audio/wav" }));
      const audio = audioElRef.current ?? new Audio();
      audioElRef.current = audio;
      audio.src = url;
      audio.playbackRate = rate;
      const ended = new Promise<boolean>((resolve) => {
        audio.onended = () => {
          URL.revokeObjectURL(url);
          resolve(speechRunIdRef.current === runId);
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          resolve(false);
        };
        audio.play().catch(() => {
          URL.revokeObjectURL(url);
          resolve(false);
        });
      });
      return await Promise.race([ended, staleWatch]);
    } catch {
      return false;
    }
  };

  const fetchSentenceAudio = async (
    sentence: string,
    signal: AbortSignal
  ): Promise<Uint8Array | "browser" | null> => {
    try {
      const res = await fetch("/api/voice/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: sentence, preferLocal: preferLocalRef.current }),
        signal,
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data.audioBase64) return base64ToBytes(data.audioBase64);
      return data.ttsUnavailable ? "browser" : null;
    } catch {
      return null;
    }
  };

  /**
   * Răspunsul vocal frază cu frază: prima frază pornește imediat ce e sintetizată, iar următoarea
   * se pregătește cât o asculți pe prima. Între fraze, o pauză scurtă și firească.
   * La STOP sau la întrerupere, coada se oprește și nimic nu mai e redat.
   */
  const speakSentenceQueue = async (text: string) => {
    // Un singur motor de voce: cât timp Gemini Live e activ, lanțul hibrid tace.
    if (externalMicBusyRef.current) return;
    const clean = cleanTextForSpeech(text);
    if (!clean) return;
    stopSpeaking(false);
    userCanceledSpeechRef.current = false;
    const runId = ++speechRunIdRef.current;
    const turnAtStart = turnIdRef.current;
    const stale = () => speechRunIdRef.current !== runId || turnIdRef.current !== turnAtStart;
    const sentences = splitSpeechChunks(clean, 220);
    const controller = new AbortController();
    const staleTimer = window.setInterval(() => {
      if (stale()) controller.abort();
    }, 150);

    voiceCtrlRef.current?.send({ type: "START_SPEAKING" });
    engineRef.current?.disarmWakeWord();
    setSpeaking(true);
    speakingRef.current = true;
    try {
      let pending = fetchSentenceAudio(sentences[0]!, controller.signal);
      for (let i = 0; i < sentences.length; i++) {
        const audio = await pending;
        if (stale()) return;
        if (i + 1 < sentences.length) pending = fetchSentenceAudio(sentences[i + 1]!, controller.signal);
        if (audio === null || audio === "browser") {
          // Vocea de pe server nu e disponibilă: restul se citește cu vocea dispozitivului.
          controller.abort();
          speakWithBrowserFallback(sentences.slice(i).join(" "));
          return;
        }
        if (i === 0) void startBargeMonitor();
        const played = await playChunk(audio, runId);
        if (stale()) return;
        if (!played) {
          speakWithBrowserFallback(sentences.slice(i).join(" "));
          return;
        }
        if (i + 1 < sentences.length) await new Promise((r) => setTimeout(r, 120));
      }
      if (stale()) return;
      stopBargeMonitor();
      setSpeaking(false);
      speakingRef.current = false;
      maybeContinueConversation();
    } finally {
      clearInterval(staleTimer);
    }
  };

  const speakText = async (
    text: string,
    precomputedBase64?: string | null,
    skipServerTts = false
  ) => {
    if (!text.trim()) return;
    // Un singur motor de voce: cât timp Gemini Live e activ, lanțul hibrid tace.
    if (externalMicBusyRef.current) return;
    speakingRef.current = true;
    engineRef.current?.disarmWakeWord();

    if (precomputedBase64) {
      await playBase64Wav(precomputedBase64, text);
      return;
    }

    if (!skipServerTts) {
      // Frază cu frază prin lanțul hibrid (Piper -> Gemini -> vocea dispozitivului).
      await speakSentenceQueue(text);
      return;
    }

    speakWithBrowserFallback(text);
  };

  const toggleSpeaking = (text: string, precomputedBase64?: string | null) => {
    if (speaking) {
      stopSpeaking();
      return;
    }
    if (!text.trim()) {
      callbacks.current.onError("Nu există text de redat.");
      return;
    }
    unlockAudio(true);
    void speakText(text, precomputedBase64);
  };

  const cleanupPcmNodes = () => {
    try {
      pcmNodeRef.current?.disconnect();
    } catch {}
    try {
      pcmGainRef.current?.disconnect();
    } catch {}
    try {
      micSourceRef.current?.disconnect();
    } catch {}
    if (pcmNodeRef.current) pcmNodeRef.current.onaudioprocess = null;
    pcmNodeRef.current = null;
    pcmGainRef.current = null;
    micSourceRef.current = null;
  };

  const stopRecordingInternal = () => {
    clearVadAndTimers();
    getOrCreateAudioContext();
    cleanupPcmNodes();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setListening(false);
  };

  const toggleListening = async () => {
    if (externalMicBusyRef.current || startingMicRef.current) return;
    unlockAudio(false);
    stopSpeaking(false);
    userCanceledSpeechRef.current = false;

    if (listening) {
      voiceTurnActiveRef.current = false;
      voiceCtrlRef.current?.send({ type: "STOP_LISTENING" });
      stopRecordingInternal();
      return;
    }

    startingMicRef.current = true;
    voiceTurnActiveRef.current = true;
    voiceCtrlRef.current?.send({ type: "START_LISTENING" });

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      startingMicRef.current = false;
      voiceTurnActiveRef.current = false;
      voiceCtrlRef.current?.send({ type: "CANCEL_LISTENING" });
      callbacks.current.onError(
        "Înregistrarea audio nu este suportată în acest browser. Folosește tastatura opțională."
      );
      return;
    }

    try {
      // Release SpeechRecognition mic lock before opening MediaRecorder on Android/desktop
      if (wakeWordEnabledRef.current) {
        engineRef.current?.disarmWakeWord();
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;
      audioChunksRef.current = [];
      pcmChunksRef.current = [];

      const supportedMime = pickSupportedMimeType();
      const mediaRecorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);
      const actualMime = mediaRecorder.mimeType || supportedMime || "audio/webm";
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      const ctx = getOrCreateAudioContext();
      const captureSampleRate = ctx?.sampleRate || 48000;

      mediaRecorder.onstop = async () => {
        clearVadAndTimers();
        cleanupPcmNodes();
        engineRef.current?.stopVad();
        setListening(false);

        const rawWebmBlob = new Blob(audioChunksRef.current, { type: actualMime });
        const wavResult = encodePcmWavBlob(pcmChunksRef.current, captureSampleRate, 16000);
        pcmChunksRef.current = [];

        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;

        if (discardRecordingRef.current) {
          // Oprit de utilizator: înregistrarea nu se trimite.
          discardRecordingRef.current = false;
          voiceTurnActiveRef.current = false;
          return;
        }

        const rearmWakeIfNeeded = () => {
          if (
            wakeWordEnabledRef.current &&
            engineRef.current &&
            !externalMicBusyRef.current &&
            !speakingRef.current &&
            !voiceTurnActiveRef.current
          ) {
            setTimeout(() => {
              if (
                wakeWordEnabledRef.current &&
                !listeningRef.current &&
                !speakingRef.current &&
                !externalMicBusyRef.current
              ) {
                engineRef.current?.armWakeWord((kw) => {
                  callbacks.current.onInfo?.(`Cuvânt de activare recunoscut: "${kw}". Te ascult!`);
                  if (!listeningRef.current && !externalMicBusyRef.current) void toggleListening();
                });
              }
            }, 600);
          }
        };

        // Prefer deterministic 16kHz PCM WAV whenever AudioContext captured audio frames;
        // fall back to complete single-chunk MediaRecorder blob only if PCM capture wasn't supported.
        let uploadBlob: Blob | null = null;
        let uploadMime = "audio/wav";

        if (wavResult.durationSec >= 0.45) {
          if (wavResult.maxPeak <= 0.0025) {
            if (rawWebmBlob.size >= 2500) {
              uploadBlob = rawWebmBlob;
              uploadMime = actualMime;
            } else {
              voiceTurnActiveRef.current = false;
              callbacks.current.onError(
                "Microfonul nu a captat niciun sunet. Verifică permisiunea microfonului și vorbește mai aproape."
              );
              rearmWakeIfNeeded();
              return;
            }
          } else {
            uploadBlob = wavResult.blob;
            uploadMime = "audio/wav";
          }
        } else if (rawWebmBlob.size >= 1500) {
          uploadBlob = rawWebmBlob;
          uploadMime = actualMime;
        }

        if (!uploadBlob || uploadBlob.size < 1200) {
          voiceTurnActiveRef.current = false;
          callbacks.current.onError(
            "Înregistrarea audio este prea scurtă. Vorbește cel puțin o secundă lângă microfon."
          );
          rearmWakeIfNeeded();
          return;
        }

        setProcessing(true);
        const turn = turnIdRef.current;
        const controller = new AbortController();
        inflightAbortRef.current = controller;
        const stale = () => turnIdRef.current !== turn;

        try {
          const base64Audio = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const result = typeof reader.result === "string" ? reader.result : "";
              const payload = result.split(",")[1] || "";
              if (!payload) reject(new Error("Nu s-au putut citi datele audio."));
              else resolve(payload);
            };
            reader.onerror = () => reject(new Error("Eroare la citirea fișierului audio."));
            reader.readAsDataURL(uploadBlob);
          });
          if (stale()) return;

          // 1. Ascultare: lanțul local/hibrid de pe server (Whisper local / Groq -> Gemini).
          callbacks.current.onInfo?.(`${assistantName} ascultă ce ai spus...`);
          let heard = "";
          try {
            const sttRes = await fetch("/api/voice/stt", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                audio: base64Audio,
                mimeType: uploadMime,
                preferLocal: preferLocalRef.current,
              }),
              signal: controller.signal,
            });
            if (sttRes.ok) {
              const stt = await sttRes.json();
              heard = String(stt?.text || "").trim();
            } else if (sttRes.status === 401 || sttRes.status === 429) {
              const errData = await sttRes.json().catch(() => ({}));
              callbacks.current.onError(
                errData?.error || "Cheie de acces lipsă sau greșită. Scrie-o în Setări → Confidențialitate."
              );
              return;
            }
          } catch (sttErr: any) {
            if (sttErr?.name === "AbortError") return;
          }
          if (stale()) return;

          if (heard) {
            // 2. „Stop”, „Stai”, „Gata”: nu răspundem nimic, rămânem pe subiect.
            if (isStopCommand(heard)) {
              pendingPrefixRef.current = "";
              continuationCountRef.current = 0;
              voiceTurnActiveRef.current = false;
              callbacks.current.onInfo?.("M-am oprit. Spune-mi când continuăm.");
              return;
            }

            // 3. Idee neterminată („…și”, „…pentru că”): mai ascultăm și lipim continuarea.
            const combined = mergeContinuation(pendingPrefixRef.current, heard);
            if (endsWithContinuation(combined) && continuationCountRef.current < MAX_CONTINUATIONS) {
              pendingPrefixRef.current = combined;
              continuationCountRef.current += 1;
              callbacks.current.onText(combined);
              callbacks.current.onInfo?.("Continuă, te ascult...");
              voiceTurnActiveRef.current = true;
              setTimeout(() => {
                if (!stale() && !listeningRef.current && !externalMicBusyRef.current) void toggleListening();
              }, 150);
              return;
            }
            pendingPrefixRef.current = "";
            continuationCountRef.current = 0;
            callbacks.current.onText(combined);

            // Confirmare/anulare pentru acțiuni în așteptare: tratate de AP Agent, nu de model.
            const intercepted = callbacks.current.interceptUtterance?.(combined);
            if (intercepted) {
              callbacks.current.onInfo?.(intercepted);
              void speakText(intercepted);
              return;
            }

            // 4. Răspunsul, prin routerul existent. Ora și fusul orar vin de pe dispozitiv.
            callbacks.current.onInfo?.(`${assistantName} se gândește...`);
            const ctxData = contextRef.current;
            const chatRes = await fetch("/api/chat", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                message: combined,
                history: (ctxData.history || []).slice(-30),
                memory: ctxData.memory || [],
                tasks: ctxData.tasks || [],
                reminders: ctxData.reminders || [],
                routines: ctxData.routines || [],
                assistantName,
                // Vocea se face pe telefon, frază cu frază (vezi speakSentenceQueue).
                includeAudio: false,
                voiceName,
                fastVoice: true,
                disabledSkills: getDisabledSkills(),
                enabledSkills: getEnabledSkills(),
                preferences: [...grantsLines(), ...preferencesForTurn(), ...skillsForTurn(combined)].filter(Boolean),
                modulesContext: modulesSnapshot(),
                googleContext: [googleSnapshot(), whatsappSnapshot(), tendersSnapshot(), financeSnapshot(), teamSnapshot(), phoneNotificationsSnapshot(), strategiesSnapshot()].filter(Boolean).join("\n\n"),
                constitutionAmendments: getAmendments(),
                responseStyle: getActiveStylePayload(),
                clientTime: new Date().toISOString(),
                timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
              }),
              signal: controller.signal,
            });
            const chatData = await chatRes.json();
            if (stale()) return;
            if (!chatRes.ok || chatData.error) {
              callbacks.current.onError(chatData.error || `Eroare server (${chatRes.status}).`);
              return;
            }
            recordAnswer(/ap-local-rules|deterministic/i.test(String(chatData.provider || "")) ? "gratuit" : "cloud");
            if (chatData.reply && callbacks.current.onAudioResult) {
              callbacks.current.onAudioResult(
                combined,
                chatData.reply,
                chatData.audioBase64,
                Array.isArray(chatData.actions) ? chatData.actions : [],
                Boolean(chatData.ttsUnavailable),
                Array.isArray(chatData.sources) ? chatData.sources : [],
                Boolean(chatData.degraded)
              );
            }
            return;
          }

          // Rezervă: transcrierea n-a mers -> fluxul vechi, într-un singur apel (Gemini multimodal).
          callbacks.current.onInfo?.(`${assistantName} procesează...`);
          const res = await fetch("/api/voice-audio", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              audio: base64Audio,
              mimeType: uploadMime,
              assistantName,
              voiceName,
              memory: contextRef.current.memory,
              tasks: contextRef.current.tasks,
              reminders: contextRef.current.reminders,
              routines: contextRef.current.routines,
              history: contextRef.current.history.slice(-10),
              includeAudio: true,
            }),
            signal: controller.signal,
          });

          const rawText = await res.text();
          if (stale()) return;
          let data: any = {};
          try {
            data = JSON.parse(rawText);
          } catch {
            throw new Error(`Răspuns invalid de la server (${res.status}).`);
          }

          if (!res.ok || data.error) {
            callbacks.current.onError(data.error || `Eroare server (${res.status}).`);
            return;
          }

          if (data.transcript && isStopCommand(data.transcript)) {
            voiceTurnActiveRef.current = false;
            callbacks.current.onInfo?.("M-am oprit. Spune-mi când continuăm.");
            return;
          }
          if (data.transcript) {
            callbacks.current.onText(data.transcript);
          }
          if (data.reply && callbacks.current.onAudioResult) {
            callbacks.current.onAudioResult(
              data.transcript || "Comandă vocală",
              data.reply,
              data.audioBase64,
              Array.isArray(data.actions) ? data.actions : [],
              Boolean(data.ttsUnavailable),
              Array.isArray(data.sources) ? data.sources : [],
              Boolean(data.degraded)
            );
          }
        } catch (err: any) {
          if (err?.name === "AbortError" || stale()) return;
          voiceCtrlRef.current?.send({ type: "ERROR", message: err?.message || "Eroare procesare vocală" });
          callbacks.current.onError(
            "Eroare la procesarea vocală: " + (err?.message || "necunoscută")
          );
        } finally {
          if (inflightAbortRef.current === controller) inflightAbortRef.current = null;
          setProcessing(false);
          voiceCtrlRef.current?.send({ type: "PROCESS_COMPLETE", hasAudioReply: speakingRef.current });
          rearmWakeIfNeeded();
        }
      };

      // Live mic level + 16kHz PCM WAV capture + tap-filtered silence VAD
      if (ctx) {
        try {
          if (ctx.state === "suspended") {
            await ctx.resume().catch(() => {});
          }
          const source = ctx.createMediaStreamSource(stream);
          micSourceRef.current = source;

          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          source.connect(analyser);

          // Capture raw PCM chunks through muted gain node (zero speaker feedback)
          if (typeof ctx.createScriptProcessor === "function") {
            const processor = ctx.createScriptProcessor(4096, 1, 1);
            const zeroGain = ctx.createGain();
            zeroGain.gain.value = 0;
            processor.onaudioprocess = (ev) => {
              const input = ev.inputBuffer.getChannelData(0);
              if (input && input.length > 0) {
                pcmChunksRef.current.push(new Float32Array(input));
              }
            };
            source.connect(processor);
            processor.connect(zeroGain);
            zeroGain.connect(ctx.destination);
            pcmNodeRef.current = processor;
            pcmGainRef.current = zeroGain;
          }

          const dataArray = new Uint8Array(analyser.fftSize);
          const freqArray = new Uint8Array(analyser.frequencyBinCount);

          let speechStartedAt: number | null = null;
          let consecutiveSpeechFrames = 0;
          let lastLoudAt = Date.now();
          const startedAt = Date.now();

          const monitorLevel = () => {
            if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== "recording") {
              return;
            }
            analyser.getByteTimeDomainData(dataArray);
            analyser.getByteFrequencyData(freqArray);

            let sumSq = 0;
            for (let i = 0; i < dataArray.length; i++) {
              const v = (dataArray[i]! - 128) / 128;
              sumSq += v * v;
            }
            const rms = Math.sqrt(sumSq / dataArray.length);
            const normalized = Math.min(1, rms * 6.0);
            setMicLevelThrottled(normalized);

            const nyquist = (ctx.sampleRate || 44100) / 2;
            let fw = 0;
            let magSum = 0;
            for (let i = 0; i < freqArray.length; i++) {
              fw += ((i / freqArray.length) * nyquist) * freqArray[i]!;
              magSum += freqArray[i]!;
            }
            const centroid = magSum > 0 ? fw / magSum : 0;
            const isSpeechNow = rms > 0.015 && centroid > 180 && centroid < 4500;
            setVadMetricsThrottled({
              rms,
              spectralCentroid: centroid,
              isSpeech: isSpeechNow,
              snrDb: Number((20 * Math.log10(Math.max(1, rms / 0.004))).toFixed(1)),
            });

            const now = Date.now();
            // Start tracking speech almost immediately (80ms buffer for tap noise)
            if (now - startedAt > 80) {
              if (rms > 0.012) {
                consecutiveSpeechFrames += 1;
                if (!speechStartedAt && consecutiveSpeechFrames >= 2) {
                  speechStartedAt = now;
                }
                lastLoudAt = now;
              } else {
                consecutiveSpeechFrames = 0;
              }
            }

            // Finalul ideii: o pauză scurtă nu te taie. Așteptăm END_OF_TURN_SILENCE_MS de liniște
            // (înainte 800 ms); dacă fraza se termină în „și…”, „pentru că…”, ascultăm mai departe.
            if (
              autoStopOnSilence &&
              speechStartedAt &&
              now - startedAt > 600 &&
              now - lastLoudAt >
                (endsWithContinuation(interimTextRef.current)
                  ? END_OF_TURN_SILENCE_MS * 2
                  : END_OF_TURN_SILENCE_MS)
            ) {
              stopRecordingInternal();
              return;
            }

            vadRafRef.current = requestAnimationFrame(monitorLevel);
          };

          vadRafRef.current = requestAnimationFrame(monitorLevel);
        } catch {
          // Ignore analyser errors, MediaRecorder still records normally
        }
      }

      const startSec = Date.now();
      recTimerRef.current = window.setInterval(() => {
        setRecordingSeconds(Math.floor((Date.now() - startSec) / 1000));
      }, 300);

      // Start MediaRecorder without chunk fragmentation so fallback WebM always has a valid container
      mediaRecorder.start();
      startingMicRef.current = false;
      setListening(true);

      // Text provizoriu pe ecran cât vorbești (doar dacă serverul are Groq configurat).
      const session = ++recSessionRef.current;
      interimTextRef.current = "";
      if (!interimDisabledRef.current) {
        interimTimerRef.current = window.setInterval(async () => {
          if (interimBusyRef.current || recSessionRef.current !== session) return;
          if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== "recording") return;
          const snap = encodePcmWavBlob(pcmChunksRef.current.slice(), captureSampleRate, 16000);
          if (snap.durationSec < 1 || snap.maxPeak <= 0.0025) return;
          interimBusyRef.current = true;
          try {
            const b64 = await blobToBase64(snap.blob);
            const r = await fetch("/api/voice/stt", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ audio: b64, mimeType: "audio/wav", interim: true }),
            });
            if (!r.ok) return;
            const d = await r.json();
            if (d?.provider === "none" && d?.attempts?.[0]?.error === "neconfigurat") {
              interimDisabledRef.current = true;
              if (interimTimerRef.current !== null) clearInterval(interimTimerRef.current);
              interimTimerRef.current = null;
              return;
            }
            const t = String(d?.text || "").trim();
            if (t && recSessionRef.current === session) {
              interimTextRef.current = t;
              callbacks.current.onText(mergeContinuation(pendingPrefixRef.current, t));
            }
          } catch {
            // textul provizoriu e opțional
          } finally {
            interimBusyRef.current = false;
          }
        }, 2500);
      }
      callbacks.current.onInfo?.(
        autoStopOnSilence
          ? "Te ascult... Se trimite automat când faci pauză (sau apasă Stop)."
          : "Te ascult... Apasă din nou când ai terminat."
      );
    } catch (err: any) {
      startingMicRef.current = false;
      console.error("Eroare microfon:", err);
      clearVadAndTimers();
      voiceCtrlRef.current?.send({ type: "CANCEL_LISTENING" });
      const errStr = String(err?.message || err?.name || "").toLowerCase();
      const isPermDenied =
        err?.name === "NotAllowedError" ||
        err?.name === "PermissionDeniedError" ||
        errStr.includes("permission") ||
        errStr.includes("denied") ||
        errStr.includes("notallowed") ||
        errStr.includes("permisiun");

      if (isPermDenied) {
        callbacks.current.onInfo?.(
          "Permisiunea microfonului este necesară pentru comenzi vocale. Permite accesul la microfon în browser pentru a vorbi direct."
        );
      } else {
        callbacks.current.onError("Nu s-a putut accesa microfonul.");
      }
      setListening(false);
    }
  };

  const pauseWakeWord = () => {
    engineRef.current?.disarmWakeWord();
  };

  const resumeWakeWord = () => {
    if (!wakeWordEnabledRef.current || externalMicBusyRef.current || listeningRef.current) return;
    if (!engineRef.current) {
      engineRef.current = new EnergyVadEngine({
        onMetrics: (m) => setVadMetricsThrottled(m),
        onUtterance: (utterance) => {
          void handleHandsFreeUtterance(utterance);
        },
      });
    }
    armWakeSafely();
  };

  const toggleContinuousConversation = (force?: boolean) => {
    const next = force !== undefined ? force : !continuousConversation;
    setContinuousConversation(next);
    try {
      localStorage.setItem("ap_continuous_conv", String(next));
    } catch {}
  };

  const toggleWakeWord = (force?: boolean) => {
    const next = force !== undefined ? force : !wakeWordEnabled;
    setWakeWordEnabled(next);
    if (!engineRef.current) {
      engineRef.current = new EnergyVadEngine({
        onMetrics: (m) => setVadMetricsThrottled(m),
        onUtterance: (utterance) => {
          void handleHandsFreeUtterance(utterance);
        },
      });
    }
    if (next && !externalMicBusyRef.current) {
      engineRef.current.playAcousticCue("wake");
      armWakeSafely();
      callbacks.current.onInfo?.(
        "Ascultare automată activată. Poți vorbi direct."
      );
    } else {
      engineRef.current.disarmWakeWord();
      if (!next) callbacks.current.onInfo?.("Ascultare automată dezactivată.");
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem("ap_wake_word_enabled", String(wakeWordEnabled));
    } catch {}

    if (!wakeWordEnabled || externalMicBusy) {
      engineRef.current?.disarmWakeWord();
      return;
    }

    const arm = () => {
      if (externalMicBusyRef.current) return;
      if (!engineRef.current) {
        engineRef.current = new EnergyVadEngine({
          onMetrics: (m) => setVadMetricsThrottled(m),
          onUtterance: (utterance) => {
            void handleHandsFreeUtterance(utterance);
          },
        });
      }
      armWakeSafely();
    };

    try {
      arm();
    } catch {}

    const onUserInteraction = () => {
      unlockAudio(false);
      arm();
    };
    window.addEventListener("pointerdown", onUserInteraction, { once: true });
    window.addEventListener("keydown", onUserInteraction, { once: true });

    return () => {
      window.removeEventListener("pointerdown", onUserInteraction);
      window.removeEventListener("keydown", onUserInteraction);
    };
  }, [wakeWordEnabled, externalMicBusy]);

  useEffect(() => {
    return () => {
      engineRef.current?.stop();
    };
  }, []);

  // La închiderea componentei: eliberăm microfonul de întrerupere și anulăm cererile în curs.
  useEffect(
    () => () => {
      stopBargeMonitor();
      try {
        inflightAbortRef.current?.abort();
      } catch {}
    },
    []
  );

  /** STOP global: oprește vocea, anulează răspunsul în curs și aruncă înregistrarea neterminată. */
  const stopAll = (silent = false) => {
    if (listeningRef.current) {
      discardRecordingRef.current = true;
      stopRecordingInternal();
    }
    stopSpeaking(true);
    voiceTurnActiveRef.current = false;
    setProcessing(false);
    if (!silent) callbacks.current.onInfo?.("Oprit.");
  };

  /**
   * Un rând rostit, venit din altă parte (ascultarea în fundal de pe Android/desktop):
   * trece prin același drum ca vorbirea obișnuită (stop, confirmare, /api/chat, voce).
   */
  const runTextTurn = (text: string) => handleHandsFreeUtterance(text);

  return {
    stopAll,
    runTextTurn,
    listening,
    processing,
    speaking,
    voiceState,
    micLevel,
    recordingSeconds,
    wakeWordEnabled,
    toggleWakeWord,
    continuousConversation,
    toggleContinuousConversation,
    pauseWakeWord,
    resumeWakeWord,
    vadMetrics,
    unlockAudio,
    toggleListening,
    speakText,
    toggleSpeaking,
    stopSpeaking,
  };
}

/** „Mă poți întrerupe vorbind” (Setări → Voce). Implicit pornit; se oprește dacă agentul se întrerupe singur din ecoul difuzorului. */
export function bargeInEnabled(): boolean {
  try {
    return localStorage.getItem("ap_barge_in_v1") !== "0";
  } catch {
    return true;
  }
}

export function setBargeInEnabled(on: boolean): void {
  try {
    localStorage.setItem("ap_barge_in_v1", on ? "1" : "0");
  } catch {}
}
