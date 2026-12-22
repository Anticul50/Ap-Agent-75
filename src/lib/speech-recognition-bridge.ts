/**
 * AP AGENT — AP SPEECH RECOGNITION SPECIFICATION & BRIDGE (APS-ASR-007)
 *
 * Implements the TypeScript specification and bridge wrapper for APSpeechRecognition (module 007).
 * Provides hybrid Romanian ASR routing:
 * - Local: Sherpa-ONNX Whisper (whisper-base / small INT8 quantized) at 0 EUR
 * - Cloud: Groq Whisper Large V3 Turbo with AP Cost Guard authorization
 * - Romanian text normalization (Unicode NFC, diacritics ş/ţ -> ș/ț)
 */

export type RecognitionProvider = "SHERPA_LOCAL" | "GROQ_CLOUD";
export type RecognitionMode = "LOCAL_ONLY" | "LOCAL_FIRST" | "CLOUD_FIRST";

export interface TranscriptResult {
  text: string;
  language: string;
  provider: RecognitionProvider;
  modelId: string;
  durationSeconds: DoubleRange | number;
  processingTimeMs: number;
  tokens?: string[];
  timestamps?: number[];
  local: boolean;
  estimatedCostEUR?: number | null;
}

export const SPEECH_RECOGNITION_SPEC = {
  moduleId: "007",
  name: "AP Speech Recognition",
  packageName: "com.accesspower.aura.voice",
  className: "APSpeechRecognition",
  supportedModes: ["LOCAL_ONLY", "LOCAL_FIRST", "CLOUD_FIRST"] as RecognitionMode[],
  defaultMode: "LOCAL_FIRST" as RecognitionMode,
  localModel: {
    id: "whisper-base-int8",
    engine: "Sherpa-ONNX",
    encoder: "encoder.int8.onnx",
    decoder: "decoder.int8.onnx",
    tokens: "tokens.txt",
    costEur: 0.0,
  },
  cloudModel: {
    id: "whisper-large-v3-turbo",
    provider: "Groq",
    authorizationRequired: true,
  },
  sampleRate: 16000,
  language: "ro",
};

export function getSpeechRecognitionSummary(): string {
  return `Modulul 007 (${SPEECH_RECOGNITION_SPEC.name}) oferă transcriere hibridă pentru limba română: local prin Sherpa-ONNX Whisper Base (cost 0 EUR) cu opțiune de delegare autorizată către Groq Whisper Large V3 Turbo.`;
}
