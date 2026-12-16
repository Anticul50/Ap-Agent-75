export interface PipecatVoiceEngines {

  transcribe(
    audio: Float32Array,
    sampleRate: number,
    signal: AbortSignal
  ): Promise<string>;

  generate(
    text: string,
    signal: AbortSignal
  ): Promise<string>;

  speak(
    text: string,
    signal: AbortSignal
  ): Promise<void>;

}

export type PipecatStage =
  | "ASR"
  | "LLM"
  | "TTS";

export interface PipecatMetrics {

  asrMs: number;
  llmMs: number;
  ttsMs: number;
  totalMs: number;

}

export interface PipecatResult {

  transcription: string;
  response: string;
  metrics: PipecatMetrics;

}
