import { prebuiltAppConfig } from "@mlc-ai/web-llm";
import { WEBLLM_CONFIG } from "./webllm-config";
import type { WebGPUHardwareReport, WebLLMMemorySnapshot } from "./llm-contract";

export interface GPUAdapterLike {
  features: { has(name: string): boolean };
  limits: {
    maxBufferSize: number;
    maxStorageBufferBindingSize: number;
    maxComputeWorkgroupStorageSize: number;
    maxComputeInvocationsPerWorkgroup: number;
  };
  info?: {
    vendor?: string;
    architecture?: string;
    device?: string;
    description?: string;
  };
  isFallbackAdapter?: boolean;
  requestDevice?: () => Promise<{ destroy?: () => void }>;
  requestAdapterInfo?: () => Promise<{
    vendor?: string;
    architecture?: string;
    device?: string;
    description?: string;
  }>;
}

export interface WebGPUProbeEnv {
  isWindowAvailable: boolean;
  isSecureContext: boolean;
  gpu: {
    requestAdapter(options?: {
      powerPreference?: "low-power" | "high-performance";
    }): Promise<GPUAdapterLike | null>;
  } | null;
  deviceMemoryGB: number | null;
  hardwareConcurrency: number | null;
  estimateStorage: (() => Promise<{ usage?: number; quota?: number }>) | null;
  readJsHeap: (() => { usedJSHeapSize: number; totalJSHeapSize: number } | null) | null;
}

const MIN_REQUIRED_BUFFER_MB = 128;
const MIN_RECOMMENDED_STORAGE_MB = 750;

function toMB(bytes: number): number {
  return Number((bytes / (1024 * 1024)).toFixed(2));
}

function resolveDefaultEnv(): WebGPUProbeEnv {
  const hasWindow = typeof window !== "undefined";
  const nav =
    typeof navigator !== "undefined"
      ? (navigator as Navigator & {
          deviceMemory?: number;
          gpu?: WebGPUProbeEnv["gpu"];
        })
      : undefined;

  const perf =
    typeof performance !== "undefined"
      ? (performance as Performance & {
          memory?: { usedJSHeapSize: number; totalJSHeapSize: number };
        })
      : undefined;

  return {
    isWindowAvailable: hasWindow,
    isSecureContext: hasWindow ? Boolean(window.isSecureContext) : false,
    gpu: nav?.gpu ?? null,
    deviceMemoryGB: typeof nav?.deviceMemory === "number" ? nav.deviceMemory : null,
    hardwareConcurrency:
      typeof nav?.hardwareConcurrency === "number" ? nav.hardwareConcurrency : null,
    estimateStorage: nav?.storage?.estimate
      ? () => nav.storage.estimate()
      : null,
    readJsHeap: perf?.memory ? () => perf.memory ?? null : null,
  };
}

export async function probeWebGPUAndHardware(options?: {
  env?: Partial<WebGPUProbeEnv>;
}): Promise<WebGPUHardwareReport> {
  const defaults = resolveDefaultEnv();
  const env: WebGPUProbeEnv = {
    ...defaults,
    ...options?.env,
  };

  const incompatibilities: string[] = [];
  const warnings: string[] = [];

  let storageEstimateMB: WebGPUHardwareReport["storageEstimateMB"] = {
    usageMB: null,
    quotaMB: null,
    availableMB: null,
  };

  if (env.estimateStorage) {
    try {
      const est = await env.estimateStorage();
      const usageMB = typeof est.usage === "number" ? toMB(est.usage) : null;
      const quotaMB = typeof est.quota === "number" ? toMB(est.quota) : null;
      const availableMB =
        usageMB !== null && quotaMB !== null
          ? Number(Math.max(0, quotaMB - usageMB).toFixed(2))
          : null;
      storageEstimateMB = { usageMB, quotaMB, availableMB };
      if (availableMB !== null && availableMB < MIN_RECOMMENDED_STORAGE_MB) {
        warnings.push(
          `Spațiu de stocare disponibil redus (${availableMB} MB; recomandat >= ${MIN_RECOMMENDED_STORAGE_MB} MB pentru cache-ul Qwen3).`
        );
      }
    } catch {
      // Storage API indisponibil sau restricționat
    }
  }

  if (!env.isWindowAvailable) {
    incompatibilities.push("Mediul browser nu este activ (fără context DOM/Window).");
  } else if (!env.isSecureContext) {
    incompatibilities.push("Context nesigur: WebGPU necesită HTTPS sau localhost.");
  }

  const webgpuAvailable = Boolean(env.gpu);
  if (!webgpuAvailable) {
    incompatibilities.push("API-ul WebGPU (navigator.gpu) nu este disponibil pe acest dispozitiv/browser.");
  }

  let adapter: GPUAdapterLike | null = null;
  if (env.isSecureContext && env.gpu) {
    try {
      adapter =
        (await env.gpu.requestAdapter({ powerPreference: "high-performance" })) ??
        (await env.gpu.requestAdapter());
    } catch (err) {
      incompatibilities.push(
        `Eroare la solicitarea adaptorului WebGPU: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    if (!adapter && incompatibilities.length === 0) {
      incompatibilities.push("Nu există niciun adaptor GPU WebGPU disponibil.");
    }
  }

  let shaderF16 = false;
  let isFallbackAdapter = false;
  let deviceCreationOk = false;
  let adapterInfo: WebGPUHardwareReport["adapterInfo"] = null;
  let limits: WebGPUHardwareReport["limits"] = null;

  if (adapter) {
    shaderF16 = Boolean(adapter.features?.has("shader-f16"));
    isFallbackAdapter = Boolean(adapter.isFallbackAdapter);

    const rawInfo =
      adapter.info ??
      (typeof adapter.requestAdapterInfo === "function"
        ? await adapter.requestAdapterInfo().catch(() => null)
        : null);

    if (rawInfo) {
      adapterInfo = {
        vendor: String(rawInfo.vendor ?? "necunoscut"),
        architecture: String(rawInfo.architecture ?? "necunoscut"),
        device: String(rawInfo.device ?? "necunoscut"),
        description: String(rawInfo.description ?? "necunoscut"),
      };
    }

    if (adapter.limits) {
      const maxBufferSizeMB = toMB(adapter.limits.maxBufferSize);
      const maxStorageBufferBindingSizeMB = toMB(
        adapter.limits.maxStorageBufferBindingSize
      );
      limits = {
        maxBufferSizeMB,
        maxStorageBufferBindingSizeMB,
        maxComputeWorkgroupStorageSize:
          adapter.limits.maxComputeWorkgroupStorageSize,
        maxComputeInvocationsPerWorkgroup:
          adapter.limits.maxComputeInvocationsPerWorkgroup,
      };

      if (maxBufferSizeMB < MIN_REQUIRED_BUFFER_MB) {
        incompatibilities.push(
          `Limită GPU maxBufferSize insuficientă (${maxBufferSizeMB} MB < ${MIN_REQUIRED_BUFFER_MB} MB).`
        );
      }
      if (maxStorageBufferBindingSizeMB < MIN_REQUIRED_BUFFER_MB) {
        incompatibilities.push(
          `Limită GPU maxStorageBufferBindingSize insuficientă (${maxStorageBufferBindingSizeMB} MB < ${MIN_REQUIRED_BUFFER_MB} MB).`
        );
      }
    }

    if (typeof adapter.requestDevice === "function") {
      try {
        const device = await adapter.requestDevice();
        deviceCreationOk = true;
        device?.destroy?.();
      } catch (err) {
        incompatibilities.push(
          `Driverul GPU a refuzat crearea GPUDevice: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    } else {
      deviceCreationOk = true;
    }

    if (isFallbackAdapter) {
      warnings.push(
        "Adaptorul WebGPU detectat este software/fallback; inferența Qwen3 poate fi foarte lentă."
      );
    }

    if (!shaderF16) {
      warnings.push(
        "GPU-ul nu suportă extensia shader-f16; se folosește varianta Qwen3-0.6B-q4f32_1-MLC cu consum mai mare de memorie."
      );
    }
  }

  const selectedModel = shaderF16
    ? WEBLLM_CONFIG.modelFP16
    : WEBLLM_CONFIG.modelFP32;

  const modelRecord = prebuiltAppConfig.model_list.find(
    (record) => record.model_id === selectedModel
  );
  if (!modelRecord) {
    incompatibilities.push(`Modelul ${selectedModel} lipsește din prebuiltAppConfig.`);
  }

  const estimatedVRAMMB =
    modelRecord?.vram_required_MB ??
    (shaderF16
      ? WEBLLM_CONFIG.estimatedVRAMFP16MB
      : WEBLLM_CONFIG.estimatedVRAMFP32MB);

  if (env.deviceMemoryGB !== null) {
    if (env.deviceMemoryGB <= 2) {
      incompatibilities.push(
        `Memorie RAM raportată insuficientă (${env.deviceMemoryGB} GB <= 2 GB) pentru rularea Qwen3 (${estimatedVRAMMB} MB estimați).`
      );
    } else if (env.deviceMemoryGB <= 4 && !shaderF16) {
      warnings.push(
        `RAM limitat (${env.deviceMemoryGB} GB) cu model FP32 (~${Math.round(estimatedVRAMMB)} MB); risc ridicat de presiune pe memorie.`
      );
    }
  }

  const compatible =
    env.isWindowAvailable &&
    env.isSecureContext &&
    webgpuAvailable &&
    adapter !== null &&
    deviceCreationOk &&
    incompatibilities.length === 0;

  return {
    checkedAt: Date.now(),
    webgpuAvailable,
    secureContext: env.isSecureContext,
    adapterAvailable: adapter !== null,
    deviceCreationOk,
    shaderF16,
    isFallbackAdapter,
    compatible,
    selectedModel,
    estimatedVRAMMB,
    adapterInfo,
    limits,
    deviceMemoryGB: env.deviceMemoryGB,
    hardwareConcurrency: env.hardwareConcurrency,
    storageEstimateMB,
    incompatibilities,
    warnings,
  };
}

export async function captureWebLLMMemorySnapshot(
  hardware?: WebGPUHardwareReport | null,
  envOverrides?: Partial<WebGPUProbeEnv>
): Promise<WebLLMMemorySnapshot> {
  const env = { ...resolveDefaultEnv(), ...envOverrides };
  const heap = env.readJsHeap?.() ?? null;

  let storageUsageMB: number | null = hardware?.storageEstimateMB.usageMB ?? null;
  let storageQuotaMB: number | null = hardware?.storageEstimateMB.quotaMB ?? null;

  if (env.estimateStorage) {
    try {
      const est = await env.estimateStorage();
      if (typeof est.usage === "number") storageUsageMB = toMB(est.usage);
      if (typeof est.quota === "number") storageQuotaMB = toMB(est.quota);
    } catch {
      // Păstrăm valorile anterioare
    }
  }

  return {
    jsHeapUsedMB: heap ? toMB(heap.usedJSHeapSize) : null,
    jsHeapTotalMB: heap ? toMB(heap.totalJSHeapSize) : null,
    deviceMemoryGB: hardware?.deviceMemoryGB ?? env.deviceMemoryGB,
    estimatedVRAMMB: hardware?.estimatedVRAMMB ?? null,
    maxStorageBufferBindingSizeMB:
      hardware?.limits?.maxStorageBufferBindingSizeMB ?? null,
    storageUsageMB,
    storageQuotaMB,
  };
}
