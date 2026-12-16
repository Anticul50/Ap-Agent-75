import { globalStop } from "../global-stop";
import type {
  LLMGenerationOptions,
  LLMInitializationOptions,
  LLMMessage,
  LLMResult,
  LLMStatus,
} from "../llm/llm-contract";
import { webLLMEngine, type WebLLMEngine } from "../llm/webllm-engine";
import {
  cpuWasmLLMEngine,
  type CpuWasmLLMEngine,
} from "./cpu-wasm-llm-engine";
import {
  detectDeviceCapabilities,
  type AdaptiveEngineKind,
  type DeviceCapabilitiesReport,
} from "./device-capabilities";

export type ActiveAdaptiveBackend = Exclude<AdaptiveEngineKind, "unavailable">;

export interface AdaptiveRuntimeStatus {
  backend: ActiveAdaptiveBackend | null;
  status: LLMStatus;
  model: string | null;
  ready: boolean;
  processing: boolean;
  halted: boolean;
  localInference: true;
  fallbackReason: string | null;
  capabilities: DeviceCapabilitiesReport | null;
}

export interface AdaptiveRuntimeDeps {
  probeCapabilities?: () => Promise<DeviceCapabilitiesReport>;
  webllmEngine?: Pick<
    WebLLMEngine,
    "initialize" | "generate" | "getStatus" | "stop" | "unload"
  >;
  cpuWasmEngine?: Pick<
    CpuWasmLLMEngine,
    "initialize" | "generate" | "getStatus" | "stop" | "unload"
  >;
}

function isAbortLike(error: unknown): boolean {
  if (globalStop.isHalted()) return true;
  if (error instanceof DOMException && error.name === "AbortError") return true;
  if (error instanceof Error) {
    if (error.name === "AbortError") return true;
    if (/Global STOP|Stopped|aborted/i.test(error.message)) return true;
  }
  return false;
}

function isDownloadAuthError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return /autorizarea descărcării/i.test(msg);
}

export class AdaptiveLLMRuntime {
  private readonly probeCapabilitiesFn: () => Promise<DeviceCapabilitiesReport>;
  private readonly webllm: Pick<
    WebLLMEngine,
    "initialize" | "generate" | "getStatus" | "stop" | "unload"
  >;
  private readonly cpuWasm: Pick<
    CpuWasmLLMEngine,
    "initialize" | "generate" | "getStatus" | "stop" | "unload"
  >;

  private capabilities: DeviceCapabilitiesReport | null = null;
  private activeBackend: ActiveAdaptiveBackend | null = null;
  private fallbackReason: string | null = null;

  private unsubscribe = globalStop.subscribe(() => {
    if (globalStop.isHalted()) {
      this.stop();
    }
  });

  constructor(deps: AdaptiveRuntimeDeps = {}) {
    this.probeCapabilitiesFn =
      deps.probeCapabilities ?? (() => detectDeviceCapabilities());
    this.webllm = deps.webllmEngine ?? webLLMEngine;
    this.cpuWasm = deps.cpuWasmEngine ?? cpuWasmLLMEngine;
  }

  async probeCapabilities(): Promise<DeviceCapabilitiesReport> {
    const report = await this.probeCapabilitiesFn();
    this.capabilities = report;
    return report;
  }

  getCapabilities(): DeviceCapabilitiesReport | null {
    return this.capabilities;
  }

  private getActiveEngine() {
    if (this.activeBackend === "webgpu-webllm") {
      return this.webllm;
    }
    if (this.activeBackend === "cpu-wasm-transformers") {
      return this.cpuWasm;
    }
    return null;
  }

  async initialize(options: LLMInitializationOptions): Promise<ActiveAdaptiveBackend> {
    options.signal.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP activ");
    }

    const active = this.getActiveEngine();
    if (active && active.getStatus().ready && this.activeBackend) {
      return this.activeBackend;
    }

    const report = await this.probeCapabilities();
    options.signal.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP activ");
    }

    if (report.recommendedEngine === "unavailable") {
      this.activeBackend = null;
      this.fallbackReason = report.reasons.join(" ");
      throw new Error(report.reasons.join(" ") || "Niciun motor local compatibil.");
    }

    if (report.recommendedEngine === "webgpu-webllm") {
      this.activeBackend = "webgpu-webllm";
      this.fallbackReason = null;
      try {
        await this.webllm.initialize(options);
        return "webgpu-webllm";
      } catch (err) {
        if (isAbortLike(err) || isDownloadAuthError(err)) {
          throw err;
        }
        if (!report.fallbackAvailable) {
          throw err;
        }
        const errMsg = err instanceof Error ? err.message : String(err);
        this.fallbackReason = `Fallback la CPU/WASM după eșecul WebGPU: ${errMsg}`;
        this.activeBackend = "cpu-wasm-transformers";
        await this.cpuWasm.initialize(options);
        return "cpu-wasm-transformers";
      }
    }

    // Fallback automat la CPU/WASM când WebGPU lipsește sau e incompatibil
    this.activeBackend = "cpu-wasm-transformers";
    this.fallbackReason =
      report.webgpu.incompatibilities.join(" ") ||
      "WebGPU indisponibil; selectat motorul CPU/WASM Transformers.js.";
    await this.cpuWasm.initialize(options);
    return "cpu-wasm-transformers";
  }

  async generate(
    message: string,
    history: LLMMessage[],
    options: LLMGenerationOptions
  ): Promise<LLMResult> {
    options.signal.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP activ");
    }

    const active = this.getActiveEngine();
    if (!active) {
      throw new Error("AP Adaptive Runtime neinițializat");
    }

    return active.generate(message, history, options);
  }

  getStatus(): AdaptiveRuntimeStatus {
    const active = this.getActiveEngine();
    if (active) {
      const s = active.getStatus();
      return {
        backend: this.activeBackend,
        status: s.status,
        model: s.model,
        ready: s.ready,
        processing: s.processing,
        halted: globalStop.isHalted(),
        localInference: true,
        fallbackReason: this.fallbackReason,
        capabilities: this.capabilities,
      };
    }

    const capabilities = this.capabilities;
    const unsupported =
      capabilities !== null && capabilities.recommendedEngine === "unavailable";
    return {
      backend: null,
      status: globalStop.isHalted()
        ? "stopped"
        : unsupported
          ? "unsupported"
          : "not-installed",
      model: null,
      ready: false,
      processing: false,
      halted: globalStop.isHalted(),
      localInference: true,
      fallbackReason: this.fallbackReason,
      capabilities,
    };
  }

  stop(): void {
    this.webllm.stop();
    this.cpuWasm.stop();
  }

  async unload(): Promise<void> {
    await Promise.allSettled([this.webllm.unload(), this.cpuWasm.unload()]);
  }

  dispose(): void {
    this.stop();
    this.unsubscribe();
  }
}

export const adaptiveRuntime = new AdaptiveLLMRuntime();
