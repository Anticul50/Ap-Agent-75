export type ASRStatus =
  | "not-installed"
  | "loading"
  | "ready"
  | "processing"
  | "stopped"
  | "error";

export interface ASROptions {
  language?: string;
  signal: AbortSignal;
}

export interface TranscriptionResult {
  text: string;
  language?: string;
}

export interface ASREngine {
  readonly id: string;
  readonly name: string;
  readonly localInference: boolean;
  readonly supportsStreaming: boolean;
  getStatus(): ASRStatus;
  getMetrics?(): {
    inferenceMs: number;
    audioDurationMs: number;
    realTimeFactor: number | null;
  } | null;
  initialize(options: {
    allowDownload: boolean;
    signal: AbortSignal;
    onProgress?: (progress: number) => void;
  }): Promise<void>;
  transcribe(
    audio: Float32Array,
    options: ASROptions
  ): Promise<TranscriptionResult>;
  stop(): void;
  dispose(): Promise<void>;
}
