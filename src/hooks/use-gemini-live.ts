import { wsUrl as liveWsBase } from "../lib/server-base";
import { accessKeyQuery } from "../lib/access-key";
import { getAmendments } from "../sdk/constitution-prefs";
import { modulesSnapshot } from "../lib/ap-modules";
import { getDisabledSkills, getEnabledSkills } from "../sdk/skills-prefs";
import { preferencesForTurn } from "../sdk/preferences-profile";
import { googleSnapshot } from "../lib/google-workspace";
import { whatsappSnapshot } from "../lib/whatsapp";
import { tendersSnapshot } from "../lib/tenders";
import { financeSnapshot } from "../lib/finance";
import { teamSnapshot } from "../sdk/agent-team";
import { phoneNotificationsSnapshot } from "../lib/phone-notifications";
import { strategiesSnapshot } from "../lib/strategies";
import { grantsLines, grantsSummary } from "../lib/device-grants";
import { useRef, useState, useEffect, useCallback } from "react";
import { getActiveStylePayload } from "../sdk/response-style-prefs";
import { createDuplexGateState, evaluateDuplexFrame } from "../sdk/duplex-audio-gate";
import { pushSensorySignal } from "../sdk/memory-intelligence";
import type { AgentAction } from "../lib/agent-types";

export interface LiveContextPayload {
  memory?: any[];
  memoryEdges?: any[];
  tasks?: any[];
  reminders?: any[];
  routines?: any[];
}

export function useGeminiLive({
  onText,
  onInputTranscript,
  onOutputTranscript,
  onActions,
  onSources,
  onError,
  onInfo,
  onFallbackNeeded,
  voiceName = "Charon",
  assistantName = "AP Agent",
  contextPayload,
  liveMode: initialLiveMode = "live",
  targetLanguage: initialTargetLanguage = "en",
}: {
  onText?: (text: string) => void;
  onInputTranscript?: (text: string) => void;
  onOutputTranscript?: (text: string) => void;
  onActions?: (actions: AgentAction[]) => void;
  onSources?: (sources: Array<{ title: string; url: string }>) => void;
  onError?: (msg: string) => void;
  onInfo?: (msg: string) => void;
  onFallbackNeeded?: () => void;
  voiceName?: string;
  assistantName?: string;
  contextPayload?: LiveContextPayload;
  liveMode?: "live" | "translate";
  targetLanguage?: string;
}) {
  const [liveActive, setLiveActive] = useState(false);
  const [liveConnecting, setLiveConnecting] = useState(false);
  const [activeMode, setActiveMode] = useState<"live" | "translate">(initialLiveMode);
  const [targetLang, setTargetLang] = useState(initialTargetLanguage);
  const [liveSpeaking, setLiveSpeaking] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [liveReply, setLiveReply] = useState("");
  const [micLevel, setMicLevel] = useState(0);
  const [diagnosticLogs, setDiagnosticLogs] = useState<string[]>([]);

  const logDiagnostic = useCallback((step: string, status: string) => {
    const time = new Date().toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3 } as any);
    const line = `[${time}] [${step}] ${status}`;
    setDiagnosticLogs((prev) => [...prev, line]);
  }, []);

  const wsRef = useRef<WebSocket | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextPlayTimeRef = useRef(0);
  const rafIdRef = useRef<number | null>(null);
  const intentionalCloseRef = useRef(false);
  const connectedOnceRef = useRef(false);
  const connectingRef = useRef(false);
  const backendReadyRef = useRef(false);
  const reconnectAttemptsRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const turnCompleteRef = useRef(false);
  const liveActiveRef = useRef(false);
  liveActiveRef.current = liveActive;
  const audioSentLoggedRef = useRef(false);
  const duplexGateRef = useRef(createDuplexGateState());

  const callbacksRef = useRef({
    onText,
    onInputTranscript,
    onOutputTranscript,
    onActions,
    onSources,
    onError,
    onInfo,
    onFallbackNeeded,
  });
  callbacksRef.current = {
    onText,
    onInputTranscript,
    onOutputTranscript,
    onActions,
    onSources,
    onError,
    onInfo,
    onFallbackNeeded,
  };

  const contextRef = useRef(contextPayload);
  contextRef.current = contextPayload;

  const stopAllPlayback = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {}
    }
    activeSourcesRef.current.clear();
    nextPlayTimeRef.current = 0;
    setLiveSpeaking(false);
  }, []);

  const stopLiveSession = useCallback(
    (quiet = false) => {
      intentionalCloseRef.current = true;
      connectingRef.current = false;
      backendReadyRef.current = false;
      setLiveConnecting(false);

      if (reconnectTimerRef.current !== null) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }

      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }

      stopAllPlayback();

      if (wsRef.current) {
        try {
          wsRef.current.onopen = null;
          wsRef.current.onmessage = null;
          wsRef.current.onclose = null;
          wsRef.current.onerror = null;
          wsRef.current.close();
        } catch {}
        wsRef.current = null;
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
      try {
        if (processorRef.current) processorRef.current.onaudioprocess = null;
        processorRef.current?.disconnect();
      } catch {}
      try {
        sourceNodeRef.current?.disconnect();
      } catch {}
      try {
        analyserRef.current?.disconnect();
      } catch {}
      try {
        silentGainRef.current?.disconnect();
      } catch {}
      processorRef.current = null;
      sourceNodeRef.current = null;
      analyserRef.current = null;
      silentGainRef.current = null;

      if (inputAudioCtxRef.current && inputAudioCtxRef.current.state !== "closed") {
        void inputAudioCtxRef.current.close().catch(() => {});
        inputAudioCtxRef.current = null;
      }
      if (outputAudioCtxRef.current && outputAudioCtxRef.current.state !== "closed") {
        void outputAudioCtxRef.current.close().catch(() => {});
        outputAudioCtxRef.current = null;
      }

      const wasActive = liveActiveRef.current;
      setLiveActive(false);
      setLiveSpeaking(false);
      setMicLevel(0);
      if (!quiet && wasActive) {
        callbacksRef.current.onInfo?.("Sesiunea Live a fost închisă.");
      }
    },
    [stopAllPlayback]
  );

  // Sync updated memory / memoryEdges / tasks / reminders / routines to running Live backend
  useEffect(() => {
    if (
      !liveActive ||
      activeMode === "translate" ||
      !wsRef.current ||
      wsRef.current.readyState !== WebSocket.OPEN
    ) {
      return;
    }
    if (!contextPayload) return;
    try {
      wsRef.current.send(
        JSON.stringify({
          type: "context",
          memory: contextPayload.memory || [],
          memoryEdges: contextPayload.memoryEdges || [],
          tasks: contextPayload.tasks || [],
          reminders: contextPayload.reminders || [],
          routines: contextPayload.routines || [],
          disabledSkills: getDisabledSkills(),
          enabledSkills: getEnabledSkills(),
          preferences: [...grantsLines(), ...preferencesForTurn()].filter(Boolean),
          recentConversation: (contextRef.current as any)?.getRecentConversation?.() || [],
          modulesContext: modulesSnapshot(),
          googleContext: [googleSnapshot(), whatsappSnapshot(), tendersSnapshot(), financeSnapshot(), teamSnapshot(), phoneNotificationsSnapshot(), strategiesSnapshot()].filter(Boolean).join("\n\n"),
          constitutionAmendments: getAmendments(),
        })
      );
    } catch {}
  }, [liveActive, activeMode, contextPayload]);

  const startLiveSession = useCallback(
    async (overrideMode?: "live" | "translate", overrideLang?: string) => {
      if (liveActiveRef.current || connectingRef.current) return;

      connectingRef.current = true;
      intentionalCloseRef.current = false;
      connectedOnceRef.current = false;
      backendReadyRef.current = false;
      audioSentLoggedRef.current = false;
      setLiveConnecting(true);

      const chosenMode = overrideMode || activeMode;
      const chosenLang = overrideLang || targetLang;
      if (overrideMode) setActiveMode(overrideMode);
      if (overrideLang) setTargetLang(overrideLang);

      // CRITICAL: Create & unlock BOTH AudioContexts SYNCHRONOUSLY inside the user click gesture
      // BEFORE any `await` (like getUserMedia), otherwise Chrome/Safari/iframe autoplay policies
      // suspend playback AudioContext and mute all incoming AI voice audio!
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) {
        connectingRef.current = false;
        setLiveConnecting(false);
        callbacksRef.current.onError?.("Browserul tău nu suportă redare audio Web Audio.");
        logDiagnostic("AudioContext", "Eroare: Browserul nu suportă Web Audio API");
        return;
      }

      let inCtx: AudioContext =
        inputAudioCtxRef.current && inputAudioCtxRef.current.state !== "closed"
          ? inputAudioCtxRef.current
          : (null as any);
      let outCtx: AudioContext =
        outputAudioCtxRef.current && outputAudioCtxRef.current.state !== "closed"
          ? outputAudioCtxRef.current
          : (null as any);

      if (!inCtx) {
        try {
          inCtx = new Ctx({ sampleRate: 16000 });
        } catch {
          inCtx = new Ctx();
        }
        inputAudioCtxRef.current = inCtx;
      }
      if (!outCtx) {
        try {
          outCtx = new Ctx({ sampleRate: 24000 });
        } catch {
          outCtx = new Ctx();
        }
        outputAudioCtxRef.current = outCtx;
      }

      logDiagnostic("AudioContext", `Stare: inCtx=${inCtx.state}, outCtx=${outCtx.state} - OK`);

      // Unlock output AudioContext synchronously in user gesture with a 1-sample silent buffer
      try {
        if (inCtx.state === "suspended") void inCtx.resume().catch(() => {});
        if (outCtx.state === "suspended") void outCtx.resume().catch(() => {});
        const silentBuf = outCtx.createBuffer(1, 1, 24000);
        const silentSrc = outCtx.createBufferSource();
        silentSrc.buffer = silentBuf;
        silentSrc.connect(outCtx.destination);
        silentSrc.start(0);
      } catch {}

      if (reconnectAttemptsRef.current === 0) {
        callbacksRef.current.onInfo?.(
          chosenMode === "translate"
            ? `Se conectează Traducere Live (${chosenLang.toUpperCase()})...`
            : `Se conectează la ${assistantName} Live...`
        );
      }

      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        stopLiveSession(true);
        callbacksRef.current.onError?.(
          "Microfonul nu este disponibil în acest browser sau context. Deschide aplicația într-o filă nouă HTTPS."
        );
        logDiagnostic("Permisiune microfon", "Eroare: getUserMedia indisponibil în acest mediu");
        return;
      }

      try {
        let stream: MediaStream;
        const existingStream = mediaStreamRef.current;
        const hasLiveTrack =
          existingStream &&
          existingStream.active &&
          existingStream.getAudioTracks().some((t) => t.readyState === "live");

        if (hasLiveTrack) {
          stream = existingStream;
          logDiagnostic("Permisiune microfon", "OK (stream refolosit fără întrerupere)");
        } else {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
          logDiagnostic("Permisiune microfon", "OK (stream nou obținut)");
        }

        // If user cancelled while permission dialog was open
        if (intentionalCloseRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        mediaStreamRef.current = stream;

        if (inCtx.state === "suspended") await inCtx.resume().catch(() => {});
        if (outCtx.state === "suspended") await outCtx.resume().catch(() => {});

        // Stilul de răspuns ales în Setări → Stil (presetările merg doar cu id-ul).
        const style = getActiveStylePayload() as { id?: string; name?: string; instructions?: string };
        const styleQs =
          (style.id ? `&style=${encodeURIComponent(String(style.id))}` : "") +
          (style.instructions
            ? `&styleName=${encodeURIComponent(String(style.name || ""))}&styleText=${encodeURIComponent(String(style.instructions))}`
            : "");
        const wsUrl = `${liveWsBase("/ws/live")}?voice=${encodeURIComponent(voiceName)}&assistant=${encodeURIComponent(assistantName)}&mode=${encodeURIComponent(chosenMode)}&target=${encodeURIComponent(chosenLang)}${styleQs}${accessKeyQuery()}`;
        logDiagnostic("WebSocket /ws/live", "Conexiune inițiată la " + wsUrl.replace(/&k=[^&]*/, "&k=***"));

        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          logDiagnostic("WebSocket /ws/live", "Conectat (onopen) - OK");
          connectedOnceRef.current = true;
          connectingRef.current = false;
          // backendReadyRef devine true la recepția { ready: true } din backend (VCA-01 fix)
          if (reconnectAttemptsRef.current === 0) {
            setLiveTranscript("");
            setLiveReply("");
          }

          if (chosenMode !== "translate" && contextRef.current) {
            try {
              ws.send(
                JSON.stringify({
                  type: "context",
                  memory: contextRef.current.memory || [],
                  memoryEdges: contextRef.current.memoryEdges || [],
                  tasks: contextRef.current.tasks || [],
                  reminders: contextRef.current.reminders || [],
                  routines: contextRef.current.routines || [],
                  disabledSkills: getDisabledSkills(),
                  enabledSkills: getEnabledSkills(),
                  preferences: [...grantsLines(), ...preferencesForTurn()].filter(Boolean),
                  recentConversation: (contextRef.current as any)?.getRecentConversation?.() || [],
                  modulesContext: modulesSnapshot(),
                  googleContext: [googleSnapshot(), whatsappSnapshot(), tendersSnapshot(), financeSnapshot(), teamSnapshot(), phoneNotificationsSnapshot(), strategiesSnapshot()].filter(Boolean).join("\n\n"),
                  constitutionAmendments: getAmendments(),
                })
              );
            } catch {}
          }
        };

        ws.onmessage = async (event) => {
          try {
            const data = JSON.parse(event.data);

            if (data.ready) {
              backendReadyRef.current = true;
              reconnectAttemptsRef.current = 0;
              setLiveConnecting(false);
              setLiveActive(true);
              logDiagnostic("Model Gemini Live", "Pregătit (ready) - OK");
              if (chosenMode === "translate") {
                callbacksRef.current.onInfo?.(
                  `Traducere Vocală Live activă (${chosenLang.toUpperCase()}). Vorbește natural!`
                );
              } else {
                callbacksRef.current.onInfo?.(
                  `${assistantName} te ascultă Live. Vorbește natural!`
                );
              }
              return;
            }

            if (data.error) {
              const errStr = String(data.error || "");
              logDiagnostic("Model Gemini Live", `Eroare server: ${errStr}`);
              const shouldFallback = !backendReadyRef.current && chosenMode !== "translate";
              callbacksRef.current.onError?.(errStr);
              stopLiveSession(true);
              if (shouldFallback) {
                callbacksRef.current.onFallbackNeeded?.();
              }
              return;
            }

            if (typeof data.inputTranscript === "string" && data.inputTranscript.trim()) {
              const chunk = data.inputTranscript.trim();
              pushSensorySignal({ modality: "voice", label: "Live input", content: chunk, salience: 0.72 });
              if (turnCompleteRef.current) {
                turnCompleteRef.current = false;
                setLiveTranscript(chunk);
                setLiveReply("");
              } else {
                setLiveTranscript((prev) => (prev ? `${prev} ${chunk}`.trim() : chunk));
              }
              callbacksRef.current.onInputTranscript?.(data.inputTranscript);
            }

            if (typeof data.outputTranscript === "string" && data.outputTranscript.trim()) {
              const chunk = data.outputTranscript.trim();
              if (turnCompleteRef.current) {
                turnCompleteRef.current = false;
                setLiveReply(chunk);
              } else {
                setLiveReply((prev) => (prev ? `${prev} ${chunk}`.trim() : chunk));
              }
              callbacksRef.current.onOutputTranscript?.(data.outputTranscript);
            } else if (typeof data.text === "string" && data.text.trim()) {
              const chunk = data.text.trim();
              if (turnCompleteRef.current) {
                turnCompleteRef.current = false;
                setLiveReply(chunk);
              } else {
                setLiveReply((prev) => (prev ? `${prev} ${chunk}`.trim() : chunk));
              }
              callbacksRef.current.onText?.(data.text);
            }

            if (Array.isArray(data.actions) && data.actions.length > 0) {
              callbacksRef.current.onActions?.(data.actions);
            }

            if (Array.isArray(data.sources) && data.sources.length > 0) {
              callbacksRef.current.onSources?.(data.sources);
            }

            // ONLY stop playback when the model explicitly signals user barge-in interruption!
            if (data.interrupted) {
              stopAllPlayback();
            }

            if (data.turnComplete) {
              turnCompleteRef.current = true;
            }

            if (data.audio && outputAudioCtxRef.current) {
              logDiagnostic("Primire audio", "Pachet audio primit (chunk) - OK");
              const playCtx = outputAudioCtxRef.current;
              if (playCtx.state === "suspended") {
                await playCtx.resume().catch(() => {});
              }

              const rawBin = atob(data.audio);
              if (rawBin.length < 2) return;

              const bytes = new Uint8Array(rawBin.length);
              for (let i = 0; i < rawBin.length; i++) {
                bytes[i] = rawBin.charCodeAt(i);
              }
              const sampleCount = Math.floor(bytes.byteLength / 2);
              if (sampleCount === 0) return;

              const int16View = new Int16Array(bytes.buffer, bytes.byteOffset, sampleCount);
              const float32Data = new Float32Array(sampleCount);
              for (let i = 0; i < sampleCount; i++) {
                float32Data[i] = int16View[i]! / 32768.0;
              }

              const audioBuffer = playCtx.createBuffer(1, sampleCount, 24000);
              audioBuffer.copyToChannel(float32Data, 0);

              const source = playCtx.createBufferSource();
              source.buffer = audioBuffer;
              source.connect(playCtx.destination);
              activeSourcesRef.current.add(source);
              setLiveSpeaking(true);

              const currentTime = playCtx.currentTime;
              const startTime = Math.max(currentTime + 0.01, nextPlayTimeRef.current);
              source.start(startTime);
              logDiagnostic("Redare", "Redare audio startBuffer (24kHz) - OK");
              nextPlayTimeRef.current = startTime + audioBuffer.duration;

              source.onended = () => {
                activeSourcesRef.current.delete(source);
                if (
                  activeSourcesRef.current.size === 0 &&
                  playCtx.currentTime >= nextPlayTimeRef.current - 0.08
                ) {
                  setLiveSpeaking(false);
                }
              };
            }
          } catch (e) {
            console.error("Error parsing live WS message:", e);
          }
        };

        const handleUnexpectedDrop = () => {
          if (intentionalCloseRef.current) return;
          const wasReady = backendReadyRef.current || connectedOnceRef.current;
          const canRetry = wasReady && reconnectAttemptsRef.current < 4;

          if (canRetry) {
            reconnectAttemptsRef.current += 1;
            // Închide doar WebSocket-ul rupt, fără distrugerea microfonului sau AudioContext (VCA-03 & VCA-05)
            if (wsRef.current) {
              try {
                wsRef.current.onopen = null;
                wsRef.current.onmessage = null;
                wsRef.current.onclose = null;
                wsRef.current.onerror = null;
                wsRef.current.close();
              } catch {}
              wsRef.current = null;
            }
            try {
              if (processorRef.current) processorRef.current.onaudioprocess = null;
              processorRef.current?.disconnect();
            } catch {}
            try {
              sourceNodeRef.current?.disconnect();
            } catch {}
            try {
              analyserRef.current?.disconnect();
            } catch {}
            try {
              silentGainRef.current?.disconnect();
            } catch {}
            processorRef.current = null;
            sourceNodeRef.current = null;
            analyserRef.current = null;
            silentGainRef.current = null;

            backendReadyRef.current = false;
            connectingRef.current = false;
            setLiveSpeaking(false);
            setMicLevel(0);

            const backoffMs = Math.min(600 * reconnectAttemptsRef.current, 2500);
            logDiagnostic("WebSocket /ws/live", `Reconectare transparentă (${reconnectAttemptsRef.current}/4)...`);
            if (reconnectTimerRef.current !== null) clearTimeout(reconnectTimerRef.current);
            reconnectTimerRef.current = window.setTimeout(() => {
              void startLiveSession(chosenMode, chosenLang);
            }, backoffMs);
            return;
          }

          stopLiveSession(true);
          if (chosenMode !== "translate") {
            callbacksRef.current.onFallbackNeeded?.();
          } else {
            callbacksRef.current.onError?.(
              "Conexiunea de traducere Live s-a întrerupt. Apasă din nou pentru a reconecta."
            );
          }
        };

        ws.onerror = (e) => {
          logDiagnostic("WebSocket /ws/live", "Eroare WebSocket");
          handleUnexpectedDrop();
        };

        ws.onclose = (e) => {
          logDiagnostic("WebSocket /ws/live", `Închis: cod=${e.code}, motiv=${e.reason || "fără motiv"}`);
          handleUnexpectedDrop();
        };

        const source = inCtx.createMediaStreamSource(stream);
        sourceNodeRef.current = source;

        const analyser = inCtx.createAnalyser();
        analyser.fftSize = 256;
        analyserRef.current = analyser;
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const updateMic = () => {
          if (
            !wsRef.current ||
            wsRef.current.readyState === WebSocket.CLOSING ||
            wsRef.current.readyState === WebSocket.CLOSED
          ) {
            return;
          }
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) sum += dataArray[i]!;
          setMicLevel(Math.min(1, (sum / dataArray.length / 255) * 2.2));
          rafIdRef.current = requestAnimationFrame(updateMic);
        };
        rafIdRef.current = requestAnimationFrame(updateMic);

        const processor = inCtx.createScriptProcessor(2048, 1, 1);
        processorRef.current = processor;
        const actualSampleRate = inCtx.sampleRate || 16000;

        processor.onaudioprocess = (e) => {
          if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
          if (!audioSentLoggedRef.current) {
            audioSentLoggedRef.current = true;
            logDiagnostic("Trimitere audio", "Pornit / Trimitere pachete PCM - OK");
          }
          const inputData = e.inputBuffer.getChannelData(0);

          let pcmSamples: Float32Array;
          if (Math.abs(actualSampleRate - 16000) > 100) {
            const ratio = actualSampleRate / 16000;
            const outLen = Math.max(1, Math.floor(inputData.length / ratio));
            pcmSamples = new Float32Array(outLen);
            for (let i = 0; i < outLen; i++) {
              const pos = i * ratio;
              const idx0 = Math.min(inputData.length - 1, Math.floor(pos));
              const idx1 = Math.min(inputData.length - 1, idx0 + 1);
              const frac = pos - idx0;
              pcmSamples[i] = inputData[idx0]! * (1 - frac) + inputData[idx1]! * frac;
            }
          } else {
            pcmSamples = inputData;
          }

          const gate = evaluateDuplexFrame(pcmSamples, duplexGateRef.current, {
            isOutputPlaying: activeSourcesRef.current.size > 0,
          });
          const int16 = new Int16Array(pcmSamples.length);
          for (let i = 0; i < pcmSamples.length; i++) {
            const s = Math.max(-1, Math.min(1, pcmSamples[i]! * gate.gain));
            int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
          }

          const uint8 = new Uint8Array(int16.buffer);
          let binary = "";
          const chunkSize = 8192;
          for (let i = 0; i < uint8.length; i += chunkSize) {
            const chunk = uint8.subarray(i, i + chunkSize);
            binary += String.fromCharCode.apply(null, chunk as unknown as number[]);
          }
          ws.send(JSON.stringify({ audio: btoa(binary) }));
        };

        source.connect(processor);
        const silentGain = inCtx.createGain();
        silentGain.gain.value = 0;
        silentGainRef.current = silentGain;
        processor.connect(silentGain);
        silentGain.connect(inCtx.destination);
      } catch (err: any) {
        console.error("Failed to start Live Gemini session:", err);
        stopLiveSession(true);
        const errName = String(err?.name || "");
        const errStr = String(err?.message || errName).toLowerCase();
        logDiagnostic("Permisiune microfon", `Eroare: ${errName || errStr}`);

        if (
          errName === "NotAllowedError" ||
          errName === "PermissionDeniedError" ||
          errStr.includes("permission") ||
          errStr.includes("denied") ||
          errStr.includes("notallowed")
        ) {
          callbacksRef.current.onError?.(
            "Accesul la microfon a fost refuzat de browser. Permite microfonul din bara de adresă (sau deschide aplicația într-o filă nouă) și apasă din nou."
          );
        } else if (errName === "NotFoundError" || errStr.includes("device not found")) {
          callbacksRef.current.onError?.(
            "Nu a fost detectat niciun microfon conectat la acest dispozitiv."
          );
        } else if (errName === "NotReadableError" || errStr.includes("could not start audio")) {
          callbacksRef.current.onError?.(
            "Microfonul este ocupat de o altă aplicație sau filă. Închide aplicația care îl folosește și încearcă din nou."
          );
        } else {
          callbacksRef.current.onError?.(
            `Nu s-a putut porni microfonul (${errName || "eroare audio"}).`
          );
        }
      }
    },
    [activeMode, assistantName, logDiagnostic, stopAllPlayback, stopLiveSession, targetLang, voiceName]
  );

  useEffect(() => {
    return () => {
      stopLiveSession(true);
    };
  }, [stopLiveSession]);

  /** Trimite un mesaj text în sesiunea Live (ex. rezultatul unei confirmări), ca modelul să-l spună. */
  const sendLiveText = useCallback((text: string) => {
    try {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && text.trim()) {
        wsRef.current.send(JSON.stringify({ type: "text", text: text.slice(0, 8000) }));
        return true;
      }
    } catch {}
    return false;
  }, []);

  return {
    sendLiveText,
    liveActive,
    liveConnecting,
    activeMode,
    targetLang,
    setTargetLang,
    liveSpeaking,
    liveTranscript,
    liveReply,
    micLevel,
    diagnosticLogs,
    startLiveSession,
    stopLiveSession,
  };
}
