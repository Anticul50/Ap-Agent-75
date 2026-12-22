/**
 * AP AGENT — AP MODEL REGISTRY SPECIFICATION & BRIDGE (APS-REGISTRY-014)
 *
 * Implements the TypeScript specification, hardware compatibility evaluator,
 * URL allowlist validator, and initial catalog descriptors for APModelRegistry (module 014).
 *
 * Note: The corresponding Kotlin module (`com.accesspower.aura.voice.APModelRegistry`)
 * is an Android architecture specification and has not been compiled with Gradle or
 * executed on Android hardware in this workspace. Artifact SHA-256 checksums and exact
 * byte sizes are intentionally omitted where not independently verified.
 */

export type APModelCategory =
  | "SPEECH_RECOGNITION"
  | "SPEECH_SYNTHESIS"
  | "PHONEMIZATION"
  | "VOICE_ACTIVITY"
  | "SPEECH_DENOISING"
  | "KEYWORD_SPOTTING"
  | "LANGUAGE_MODEL"
  | "EMBEDDING"
  | "MULTIMODAL"
  | "AUDIO_PROCESSING";

export type APModelExecution = "LOCAL" | "CLOUD" | "HYBRID";

export type APModelFormat =
  | "ONNX"
  | "GGUF"
  | "TFLITE"
  | "SAFETENSORS"
  | "BIN"
  | "NATIVE"
  | "REMOTE_API";

export type APModelQuantization =
  | "FP32"
  | "FP16"
  | "BF16"
  | "INT8"
  | "INT4"
  | "Q8"
  | "Q6"
  | "Q5"
  | "Q4"
  | "UNKNOWN";

export type APModelStatus =
  | "REGISTERED"
  | "NOT_INSTALLED"
  | "DOWNLOADING"
  | "VERIFYING"
  | "INSTALLED"
  | "AVAILABLE"
  | "INCOMPATIBLE"
  | "UPDATE_AVAILABLE"
  | "CORRUPTED"
  | "DISABLED"
  | "ERROR";

export interface APModelArtifact {
  fileName: string;
  downloadUrl: string | null;
  sha256: string | null;
  sizeBytes: number | null;
  required: boolean;
}

export interface APModelLicense {
  spdxId: string;
  commercialAllowed: boolean;
  requiresAttribution: boolean;
  reviewed: boolean;
  notes: string | null;
}

export interface APModelRequirements {
  minRamMb: number;
  recommendedRamMb: number;
  minStorageMb: number;
  requiresGpu: boolean;
  requiresNpu: boolean;
  supportedAbis: string[];
}

export interface APModelDescriptor {
  id: string;
  name: string;
  version: string;
  provider: string;
  category: APModelCategory;
  execution: APModelExecution;
  format: APModelFormat;
  quantization: APModelQuantization;
  language: string;
  description: string;
  artifacts: APModelArtifact[];
  requirements: APModelRequirements;
  license: APModelLicense;
  remoteModelId: string | null;
  gatewayEndpoint: string | null;
  costPerUseEUR: number;
  costPerHourUSD: number | null;
  enabledByDefault: boolean;
  priority: number;
  capabilities: string[];
  tags: string[];
}

export interface APRegisteredModel {
  descriptor: APModelDescriptor;
  status: APModelStatus;
  localDirectory: string | null;
  installedVersion: string | null;
  installedBytes: number;
  verifiedSha256: boolean;
  compatible: boolean;
  compatibilityReason: string | null;
  lastCheckedAtMs: number;
  lastError: string | null;
}

export interface APDeviceProfile {
  totalRamMb: number;
  freeStorageMb: number;
  primaryAbi: string;
  supportedAbis: string[];
  sdkInt: number;
  modelName: string;
}

export interface APModelCompatibility {
  compatible: boolean;
  warning: string | null;
  reason: string;
}

export interface APModelDownloadProgress {
  modelId: string;
  fileName: string;
  bytesDownloaded: number;
  totalBytes: number;
  percent: number;
}

export const ALLOWED_MODEL_DOWNLOAD_HOSTS: readonly string[] = [
  "github.com",
  "huggingface.co",
  "release-assets.githubusercontent.com",
  "objects.githubusercontent.com",
  "cdn-lfs.huggingface.co",
  "cas-bridge.xethub.hf.co",
];

export const MODEL_REGISTRY_STORAGE_LAYOUT = {
  rootFolder: "ap-model-registry",
  manifestFile: "registry_manifest.json",
  modelsFolder: "models",
  tempFolder: "tmp",
} as const;

export const INITIAL_MODEL_CATALOG_DESCRIPTORS: readonly APModelDescriptor[] = [
  {
    id: "piper-mihai-ro-medium",
    name: "Piper Mihai RO Medium",
    version: "1.0.0",
    provider: "Piper / Sherpa-ONNX",
    category: "SPEECH_SYNTHESIS",
    execution: "LOCAL",
    format: "ONNX",
    quantization: "FP32",
    language: "ro-RO",
    description: "Sinteză vocală neuronală offline pentru limba română (voce masculină Mihai).",
    artifacts: [],
    requirements: {
      minRamMb: 2048,
      recommendedRamMb: 4096,
      minStorageMb: 120,
      requiresGpu: false,
      requiresNpu: false,
      supportedAbis: ["arm64-v8a", "armeabi-v7a", "x86_64"],
    },
    license: {
      spdxId: "MIT",
      commercialAllowed: true,
      requiresAttribution: true,
      reviewed: true,
      notes: "Model VITS Piper Mihai integrat cu modulul 003.",
    },
    remoteModelId: null,
    gatewayEndpoint: null,
    costPerUseEUR: 0.0,
    costPerHourUSD: null,
    enabledByDefault: true,
    priority: 100,
    capabilities: ["tts", "offline", "ro-RO", "streaming-chunks"],
    tags: ["tts", "piper", "mihai", "romanian", "local"],
  },
  {
    id: "sherpa-whisper-base-int8",
    name: "Sherpa-ONNX Whisper Base INT8",
    version: "1.0.0",
    provider: "Sherpa-ONNX / OpenAI Whisper",
    category: "SPEECH_RECOGNITION",
    execution: "LOCAL",
    format: "ONNX",
    quantization: "INT8",
    language: "ro",
    description: "Recunoaștere vocală locală rapidă pentru dispozitive cu resurse standard.",
    artifacts: [],
    requirements: {
      minRamMb: 3072,
      recommendedRamMb: 4096,
      minStorageMb: 250,
      requiresGpu: false,
      requiresNpu: false,
      supportedAbis: ["arm64-v8a", "armeabi-v7a", "x86_64"],
    },
    license: {
      spdxId: "MIT",
      commercialAllowed: true,
      requiresAttribution: true,
      reviewed: true,
      notes: "Conversie ONNX INT8 prin k2-fsa/sherpa-onnx.",
    },
    remoteModelId: null,
    gatewayEndpoint: null,
    costPerUseEUR: 0.0,
    costPerHourUSD: null,
    enabledByDefault: true,
    priority: 85,
    capabilities: ["stt", "offline", "multilingual"],
    tags: ["stt", "whisper", "base", "int8", "local"],
  },
  {
    id: "sherpa-whisper-small-int8",
    name: "Sherpa-ONNX Whisper Small INT8",
    version: "1.0.0",
    provider: "Sherpa-ONNX / OpenAI Whisper",
    category: "SPEECH_RECOGNITION",
    execution: "LOCAL",
    format: "ONNX",
    quantization: "INT8",
    language: "ro",
    description: "Recunoaștere vocală locală de acuratețe superioară pentru dispozitive cu RAM extins.",
    artifacts: [],
    requirements: {
      minRamMb: 4096,
      recommendedRamMb: 6144,
      minStorageMb: 550,
      requiresGpu: false,
      requiresNpu: false,
      supportedAbis: ["arm64-v8a", "armeabi-v7a", "x86_64"],
    },
    license: {
      spdxId: "MIT",
      commercialAllowed: true,
      requiresAttribution: true,
      reviewed: true,
      notes: "Conversie ONNX INT8 prin k2-fsa/sherpa-onnx.",
    },
    remoteModelId: null,
    gatewayEndpoint: null,
    costPerUseEUR: 0.0,
    costPerHourUSD: null,
    enabledByDefault: false,
    priority: 90,
    capabilities: ["stt", "offline", "multilingual", "high-accuracy"],
    tags: ["stt", "whisper", "small", "int8", "local"],
  },
  {
    id: "silero-vad-v5",
    name: "Silero VAD v5",
    version: "5.0.0",
    provider: "Silero Team / Sherpa-ONNX",
    category: "VOICE_ACTIVITY",
    execution: "LOCAL",
    format: "ONNX",
    quantization: "FP32",
    language: "universal",
    description: "Detector neuronal de activitate vocală cu latență ultra-redusă (modulul 004).",
    artifacts: [],
    requirements: {
      minRamMb: 1024,
      recommendedRamMb: 2048,
      minStorageMb: 20,
      requiresGpu: false,
      requiresNpu: false,
      supportedAbis: ["arm64-v8a", "armeabi-v7a", "x86_64"],
    },
    license: {
      spdxId: "MIT",
      commercialAllowed: true,
      requiresAttribution: true,
      reviewed: true,
      notes: "Licență MIT permisivă pentru utilizare offline.",
    },
    remoteModelId: null,
    gatewayEndpoint: null,
    costPerUseEUR: 0.0,
    costPerHourUSD: null,
    enabledByDefault: true,
    priority: 100,
    capabilities: ["vad", "offline", "streaming", "low-latency"],
    tags: ["vad", "silero", "local"],
  },
  {
    id: "gtcrn-denoiser",
    name: "GTCRN Speech Denoiser",
    version: "1.0.0",
    provider: "Sherpa-ONNX / GTCRN",
    category: "SPEECH_DENOISING",
    execution: "LOCAL",
    format: "ONNX",
    quantization: "FP32",
    language: "universal",
    description: "Supresor neuronal de zgomot ambiental optimizat pentru consum minim CPU (modulul 005).",
    artifacts: [],
    requirements: {
      minRamMb: 2048,
      recommendedRamMb: 3072,
      minStorageMb: 30,
      requiresGpu: false,
      requiresNpu: false,
      supportedAbis: ["arm64-v8a", "armeabi-v7a", "x86_64"],
    },
    license: {
      spdxId: "MIT",
      commercialAllowed: true,
      requiresAttribution: true,
      reviewed: true,
      notes: "Model ușor GTCRN pentru filtrare continuă în timp real.",
    },
    remoteModelId: null,
    gatewayEndpoint: null,
    costPerUseEUR: 0.0,
    costPerHourUSD: null,
    enabledByDefault: true,
    priority: 95,
    capabilities: ["denoiser", "offline", "real-time"],
    tags: ["denoiser", "gtcrn", "audio", "local"],
  },
  {
    id: "dpdfnet-denoiser",
    name: "DPDFNet Speech Denoiser",
    version: "1.0.0",
    provider: "Sherpa-ONNX / DPDFNet",
    category: "SPEECH_DENOISING",
    execution: "LOCAL",
    format: "ONNX",
    quantization: "FP32",
    language: "universal",
    description: "Supresor neuronal avansat pentru medii foarte zgomotoase (modulul 005).",
    artifacts: [],
    requirements: {
      minRamMb: 3072,
      recommendedRamMb: 4096,
      minStorageMb: 60,
      requiresGpu: false,
      requiresNpu: false,
      supportedAbis: ["arm64-v8a", "armeabi-v7a", "x86_64"],
    },
    license: {
      spdxId: "Apache-2.0",
      commercialAllowed: true,
      requiresAttribution: true,
      reviewed: true,
      notes: "Variantă de precizie ridicată pentru medii dificile.",
    },
    remoteModelId: null,
    gatewayEndpoint: null,
    costPerUseEUR: 0.0,
    costPerHourUSD: null,
    enabledByDefault: false,
    priority: 80,
    capabilities: ["denoiser", "offline", "high-noise-suppression"],
    tags: ["denoiser", "dpdfnet", "audio", "local"],
  },
  {
    id: "sherpa-kws-zipformer-ro",
    name: "Sherpa-ONNX Keyword Spotter (Zipformer2)",
    version: "1.0.0",
    provider: "Sherpa-ONNX",
    category: "KEYWORD_SPOTTING",
    execution: "LOCAL",
    format: "ONNX",
    quantization: "INT8",
    language: "ro",
    description: "Activare vocală locală ('Hei, AP!', 'Hei, AURA!') prin transducer Zipformer2 (modulul 008).",
    artifacts: [],
    requirements: {
      minRamMb: 2048,
      recommendedRamMb: 4096,
      minStorageMb: 120,
      requiresGpu: false,
      requiresNpu: false,
      supportedAbis: ["arm64-v8a", "armeabi-v7a", "x86_64"],
    },
    license: {
      spdxId: "Apache-2.0",
      commercialAllowed: true,
      requiresAttribution: true,
      reviewed: false,
      notes: "Necesită validare fonetică dedicată pentru expresiile în limba română.",
    },
    remoteModelId: null,
    gatewayEndpoint: null,
    costPerUseEUR: 0.0,
    costPerHourUSD: null,
    enabledByDefault: false,
    priority: 85,
    capabilities: ["kws", "wake-word", "offline"],
    tags: ["kws", "zipformer2", "wake-word", "romanian", "local"],
  },
  {
    id: "groq-whisper-large-v3-turbo",
    name: "Groq Whisper Large V3 Turbo",
    version: "v3-turbo",
    provider: "Groq",
    category: "SPEECH_RECOGNITION",
    execution: "CLOUD",
    format: "REMOTE_API",
    quantization: "FP16",
    language: "ro",
    description: "Transcriere vocală cloud de înaltă precizie pentru comenzi complexe și dictare lungă (modulul 012).",
    artifacts: [],
    requirements: {
      minRamMb: 0,
      recommendedRamMb: 0,
      minStorageMb: 0,
      requiresGpu: false,
      requiresNpu: false,
      supportedAbis: ["arm64-v8a", "armeabi-v7a", "x86_64"],
    },
    license: {
      spdxId: "Apache-2.0 / Groq Cloud ToS",
      commercialAllowed: true,
      requiresAttribution: true,
      reviewed: true,
      notes: "Necesită autorizare AP Cost Guard înainte de fiecare sesiune cloud.",
    },
    remoteModelId: "whisper-large-v3-turbo",
    gatewayEndpoint: "/api/voice/stt",
    costPerUseEUR: 0.0,
    costPerHourUSD: 0.04,
    enabledByDefault: true,
    priority: 95,
    capabilities: ["stt", "cloud", "high-accuracy", "ro"],
    tags: ["stt", "groq", "whisper", "cloud"],
  },
  {
    id: "groq-gpt-oss-20b",
    name: "Groq GPT-OSS 20B",
    version: "20b",
    provider: "Groq",
    category: "LANGUAGE_MODEL",
    execution: "CLOUD",
    format: "REMOTE_API",
    quantization: "BF16",
    language: "ro",
    description: "Model cognitiv rapid pentru conversații curente, comenzi și execuție operativă (modulul 011).",
    artifacts: [],
    requirements: {
      minRamMb: 0,
      recommendedRamMb: 0,
      minStorageMb: 0,
      requiresGpu: false,
      requiresNpu: false,
      supportedAbis: ["arm64-v8a", "armeabi-v7a", "x86_64"],
    },
    license: {
      spdxId: "Apache-2.0 / Groq Cloud ToS",
      commercialAllowed: true,
      requiresAttribution: true,
      reviewed: false,
      notes: "Necesită verificarea termenilor Groq Cloud și autorizare AP Cost Guard.",
    },
    remoteModelId: "openai/gpt-oss-20b",
    gatewayEndpoint: "/api/chat",
    costPerUseEUR: 0.0,
    costPerHourUSD: null,
    enabledByDefault: true,
    priority: 90,
    capabilities: ["llm", "streaming", "fast", "ro"],
    tags: ["llm", "groq", "gpt-oss-20b", "cloud"],
  },
  {
    id: "groq-gpt-oss-120b",
    name: "Groq GPT-OSS 120B",
    version: "120b",
    provider: "Groq",
    category: "LANGUAGE_MODEL",
    execution: "CLOUD",
    format: "REMOTE_API",
    quantization: "BF16",
    language: "ro",
    description: "Model cognitiv avansat pentru raționament complex, analiză multi-pas și audit (modulul 011).",
    artifacts: [],
    requirements: {
      minRamMb: 0,
      recommendedRamMb: 0,
      minStorageMb: 0,
      requiresGpu: false,
      requiresNpu: false,
      supportedAbis: ["arm64-v8a", "armeabi-v7a", "x86_64"],
    },
    license: {
      spdxId: "Apache-2.0 / Groq Cloud ToS",
      commercialAllowed: true,
      requiresAttribution: true,
      reviewed: false,
      notes: "Necesită verificarea termenilor Groq Cloud și aprobare AP Cost Guard pentru sarcini avansate.",
    },
    remoteModelId: "openai/gpt-oss-120b",
    gatewayEndpoint: "/api/chat",
    costPerUseEUR: 0.0,
    costPerHourUSD: null,
    enabledByDefault: true,
    priority: 70,
    capabilities: ["llm", "streaming", "advanced-reasoning", "ro"],
    tags: ["llm", "groq", "gpt-oss-120b", "cloud"],
  },
  {
    id: "espeak-ng-piper-phonemize",
    name: "eSpeak NG / Piper Phonemize",
    version: "1.0.0",
    provider: "eSpeak NG / Rhasspy",
    category: "PHONEMIZATION",
    execution: "LOCAL",
    format: "NATIVE",
    quantization: "UNKNOWN",
    language: "ro-RO",
    description: "Motor fonemic nativ pentru transformarea textului românesc în foneme IPA/Piper (modulul 002).",
    artifacts: [],
    requirements: {
      minRamMb: 512,
      recommendedRamMb: 1024,
      minStorageMb: 40,
      requiresGpu: false,
      requiresNpu: false,
      supportedAbis: ["arm64-v8a", "armeabi-v7a", "x86_64"],
    },
    license: {
      spdxId: "GPL-3.0 / MIT Wrapper",
      commercialAllowed: true,
      requiresAttribution: true,
      reviewed: false,
      notes: "Atenție la obligațiile GPL-3.0 pentru distribuția binară Android.",
    },
    remoteModelId: null,
    gatewayEndpoint: null,
    costPerUseEUR: 0.0,
    costPerHourUSD: null,
    enabledByDefault: true,
    priority: 100,
    capabilities: ["phonemizer", "ipa", "offline", "ro-RO"],
    tags: ["phonemizer", "espeak-ng", "piper", "local"],
  },
];

export function evaluateModelHardwareCompatibility(
  model: APModelDescriptor,
  device: APDeviceProfile
): APModelCompatibility {
  if (model.execution === "CLOUD") {
    return {
      compatible: true,
      warning: null,
      reason: "Model cloud — fără cerințe RAM/stocare locale.",
    };
  }

  const req = model.requirements;

  if (
    req.supportedAbis.length > 0 &&
    device.supportedAbis.length > 0 &&
    !req.supportedAbis.some((abi) => device.supportedAbis.includes(abi))
  ) {
    return {
      compatible: false,
      warning: null,
      reason: `Arhitectură ABI incompatibilă (${device.primaryAbi}).`,
    };
  }

  if (device.totalRamMb < req.minRamMb) {
    return {
      compatible: false,
      warning: null,
      reason: `RAM insuficient (${device.totalRamMb} MB < ${req.minRamMb} MB necesar).`,
    };
  }

  if (device.freeStorageMb < req.minStorageMb) {
    return {
      compatible: false,
      warning: null,
      reason: `Spațiu insuficient (${device.freeStorageMb} MB < ${req.minStorageMb} MB necesar).`,
    };
  }

  if (device.totalRamMb < req.recommendedRamMb) {
    return {
      compatible: true,
      warning: `RAM sub nivelul recomandat (${device.totalRamMb} MB < ${req.recommendedRamMb} MB). Performanța poate fi redusă.`,
      reason: "Compatibil cu avertizare RAM.",
    };
  }

  return {
    compatible: true,
    warning: null,
    reason: "Hardware compatibil.",
  };
}

export function isAllowedModelDownloadUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_MODEL_DOWNLOAD_HOSTS.some(
      (allowed) => host === allowed || host.endsWith(`.${allowed}`)
    );
  } catch {
    return false;
  }
}

export const MODEL_REGISTRY_SPEC = {
  moduleId: "014",
  name: "AP Model Registry",
  packageName: "com.accesspower.aura.voice",
  className: "APModelRegistry",
  storageLayout: MODEL_REGISTRY_STORAGE_LAYOUT,
  allowedDownloadHosts: ALLOWED_MODEL_DOWNLOAD_HOSTS,
  initialCatalogCount: INITIAL_MODEL_CATALOG_DESCRIPTORS.length,
  localModelCount: INITIAL_MODEL_CATALOG_DESCRIPTORS.filter((m) => m.execution === "LOCAL").length,
  cloudModelCount: INITIAL_MODEL_CATALOG_DESCRIPTORS.filter((m) => m.execution === "CLOUD").length,
  checksumAlgorithm: "SHA-256",
  licenseAuditRequiredForUnreviewed: true,
  registryCostEUR: 0.0,
} as const;

export function getModelRegistrySummary(): string {
  return `Modulul 014 (${MODEL_REGISTRY_SPEC.name}) administrează centralizat ${MODEL_REGISTRY_SPEC.initialCatalogCount} modele (${MODEL_REGISTRY_SPEC.localModelCount} locale + ${MODEL_REGISTRY_SPEC.cloudModelCount} cloud), cu verificare hardware RAM/stocare, validare SHA-256, audit de licență și listă strictă de domenii permise, la cost 0 EUR pentru operațiunile de registru.`;
}
