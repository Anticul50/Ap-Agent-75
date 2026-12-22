/**
 * AP AGENT — AP SILERO VAD SPECIFICATION & BRIDGE (APS-VAD-004)
 *
 * Implements the TypeScript specification and bridge wrapper for the APSileroVAD (module 004),
 * managing local neural Voice Activity Detection (Silero VAD) to eliminate silence
 * and reduce upstream STT costs by up to 70% at 0 EUR.
 */

export const SILERO_VAD_SPEC = {
  moduleId: "004",
  name: "AP Silero VAD",
  packageName: "com.accesspower.aura.voice",
  className: "APSileroVAD",
  modelPath: "silero_vad.onnx",
  engine: "Sherpa-ONNX",
  sampleRate: 16000,
  windowSize: 512,
  threshold: 0.5,
  minSpeechDuration: 0.25,
  minSilenceDuration: 0.65,
  license: "MIT",
  local: true,
  offline: true,
  costEur: 0.0,
};

export function getSileroVadSummary(): string {
  return `Modulul 004 (${SILERO_VAD_SPEC.name}) realizează detecția neuronală locală a activității vocale (Silero VAD), reducând volumul audio transmis cu până la 70% la cost 0 EUR.`;
}
