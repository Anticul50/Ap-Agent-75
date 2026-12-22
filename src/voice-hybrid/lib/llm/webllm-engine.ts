// Doar tipuri: biblioteca (circa 6 MB) se descarcă abia când pornești modelul local.
import type { AppConfig, ChatCompletionMessageParam, MLCEngineInterface } from "@mlc-ai/web-llm";

import { globalStop } from "../global-stop";
import { cognitiveEngine } from "../cognitive/cognitive-engine";
import { buildPromptMessages, cleanResponse } from "./llm-context";
import { AP_SYSTEM_INSTRUCTIONS, WEBLLM_CONFIG } from "./webllm-config";
import {
  captureWebLLMMemorySnapshot,
  probeWebGPUAndHardware,
} from "./webllm-hardware";
import type {
  LLMGenerationOptions,
  LLMInitializationOptions,
  LLMMessage,
  LLMResult,
  LLMStatus,
  WebGPUHardwareReport,
  WebLLMMemorySnapshot,
} from "./llm-contract";

export interface WorkerLike {
  terminate(): void;
}

export interface WebLLMEngineMetrics {
  model: string;
  initDurationMs: number | null;
  lastGenerationMs: number | null;
  lastFirstTokenMs: number | null;
  promptTokens: number | null;
  completionTokens: number | null;
  prefillTokensPerSec: number | null;
  decodeTokensPerSec: number | null;
  runtimeStatsText: string | null;
  memorySnapshot: WebLLMMemorySnapshot | null;
}

export interface WebLLMEngineDeps {
  probeHardware?: () => Promise<WebGPUHardwareReport>;
  hasModelInCache?: (modelId: string, appConfig?: AppConfig) => Promise<boolean>;
  createWorker?: () => WorkerLike;
  createEngine?: (
    worker: WorkerLike,
    modelId: string,
    engineConfig?: {
      appConfig?: AppConfig;
      initProgressCallback?: (report: { progress: number; text: string }) => void;
    },
    chatOpts?: { context_window_size?: number }
  ) => Promise<MLCEngineInterface>;
  appConfig?: AppConfig;
  captureMemory?: (
    hardware?: WebGPUHardwareReport | null
  ) => Promise<WebLLMMemorySnapshot>;
}

export class WebLLMEngine {
  readonly id = "ap-webllm";
  readonly localInference = true;

  private engine: MLCEngineInterface | null = null;
  private worker: WorkerLike | null = null;
  private controller: AbortController | null = null;

  private status: LLMStatus = "not-installed";
  private model: string | null = null;
  private busy = false;
  private hardwareReport: WebGPUHardwareReport | null = null;
  private lastMetrics: WebLLMEngineMetrics | null = null;

  private readonly deps: WebLLMEngineDeps;

  private unsubscribe = globalStop.subscribe(() => {
    if (globalStop.isHalted()) this.stop();
  });

  constructor(deps: WebLLMEngineDeps = {}) {
    this.deps = deps;
  }

  async probeHardware(): Promise<WebGPUHardwareReport> {
    const report = await (this.deps.probeHardware ?? probeWebGPUAndHardware)();
    this.hardwareReport = report;
    if (!report.compatible && !this.engine) {
      this.status = "unsupported";
    }
    return report;
  }

  getHardwareReport(): WebGPUHardwareReport | null {
    return this.hardwareReport;
  }

  getLastMetrics(): WebLLMEngineMetrics | null {
    return this.lastMetrics;
  }

  private async run<T>(
    parentSignal: AbortSignal,
    timeoutMs: number,
    options: { destroyOnError: boolean },
    operation: (signal: AbortSignal) => Promise<T>
  ): Promise<T> {
    parentSignal.throwIfAborted();

    if (globalStop.isHalted() || this.busy) {
      throw new Error("Motor indisponibil");
    }

    this.busy = true;

    const controller = new AbortController();
    const signal = controller.signal;

    this.controller = controller;

    const abort = () => controller.abort(parentSignal.reason);

    parentSignal.addEventListener("abort", abort, { once: true });

    const timer = setTimeout(() => {
      controller.abort(new DOMException("WebLLM timeout", "TimeoutError"));
    }, timeoutMs);

    let rejectAbort: (() => void) | null = null;

    const cancellation = new Promise<never>((_, reject) => {
      rejectAbort = () => {
        try {
          this.engine?.interruptGenerate?.();
        } catch {
          // Întrerupere sigură
        }
        this.destroyRuntime();

        reject(
          signal.reason ?? new DOMException("Stopped", "AbortError")
        );
      };

      signal.addEventListener("abort", rejectAbort, { once: true });
    });

    try {
      if (parentSignal.aborted) abort();

      signal.throwIfAborted();

      return await Promise.race([operation(signal), cancellation]);
    } catch (error) {
      if (signal.aborted || options.destroyOnError) {
        this.destroyRuntime();
      }

      if (signal.aborted) {
        this.status = "stopped";
      } else if (
        this.status !== "unsupported" &&
        this.status !== "not-installed"
      ) {
        this.status =
          !options.destroyOnError && this.engine ? "ready" : "error";
      }

      throw error;
    } finally {
      clearTimeout(timer);

      parentSignal.removeEventListener("abort", abort);

      if (rejectAbort) {
        signal.removeEventListener("abort", rejectAbort);
      }

      if (this.controller === controller) {
        this.controller = null;
      }

      this.busy = false;
    }
  }

  async initialize(options: LLMInitializationOptions): Promise<void> {
    options.signal.throwIfAborted();

    if (globalStop.isHalted()) {
      throw new Error("Global STOP activ");
    }

    if (this.engine && this.status === "ready") {
      return;
    }

    await this.run(
      options.signal,
      WEBLLM_CONFIG.initializationTimeoutMs,
      { destroyOnError: true },
      async (signal) => {
        const initStartedAt = performance.now();
        this.status = "loading";

        const report = await this.probeHardware();
        signal.throwIfAborted();

        if (!report.compatible) {
          this.status = "unsupported";
          throw new Error(report.incompatibilities.join(" "));
        }

        const model = report.selectedModel;
        const webllm = await import("@mlc-ai/web-llm");
        signal.throwIfAborted();
        const appConfig = this.deps.appConfig ?? webllm.prebuiltAppConfig;

        const available = appConfig.model_list.some(
          (record) => record.model_id === model
        );
        if (!available) {
          throw new Error(`Model absent din WebLLM: ${model}`);
        }

        const checkCache = this.deps.hasModelInCache ?? webllm.hasModelInCache;
        const cached = await checkCache(model, appConfig);
        signal.throwIfAborted();

        if (!cached && !options.allowDownload) {
          this.status = "not-installed";
          throw new Error("Modelul necesită autorizarea descărcării");
        }

        const worker = this.deps.createWorker
          ? this.deps.createWorker()
          : new Worker(
              new URL("../../workers/webllm.worker.ts", import.meta.url),
              { type: "module" }
            );

        this.worker = worker;

        const createEngineFn =
          this.deps.createEngine ??
          ((w, m, cfg, chatOpts) =>
            webllm.CreateWebWorkerMLCEngine(w as Worker, m, cfg, chatOpts));

        const engine = await createEngineFn(
          worker,
          model,
          {
            appConfig,
            initProgressCallback: (progressReport) => {
              if (!signal.aborted) {
                options.onProgress?.(
                  progressReport.progress,
                  progressReport.text
                );
              }
            },
          },
          {
            context_window_size: WEBLLM_CONFIG.contextWindow,
          }
        );

        signal.throwIfAborted();

        this.engine = engine;
        this.model = model;
        this.status = "ready";

        const memorySnapshot = await (
          this.deps.captureMemory ?? captureWebLLMMemorySnapshot
        )(report);

        this.lastMetrics = {
          model,
          initDurationMs: Math.round(performance.now() - initStartedAt),
          lastGenerationMs: this.lastMetrics?.lastGenerationMs ?? null,
          lastFirstTokenMs: this.lastMetrics?.lastFirstTokenMs ?? null,
          promptTokens: this.lastMetrics?.promptTokens ?? null,
          completionTokens: this.lastMetrics?.completionTokens ?? null,
          prefillTokensPerSec: this.lastMetrics?.prefillTokensPerSec ?? null,
          decodeTokensPerSec: this.lastMetrics?.decodeTokensPerSec ?? null,
          runtimeStatsText: this.lastMetrics?.runtimeStatsText ?? null,
          memorySnapshot,
        };
      }
    );
  }

  async generate(
    message: string,
    history: LLMMessage[],
    options: LLMGenerationOptions
  ): Promise<LLMResult> {
    if (!message.trim()) {
      throw new Error("Mesaj gol");
    }

    if (!this.engine || !this.model) {
      throw new Error("WebLLM neinițializat");
    }

    return this.run(
      options.signal,
      WEBLLM_CONFIG.generationTimeoutMs,
      { destroyOnError: false },
      async (signal) => {
        const engine = this.engine!;
        const model = this.model!;

        this.status = "generating";

        const started = performance.now();

        let firstTokenMs: number | null = null;
        let output = "";
        let promptTokens: number | null = null;
        let completionTokens: number | null = null;
        let prefillTokensPerSec: number | null = null;
        let decodeTokensPerSec: number | null = null;

        const systemInstructions = [
          AP_SYSTEM_INSTRUCTIONS,
          cognitiveEngine.plan(message, history).instructions,
        ].join("\n\n");

        let currentHistory = history;
        let currentMemory = options.memoryContext;

        let messages = buildPromptMessages({
          systemInstructions,
          userMessage: message,
          history: currentHistory,
          memoryContext: currentMemory,
        }) as ChatCompletionMessageParam[];

        let tokens = await engine.tokenize(
          messages.map((item) => item.content).join("\n")
        );

        signal.throwIfAborted();

        const fitsWindow = (tokLen: number, msgCount: number) =>
          tokLen +
            WEBLLM_CONFIG.maximumOutputTokens +
            msgCount * 16 +
            64 <=
          WEBLLM_CONFIG.contextWindow;

        if (!fitsWindow(tokens.length, messages.length) && currentHistory.length > 0) {
          currentHistory = currentHistory.slice(-4);
          messages = buildPromptMessages({
            systemInstructions,
            userMessage: message,
            history: currentHistory,
            memoryContext: currentMemory,
            maximumHistoryCharacters: 800,
          }) as ChatCompletionMessageParam[];
          tokens = await engine.tokenize(
            messages.map((item) => item.content).join("\n")
          );
          signal.throwIfAborted();
        }

        if (!fitsWindow(tokens.length, messages.length) && currentMemory) {
          currentMemory = currentMemory.slice(0, 400);
          messages = buildPromptMessages({
            systemInstructions,
            userMessage: message,
            history: [],
            memoryContext: currentMemory,
          }) as ChatCompletionMessageParam[];
          tokens = await engine.tokenize(
            messages.map((item) => item.content).join("\n")
          );
          signal.throwIfAborted();
        }

        if (!fitsWindow(tokens.length, messages.length)) {
          throw new Error("Contextul depășește capacitatea modelului");
        }

        const stream = await engine.chat.completions.create({
          messages,
          stream: true,
          stream_options: { include_usage: true },
          temperature: WEBLLM_CONFIG.temperature,
          top_p: WEBLLM_CONFIG.topP,
          max_tokens: WEBLLM_CONFIG.maximumOutputTokens,
          extra_body: {
            enable_thinking: false,
          },
        });

        for await (const chunk of stream) {
          signal.throwIfAborted();

          const delta = chunk.choices[0]?.delta?.content ?? "";

          if (delta && firstTokenMs === null) {
            firstTokenMs = performance.now() - started;
          }

          if (delta) {
            output += delta;
            options.onPartial?.(cleanResponse(output));
          }

          if (chunk.usage) {
            promptTokens = chunk.usage.prompt_tokens ?? promptTokens;
            completionTokens =
              chunk.usage.completion_tokens ?? completionTokens;
            const extra = (
              chunk.usage as {
                extra?: {
                  prefill_tokens_per_s?: number;
                  decode_tokens_per_s?: number;
                };
              }
            ).extra;
            if (typeof extra?.prefill_tokens_per_s === "number") {
              prefillTokensPerSec = Number(
                extra.prefill_tokens_per_s.toFixed(2)
              );
            }
            if (typeof extra?.decode_tokens_per_s === "number") {
              decodeTokensPerSec = Number(
                extra.decode_tokens_per_s.toFixed(2)
              );
            }
          }
        }

        signal.throwIfAborted();

        const text = cleanResponse(output);
        if (!text) {
          throw new Error("Modelul nu a generat răspuns");
        }

        const durationMs = performance.now() - started;
        const runtimeStatsText =
          typeof engine.runtimeStatsText === "function"
            ? await engine.runtimeStatsText(model).catch(() => null)
            : null;
        const memorySnapshot = await (
          this.deps.captureMemory ?? captureWebLLMMemorySnapshot
        )(this.hardwareReport);

        this.status = "ready";
        this.lastMetrics = {
          model,
          initDurationMs: this.lastMetrics?.initDurationMs ?? null,
          lastGenerationMs: Math.round(durationMs),
          lastFirstTokenMs:
            firstTokenMs !== null ? Math.round(firstTokenMs) : null,
          promptTokens,
          completionTokens,
          prefillTokensPerSec,
          decodeTokensPerSec,
          runtimeStatsText,
          memorySnapshot,
        };

        return {
          text,
          model,
          durationMs,
          firstTokenMs,
          localInference: true,
          promptTokens,
          completionTokens,
          prefillTokensPerSec,
          decodeTokensPerSec,
          runtimeStatsText,
          memorySnapshot,
        };
      }
    );
  }

  getStatus() {
    return {
      status: this.status,
      model: this.model,
      localInference: true,
      ready: this.engine !== null,
      processing: this.busy,
      halted: globalStop.isHalted(),
      hardware: this.hardwareReport,
      metrics: this.lastMetrics,
    };
  }

  private destroyRuntime(): void {
    this.worker?.terminate();
    this.worker = null;
    this.engine = null;
    this.model = null;
  }

  stop(): void {
    try {
      this.engine?.interruptGenerate?.();
    } catch {
      // Întrerupere sigură
    }
    this.controller?.abort();
    this.destroyRuntime();
    this.status = "stopped";
  }

  async unload(): Promise<void> {
    if (this.busy) {
      this.stop();
      return;
    }

    try {
      await this.engine?.unload();
    } finally {
      this.destroyRuntime();
      this.status = "not-installed";
    }
  }

  dispose(): void {
    this.stop();
    this.unsubscribe();
  }
}

export const webLLMEngine = new WebLLMEngine();
