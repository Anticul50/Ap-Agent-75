export interface LLMMessage {
  role: "user" | "assistant";
  content: string;
}

export type LLMStatus =
  | "not-installed"
  | "loading"
  | "ready"
  | "generating"
  | "stopped"
  | "unsupported"
  | "error";

export interface LLMInitializationOptions {
  allowDownload: boolean;
  signal: AbortSignal;
  onProgress?: (
    progress: number,
    message: string
  ) => void;
}

export interface LLMGenerationOptions {
  signal: AbortSignal;
  onPartial?: (text: string) => void;
  memoryContext?: string;
}

export interface WebLLMMemorySnapshot {
  jsHeapUsedMB: number | null;
  jsHeapTotalMB: number | null;
  deviceMemoryGB: number | null;
  estimatedVRAMMB: number | null;
  maxStorageBufferBindingSizeMB: number | null;
  storageUsageMB: number | null;
  storageQuotaMB: number | null;
}

export interface WebGPUHardwareReport {
  checkedAt: number;
  webgpuAvailable: boolean;
  secureContext: boolean;
  adapterAvailable: boolean;
  deviceCreationOk: boolean;
  shaderF16: boolean;
  isFallbackAdapter: boolean;
  compatible: boolean;
  selectedModel: string;
  estimatedVRAMMB: number;
  adapterInfo: {
    vendor: string;
    architecture: string;
    device: string;
    description: string;
  } | null;
  limits: {
    maxBufferSizeMB: number;
    maxStorageBufferBindingSizeMB: number;
    maxComputeWorkgroupStorageSize: number;
    maxComputeInvocationsPerWorkgroup: number;
  } | null;
  deviceMemoryGB: number | null;
  hardwareConcurrency: number | null;
  storageEstimateMB: {
    usageMB: number | null;
    quotaMB: number | null;
    availableMB: number | null;
  };
  incompatibilities: string[];
  warnings: string[];
}

export interface LLMResult {
  text: string;
  model: string;
  durationMs: number;
  firstTokenMs: number | null;
  localInference: true;
  promptTokens?: number | null;
  completionTokens?: number | null;
  prefillTokensPerSec?: number | null;
  decodeTokensPerSec?: number | null;
  runtimeStatsText?: string | null;
  memorySnapshot?: WebLLMMemorySnapshot | null;
}
