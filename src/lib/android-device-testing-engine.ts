/**
 * AP AGENT — AP ANDROID DEVICE TESTING ENGINE (APS-ANDROID-TESTING-026)
 *
 * Consolidează validarea pe dispozitiv Android real peste modulele 001–025:
 * - Detectare dinamică a hardware-ului la rulare (fără specificații introduse artificial)
 * - Monitorizare separată a resurselor (Process PSS, Java Heap, Native Heap, CPU, Temperatură, Baterie)
 * - Protecție adaptivă cu histerezis, fără eliberarea modelelor active și fără activare automată de cloud plătit
 * - Reutilizare a regulilor din 023 (AP Romanian Voice Benchmark), 024 (AP Cost Guard) și 025 (AP Accessibility)
 * - Resiliență de rețea fără reîncercări automate care pot genera costuri duplicate
 * - Validare progresivă de anduranță (5 min – 24 ore), matrice vocală (15 scenarii) și poartă de release
 *
 * Notă de onestitate:
 * - Containerul Node.js/Linux nu deține Android SDK, NDK, Gradle sau telefon fizic conectat prin ADB.
 * - Simulările, testele pe emulator și testele pe dispozitiv fizic sunt separate strict;
 *   niciun rezultat de testare fizică sau conformitate nu este fabricat automat.
 */

import {
  ROMANIAN_VOICE_BENCHMARK_SPEC,
  type APVoiceSelectionResult,
} from "./romanian-voice-benchmark";
import {
  AP_ACCESSIBILITY_RELEASE_CHECKLIST_ITEMS,
  type APAccessibilityValidationReport,
} from "./accessibility-validation-engine";

export type APTestExecutionEnvironment = "SIMULATED" | "EMULATOR" | "PHYSICAL_DEVICE";
export type APDeviceValidationStatus = "NOT_EXECUTED" | "PASSED" | "FAILED" | "BLOCKED";
export type APResourcePressure = "NORMAL" | "WARNING" | "HIGH" | "CRITICAL";
export type APDevicePerformanceMode =
  | "PERFORMANCE"
  | "BALANCED"
  | "EFFICIENT"
  | "LOW_RESOURCE"
  | "PROTECTED";

export const AP_ANDROID_DEVICE_TESTING_ARTIFACTS = {
  deviceIntelligenceKotlin:
    "apps/android/app/src/main/java/com/accesspower/aura/testing/APDeviceIntelligence.kt",
  resourceMonitorKotlin:
    "apps/android/app/src/main/java/com/accesspower/aura/testing/APRuntimeResourceMonitor.kt",
  adaptiveProtectionKotlin:
    "apps/android/app/src/main/java/com/accesspower/aura/testing/APAdaptiveDeviceProtection.kt",
  deviceReleaseGateKotlin:
    "apps/android/app/src/main/java/com/accesspower/aura/testing/APDeviceReleaseGate.kt",
  proguardRules: "apps/android/app/proguard-rules.pro",
  ciWorkflow: ".github/workflows/ap-native-build.yml",
  androidManifest: "apps/android/app/src/main/AndroidManifest.xml",
  tsDeviceTestingEngine: "src/lib/android-device-testing-engine.ts",
} as const;

export const AP_ANDROID_30_VALIDATION_COMPONENTS = [
  { id: "ADT-01", name: "AP Device Discovery", category: "HARDWARE" },
  { id: "ADT-02", name: "AP Hardware Intelligence", category: "HARDWARE" },
  { id: "ADT-03", name: "AP Android Compatibility", category: "COMPATIBILITY" },
  { id: "ADT-04", name: "AP ARM64 Validation", category: "COMPATIBILITY" },
  { id: "ADT-05", name: "AP Native Library Validation", category: "RUNTIME" },
  { id: "ADT-06", name: "AP JNI Validation", category: "RUNTIME" },
  { id: "ADT-07", name: "AP ONNX Runtime Validation", category: "RUNTIME" },
  { id: "ADT-08", name: "AP Model Loading", category: "RUNTIME" },
  { id: "ADT-09", name: "AP Microphone Testing", category: "AUDIO" },
  { id: "ADT-10", name: "AP Audio Playback Testing", category: "AUDIO" },
  { id: "ADT-11", name: "AP Romanian STT Testing", category: "VOICE" },
  { id: "ADT-12", name: "AP Romanian TTS Testing", category: "VOICE" },
  { id: "ADT-13", name: "AP Wake Word Testing", category: "VOICE" },
  { id: "ADT-14", name: "AP Barge-In Testing", category: "VOICE" },
  { id: "ADT-15", name: "AP Echo Cancellation", category: "AUDIO" },
  { id: "ADT-16", name: "AP Background Execution", category: "LIFECYCLE" },
  { id: "ADT-17", name: "AP Screen-Off Testing", category: "LIFECYCLE" },
  { id: "ADT-18", name: "AP Battery Intelligence", category: "RESOURCES" },
  { id: "ADT-19", name: "AP CPU Monitoring", category: "RESOURCES" },
  { id: "ADT-20", name: "AP RAM Monitoring", category: "RESOURCES" },
  { id: "ADT-21", name: "AP Thermal Intelligence", category: "RESOURCES" },
  { id: "ADT-22", name: "AP Network Resilience", category: "NETWORK" },
  { id: "ADT-23", name: "AP Offline Validation", category: "MODES" },
  { id: "ADT-24", name: "AP Hybrid Validation", category: "MODES" },
  { id: "ADT-25", name: "AP Bluetooth Audio", category: "AUDIO" },
  { id: "ADT-26", name: "AP Accessibility Testing", category: "ACCESSIBILITY" },
  { id: "ADT-27", name: "AP Cost Guard Testing", category: "GOVERNANCE" },
  { id: "ADT-28", name: "AP Crash Recovery", category: "RESILIENCE" },
  { id: "ADT-29", name: "AP Endurance Testing", category: "RESILIENCE" },
  { id: "ADT-30", name: "AP Device Release Gate", category: "GOVERNANCE" },
] as const;

export interface APPriorityDeviceTarget {
  id: string;
  marketingName: string;
  priority: "PRIMARY_PROPOSED" | "SECONDARY_COMPATIBILITY";
  focus: string;
  /** Capacitățile hardware nu sunt introduse artificial în cod; se detectează exclusiv la rulare prin APDeviceIntelligence. */
  hardcodedSpecsAllowed: false;
  totalRamMB: null;
  cpuCores: null;
  gpuModel: null;
}

export const AP_PRIORITY_ANDROID_DEVICES: readonly APPriorityDeviceTarget[] = [
  {
    id: "samsung-galaxy-s26-fe",
    marketingName: "Samsung Galaxy S26 FE",
    priority: "PRIMARY_PROPOSED",
    focus: "Testare runtime, voce, autonomie, consum energetic și utilizare zilnică.",
    hardcodedSpecsAllowed: false,
    totalRamMB: null,
    cpuCores: null,
    gpuModel: null,
  },
  {
    id: "samsung-galaxy-a34",
    marketingName: "Samsung Galaxy A34",
    priority: "SECONDARY_COMPATIBILITY",
    focus: "Testare modele cuantizate, optimizare RAM și funcționare pe hardware mai modest.",
    hardcodedSpecsAllowed: false,
    totalRamMB: null,
    cpuCores: null,
    gpuModel: null,
  },
] as const;

export const AP_NATIVE_RUNTIME_VERIFICATION_TARGETS = [
  { id: "sherpa-onnx", name: "Sherpa-ONNX", type: "AAR / C++ JNI", requiredAbi: "arm64-v8a" },
  { id: "onnx-runtime", name: "ONNX Runtime", type: "Native C++", requiredAbi: "arm64-v8a" },
  { id: "jni-bridge", name: "JNI Bridge", type: "ap_native_bridge", requiredAbi: "arm64-v8a" },
  { id: "piper-phonemizer", name: "Piper Phonemizer", type: "Native / JNI", requiredAbi: "arm64-v8a" },
  { id: "piper-mihai-tts", name: "Piper Mihai TTS", type: "Model VITS RO", requiredAbi: "arm64-v8a" },
  { id: "whisper-local", name: "Whisper Local", type: "STT Quantized", requiredAbi: "arm64-v8a" },
  { id: "silero-vad", name: "Silero VAD", type: "ONNX VAD", requiredAbi: "arm64-v8a" },
  { id: "gtcrn-denoiser", name: "GTCRN", type: "ONNX Denoiser", requiredAbi: "arm64-v8a" },
  { id: "keyword-spotter", name: "Keyword Spotter", type: "Wake Word ONNX", requiredAbi: "arm64-v8a" },
  { id: "android-audiorecord", name: "AudioRecord", type: "Android PCM16 16kHz", requiredAbi: "arm64-v8a" },
  { id: "android-audiotrack", name: "AudioTrack", type: "Android Low-Latency Audio", requiredAbi: "arm64-v8a" },
] as const;

export interface APDeviceSnapshot {
  manufacturer: string;
  model: string;
  androidVersion: string;
  sdkVersion: number;
  supportedAbis: string[];
  cpuCores: number;
  totalRamMB: number;
  availableRamMB: number;
  availableStorageMB: number;
  batteryPercentage: number | null;
  batteryTemperatureC: number | null;
  thermalStatus: number | null;
  charging: boolean | null;
  powerSaveMode: boolean;
  lowMemory: boolean;
  timestampMs: number;
}

export interface APMeasuredRuntimeMetrics {
  device: APDeviceSnapshot;
  /** Indicatori separați (MiB) — nu trebuie adunați între ei. */
  processRamPssMB: number;
  javaHeapUsedMB: number;
  nativeHeapAllocatedMB: number;
  /** Procent raportat la un singur nucleu (poate depăși 100% pe multicore). */
  processCpuPercentOfOneCore: number | null;
  pressure: APResourcePressure;
  timestampMs: number;
}

export interface APDynamicRuntimeAdaptation {
  arm64Supported: boolean;
  recommendedThreads: number;
  audioBufferFrames: number;
  preferredQuantization: "int8" | "int8_lite";
  allowOptionalWarmModels: boolean;
  automaticPaidCloudSwitch: false;
  rationale: string;
}

export function deriveDynamicRuntimeAdaptation(snapshot: APDeviceSnapshot): APDynamicRuntimeAdaptation {
  const arm64Supported = snapshot.supportedAbis.includes("arm64-v8a");
  const highMemory = snapshot.totalRamMB >= 7500 && snapshot.availableRamMB >= 2200 && !snapshot.lowMemory;
  const limitedMemory = snapshot.lowMemory || snapshot.availableRamMB < 1200 || snapshot.totalRamMB < 6144;

  const recommendedThreads = limitedMemory
    ? 1
    : Math.max(1, Math.min(4, Math.floor(snapshot.cpuCores / 2) || 2));

  return {
    arm64Supported,
    recommendedThreads,
    audioBufferFrames: limitedMemory ? 1024 : 512,
    preferredQuantization: highMemory ? "int8" : "int8_lite",
    allowOptionalWarmModels: highMemory && !snapshot.powerSaveMode,
    automaticPaidCloudSwitch: false,
    rationale: arm64Supported
      ? `Profil adaptat dinamic pentru ${snapshot.manufacturer} ${snapshot.model} (${snapshot.availableRamMB} MiB liberi / ${snapshot.totalRamMB} MiB total, ${snapshot.cpuCores} nuclee).`
      : "ABI arm64-v8a lipsește; rularea nativă ARM64 este blocată.",
  };
}

// Constante Android PowerManager.THERMAL_STATUS_*
export const ANDROID_THERMAL_STATUS = {
  NONE: 0,
  LIGHT: 1,
  MODERATE: 2,
  SEVERE: 3,
  CRITICAL: 4,
  EMERGENCY: 5,
  SHUTDOWN: 6,
} as const;

export function evaluateDeviceResourcePressure(
  snapshot: APDeviceSnapshot,
  minimumAvailableRamMB = 512
): APResourcePressure {
  const thermal = snapshot.thermalStatus ?? 0;
  const tempC = snapshot.batteryTemperatureC;

  if (
    snapshot.lowMemory ||
    snapshot.availableRamMB < minimumAvailableRamMB ||
    thermal >= ANDROID_THERMAL_STATUS.CRITICAL ||
    (tempC !== null && tempC >= 45.0)
  ) {
    return "CRITICAL";
  }

  if (
    thermal >= ANDROID_THERMAL_STATUS.SEVERE ||
    snapshot.availableRamMB < minimumAvailableRamMB * 2 ||
    (tempC !== null && tempC >= 42.0)
  ) {
    return "HIGH";
  }

  if (
    snapshot.powerSaveMode ||
    thermal >= ANDROID_THERMAL_STATUS.MODERATE ||
    (snapshot.batteryPercentage !== null && snapshot.batteryPercentage <= 20) ||
    (tempC !== null && tempC >= 39.0)
  ) {
    return "WARNING";
  }

  return "NORMAL";
}

export interface APAdaptiveProtectionDecision {
  mode: APDevicePerformanceMode;
  inferenceThreads: number;
  suspendOptionalModels: boolean;
  releaseUnusedModelsAllowed: boolean;
  reduceBackgroundProcessing: boolean;
  pauseHeavyInference: boolean;
  automaticPaidCloudFallback: false;
  transitionReason: string;
}

export class APAdaptiveDeviceProtectionController {
  private currentMode: APDevicePerformanceMode = "BALANCED";
  private lastTransitionMs = 0;

  constructor(
    private readonly stabilizationWindowMs = 15_000,
    private readonly recoveryMinAvailableRamMB = 900,
    private readonly recoveryMaxTempC = 39.5
  ) {
    if (stabilizationWindowMs < 1000) {
      throw new Error("stabilizationWindowMs trebuie să fie cel puțin 1000 ms.");
    }
  }

  getMode(): APDevicePerformanceMode {
    return this.currentMode;
  }

  evaluate(
    metrics: APMeasuredRuntimeMetrics,
    nowMs: number,
    options: { anyModelInActiveUse: boolean; preferPerformanceWhenCharging?: boolean }
  ): APAdaptiveProtectionDecision {
    if (this.currentMode === "PROTECTED") {
      return this.buildDecision(
        "PROTECTED",
        options.anyModelInActiveUse,
        "Modul PROTECTED este activ; ieșirea necesită verificare separată prin recoverFromProtected."
      );
    }

    const target: APDevicePerformanceMode =
      metrics.pressure === "CRITICAL"
        ? "PROTECTED"
        : metrics.pressure === "HIGH"
          ? "LOW_RESOURCE"
          : metrics.pressure === "WARNING"
            ? "EFFICIENT"
            : options.preferPerformanceWhenCharging &&
                metrics.device.charging === true &&
                metrics.device.availableRamMB >= this.recoveryMinAvailableRamMB * 2
              ? "PERFORMANCE"
              : "BALANCED";

    const modeRank: Record<APDevicePerformanceMode, number> = {
      PERFORMANCE: 0,
      BALANCED: 1,
      EFFICIENT: 2,
      LOW_RESOURCE: 3,
      PROTECTED: 4,
    };

    if (target === this.currentMode) {
      return this.buildDecision(this.currentMode, options.anyModelInActiveUse, "Mod neschimbat.");
    }

    const isEscalating = modeRank[target] > modeRank[this.currentMode];
    const withinCooldown =
      this.lastTransitionMs > 0 && nowMs - this.lastTransitionMs < this.stabilizationWindowMs;

    if (!isEscalating && withinCooldown) {
      return this.buildDecision(
        this.currentMode,
        options.anyModelInActiveUse,
        "Tranziția de relaxare a fost amânată pentru respectarea ferestrei de stabilizare (histerezis)."
      );
    }

    this.currentMode = target;
    this.lastTransitionMs = nowMs;
    return this.buildDecision(
      target,
      options.anyModelInActiveUse,
      `Tranziție aplicată către ${target} ca răspuns la presiunea ${metrics.pressure}.`
    );
  }

  recoverFromProtected(snapshot: APDeviceSnapshot, nowMs: number): { recovered: boolean; mode: APDevicePerformanceMode; reason: string } {
    if (this.currentMode !== "PROTECTED") {
      return { recovered: true, mode: this.currentMode, reason: "Dispozitivul nu este în modul PROTECTED." };
    }

    const thermal = snapshot.thermalStatus ?? 0;
    const tempOk = snapshot.batteryTemperatureC === null || snapshot.batteryTemperatureC <= this.recoveryMaxTempC;
    const thermalOk = thermal < ANDROID_THERMAL_STATUS.MODERATE && tempOk;
    const memoryOk = !snapshot.lowMemory && snapshot.availableRamMB >= this.recoveryMinAvailableRamMB;

    if (!thermalOk || !memoryOk) {
      return {
        recovered: false,
        mode: "PROTECTED",
        reason: "Condițiile termice sau de memorie nu permit încă revenirea din modul PROTECTED.",
      };
    }

    this.currentMode = "EFFICIENT";
    this.lastTransitionMs = nowMs;
    return {
      recovered: true,
      mode: "EFFICIENT",
      reason: "Revenire controlată din PROTECTED în EFFICIENT după stabilizarea temperaturii și a RAM-ului.",
    };
  }

  private buildDecision(
    mode: APDevicePerformanceMode,
    anyModelInActiveUse: boolean,
    transitionReason: string
  ): APAdaptiveProtectionDecision {
    switch (mode) {
      case "PERFORMANCE":
        return {
          mode,
          inferenceThreads: 4,
          suspendOptionalModels: false,
          releaseUnusedModelsAllowed: false,
          reduceBackgroundProcessing: false,
          pauseHeavyInference: false,
          automaticPaidCloudFallback: false,
          transitionReason,
        };
      case "BALANCED":
        return {
          mode,
          inferenceThreads: 2,
          suspendOptionalModels: false,
          releaseUnusedModelsAllowed: false,
          reduceBackgroundProcessing: false,
          pauseHeavyInference: false,
          automaticPaidCloudFallback: false,
          transitionReason,
        };
      case "EFFICIENT":
        return {
          mode,
          inferenceThreads: 1,
          suspendOptionalModels: false,
          releaseUnusedModelsAllowed: false,
          reduceBackgroundProcessing: true,
          pauseHeavyInference: false,
          automaticPaidCloudFallback: false,
          transitionReason,
        };
      case "LOW_RESOURCE":
        return {
          mode,
          inferenceThreads: 1,
          suspendOptionalModels: true,
          releaseUnusedModelsAllowed: !anyModelInActiveUse,
          reduceBackgroundProcessing: true,
          pauseHeavyInference: false,
          automaticPaidCloudFallback: false,
          transitionReason,
        };
      case "PROTECTED":
        return {
          mode,
          inferenceThreads: 1,
          suspendOptionalModels: true,
          releaseUnusedModelsAllowed: !anyModelInActiveUse,
          reduceBackgroundProcessing: true,
          pauseHeavyInference: true,
          automaticPaidCloudFallback: false,
          transitionReason,
        };
    }
  }
}

export const AP_DEVICE_PROPOSED_PERFORMANCE_TARGETS = {
  status: "PROPOSED_TARGETS_NOT_MEASURED",
  coldStartMaxMs: 5000,
  voiceActivationMaxMs: 500,
  responseBargeInMaxMs: 250,
  firstTtsAudioSegmentMaxMs: 1000,
  errorRecoveryMaxMs: 5000,
} as const;

export interface APBatterySimulationInput {
  batteryCapacityMah: number;
  standbyMa: number;
  activeMa: number;
  activeProcessingPercent: number;
  durationHours: number;
}

export interface APBatterySimulationResult {
  isTheoreticalSimulation: true;
  measuredOnRealPhone: false;
  batteryCapacityMah: number;
  averageCurrentMa: number;
  estimatedConsumedMah: number;
  estimatedDrainPercent: number;
  theoreticalAutonomyHours: number;
}

/**
 * Simulator energetic simplificat (§08).
 * Valorile sunt teoretice și NU reprezintă măsurători efective ale AURA pe telefon.
 */
export function simulateBatteryIntelligence(input: APBatterySimulationInput): APBatterySimulationResult {
  if (input.batteryCapacityMah <= 0) throw new Error("batteryCapacityMah trebuie să fie > 0.");
  if (input.standbyMa < 0 || input.activeMa < 0) throw new Error("Curentul nu poate fi negativ.");
  if (input.activeProcessingPercent < 0 || input.activeProcessingPercent > 100) {
    throw new Error("activeProcessingPercent trebuie să fie între 0 și 100.");
  }
  if (input.durationHours < 0) throw new Error("durationHours nu poate fi negativ.");

  const activeFraction = input.activeProcessingPercent / 100;
  const standbyFraction = 1 - activeFraction;
  const averageCurrentMa = activeFraction * input.activeMa + standbyFraction * input.standbyMa;
  const estimatedConsumedMah = Number((input.durationHours * averageCurrentMa).toFixed(1));
  const estimatedDrainPercent = Number(((estimatedConsumedMah / input.batteryCapacityMah) * 100).toFixed(1));
  const theoreticalAutonomyHours =
    averageCurrentMa > 0 ? Number((input.batteryCapacityMah / averageCurrentMa).toFixed(1)) : Infinity;

  return {
    isTheoreticalSimulation: true,
    measuredOnRealPhone: false,
    batteryCapacityMah: input.batteryCapacityMah,
    averageCurrentMa: Number(averageCurrentMa.toFixed(1)),
    estimatedConsumedMah,
    estimatedDrainPercent,
    theoreticalAutonomyHours,
  };
}

export interface APEnduranceScenario {
  id: string;
  durationLabel: string;
  durationMinutes: number;
  objective: string;
  activeRatioRange: string;
  separatesActiveAndStandby: true;
}

export const AP_ENDURANCE_SCENARIOS: readonly APEnduranceScenario[] = [
  { id: "END-01", durationLabel: "5 minute", durationMinutes: 5, objective: "Inițializare și conversație", activeRatioRange: "30–50%", separatesActiveAndStandby: true },
  { id: "END-02", durationLabel: "15 minute", durationMinutes: 15, objective: "Stabilitatea procesării audio", activeRatioRange: "30–40%", separatesActiveAndStandby: true },
  { id: "END-03", durationLabel: "30 minute", durationMinutes: 30, objective: "Detectarea problemelor JNI", activeRatioRange: "25–35%", separatesActiveAndStandby: true },
  { id: "END-04", durationLabel: "1 oră", durationMinutes: 60, objective: "Memorie și temperatură", activeRatioRange: "20–30%", separatesActiveAndStandby: true },
  { id: "END-05", durationLabel: "2 ore", durationMinutes: 120, objective: "Conversație hibridă", activeRatioRange: "20–30%", separatesActiveAndStandby: true },
  { id: "END-06", durationLabel: "4 ore", durationMinutes: 240, objective: "Stabilitate operațională", activeRatioRange: "15–25%", separatesActiveAndStandby: true },
  { id: "END-07", durationLabel: "6 ore", durationMinutes: 360, objective: "Utilizare zilnică extinsă", activeRatioRange: "15–25%", separatesActiveAndStandby: true },
  { id: "END-08", durationLabel: "8 ore", durationMinutes: 480, objective: "Anduranță vocală", activeRatioRange: "15–30%", separatesActiveAndStandby: true },
  { id: "END-09", durationLabel: "12 ore", durationMinutes: 720, objective: "Standby și activare", activeRatioRange: "5–15%", separatesActiveAndStandby: true },
  { id: "END-10", durationLabel: "24 ore", durationMinutes: 1440, objective: "Stabilitate pe termen lung", activeRatioRange: "5–15%", separatesActiveAndStandby: true },
] as const;

export interface APEnduranceSafetyTelemetry {
  thermalCritical: boolean;
  repeatedErrorsCount: number;
  drainPerHourPercent: number;
  uncontrolledMicrophoneState: boolean;
}

export function shouldAbortEnduranceTest(telemetry: APEnduranceSafetyTelemetry): {
  abort: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];
  if (telemetry.thermalCritical) reasons.push("Temperatură critică atinsă.");
  if (telemetry.repeatedErrorsCount >= 5) reasons.push("Erori repetate în runtime.");
  if (telemetry.drainPerHourPercent > 18) reasons.push("Consum energetic excesiv (> 18%/oră).");
  if (telemetry.uncontrolledMicrophoneState) reasons.push("Comportament necontrolat al microfonului.");
  return { abort: reasons.length > 0, reasons };
}

export const AP_VOICE_TESTING_MATRIX = [
  { id: "VTM-01", scenario: "Conversație în liniște", expected: "Transcriere corectă" },
  { id: "VTM-02", scenario: "Zgomot ambiental", expected: "Reducerea zgomotului" },
  { id: "VTM-03", scenario: "Vorbire lentă", expected: "Recunoaștere fără întreruperi premature" },
  { id: "VTM-04", scenario: "Vorbire rapidă", expected: "Segmentare corespunzătoare" },
  { id: "VTM-05", scenario: "Pauze în conversație", expected: "VAD adaptiv" },
  { id: "VTM-06", scenario: "Întreruperea AURA", expected: "Barge-in funcțional" },
  { id: "VTM-07", scenario: "Ecran închis", expected: "Funcționare conform restricțiilor Android" },
  { id: "VTM-08", scenario: "Apel telefonic", expected: "Suspendare sau gestionare audio sigură" },
  { id: "VTM-09", scenario: "Căști Bluetooth", expected: "Rutare audio corectă" },
  { id: "VTM-10", scenario: "Internet indisponibil", expected: "Funcționalități locale disponibile" },
  { id: "VTM-11", scenario: "Groq indisponibil", expected: "Fără blocarea întregii aplicații" },
  { id: "VTM-12", scenario: "Cotă gratuită epuizată", expected: "Fără trecere neautorizată la plată" },
  { id: "VTM-13", scenario: "Repornirea telefonului", expected: "Recuperare controlată fără pornire automată mic" },
  { id: "VTM-14", scenario: "Memorie insuficientă", expected: "Reducerea sarcinii" },
  { id: "VTM-15", scenario: "TalkBack activ", expected: "Interacțiune accesibilă" },
] as const;

export const AP_ANDROID_TESTING_TOOLCHAIN = [
  { tool: "ADB", purpose: "Diagnostic și control Android" },
  { tool: "Perfetto", purpose: "Analiză CPU și runtime" },
  { tool: "Android Profiler", purpose: "Memorie și performanță" },
  { tool: "LeakCanary", purpose: "Detectarea pierderilor de memorie" },
  { tool: "Android Macrobenchmark", purpose: "Benchmark aplicație" },
  { tool: "Jetpack Microbenchmark", purpose: "Benchmark componente" },
  { tool: "Espresso", purpose: "Testare funcțională" },
  { tool: "UI Automator", purpose: "Testare sistem și interfață" },
  { tool: "Battery Historian", purpose: "Analiză energetică" },
  { tool: "Accessibility Test Framework", purpose: "Validare automată accesibilitate Android" },
  { tool: "Firebase Test Lab", purpose: "Testare pe dispozitive cloud, în limitele disponibile" },
  { tool: "GitHub Actions", purpose: "Automatizarea compilării și testelor (fără presupunerea cotei nelimitate)" },
] as const;

export const AP_BACKGROUND_MIC_EXECUTION_POLICY = {
  requiresForegroundServiceMicrophoneType: true,
  requiresVisibleOngoingNotification: true,
  requiresExplicitUserActivation: true,
  autoRestartMicrophoneAfterReboot: false,
  autoRestartMicrophoneAfterExplicitStop: false,
} as const;

export const AP_OFFLINE_AND_HYBRID_POLICY = {
  defaultApiBudgetEur: 0,
  localOfflineCapabilities: [
    "AudioRecord PCM16",
    "Silero VAD",
    "GTCRN Denoiser",
    "Whisper Local",
    "Piper Mihai TTS",
    "Comenzi locale",
    "Memorie locală",
    "Control accesibil",
  ],
  explicitDisclosureWhenLocalCognitiveModelMissing:
    "Modelul cognitiv local nu este disponibil; raționamentul cloud necesită autorizare explicită și verificare AP Cost Guard.",
  hybridCloudModels: ["openai/gpt-oss-20b", "openai/gpt-oss-120b", "whisper-large-v3-turbo"],
  realCloudRequestsRequireCostGuardAndConsent: true,
} as const;

export function shouldAllowAutomaticNetworkRetry(request: {
  idempotent: boolean;
  canIncurBillableCost: boolean;
  hasExplicitUserRetryConsent: boolean;
}): { retryAllowed: boolean; reason: string } {
  if (request.canIncurBillableCost && !request.hasExplicitUserRetryConsent) {
    return {
      retryAllowed: false,
      reason: "Reîncercarea automată este blocată pentru a preveni costurile duplicate neautorizate.",
    };
  }
  if (!request.idempotent) {
    return {
      retryAllowed: false,
      reason: "Cererile ne-idempotente nu se reîncearcă automat.",
    };
  }
  return {
    retryAllowed: true,
    reason: "Cerere idempotentă fără risc de cost duplicat.",
  };
}

export interface APDeviceValidationRecord {
  id: string;
  environment: APTestExecutionEnvironment;
  status: APDeviceValidationStatus;
  measuredDeviceModel?: string;
  evidenceHashSha256?: string;
  notes?: string;
}

export interface APDeviceReleaseSafetySignals {
  nativeCrashesDetected: number;
  jniErrorsDetected: number;
  significantMemoryLeaksDetected: number;
  uncontrolledOverheatingEvents: number;
  unauthorizedMicActivations: number;
  unauthorizedCloudSpendCents: number;
  accessibilityRegressions: number;
  incompatibleModelsDetected: number;
  dataLossEvents: number;
}

export interface APApkValidationInput {
  arm64OnlyAbi: boolean;
  manifestVerified: boolean;
  permissionsMinimized: boolean;
  nativeLibrariesIntegrityVerified: boolean;
  signatureVerified: boolean;
  debugInstallAndBootVerifiedOnDevice: boolean;
  embeddedApiKeysFound: boolean;
  autoPublished: false;
}

export interface APDeviceReleaseGateResult {
  releaseAuthorized: boolean;
  physicalDevicePassedCount: number;
  simulatedCount: number;
  emulatorCount: number;
  totalRequiredComponents: number;
  remainingBlockers: string[];
  referencedRomanianBenchmarkSpec: typeof ROMANIAN_VOICE_BENCHMARK_SPEC;
  referencedAccessibilityChecklistCount: number;
}

export function evaluateDeviceReleaseGate(params: {
  records: readonly APDeviceValidationRecord[];
  signals: APDeviceReleaseSafetySignals;
  apkValidation?: APApkValidationInput;
  romanianVoiceSelection?: Pick<APVoiceSelectionResult, "selected">;
  accessibilityReport?: Pick<APAccessibilityValidationReport, "accessibilityGatePassed">;
}): APDeviceReleaseGateResult {
  const blockers: string[] = [];
  const { signals } = params;

  if (signals.nativeCrashesDetected > 0) blockers.push(`Crash-uri native (${signals.nativeCrashesDetected})`);
  if (signals.jniErrorsDetected > 0) blockers.push(`Erori JNI (${signals.jniErrorsDetected})`);
  if (signals.significantMemoryLeaksDetected > 0) {
    blockers.push(`Pierderi semnificative de memorie (${signals.significantMemoryLeaksDetected})`);
  }
  if (signals.uncontrolledOverheatingEvents > 0) {
    blockers.push(`Supraîncălzire necontrolată (${signals.uncontrolledOverheatingEvents})`);
  }
  if (signals.unauthorizedMicActivations > 0) {
    blockers.push(`Microfon activ fără autorizare (${signals.unauthorizedMicActivations})`);
  }
  if (signals.unauthorizedCloudSpendCents > 0) {
    blockers.push(`Costuri neautorizate (${signals.unauthorizedCloudSpendCents} cenți)`);
  }
  if (signals.accessibilityRegressions > 0) {
    blockers.push(`Regresii de accesibilitate (${signals.accessibilityRegressions})`);
  }
  if (signals.incompatibleModelsDetected > 0) {
    blockers.push(`Modele incompatibile (${signals.incompatibleModelsDetected})`);
  }
  if (signals.dataLossEvents > 0) {
    blockers.push(`Pierderi de date (${signals.dataLossEvents})`);
  }

  if (!params.apkValidation || !params.apkValidation.signatureVerified || params.apkValidation.embeddedApiKeysFound || !params.apkValidation.debugInstallAndBootVerifiedOnDevice) {
    blockers.push("Validarea APK ARM64 pe dispozitiv fizic nu este complet verificată.");
  }

  if (params.romanianVoiceSelection && params.romanianVoiceSelection.selected === null) {
    blockers.push("Configurația vocală românească (modul 023) nu este validată pe metrici reale.");
  }

  if (params.accessibilityReport && !params.accessibilityReport.accessibilityGatePassed) {
    blockers.push("Poarta de accesibilitate (modul 025) nu este trecută.");
  }

  let physicalPassed = 0;
  for (const component of AP_ANDROID_30_VALIDATION_COMPONENTS) {
    const match = params.records.find(
      (r) =>
        r.id === component.id &&
        r.environment === "PHYSICAL_DEVICE" &&
        r.status === "PASSED" &&
        Boolean(r.measuredDeviceModel?.trim()) &&
        Boolean(r.evidenceHashSha256?.trim())
    );
    if (match) {
      physicalPassed += 1;
    } else {
      blockers.push(`Componenta obligatorie ${component.id} (${component.name}) nu are dovadă PASS pe dispozitiv fizic.`);
    }
  }

  return {
    releaseAuthorized: blockers.length === 0,
    physicalDevicePassedCount: physicalPassed,
    simulatedCount: params.records.filter((r) => r.environment === "SIMULATED").length,
    emulatorCount: params.records.filter((r) => r.environment === "EMULATOR").length,
    totalRequiredComponents: AP_ANDROID_30_VALIDATION_COMPONENTS.length,
    remainingBlockers: blockers,
    referencedRomanianBenchmarkSpec: ROMANIAN_VOICE_BENCHMARK_SPEC,
    referencedAccessibilityChecklistCount: AP_ACCESSIBILITY_RELEASE_CHECKLIST_ITEMS.length,
  };
}

export const AP_24_DEVICE_TESTING_DELIVERABLES = [
  "1. AP Device Intelligence",
  "2. AP Runtime Resource Monitor",
  "3. AP Adaptive Device Protection",
  "4. Hardware Compatibility Report",
  "5. Native Library Validation Report",
  "6. JNI Validation Report",
  "7. Model Loading Report",
  "8. Audio System Report",
  "9. Romanian Voice Report",
  "10. Offline Validation Report",
  "11. Hybrid Validation Report",
  "12. Battery Consumption Report",
  "13. CPU Performance Report",
  "14. Memory Performance Report",
  "15. Thermal Performance Report",
  "16. Background Execution Report",
  "17. Screen-Off Validation Report",
  "18. Bluetooth Audio Report",
  "19. Endurance Testing Report",
  "20. Accessibility Device Report",
  "21. Financial Protection Report",
  "22. APK Validation Report",
  "23. Device Release Gate Report",
  "24. Lista blocajelor rămase",
] as const;

export interface APDeliverableStatusEntry {
  deliverable: string;
  status: "IMPLEMENTED_CODE_AND_TS" | "REQUIRES_PHYSICAL_DEVICE_OR_CI";
  notes: string;
}

export function buildDeviceTestingDeliverablesReport(
  gateResult: APDeviceReleaseGateResult
): readonly APDeliverableStatusEntry[] {
  return AP_24_DEVICE_TESTING_DELIVERABLES.map((deliverable, idx) => {
    if (idx <= 2) {
      return {
        deliverable,
        status: "IMPLEMENTED_CODE_AND_TS",
        notes: "Implementat în Kotlin și TypeScript; necompilat Gradle și neexecutat încă pe dispozitiv fizic.",
      };
    }
    if (idx === 22) {
      return {
        deliverable,
        status: "REQUIRES_PHYSICAL_DEVICE_OR_CI",
        notes: `releaseAuthorized=${gateResult.releaseAuthorized}; trecute fizic=${gateResult.physicalDevicePassedCount}/${gateResult.totalRequiredComponents}.`,
      };
    }
    if (idx === 23) {
      return {
        deliverable,
        status: "REQUIRES_PHYSICAL_DEVICE_OR_CI",
        notes: `${gateResult.remainingBlockers.length} blocaje active rămase înainte de lansare.`,
      };
    }
    return {
      deliverable,
      status: "REQUIRES_PHYSICAL_DEVICE_OR_CI",
      notes: "Așteaptă compilarea APK ARM64 în CI / Android Studio și executarea instrumentată pe Samsung Galaxy S26 FE / A34.",
    };
  });
}
