import {
  probeWebGPUAndHardware,
  type WebGPUProbeEnv,
} from "../llm/webllm-hardware";
import type { WebGPUHardwareReport } from "../llm/llm-contract";
import {
  detectMobileDeviceProfile,
  probeCurrentEnvironment,
  type DeviceTier,
  type MobileEnvironmentProbe,
} from "../memory/memory-mobile";

export type AdaptiveEngineKind =
  | "webgpu-webllm"
  | "cpu-wasm-transformers"
  | "unavailable";

export interface WasmCapabilityReport {
  supported: boolean;
  simdSupported: boolean;
  threadsSupported: boolean;
  crossOriginIsolated: boolean;
  recommendedThreads: number;
  runtimeAssetsPath: string;
  recommendedCpuModel: string;
  recommendedCpuDtype: "q4" | "q8";
  compatibleForLocalLLM: boolean;
  incompatibilities: string[];
  warnings: string[];
}

export interface DeviceCapabilitiesReport {
  checkedAt: number;
  platform: {
    isWindowAvailable: boolean;
    isMobile: boolean;
    isConstrainedRam: boolean;
    tier: DeviceTier;
    deviceMemoryGB: number | null;
    hardwareConcurrency: number | null;
    userAgent: string;
    onLine: boolean;
    saveData: boolean;
  };
  webgpu: WebGPUHardwareReport;
  wasm: WasmCapabilityReport;
  recommendedEngine: AdaptiveEngineKind;
  fallbackAvailable: boolean;
  reasons: string[];
}

export interface DeviceCapabilityProbeEnv {
  webgpu?: Partial<WebGPUProbeEnv>;
  mobile?: MobileEnvironmentProbe;
  wasmSupported?: boolean;
  simdSupported?: boolean;
  sharedArrayBufferAvailable?: boolean;
  crossOriginIsolated?: boolean;
}

export const CPU_WASM_DEFAULT_MODEL = "onnx-community/Qwen3-0.6B-ONNX";
export const CPU_WASM_COMPACT_MODEL = "onnx-community/SmolLM2-135M-Instruct-ONNX";
export const TRANSFORMERS_WASM_RUNTIME_PATH = "models/transformers-runtime/";

// Modul WebAssembly minimal valid care folosește instrucțiunea SIMD v128.const
const WASM_SIMD_PROBE_BYTES = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
  0x01, 0x05, 0x01, 0x60, 0x00, 0x01, 0x7b,
  0x03, 0x02, 0x01, 0x00,
  0x0a, 0x16, 0x01, 0x14, 0x00, 0xfd, 0x0c,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x0b,
]);

export function checkWasmSimdSupport(): boolean {
  if (
    typeof WebAssembly !== "object" ||
    typeof WebAssembly.validate !== "function"
  ) {
    return false;
  }
  try {
    return WebAssembly.validate(WASM_SIMD_PROBE_BYTES);
  } catch {
    return false;
  }
}

export function probeWasmCapabilities(options?: {
  deviceMemoryGB?: number | null;
  hardwareConcurrency?: number | null;
  isConstrainedRam?: boolean;
  overrides?: Pick<
    DeviceCapabilityProbeEnv,
    | "wasmSupported"
    | "simdSupported"
    | "sharedArrayBufferAvailable"
    | "crossOriginIsolated"
  >;
}): WasmCapabilityReport {
  const overrides = options?.overrides ?? {};
  const supported =
    overrides.wasmSupported ??
    (typeof WebAssembly === "object" &&
      typeof WebAssembly.instantiate === "function");
  const simdSupported =
    overrides.simdSupported ?? (supported ? checkWasmSimdSupport() : false);
  const crossOriginIsolated =
    overrides.crossOriginIsolated ??
    (typeof globalThis !== "undefined" &&
      "crossOriginIsolated" in globalThis &&
      Boolean((globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated));
  const sharedArrayBufferAvailable =
    overrides.sharedArrayBufferAvailable ??
    typeof SharedArrayBuffer !== "undefined";
  const threadsSupported = Boolean(
    supported && sharedArrayBufferAvailable && crossOriginIsolated
  );

  const cores = options?.hardwareConcurrency ?? null;
  const memGB = options?.deviceMemoryGB ?? null;
  const isConstrainedRam = Boolean(options?.isConstrainedRam);

  const incompatibilities: string[] = [];
  const warnings: string[] = [];

  if (!supported) {
    incompatibilities.push(
      "Motorul WebAssembly nu este suportat în acest mediu de execuție."
    );
  } else if (!simdSupported) {
    warnings.push(
      "WASM SIMD (v128) nu este disponibil; inferența CPU/WASM va fi semnificativ mai lentă."
    );
  }

  if (!threadsSupported) {
    warnings.push(
      "Multi-threading WASM indisponibil (necesită SharedArrayBuffer și crossOriginIsolated); execuția va rula pe 1 thread."
    );
  }

  if (memGB !== null && memGB < 1.5) {
    incompatibilities.push(
      `Memorie RAM prea mică (${memGB} GB < 1.5 GB) pentru inferență generativă CPU/WASM stabilă.`
    );
  } else if (memGB !== null && memGB <= 4) {
    warnings.push(
      `RAM limitat (${memGB} GB): se recomandă model cuantizat compact pentru CPU/WASM.`
    );
  }

  const recommendedThreads = !threadsSupported
    ? 1
    : cores !== null && cores >= 4
      ? Math.min(4, Math.max(2, Math.floor(cores / 2)))
      : 2;

  const recommendedCpuModel =
    isConstrainedRam || (memGB !== null && memGB <= 4)
      ? CPU_WASM_COMPACT_MODEL
      : CPU_WASM_DEFAULT_MODEL;

  return {
    supported,
    simdSupported,
    threadsSupported,
    crossOriginIsolated,
    recommendedThreads,
    runtimeAssetsPath: TRANSFORMERS_WASM_RUNTIME_PATH,
    recommendedCpuModel,
    recommendedCpuDtype: "q4",
    compatibleForLocalLLM: supported && incompatibilities.length === 0,
    incompatibilities,
    warnings,
  };
}

export async function detectDeviceCapabilities(
  env: DeviceCapabilityProbeEnv = {}
): Promise<DeviceCapabilitiesReport> {
  const mobileProbe = env.mobile ?? probeCurrentEnvironment();
  const profile = detectMobileDeviceProfile(mobileProbe);

  const webgpu = await probeWebGPUAndHardware({
    env: {
      ...(env.webgpu ?? {}),
      deviceMemoryGB:
        env.webgpu?.deviceMemoryGB !== undefined
          ? env.webgpu.deviceMemoryGB
          : profile.deviceMemoryGB,
      hardwareConcurrency:
        env.webgpu?.hardwareConcurrency !== undefined
          ? env.webgpu.hardwareConcurrency
          : profile.hardwareConcurrency,
    },
  });

  const wasm = probeWasmCapabilities({
    deviceMemoryGB: webgpu.deviceMemoryGB ?? profile.deviceMemoryGB,
    hardwareConcurrency: webgpu.hardwareConcurrency ?? profile.hardwareConcurrency,
    isConstrainedRam: profile.isConstrainedRam,
    overrides: env,
  });

  const reasons: string[] = [];
  let recommendedEngine: AdaptiveEngineKind = "unavailable";

  if (webgpu.compatible) {
    recommendedEngine = "webgpu-webllm";
    reasons.push(
      `WebGPU compatibil (${webgpu.selectedModel}, shader-f16=${webgpu.shaderF16}).`
    );
  } else if (wasm.compatibleForLocalLLM) {
    recommendedEngine = "cpu-wasm-transformers";
    reasons.push(
      `WebGPU indisponibil sau incompatibil (${webgpu.incompatibilities.join(" ") || "fără adaptor"}); selectat fallback CPU/WASM Transformers.js (${wasm.recommendedCpuModel}).`
    );
  } else {
    recommendedEngine = "unavailable";
    reasons.push(
      `Niciun motor local compatibil: WebGPU (${webgpu.incompatibilities.join(" ")}) și CPU/WASM (${wasm.incompatibilities.join(" ")}).`
    );
  }

  return {
    checkedAt: Date.now(),
    platform: {
      isWindowAvailable: env.webgpu?.isWindowAvailable ?? typeof window !== "undefined",
      isMobile: profile.isMobile,
      isConstrainedRam: profile.isConstrainedRam,
      tier: profile.tier,
      deviceMemoryGB: webgpu.deviceMemoryGB ?? profile.deviceMemoryGB,
      hardwareConcurrency:
        webgpu.hardwareConcurrency ?? profile.hardwareConcurrency,
      userAgent: mobileProbe.userAgent ?? "",
      onLine: profile.onLine,
      saveData: profile.saveData,
    },
    webgpu,
    wasm,
    recommendedEngine,
    fallbackAvailable: wasm.compatibleForLocalLLM,
    reasons,
  };
}
