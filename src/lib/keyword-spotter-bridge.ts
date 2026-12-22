/**
 * AP AGENT — AP KEYWORD SPOTTER SPECIFICATION & BRIDGE (APS-KWS-008)
 *
 * Implements the TypeScript specification and bridge wrapper for APKeywordSpotter and APWakeWordController (module 008).
 * Provides local neural wake word detection ("Hei AP", "Hei AURA", "Salut AURA")
 * using Sherpa-ONNX Zipformer2 transducer without cloud transmission at 0 EUR.
 */

export interface WakeWordEvent {
  keyword: string;
  tokens: string[];
  timestamps: number[];
  detectedAtMs: number;
  processingTimeMs: number;
  language: string;
  provider: "Sherpa-ONNX";
  local: true;
  costEur: 0.0;
}

export const KEYWORD_SPOTTER_SPEC = {
  moduleId: "008",
  name: "AP Keyword Spotter",
  packageName: "com.accesspower.aura.voice",
  className: "APKeywordSpotter",
  controllerClass: "APWakeWordController",
  modelType: "zipformer2",
  defaultWakeWords: ["Hei AP", "Hei AURA", "Salut AURA"],
  sampleRate: 16000,
  cooldownMs: 2000,
  license: "Apache-2.0",
  engine: "Sherpa-ONNX",
  local: true,
  offline: true,
  costEur: 0.0,
};

export function getKeywordSpotterSummary(): string {
  return `Modulul 008 (${KEYWORD_SPOTTER_SPEC.name}) permite activarea vocală hands-free („Hei AP”, „Hei AURA”, „Salut AURA”) prin inferență neuronală locală Sherpa-ONNX Zipformer2, fără consum de date cloud, la cost 0 EUR.`;
}
