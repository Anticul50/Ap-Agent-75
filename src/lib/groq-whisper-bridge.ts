/**
 * AP AGENT — AP GROQ WHISPER PROVIDER SPECIFICATION & BRIDGE (APS-GROQ-WHISPER-012)
 *
 * Implements the TypeScript specification and bridge wrapper for APGroqWhisperProvider (module 012).
 * Connects directly to APSpeechRecognition (module 007) as the APCloudSpeechProvider implementation,
 * providing cloud speech-to-text transcription via Whisper Large V3 Turbo with AP Cost Guard authorization.
 */

import { TranscriptResult } from "./speech-recognition-bridge";

export interface GroqWhisperConfig {
  gatewayUrl: string;
  modelId: string;
  language: string;
  timeoutSeconds: number;
  sampleRate: number;
}

export const GROQ_WHISPER_SPEC = {
  moduleId: "012",
  name: "AP Groq Whisper Provider",
  packageName: "com.accesspower.aura.voice",
  className: "APGroqWhisperProvider",
  modelId: "whisper-large-v3-turbo",
  gatewayEndpoint: "/api/voice/stt",
  upstreamBaseUrl: "https://api.groq.com/openai/v1/audio/transcriptions",
  sampleRate: 16000,
  language: "ro",
  costGuardAuthorizationRequired: true,
  estimatedCostUsdPerHour: 0.04,
  license: "Apache-2.0",
};

export function getGroqWhisperSummary(): string {
  return `Modulul 012 (${GROQ_WHISPER_SPEC.name}) asigură transcrierea vocală cloud de înaltă precizie prin Groq Whisper Large V3 Turbo (0.04 $/oră audio) integrat direct cu motorul de recunoaștere 007 și autorizat prin AP Cost Guard.`;
}
