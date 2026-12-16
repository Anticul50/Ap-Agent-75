import {
  SUPERTONIC_CONFIG,
  SUPERTONIC_VOICES,
  type SupertonicVoiceId,
} from "./supertonic-config";
import type { TTSEngine, TTSMetrics, TTSOptions, TTSStatus } from "./tts-contract";
import { globalStop } from "../global-stop";
import {
  normalizeSupertonicVoice,
  SupertonicOnnxSynthesizer,
  type OrtRuntimeLike,
  type SupertonicAssetLoader,
  type SupertonicSynthesisOutput,
} from "./supertonic-onnx";

export interface SupertonicEngineDeps {
  getOrt?: () => Promise<OrtRuntimeLike>;
  loader?: SupertonicAssetLoader;
  executionProviders?: string[];
}

export class SupertonicTTSEngine implements TTSEngine {
  readonly id = SUPERTONIC_CONFIG.id;
  readonly name = SUPERTONIC_CONFIG.name;
  readonly version = SUPERTONIC_CONFIG.version;
  readonly localInference = SUPERTONIC_CONFIG.localInference;

  private readonly synthesizer: SupertonicOnnxSynthesizer;
  private status: TTSStatus = "not-installed";
  private currentVoice: SupertonicVoiceId = SUPERTONIC_CONFIG.defaultVoice;
  private audioContext: AudioContext | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private activeGain: GainNode | null = null;
  private activeSpeakAbort: (() => void) | null = null;
  private initPromise: Promise<void> | null = null;
  private metrics: TTSMetrics | null = null;
  private unsubscribeStop: (() => void) | null = null;

  constructor(deps?: SupertonicEngineDeps) {
    this.synthesizer = new SupertonicOnnxSynthesizer(deps);
    this.unsubscribeStop = globalStop.subscribe((state) => {
      if (state === "STOPPED") {
        this.stop();
      }
    });
  }

  getStatus(): TTSStatus {
    return this.status;
  }

  getMetrics(): TTSMetrics | null {
    return this.metrics;
  }

  getVoice(): SupertonicVoiceId {
    return this.currentVoice;
  }

  setVoice(voice: string): SupertonicVoiceId {
    this.currentVoice = normalizeSupertonicVoice(voice);
    return this.currentVoice;
  }

  getAvailableVoices(): readonly SupertonicVoiceId[] {
    return SUPERTONIC_VOICES;
  }

  isInitialized(): boolean {
    return this.synthesizer.isInitialized();
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === "undefined") {
      return null;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;

    if (!AudioCtx) {
      return null;
    }

    if (!this.audioContext || this.audioContext.state === "closed") {
      this.audioContext = new AudioCtx({
        sampleRate: this.synthesizer.getSampleRate(),
      });
    }

    return this.audioContext;
  }

  async initialize(options?: {
    signal?: AbortSignal;
    voice?: string;
  }): Promise<void> {
    options?.signal?.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP active");
    }

    const targetVoice = options?.voice
      ? normalizeSupertonicVoice(options.voice)
      : this.currentVoice;

    if (this.synthesizer.isInitialized()) {
      await this.synthesizer.loadVoiceStyle(targetVoice, options?.signal);
      this.currentVoice = targetVoice;
      this.ensureAudioContext();
      this.status = "ready";
      return;
    }

    if (this.initPromise) {
      await this.initPromise;
      options?.signal?.throwIfAborted();
      if (globalStop.isHalted()) {
        throw new Error("Global STOP active");
      }
      await this.synthesizer.loadVoiceStyle(targetVoice, options?.signal);
      this.currentVoice = targetVoice;
      this.status = "ready";
      return;
    }

    this.status = "loading";

    const runInit = async () => {
      await this.synthesizer.initialize({
        voice: targetVoice,
        signal: options?.signal,
        shouldStop: () => globalStop.isHalted(),
      });

      options?.signal?.throwIfAborted();
      if (globalStop.isHalted()) {
        throw new Error("Global STOP active");
      }

      this.ensureAudioContext();
      this.currentVoice = targetVoice;
      this.status = "ready";
    };

    this.initPromise = runInit().catch((err) => {
      this.status =
        globalStop.isHalted() || options?.signal?.aborted
          ? "stopped"
          : "error";
      throw err;
    });

    try {
      await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }

  async synthesize(
    text: string,
    options?: TTSOptions & { steps?: number }
  ): Promise<SupertonicSynthesisOutput> {
    options?.signal?.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP active");
    }

    const voice = options?.voice
      ? normalizeSupertonicVoice(options.voice)
      : this.currentVoice;

    if (!this.synthesizer.isInitialized()) {
      await this.initialize({ signal: options?.signal, voice });
    }

    const output = await this.synthesizer.synthesize({
      text,
      language: options?.language || SUPERTONIC_CONFIG.language,
      voice,
      speed: options?.speed,
      steps: options?.steps,
      signal: options?.signal,
      shouldStop: () => globalStop.isHalted(),
    });

    this.metrics = {
      inferenceMs: Math.round(output.inferenceMs),
      audioDurationMs: Math.round(output.audioDurationMs),
      realTimeFactor: Number(output.realTimeFactor.toFixed(4)),
    };

    return output;
  }

  private stopActivePlayback(): void {
    const source = this.activeSource;
    const gain = this.activeGain;
    this.activeSource = null;
    this.activeGain = null;

    if (source) {
      source.onended = null;
      try {
        source.stop(0);
      } catch {
        // Sursa deja oprită
      }
      try {
        source.disconnect();
      } catch {
        // Deconectare sigură
      }
    }

    if (gain) {
      try {
        gain.disconnect();
      } catch {
        // Deconectare sigură
      }
    }
  }

  async speak(
    text: string,
    options?: TTSOptions & { steps?: number }
  ): Promise<void> {
    options?.signal?.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP active");
    }

    if (!text || !text.trim()) {
      return;
    }

    // Oprim orice redare anterioară înainte de a începe noua sinteză
    const prevAbort = this.activeSpeakAbort;
    this.activeSpeakAbort = null;
    this.stopActivePlayback();
    prevAbort?.();

    if (globalStop.isHalted()) {
      throw new Error("Global STOP active");
    }

    this.status = "synthesizing";
    globalStop.setState("SPEAKING");

    let settled = false;
    let rejectSpeak!: (reason?: unknown) => void;
    let resolveSpeak!: () => void;

    const speakPromise = new Promise<void>((resolve, reject) => {
      resolveSpeak = resolve;
      rejectSpeak = reject;
    });

    const cleanup = () => {
      options?.signal?.removeEventListener("abort", abortHandler);
      if (this.activeSpeakAbort === triggerAbort) {
        this.activeSpeakAbort = null;
      }
    };

    const settleSuccess = () => {
      if (settled) return;
      settled = true;
      cleanup();
      this.stopActivePlayback();
      this.status = "ready";
      if (globalStop.getState() === "SPEAKING") {
        globalStop.setState("IDLE");
      }
      resolveSpeak();
    };

    const settleAbort = (error: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      this.stopActivePlayback();
      this.status = "stopped";
      rejectSpeak(error);
    };

    const settleError = (error: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      this.stopActivePlayback();
      this.status = "error";
      if (globalStop.getState() === "SPEAKING") {
        globalStop.setState("IDLE");
      }
      rejectSpeak(error instanceof Error ? error : new Error(String(error)));
    };

    const triggerAbort = () => {
      settleAbort(new DOMException("TTS stopped by Global STOP", "AbortError"));
    };

    const abortHandler = () => {
      this.stop();
      settleAbort(new DOMException("TTS aborted", "AbortError"));
    };

    this.activeSpeakAbort = triggerAbort;
    options?.signal?.addEventListener("abort", abortHandler, { once: true });

    void (async () => {
      try {
        const output = await this.synthesize(text, options);

        if (settled || options?.signal?.aborted || globalStop.isHalted()) {
          settleAbort(new DOMException("TTS stopped", "AbortError"));
          return;
        }

        const ctx = this.ensureAudioContext();
        if (!ctx) {
          settleSuccess();
          return;
        }

        if (ctx.state === "suspended") {
          await ctx.resume();
        }

        if (settled || options?.signal?.aborted || globalStop.isHalted()) {
          settleAbort(new DOMException("TTS stopped", "AbortError"));
          return;
        }

        const buffer = ctx.createBuffer(1, output.audio.length, output.sampleRate);
        buffer.getChannelData(0).set(output.audio);

        const source = ctx.createBufferSource();
        source.buffer = buffer;

        const gain = ctx.createGain();
        gain.gain.value = Math.max(0, Math.min(1.5, options?.volume ?? 1.0));

        source.connect(gain);
        gain.connect(ctx.destination);

        this.activeSource = source;
        this.activeGain = gain;
        this.status = "speaking";

        source.onended = () => {
          if (this.activeSource === source) {
            this.activeSource = null;
          }
          if (options?.signal?.aborted || globalStop.isHalted()) {
            settleAbort(new DOMException("TTS stopped", "AbortError"));
          } else {
            settleSuccess();
          }
        };

        source.start(0);
      } catch (err) {
        if (options?.signal?.aborted || globalStop.isHalted()) {
          settleAbort(new DOMException("TTS stopped", "AbortError"));
        } else {
          settleError(err);
        }
      }
    })();

    return speakPromise;
  }

  stop(): void {
    this.stopActivePlayback();
    const abortFn = this.activeSpeakAbort;
    this.activeSpeakAbort = null;
    this.status = "stopped";
    abortFn?.();
  }

  async dispose(): Promise<void> {
    this.stop();
    this.unsubscribeStop?.();
    this.unsubscribeStop = null;
    await this.synthesizer.dispose();
    if (this.audioContext && this.audioContext.state !== "closed") {
      await this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
    this.status = "not-installed";
  }
}

export const supertonicEngine = new SupertonicTTSEngine();
