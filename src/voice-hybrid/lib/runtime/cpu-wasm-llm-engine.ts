import { cognitiveEngine } from "../cognitive/cognitive-engine";
import { globalStop } from "../global-stop";
import { buildPromptMessages, cleanResponse } from "../llm/llm-context";
import { AP_SYSTEM_INSTRUCTIONS, WEBLLM_CONFIG } from "../llm/webllm-config";
import type {
  LLMGenerationOptions,
  LLMInitializationOptions,
  LLMMessage,
  LLMResult,
  LLMStatus,
  WebLLMMemorySnapshot,
} from "../llm/llm-contract";
import {
  CPU_WASM_DEFAULT_MODEL,
  detectDeviceCapabilities,
  type DeviceCapabilitiesReport,
} from "./device-capabilities";

export interface CpuWasmWorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
  onmessageerror: (() => void) | null;
}

export interface CpuWasmWorkerResponse {
  id: string;
  type: "READY" | "PROGRESS" | "PARTIAL" | "RESULT" | "ERROR";
  modelId?: string;
  progress?: number;
  text?: string;
  durationMs?: number;
  firstTokenMs?: number | null;
  error?: string;
}

export interface CpuWasmEngineDeps {
  probeCapabilities?: () => Promise<DeviceCapabilitiesReport>;
  createWorker?: () => CpuWasmWorkerLike;
  baseURL?: string;
  modelId?: string;
  dtype?: "q4" | "q8";
  maxOutputTokens?: number;
  initTimeoutMs?: number;
  generationTimeoutMs?: number;
  hasLocalAssetFn?: (modelId: string) => Promise<boolean>;
}

const DEFAULT_CPU_INIT_TIMEOUT_MS = 600_000;
const DEFAULT_CPU_GEN_TIMEOUT_MS = 180_000;
const DEFAULT_CPU_MAX_NEW_TOKENS = 256;

function readBrowserMemorySnapshot(
  capabilities: DeviceCapabilitiesReport | null
): WebLLMMemorySnapshot | null {
  const perf =
    typeof performance !== "undefined"
      ? (performance as Performance & {
          memory?: { usedJSHeapSize: number; totalJSHeapSize: number };
        })
      : undefined;
  const heap = perf?.memory;
  return {
    jsHeapUsedMB: heap
      ? Number((heap.usedJSHeapSize / (1024 * 1024)).toFixed(2))
      : null,
    jsHeapTotalMB: heap
      ? Number((heap.totalJSHeapSize / (1024 * 1024)).toFixed(2))
      : null,
    deviceMemoryGB: capabilities?.platform.deviceMemoryGB ?? null,
    estimatedVRAMMB: null,
    maxStorageBufferBindingSizeMB: null,
    storageUsageMB: capabilities?.webgpu.storageEstimateMB.usageMB ?? null,
    storageQuotaMB: capabilities?.webgpu.storageEstimateMB.quotaMB ?? null,
  };
}

function isMissingLocalModelError(message: string): boolean {
  return /Could not locate file|404|local_files_only|ModelFileNotFoundError|Unauthorized|Failed to fetch|ENOENT|not found|cache/i.test(
    message
  );
}

export class CpuWasmLLMEngine {
  readonly id = "ap-transformers-cpu-wasm";
  readonly localInference = true;

  private worker: CpuWasmWorkerLike | null = null;
  private status: LLMStatus = "not-installed";
  private model: string | null = null;
  private busy = false;
  private controller: AbortController | null = null;
  private activeRequestId: string | null = null;
  private capabilities: DeviceCapabilitiesReport | null = null;
  private lastError: string | null = null;
  private readonly deps: CpuWasmEngineDeps;

  private unsubscribe = globalStop.subscribe(() => {
    if (globalStop.isHalted()) this.stop();
  });

  constructor(deps: CpuWasmEngineDeps = {}) {
    this.deps = deps;
  }

  private resolveBaseURL(): string {
    if (this.deps.baseURL) return this.deps.baseURL;
    if (typeof window !== "undefined") {
      return new URL(import.meta.env.BASE_URL ?? "/", window.location.origin)
        .href;
    }
    return "http://localhost:3000/";
  }

  private getWorker(): CpuWasmWorkerLike {
    if (this.worker) return this.worker;
    if (this.deps.createWorker) {
      this.worker = this.deps.createWorker();
      return this.worker;
    }
    if (typeof Worker === "undefined") {
      throw new Error(
        "Web Workers indisponibili în acest mediu pentru execuția CPU/WASM."
      );
    }
    this.worker = new Worker(
      new URL("../../workers/transformers-llm.worker.ts", import.meta.url),
      { type: "module" }
    ) as unknown as CpuWasmWorkerLike;
    return this.worker;
  }

  private requestWorker(
    payload: Record<string, unknown>,
    signal: AbortSignal,
    timeoutMs: number,
    handlers: {
      onProgress?: (progress: number, text: string) => void;
      onPartial?: (text: string) => void;
    } = {}
  ): Promise<CpuWasmWorkerResponse> {
    signal.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP activ");
    }

    const worker = this.getWorker();
    const id = crypto.randomUUID();
    this.activeRequestId = id;

    return new Promise((resolve, reject) => {
      let settled = false;

      const cleanup = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", onAbort);
        worker.onmessage = null;
        worker.onerror = null;
        worker.onmessageerror = null;
        if (this.activeRequestId === id) {
          this.activeRequestId = null;
        }
      };

      const finishReject = (err: Error, terminateWorker = true) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (terminateWorker) {
          this.destroyRuntime();
        }
        reject(err);
      };

      const onAbort = () => {
        try {
          worker.postMessage({ id, type: "ABORT" });
        } catch {
          // ignore abort notify failures
        }
        finishReject(
          signal.reason instanceof Error
            ? signal.reason
            : new DOMException("Stopped", "AbortError"),
          true
        );
      };

      const timer = setTimeout(() => {
        try {
          worker.postMessage({ id, type: "ABORT" });
        } catch {
          // ignore
        }
        finishReject(new Error("CPU/WASM timeout"), true);
      }, timeoutMs);

      worker.onmessage = (event: MessageEvent<unknown>) => {
        const res = event.data as CpuWasmWorkerResponse | undefined;
        if (!res || res.id !== id) return;

        if (res.type === "PROGRESS") {
          handlers.onProgress?.(res.progress ?? 0, res.text ?? "");
          return;
        }

        if (res.type === "PARTIAL") {
          if (typeof res.text === "string") {
            handlers.onPartial?.(cleanResponse(res.text));
          }
          return;
        }

        if (res.type === "ERROR") {
          finishReject(
            new Error(res.error ?? "Eroare worker Transformers.js CPU/WASM"),
            false
          );
          return;
        }

        if (res.type === "READY" || res.type === "RESULT") {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(res);
        }
      };

      worker.onerror = (event) => {
        finishReject(
          new Error(event?.message ?? "Eroare worker CPU/WASM"),
          true
        );
      };

      worker.onmessageerror = () => {
        finishReject(new Error("Mesaj invalid de la workerul CPU/WASM"), true);
      };

      signal.addEventListener("abort", onAbort, { once: true });

      if (signal.aborted) {
        onAbort();
        return;
      }

      try {
        worker.postMessage({ ...payload, id });
      } catch (err) {
        finishReject(
          err instanceof Error ? err : new Error(String(err)),
          true
        );
      }
    });
  }

  async initialize(options: LLMInitializationOptions): Promise<void> {
    options.signal.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP activ");
    }
    if (this.status === "ready" && this.worker && this.model) {
      return;
    }
    if (this.busy) {
      throw new Error("Motor CPU/WASM ocupat");
    }

    this.busy = true;
    const localController = new AbortController();
    this.controller = localController;
    const onParentAbort = () => localController.abort(options.signal.reason);
    options.signal.addEventListener("abort", onParentAbort, { once: true });

    try {
      this.status = "loading";
      this.lastError = null;

      const capabilities = await (
        this.deps.probeCapabilities ?? detectDeviceCapabilities
      )();
      this.capabilities = capabilities;
      localController.signal.throwIfAborted();

      if (!capabilities.wasm.compatibleForLocalLLM) {
        this.status = "unsupported";
        const errMsg =
          capabilities.wasm.incompatibilities.join(" ") ||
          "Mediul nu suportă inferența CPU/WASM.";
        this.lastError = errMsg;
        throw new Error(errMsg);
      }

      const targetModel =
        this.deps.modelId ??
        capabilities.wasm.recommendedCpuModel ??
        CPU_WASM_DEFAULT_MODEL;
      const dtype =
        this.deps.dtype ?? capabilities.wasm.recommendedCpuDtype ?? "q4";

      if (!options.allowDownload && this.deps.hasLocalAssetFn) {
        const existsLocally = await this.deps.hasLocalAssetFn(targetModel);
        if (!existsLocally) {
          this.status = "not-installed";
          throw new Error("Modelul CPU/WASM necesită autorizarea descărcării");
        }
      }

      const res = await this.requestWorker(
        {
          type: "INIT",
          baseURL: this.resolveBaseURL(),
          modelId: targetModel,
          dtype,
          numThreads: capabilities.wasm.recommendedThreads,
          allowDownload: options.allowDownload,
        },
        localController.signal,
        this.deps.initTimeoutMs ?? DEFAULT_CPU_INIT_TIMEOUT_MS,
        {
          onProgress: options.onProgress,
        }
      );

      this.model = res.modelId ?? targetModel;
      this.status = "ready";
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.lastError = msg;

      if (localController.signal.aborted || globalStop.isHalted()) {
        this.status = "stopped";
        this.destroyRuntime();
      } else if (
        !options.allowDownload &&
        isMissingLocalModelError(msg)
      ) {
        this.status = "not-installed";
        this.destroyRuntime();
        throw new Error("Modelul CPU/WASM necesită autorizarea descărcării");
      } else if (this.status !== "unsupported") {
        this.status = "error";
        this.destroyRuntime();
      }
      throw error;
    } finally {
      options.signal.removeEventListener("abort", onParentAbort);
      if (this.controller === localController) {
        this.controller = null;
      }
      this.busy = false;
    }
  }

  async generate(
    message: string,
    history: LLMMessage[],
    options: LLMGenerationOptions
  ): Promise<LLMResult> {
    if (!message.trim()) {
      throw new Error("Mesaj gol");
    }
    options.signal.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP activ");
    }
    if (this.status !== "ready" || !this.model) {
      throw new Error("Motorul CPU/WASM neinițializat");
    }
    if (this.busy) {
      throw new Error("Motor CPU/WASM ocupat");
    }

    this.busy = true;
    const localController = new AbortController();
    this.controller = localController;
    const onParentAbort = () => localController.abort(options.signal.reason);
    options.signal.addEventListener("abort", onParentAbort, { once: true });

    try {
      this.status = "generating";
      const startedAt = performance.now();

      const systemInstructions = [
        AP_SYSTEM_INSTRUCTIONS,
        cognitiveEngine.plan(message, history).instructions,
      ].join("\n\n");

      // Pe CPU/WASM limităm bugetul de istoric și memorie pentru latență bună pe dispozitive modeste
      const maxHistoryChars =
        this.capabilities?.platform.isConstrainedRam ? 700 : 1200;

      const messages = buildPromptMessages({
        systemInstructions,
        userMessage: message,
        history,
        memoryContext: options.memoryContext,
        maximumHistoryCharacters: maxHistoryChars,
      });

      const res = await this.requestWorker(
        {
          type: "GENERATE",
          messages,
          maxNewTokens:
            this.deps.maxOutputTokens ?? DEFAULT_CPU_MAX_NEW_TOKENS,
          temperature: WEBLLM_CONFIG.temperature,
          topP: WEBLLM_CONFIG.topP,
        },
        localController.signal,
        this.deps.generationTimeoutMs ?? DEFAULT_CPU_GEN_TIMEOUT_MS,
        {
          onPartial: options.onPartial,
        }
      );

      const text = cleanResponse(res.text ?? "");
      if (!text) {
        throw new Error("Modelul CPU/WASM nu a generat răspuns");
      }

      this.status = "ready";
      return {
        text,
        model: res.modelId ?? this.model,
        durationMs: res.durationMs ?? Math.round(performance.now() - startedAt),
        firstTokenMs: res.firstTokenMs ?? null,
        localInference: true,
        memorySnapshot: readBrowserMemorySnapshot(this.capabilities),
      };
    } catch (error) {
      if (localController.signal.aborted || globalStop.isHalted()) {
        this.status = "stopped";
        this.destroyRuntime();
      } else {
        this.status = this.worker && this.model ? "ready" : "error";
      }
      throw error;
    } finally {
      options.signal.removeEventListener("abort", onParentAbort);
      if (this.controller === localController) {
        this.controller = null;
      }
      this.busy = false;
    }
  }

  getStatus() {
    return {
      status: this.status,
      model: this.model,
      backend: "cpu-wasm-transformers" as const,
      localInference: true as const,
      ready: this.status === "ready" && this.model !== null,
      processing: this.busy,
      halted: globalStop.isHalted(),
      lastError: this.lastError,
      capabilities: this.capabilities,
    };
  }

  private destroyRuntime(): void {
    this.worker?.terminate();
    this.worker = null;
    this.model = null;
  }

  stop(): void {
    if (this.worker && this.activeRequestId) {
      try {
        this.worker.postMessage({ id: this.activeRequestId, type: "ABORT" });
      } catch {
        // ignore abort failures
      }
    }
    this.controller?.abort();
    this.destroyRuntime();
    this.status = "stopped";
  }

  async unload(): Promise<void> {
    this.stop();
    this.status = "not-installed";
  }

  dispose(): void {
    this.stop();
    this.unsubscribe();
  }
}

export const cpuWasmLLMEngine = new CpuWasmLLMEngine();
