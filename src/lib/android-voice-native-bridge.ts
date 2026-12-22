/**
 * AP AGENT — AP ANDROID NATIVE BRIDGE SPECIFICATION (APS-ANDROID-NATIVE-017)
 *
 * Implements the TypeScript architecture specification and contract descriptors for
 * module 017 (`APAndroidNativeBridge`, `APVoiceForegroundService`, `APWebNativeBridge`),
 * completing the 17/17 specification modules of the AP Sherpa-ONNX & Groq Hybrid architecture.
 *
 * Honesty & Scope Note:
 * - Kotlin, JNI, ForegroundService, and Sherpa-ONNX AAR code represent an Android target
 *   specification that has not yet been compiled with Gradle or executed on ARM64 hardware.
 * - `APNativeVoiceRuntime` concrete wiring across modules 001–016 belongs to stage 018+.
 */

export type APNativeState =
  | "UNINITIALIZED"
  | "INITIALIZING"
  | "READY"
  | "STARTING"
  | "ACTIVE"
  | "STOPPING"
  | "SUSPENDED"
  | "DEGRADED"
  | "ERROR"
  | "RELEASED";

export type APNativeExecutionMode = "LOCAL_ONLY" | "HYBRID" | "CLOUD_AUTHORIZED";

export interface APNativeConfig {
  language: string;
  executionMode: APNativeExecutionMode;
  initializationTimeoutMs: number;
  shutdownTimeoutMs: number;
  minimumAvailableRamMB: number;
  enableMemoryMonitoring: boolean;
  memoryMonitoringIntervalMs: number;
  requireForegroundService: boolean;
  enableAutomaticRecovery: boolean;
}

export interface APNativeCapabilities {
  androidVersion: number;
  architecture: string[];
  totalRamMB: number;
  availableRamMB: number;
  lowMemory: boolean;
  microphonePermission: boolean;
  nativeRuntimeAvailable: boolean;
  language: string;
}

export interface APNativeStatus {
  state: APNativeState;
  executionMode: APNativeExecutionMode;
  microphoneActive: boolean;
  initialized: boolean;
  availableRamMB: number;
  generation: number;
  error: string | null;
}

export const DEFAULT_AP_NATIVE_CONFIG: APNativeConfig = {
  language: "ro-RO",
  executionMode: "HYBRID",
  initializationTimeoutMs: 120_000,
  shutdownTimeoutMs: 10_000,
  minimumAvailableRamMB: 512,
  enableMemoryMonitoring: true,
  memoryMonitoringIntervalMs: 15_000,
  requireForegroundService: true,
  enableAutomaticRecovery: true,
};

export const AP_ANDROID_MANIFEST_VOICE_REQUIREMENTS = {
  permissions: [
    "android.permission.INTERNET",
    "android.permission.RECORD_AUDIO",
    "android.permission.VIBRATE",
    "android.permission.MODIFY_AUDIO_SETTINGS",
    "android.permission.FOREGROUND_SERVICE",
    "android.permission.FOREGROUND_SERVICE_MICROPHONE",
    "android.permission.POST_NOTIFICATIONS",
  ],
  features: [{ name: "android.hardware.microphone", required: false }],
  service: {
    name: ".voice.APVoiceForegroundService",
    exported: false,
    stopWithTask: false,
    foregroundServiceType: "microphone",
    notificationChannelId: "aura_voice_runtime",
    notificationId: 17001,
    actions: [
      "com.accesspower.aura.voice.START",
      "com.accesspower.aura.voice.STOP",
      "com.accesspower.aura.voice.INTERRUPT",
    ],
  },
  usesCleartextTraffic: false,
} as const;

export const AP_ANDROID_GRADLE_VOICE_SPEC = {
  namespace: "com.accesspower.aura",
  compileSdk: 36,
  minSdk: 26,
  targetSdk: 36,
  abiFilters: ["arm64-v8a"],
  javaVersion: "17",
  dependencies: [
    "androidx.core:core-ktx:1.15.0",
    "androidx.webkit:webkit:1.12.1",
    "org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0",
    "org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3",
    "com.squareup.okhttp3:okhttp:4.12.0",
    "files(\"libs/sherpa-onnx.aar\")",
  ],
} as const;

export const AP_VOICE_PROCESSING_DISTRIBUTION = [
  { component: "Capturare microfon", environment: "Android", apiCostLabel: "0 €" },
  { component: "Eliminare zgomot", environment: "Local", apiCostLabel: "0 €" },
  { component: "Detectare voce", environment: "Local", apiCostLabel: "0 €" },
  { component: "Activare Hei AURA", environment: "Local", apiCostLabel: "0 €" },
  { component: "Transcriere Whisper", environment: "Local", apiCostLabel: "0 €" },
  { component: "Transcriere Groq", environment: "Cloud", apiCostLabel: "Variabil" },
  { component: "GPT-OSS 20B", environment: "Cloud", apiCostLabel: "Variabil" },
  { component: "GPT-OSS 120B", environment: "Cloud", apiCostLabel: "Variabil" },
  { component: "Sinteză vocală Mihai", environment: "Local", apiCostLabel: "0 €" },
  { component: "Redare audio", environment: "Local", apiCostLabel: "0 €" },
  { component: "Întrerupere conversație", environment: "Local", apiCostLabel: "0 €" },
  { component: "Accesibilitate", environment: "Local", apiCostLabel: "0 €" },
  { component: "Control financiar", environment: "Local + backend", apiCostLabel: "0 € API propriu" },
] as const;

export const AP_INTEGRATION_HARDENING_ROADMAP = [
  { stage: "018", goal: "Unified Integration — conectarea celor 17 module" },
  { stage: "019", goal: "Clean Room — eliminarea redundanțelor" },
  { stage: "020", goal: "Red Team — securitate și vulnerabilități" },
  { stage: "021", goal: "Native Build — compilare Kotlin, JNI și AAR" },
  { stage: "022", goal: "Runtime Optimization — RAM, CPU și baterie" },
  { stage: "023", goal: "Romanian Voice Benchmark" },
  { stage: "024", goal: "AP Cost Guard Validation" },
  { stage: "025", goal: "AP Accessibility Validation" },
  { stage: "026", goal: "Android Device Testing" },
  { stage: "027", goal: "AURA Voice Hybrid Release Candidate" },
] as const;

export const ANDROID_NATIVE_BRIDGE_SPEC = {
  moduleId: "017",
  name: "AP Android Native Bridge",
  packageName: "com.accesspower.aura.voice",
  classes: [
    "APAndroidNativeBridge",
    "APVoiceForegroundService",
    "APWebNativeBridge",
  ],
  webAdapterPath: "src/services/ap-native-bridge.ts",
  requiredArchitecture: "arm64-v8a",
  maxWebPayloadBytes: 65536,
  maxTextLength: 32000,
  automaticMicrophoneRestart: false,
  automaticPaidUpgrade: false,
  compiledAndIntegrated: false,
} as const;

export function getAndroidNativeBridgeSummary(): string {
  return `Modulul 017 (${ANDROID_NATIVE_BRIDGE_SPEC.name}) definește puntea Android ARM64 (Kotlin/JNI/ForegroundService/WebViewCompat) și adaptorul TypeScript \`apNativeBridge\`, completând toate cele 17 specificații ale arhitecturii AP Sherpa-ONNX & Groq Hybrid (pregătite pentru consolidarea din etapa 018).`;
}
