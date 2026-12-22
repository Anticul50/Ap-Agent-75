/**
 * AP AGENT — AP SPEECH DENOISER SPECIFICATION & BRIDGE (APS-DENOISE-005)
 *
 * Implements the TypeScript specification and bridge wrapper for the APSpeechDenoiser (module 005),
 * providing local neural ambient noise reduction via Sherpa-ONNX (GTCRN / DPDFNet)
 * upstream of Silero VAD and Whisper transcription at 0 EUR.
 */

export const SPEECH_DENOISER_SPEC = {
  moduleId: "005",
  name: "AP Speech Denoiser",
  packageName: "com.accesspower.aura.voice",
  className: "APSpeechDenoiser",
  models: ["GTCRN", "DPDFNet"],
  defaultModel: "GTCRN",
  engine: "Sherpa-ONNX",
  sampleRate: 16000,
  license: "Apache-2.0",
  pipelinePosition: "Pre-VAD Noise Suppression",
  local: true,
  offline: true,
  costEur: 0.0,
};

export function getSpeechDenoiserSummary(): string {
  return `Modulul 005 (${SPEECH_DENOISER_SPEC.name}) realizează reducerea neuronală locală a zgomotului ambiental (modele GTCRN / DPDFNet) înainte de filtrarea prin Silero VAD și transcriere, la cost 0 EUR.`;
}
