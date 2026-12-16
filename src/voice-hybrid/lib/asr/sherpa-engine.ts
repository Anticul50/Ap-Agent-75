import {

  SherpaWorkerClient,

  type SherpaResult

} from "./sherpa-worker-client";

import type {

  ASREngine,

  ASRStatus,

  ASROptions,

  TranscriptionResult

} from "./asr-contract";

import {
  globalStop
} from "../global-stop";

export class SherpaEngine implements ASREngine {

  readonly id = "sherpa-onnx-whisper-tiny";

  readonly name = "Sherpa-ONNX";

  readonly localInference = true;

  readonly supportsStreaming = false;

  private client = new SherpaWorkerClient();

  private status: ASRStatus = "not-installed";

  private operation: AbortController | null = null;

  private metrics: SherpaResult | null = null;

  constructor() {

    globalStop.subscribe(() => {

      if (globalStop.isHalted()) {

        this.stop();

      }

    });

  }

  getStatus(): ASRStatus {

    return this.status;

  }

  getMetrics() {

    if (!this.metrics) return null;

    return {

      inferenceMs: this.metrics.inferenceMs,

      audioDurationMs: this.metrics.audioDurationMs,

      realTimeFactor: this.metrics.realTimeFactor

    };

  }

  private async run<T>(

    externalSignal: AbortSignal,

    task: (signal: AbortSignal) => Promise<T>

  ): Promise<T> {

    externalSignal.throwIfAborted();

    if (globalStop.isHalted()) {

      throw new Error("Global STOP active");

    }

    if (this.operation) {

      throw new Error("ASR operation active");

    }

    const controller = new AbortController();

    this.operation = controller;

    const abort = () => controller.abort();

    externalSignal.addEventListener(

      "abort",

      abort,

      { once: true }

    );

    try {

      if (externalSignal.aborted) {

        controller.abort();

      }

      controller.signal.throwIfAborted();

      const result = await task(

        controller.signal

      );

      controller.signal.throwIfAborted();

      this.status = "ready";

      return result;

    } catch (error) {

      this.status = controller.signal.aborted

        ? "stopped"

        : "error";

      throw error;

    } finally {

      externalSignal.removeEventListener(

        "abort",

        abort

      );

      if (this.operation === controller) {

        this.operation = null;

      }

    }

  }

  async initialize(options: {

    allowDownload: boolean;

    signal: AbortSignal;

    onProgress?: (progress: number) => void;

  }): Promise<void> {

    await this.run(options.signal, async signal => {

      this.status = "loading";

      options.onProgress?.(0);

      await this.client.initialize(

        "ro",

        signal

      );

      options.onProgress?.(100);

    });

  }

  async transcribe(

    audio: Float32Array,

    options: ASROptions

  ): Promise<TranscriptionResult> {

    return this.run(options.signal, async signal => {

      if (this.status !== "ready") {
        this.status = "loading";

        await this.client.initialize(
          options.language || "ro",
          signal
        );
      }

      this.status = "processing";

      const result = await this.client.transcribe(

        audio,

        16000,

        signal

      );

      this.metrics = result;

      return {

        text: result.text,

        language: result.language

      };

    });

  }

  stop(): void {

    this.operation?.abort();

    this.client.stop();

    this.status = "stopped";

  }

  async dispose(): Promise<void> {

    this.stop();

    this.client.dispose();

  }

}

export const sherpaEngine = new SherpaEngine();
