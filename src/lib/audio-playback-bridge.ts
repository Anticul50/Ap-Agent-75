/**
 * AP AGENT — AP AUDIO PLAYBACK ENGINE SPECIFICATION & BRIDGE (APS-PLAYBACK-009)
 *
 * Implements the TypeScript specification and bridge wrapper for APAudioPlaybackEngine (module 009).
 * Provides low-latency Android AudioTrack playback for Piper Mihai TTS (003),
 * progressive chunk streaming, instant interruption (barge-in readiness),
 * volume control, and session tracking at 0 EUR.
 */

export type PlaybackState =
  | "IDLE"
  | "INITIALIZING"
  | "READY"
  | "BUFFERING"
  | "PLAYING"
  | "PAUSED"
  | "INTERRUPTED"
  | "COMPLETED"
  | "ERROR"
  | "RELEASED";

export interface PlaybackChunk {
  samples: Float32Array;
  sampleRate: number;
  sessionId: number;
  finalChunk?: boolean;
}

export const AUDIO_PLAYBACK_SPEC = {
  moduleId: "009",
  name: "AP Audio Playback Engine",
  packageName: "com.accesspower.aura.voice",
  className: "APAudioPlaybackEngine",
  defaultSampleRate: 22050,
  audioUsage: "USAGE_ASSISTANT",
  contentType: "CONTENT_TYPE_SPEECH",
  features: [
    "Non-blocking Android AudioTrack Streaming",
    "Progressive Chunk Playback",
    "Immediate Barge-in Interruption",
    "Dynamic Volume & Resampling",
  ],
  license: "Apache-2.0",
  local: true,
  offline: true,
  costEur: 0.0,
};

export function getAudioPlaybackSummary(): string {
  return `Modulul 009 (${AUDIO_PLAYBACK_SPEC.name}) asigură redarea audio nativă cu latență redusă (Android AudioTrack) pentru sinteza vocală Piper Mihai, redare progresivă pe fragmente și întrerupere imediată la cost 0 EUR.`;
}
