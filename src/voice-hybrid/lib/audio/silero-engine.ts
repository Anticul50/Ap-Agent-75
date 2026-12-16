import { MicVAD } from "@ricky0123/vad-web";

import { getSileroConfig } from "./silero-config";

import type {
  VADEngine,
  VADEvents,
  VADStatus,
  SpeechSegment
} from "./vad-contract";

export class SileroVADEngine implements VADEngine {

  readonly id = "silero-vad-v5";

  readonly localInference = true;

  private detector: MicVAD | null = null;

  private status: VADStatus = "idle";

  private events: VADEvents;

  private generation = 0;

  private streams = new Set<MediaStream>();

  private enabled = false;

  private disposed = false;

  private controller: AbortController | null = null;

  private operation: Promise<void> =
    Promise.resolve();

  constructor(events: VADEvents = {}) {

    this.events = events;

  }

  getStatus(): VADStatus {

    return this.status;

  }

  private setStatus(status: VADStatus): void {

    this.status = status;

    this.events.onStatusChange?.(status);

  }

  private isCurrent(generation: number): boolean {

    return (
      !this.disposed &&
      this.enabled &&
      generation === this.generation &&
      !this.controller?.signal.aborted
    );

  }

  private serialize(
    task: () => Promise<void>
  ): Promise<void> {

    const next = this.operation.then(task);

    this.operation = next.catch(
      () => undefined
    );

    return next;

  }

  private closeStreams(): void {

    for (const stream of this.streams) {

      for (const track of stream.getTracks()) {

        track.stop();

      }

    }

    this.streams.clear();

  }

  private async openMicrophone(
    generation: number
  ): Promise<MediaStream> {

    if (!this.isCurrent(generation)) {

      throw new DOMException(
        "Session cancelled",
        "AbortError"
      );

    }

    if (!navigator.mediaDevices?.getUserMedia) {

      throw new Error(
        "Microphone unavailable"
      );

    }

    const stream =
      await navigator.mediaDevices.getUserMedia({

        audio: {

          channelCount: 1,

          echoCancellation: true,

          noiseSuppression: true,

          autoGainControl: true

        },

        video: false

      });

    if (!this.isCurrent(generation)) {

      stream.getTracks().forEach(
        track => track.stop()
      );

      throw new DOMException(
        "Session cancelled",
        "AbortError"
      );

    }

    this.streams.add(stream);

    return stream;

  }

  private async closeDetector(): Promise<void> {

    const detector = this.detector;

    this.detector = null;

    this.closeStreams();

    if (detector) {

      try {

        await detector.pause();

      } finally {

        await detector.destroy();

      }

    }

  }

  private reportError(error: unknown): void {

    const normalized = error instanceof Error
      ? error
      : new Error(String(error));

    this.enabled = false;

    this.controller?.abort();

    this.closeStreams();

    this.setStatus("error");

    this.events.onError?.(normalized);

  }

  private async createDetector(
    generation: number
  ): Promise<MicVAD> {

    const config = getSileroConfig();

    return await MicVAD.new({

      model: config.model,

      baseAssetPath:
        config.baseAssetPath,

      onnxWASMBasePath:
        config.onnxWASMBasePath,

      processorType:
        config.processorType,

      positiveSpeechThreshold:
        config.positiveSpeechThreshold,

      negativeSpeechThreshold:
        config.negativeSpeechThreshold,

      redemptionMs:
        config.redemptionMs,

      preSpeechPadMs:
        config.preSpeechPadMs,

      minSpeechMs:
        config.minSpeechMs,

      startOnLoad: false,

      submitUserSpeechOnPause: false,

      getStream: () =>
        this.openMicrophone(generation),

      pauseStream: async stream => {

        stream.getTracks().forEach(
          track => track.stop()
        );

        this.streams.delete(stream);

      },

      resumeStream: async oldStream => {

        oldStream.getTracks().forEach(
          track => track.stop()
        );

        this.streams.delete(oldStream);

        return this.openMicrophone(generation);

      },

      onSpeechStart: () => {

        if (!this.isCurrent(generation))
          return;

        if (this.status === "processing")
          return;

        this.setStatus("speech-detected");

        this.events.onSpeechStart?.();

      },

      onSpeechRealStart: () => {

        if (!this.isCurrent(generation))
          return;

        this.events.onSpeechConfirmed?.();

      },

      onVADMisfire: () => {

        if (!this.isCurrent(generation))
          return;

        if (this.status === "processing")
          return;

        this.setStatus("listening");

        this.events.onMisfire?.();

      },

      onFrameProcessed: (probabilities, audio) => {

        if (!this.isCurrent(generation))
          return;

        let sum = 0;

        for (let i = 0; i < audio.length; i++) {

          sum += audio[i] * audio[i];

        }

        const rms = Math.sqrt(
          sum / Math.max(1, audio.length)
        );

        this.events.onFrame?.({

          speechProbability:
            probabilities.isSpeech,

          nonSpeechProbability:
            probabilities.notSpeech,

          rms,

          timestamp: performance.now()

        });

      },

      onSpeechEnd: audio => {

        if (!this.isCurrent(generation))
          return;

        if (this.status === "processing")
          return;

        const segment: SpeechSegment = {

          audio: new Float32Array(audio),

          sampleRate: 16000,

          channels: 1,

          durationMs:
            audio.length / 16000 * 1000,

          timestamp: Date.now()

        };

        this.setStatus("processing");

        void this.deliverSpeech(
          segment,
          generation
        );

      }

    });

  }

  private async deliverSpeech(

    segment: SpeechSegment,

    generation: number

  ): Promise<void> {

    try {

      if (!this.isCurrent(generation))
        return;

      await this.serialize(async () => {

        if (this.isCurrent(generation)) {

          await this.detector?.pause();

        }

      });

      if (!this.isCurrent(generation))
        return;

      const signal = this.controller?.signal;

      if (!signal)
        return;

      if (!this.events.onSpeechEnd) {

        throw new Error(
          "ASR engine unavailable"
        );

      }

      await this.events.onSpeechEnd(
        segment,
        signal
      );

      if (!this.isCurrent(generation))
        return;

      await this.serialize(async () => {

        if (!this.isCurrent(generation))
          return;

        await this.detector?.start();

        if (this.isCurrent(generation)) {

          this.setStatus("listening");

        }

      });

    } catch (error) {

      if (this.isCurrent(generation)) {

        this.reportError(error);

        await this.serialize(() =>
          this.closeDetector()
        ).catch(() => undefined);

      }

    } finally {

      segment.audio.fill(0);

    }

  }

  start(): Promise<void> {

    if (this.disposed) {

      return Promise.reject(
        new Error("VAD engine disposed")
      );

    }

    if (this.enabled)
      return this.operation;

    this.enabled = true;

    const generation = ++this.generation;

    this.controller = new AbortController();

    return this.serialize(async () => {

      if (!this.isCurrent(generation))
        return;

      await this.closeDetector()
        .catch(() => undefined);

      if (!this.isCurrent(generation))
        return;

      this.setStatus("initializing");

      try {

        const detector =
          await this.createDetector(generation);

        if (!this.isCurrent(generation)) {

          await detector.destroy()
            .catch(() => undefined);

          return;

        }

        this.detector = detector;

        await detector.start();

        if (!this.isCurrent(generation)) {

          await this.closeDetector();

          return;

        }

        this.setStatus("listening");

      } catch (error) {

        if (this.isCurrent(generation)) {

          this.reportError(error);

          await this.closeDetector()
            .catch(() => undefined);

          throw error;

        }

      }

    });

  }

  pause(): Promise<void> {

    this.enabled = false;

    ++this.generation;

    this.controller?.abort();

    this.closeStreams();

    this.setStatus("paused");

    return this.serialize(async () => {

      await this.closeDetector();

    });

  }

  resume(): Promise<void> {

    return this.start();

  }

  stop(): Promise<void> {

    this.enabled = false;

    ++this.generation;

    this.controller?.abort();

    this.controller = null;

    this.closeStreams();

    this.setStatus("stopped");

    return this.serialize(async () => {

      await this.closeDetector();

    });

  }

  async dispose(): Promise<void> {

    this.disposed = true;

    await this.stop();

    this.events = {};

  }

}
