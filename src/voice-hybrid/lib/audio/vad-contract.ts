export type VADStatus =
  | "idle"
  | "initializing"
  | "listening"
  | "speech-detected"
  | "processing"
  | "paused"
  | "stopped"
  | "error";

export interface VADFrame {

  speechProbability: number;

  nonSpeechProbability: number;

  rms: number;

  timestamp: number;

}

export interface SpeechSegment {

  audio: Float32Array;

  sampleRate: number;

  channels: number;

  durationMs: number;

  timestamp: number;

}

export interface VADEvents {

  onStatusChange?: (
    status: VADStatus
  ) => void;

  onSpeechStart?: () => void;

  onSpeechConfirmed?: () => void;

  onSpeechEnd?: (
    segment: SpeechSegment,
    signal: AbortSignal
  ) => Promise<void> | void;

  onFrame?: (
    frame: VADFrame
  ) => void;

  onMisfire?: () => void;

  onError?: (
    error: Error
  ) => void;

}

export interface VADEngine {

  readonly id: string;

  readonly localInference: boolean;

  getStatus(): VADStatus;

  start(): Promise<void>;

  pause(): Promise<void>;

  resume(): Promise<void>;

  stop(): Promise<void>;

  dispose(): Promise<void>;

}
