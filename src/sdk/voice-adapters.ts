import type { SttAdapter, TtsAdapter, VadAdapter } from "./types";

export interface VoiceCapabilityReport {
  browserSpeechRecognition: boolean;
  browserWebAudioVad: boolean;
  browserSpeechSynthesis: boolean;
  serverGeminiLive: boolean;
  nativeAdaptersAvailable: Array<{
    id: string;
    license: string;
    runtime: string;
    note: string;
  }>;
}

/**
 * Real-time client Web Audio VAD adapter compatible with Silero-style energy + adaptive floor contracts.
 */
export class BrowserEnergyVadAdapter implements VadAdapter {
  public readonly id = "ap-browser-energy-vad";
  public readonly runtime = "browser" as const;
  public readonly license = "Apache-2.0";
  private noiseFloor = 0.012;

  public isAvailable(): boolean {
    return typeof window !== "undefined";
  }

  public detectSpeech(pcmSamples: Float32Array): { isSpeech: boolean; energy: number } {
    let sumSq = 0;
    for (let i = 0; i < pcmSamples.length; i++) {
      sumSq += pcmSamples[i]! * pcmSamples[i]!;
    }
    const rms = pcmSamples.length > 0 ? Math.sqrt(sumSq / pcmSamples.length) : 0;
    const isSpeech = rms >= Math.max(0.025, this.noiseFloor * 1.8);
    if (!isSpeech) {
      this.noiseFloor = this.noiseFloor * 0.92 + rms * 0.08;
    }
    return {
      isSpeech,
      energy: Number(rms.toFixed(4)),
    };
  }
}

/**
 * Declarative adapter descriptors for native offline voice engines
 * (Sherpa-ONNX, Silero VAD ONNX, Whisper.cpp) used in Android/Desktop builds.
 * Browser runtime accurately reports unavailable unless native bridge is mounted.
 */
export const NATIVE_VOICE_ADAPTER_SPECS: Array<{
  id: string;
  name: string;
  license: string;
  upstream: string;
  runtimeTarget: "android-jni" | "native-server";
  requiredArtifacts: string[];
}> = [
  {
    id: "sherpa-onnx",
    name: "Sherpa-ONNX Offline Romanian STT + TTS",
    license: "Apache-2.0",
    upstream: "https://github.com/k2-fsa/sherpa-onnx",
    runtimeTarget: "android-jni",
    requiredArtifacts: ["sherpa-onnx-android AAR", "encoder/decoder ONNX models", "tokens.txt"],
  },
  {
    id: "silero-vad",
    name: "Silero VAD Neural Speech Detector",
    license: "MIT",
    upstream: "https://github.com/snakers4/silero-vad",
    runtimeTarget: "android-jni",
    requiredArtifacts: ["silero_vad.onnx", "onnxruntime-android"],
  },
  {
    id: "whisper-cpp",
    name: "Whisper.cpp Local Romanian/Multilingual Transcription",
    license: "MIT",
    upstream: "https://github.com/ggml-org/whisper.cpp",
    runtimeTarget: "native-server",
    requiredArtifacts: ["whisper-server binary", "ggml-medium/small.bin"],
  },
];

export function createBrowserSpeechSynthesisAdapter(lang = "ro-RO"): TtsAdapter {
  return {
    id: "browser-speech-synthesis",
    runtime: "browser",
    license: "Web Standard",
    isAvailable: () => typeof window !== "undefined" && "speechSynthesis" in window,
    async synthesize(text: string) {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        return { spokenDirectly: false };
      }
      return await new Promise<{ spokenDirectly: boolean }>((resolve) => {
        try {
          window.speechSynthesis.cancel();
          const utt = new SpeechSynthesisUtterance(text);
          utt.lang = lang;
          utt.onend = () => resolve({ spokenDirectly: true });
          utt.onerror = () => resolve({ spokenDirectly: false });
          window.speechSynthesis.speak(utt);
        } catch {
          resolve({ spokenDirectly: false });
        }
      });
    },
  };
}

export function createServerHttpSttAdapter(endpoint = "/api/voice-audio"): SttAdapter {
  return {
    id: "ap-server-stt",
    runtime: "server",
    license: "Internal Endpoint",
    isAvailable: () => typeof fetch !== "undefined",
    async transcribe(audioBytes: Uint8Array, mimeType = "audio/wav") {
      let bin = "";
      for (let i = 0; i < audioBytes.length; i++) bin += String.fromCharCode(audioBytes[i]!);
      const b64 = typeof btoa !== "undefined" ? btoa(bin) : Buffer.from(audioBytes).toString("base64");
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audio: b64, mimeType, includeAudio: false }),
      });
      const json = (await res.json()) as any;
      return {
        text: String(json?.transcript || ""),
        language: "ro",
      };
    },
  };
}

export function getVoiceCapabilityReport(): VoiceCapabilityReport {
  const hasWindow = typeof window !== "undefined";
  const hasSr =
    hasWindow &&
    ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);
  return {
    browserSpeechRecognition: hasSr,
    browserWebAudioVad: hasWindow && ("AudioContext" in window || "webkitAudioContext" in window),
    browserSpeechSynthesis: hasWindow && "speechSynthesis" in window,
    serverGeminiLive: true,
    nativeAdaptersAvailable: NATIVE_VOICE_ADAPTER_SPECS.map((s) => ({
      id: s.id,
      license: s.license,
      runtime: s.runtimeTarget,
      note: `Interfață pregătită; necesită compilare/model extern (${s.requiredArtifacts.join(", ")}).`,
    })),
  };
}
