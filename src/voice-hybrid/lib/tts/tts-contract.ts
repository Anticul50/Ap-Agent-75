export type TTSStatus =
  | "not-installed"
  | "loading"
  | "ready"
  | "synthesizing"
  | "speaking"
  | "paused"
  | "stopped"
  | "error";

export interface TTSOptions {
  voice?: string;
  speed?: number;
  pitch?: number;
  volume?: number;
  language?: string;
  signal?: AbortSignal;
}

export interface TTSMetrics {
  inferenceMs: number;
  audioDurationMs: number;
  realTimeFactor: number | null;
}

export interface TTSEngine {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly localInference: boolean;
  getStatus(): TTSStatus;
  getMetrics?(): TTSMetrics | null;
  initialize(options?: { signal?: AbortSignal }): Promise<void>;
  speak(text: string, options?: TTSOptions): Promise<void>;
  stop(): void;
  dispose(): Promise<void>;
}
