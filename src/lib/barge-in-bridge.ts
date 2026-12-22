/**
 * AP AGENT — AP BARGE-IN CONTROLLER SPECIFICATION & BRIDGE (APS-BARGEIN-010)
 *
 * Implements the TypeScript specification and bridge wrapper for APBargeInController (module 010).
 * Coordinates low-latency full-duplex voice interruptions across 3 tiers:
 * 1. AudioTrack playback cancellation (009)
 * 2. Piper Mihai neural TTS cancellation (003)
 * 3. Cognitive / LLM generation abortion
 * Uses hardware AEC and RMS thresholds (confirmation: 250ms, cooldown: 500ms) at 0 EUR.
 */

export type BargeInState =
  | "DISABLED"
  | "MONITORING"
  | "ASSISTANT_SPEAKING"
  | "SPEECH_CANDIDATE"
  | "INTERRUPTING"
  | "USER_SPEAKING"
  | "RECOVERING"
  | "ERROR"
  | "RELEASED";

export type InterruptionReason = "USER_VOICE" | "MANUAL_STOP" | "NEW_REQUEST" | "SYSTEM_EVENT";

export interface BargeInEvent {
  id: number;
  reason: InterruptionReason;
  detectedAtMs: number;
  interruptionTimeMs: number;
  playbackStopped: boolean;
  synthesisCancelled: boolean;
  intelligenceCancelled: boolean;
  local: true;
  costEur: 0.0;
}

export const BARGE_IN_SPEC = {
  moduleId: "010",
  name: "AP Barge-In Controller",
  packageName: "com.accesspower.aura.voice",
  className: "APBargeInController",
  confirmationMs: 250,
  cooldownMs: 500,
  minimumRms: 0.015,
  requireEchoCancellation: true,
  interruptionTimeoutMs: 2000,
  tiers: [
    "AudioTrack Stop (009)",
    "Piper Mihai Cancel (003)",
    "Cognitive Engine Invalidation",
  ],
  license: "Apache-2.0",
  local: true,
  offline: true,
  costEur: 0.0,
};

export function getBargeInSummary(): string {
  return `Modulul 010 (${BARGE_IN_SPEC.name}) asigură întreruperea vocală bidirecțională (Full-Duplex Barge-In) sincronizând oprirea redării AudioTrack, anularea sintezei Piper Mihai și a generării cognitive, la cost 0 EUR.`;
}
