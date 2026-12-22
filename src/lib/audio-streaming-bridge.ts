/**
 * AP AGENT — CONTINUOUS AUDIO STREAMING ENGINE SPECIFICATION & BRIDGE (APS-STREAM-006)
 *
 * Implements the TypeScript specification and bridge wrapper for the APContinuousAudioStreamingEngine (module 006).
 * Handles native Android AudioRecord capture (16kHz mono), hardware AEC, neural denoising (GTCRN),
 * and Silero VAD segmentation for upstream processing at 0 EUR.
 */

export const CONTINUOUS_AUDIO_STREAMING_SPEC = {
  moduleId: "006",
  name: "AP Continuous Audio Streaming",
  packageName: "com.accesspower.aura.voice",
  className: "APContinuousAudioStreamingEngine",
  sampleRate: 16000,
  frameSize: 512,
  bufferFrames: 32,
  features: [
    "AcousticEchoCanceler (AEC)",
    "Hardware NoiseSuppressor",
    "Neural GTCRN Denoiser (005)",
    "Silero VAD Segmentation (004)",
  ],
  requiredPermissions: [
    "android.permission.RECORD_AUDIO",
    "android.permission.FOREGROUND_SERVICE",
    "android.permission.FOREGROUND_SERVICE_MICROPHONE",
    "android.permission.MODIFY_AUDIO_SETTINGS",
  ],
  license: "Apache-2.0",
  local: true,
  offline: true,
  costEur: 0.0,
};

export function getAudioStreamingSummary(): string {
  return `Modulul 006 (${CONTINUOUS_AUDIO_STREAMING_SPEC.name}) realizează capturarea continuă la 16 kHz cu anulare ecou acustic (AEC), denoiser neuronal GTCRN și segmentare Silero VAD la cost 0 EUR.`;
}
