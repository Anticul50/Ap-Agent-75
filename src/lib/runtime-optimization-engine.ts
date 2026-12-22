/**
 * AP AGENT — AP RUNTIME OPTIMIZATION ENGINE (APS-RUNTIME-OPT-022)
 *
 * Implements the TypeScript Adaptive Neural Runtime & Mobile Resource Intelligence
 * matching `com.accesspower.aura.performance`:
 * - `APRuntimeOptimizationEngine` (OPT-01, OPT-02, OPT-03, OPT-10, OPT-11, OPT-13, OPT-18, OPT-20)
 * - `APAudioBufferPool` (OPT-09) — zeroed Float32Array PCM buffer reuse
 * - `APDynamicModelManager` & `APModelLease` (OPT-06, OPT-07, OPT-14) — lazy load + LRU idle eviction
 * - `APLatencyMonitor` (OPT-12, OPT-19) — per-stage p50 / p95 / average / max / jitter telemetry
 * - Quantization & Neural Memory Calculator (`calculateNeuralParameterMemoryGB`, FP32/FP16/BF16/INT8/INT4)
 * - Hardware Capability, Local-Cloud Cost-Guarded Routing (OPT-04, OPT-05, OPT-08, OPT-16, OPT-17)
 *
 * Honesty & Scope Guarantees:
 * - Kotlin modules under `apps/android/app/src/main/java/com/accesspower/aura/performance/` are NOT
 *   compiled in this Linux/Node web container; Android benchmarks require physical Samsung Galaxy S26 FE execution.
 * - Never assumes GPU or NPU acceleration from SoC marketing names alone.
 * - `enableAutomaticCloudSwitch` is strictly `false`: local RAM/thermal pressure NEVER authorizes paid cloud spend.
 * - Never reactivates the microphone automatically and never degrades AccessPower Standard accessibility feedback.
 */

import {
  INITIAL_MODEL_CATALOG_DESCRIPTORS,
  type APModelQuantization,
} from "./model-registry-bridge";
import { COST_GUARD_SPEC } from "./cost-guard-bridge";

export type APPerformanceProfile =
  | "ULTRA_LOW_POWER"
  | "ENERGY_SAVER"
  | "BALANCED"
  | "PERFORMANCE"
  | "THERMAL_PROTECTION"
  | "MEMORY_PROTECTION";

export type APResourcePressure = "NORMAL" | "MODERATE" | "HIGH" | "CRITICAL";

export type APComputeBackend = "CPU" | "GPU" | "NPU" | "CLOUD";

export type APThermalStatusLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6;
// Android PowerManager.THERMAL_STATUS_*:
// 0 = NONE, 1 = LIGHT, 2 = MODERATE, 3 = SEVERE, 4 = CRITICAL, 5 = EMERGENCY, 6 = SHUTDOWN
export const ANDROID_THERMAL_STATUS_NONE = 0;
export const ANDROID_THERMAL_STATUS_MODERATE = 2;
export const ANDROID_THERMAL_STATUS_SEVERE = 3;

export interface APRuntimeOptimizationComponent {
  id: string;
  name: string;
  domain: string;
  implementedIn: "TS+KOTLIN" | "TS_SPEC_AND_POLICY";
}

export const AP_RUNTIME_OPT_20_COMPONENTS: readonly APRuntimeOptimizationComponent[] = [
  { id: "OPT-01", name: "AP Adaptive Runtime", domain: "Profile Adaptation", implementedIn: "TS+KOTLIN" },
  { id: "OPT-02", name: "AP Memory Intelligence", domain: "RAM & Pressure Evaluation", implementedIn: "TS+KOTLIN" },
  { id: "OPT-03", name: "AP CPU Scheduler", domain: "Thread Budget Scaling", implementedIn: "TS+KOTLIN" },
  { id: "OPT-04", name: "AP GPU Capability Router", domain: "Hardware Verification", implementedIn: "TS_SPEC_AND_POLICY" },
  { id: "OPT-05", name: "AP NPU Capability Router", domain: "NPU Delegate Governance", implementedIn: "TS_SPEC_AND_POLICY" },
  { id: "OPT-06", name: "AP Dynamic Model Loading", domain: "Lazy Load & Leasing", implementedIn: "TS+KOTLIN" },
  { id: "OPT-07", name: "AP Model Unloading", domain: "LRU Idle Eviction", implementedIn: "TS+KOTLIN" },
  { id: "OPT-08", name: "AP Quantization Manager", domain: "Precision Selection", implementedIn: "TS_SPEC_AND_POLICY" },
  { id: "OPT-09", name: "AP Audio Buffer Pool", domain: "Zeroed PCM Buffer Reuse", implementedIn: "TS+KOTLIN" },
  { id: "OPT-10", name: "AP Thermal Intelligence", domain: "Thermal Throttling Guard", implementedIn: "TS+KOTLIN" },
  { id: "OPT-11", name: "AP Battery Intelligence", domain: "Energy Saver Adaptation", implementedIn: "TS+KOTLIN" },
  { id: "OPT-12", name: "AP Latency Monitor", domain: "Stage p50/p95/Max Telemetry", implementedIn: "TS+KOTLIN" },
  { id: "OPT-13", name: "AP Adaptive Thread Manager", domain: "Safe-Point Parallelism", implementedIn: "TS+KOTLIN" },
  { id: "OPT-14", name: "AP Neural Cache", domain: "Warm Session Model Retention", implementedIn: "TS_SPEC_AND_POLICY" },
  { id: "OPT-15", name: "AP Context Optimization", domain: "Token & Audio Context Windowing", implementedIn: "TS_SPEC_AND_POLICY" },
  { id: "OPT-16", name: "AP Network Intelligence", domain: "Offline/Metered Detection", implementedIn: "TS_SPEC_AND_POLICY" },
  { id: "OPT-17", name: "AP Local–Cloud Routing", domain: "Local-First + Cost Guard", implementedIn: "TS_SPEC_AND_POLICY" },
  { id: "OPT-18", name: "AP Background Optimization", domain: "Background Inference Suppression", implementedIn: "TS+KOTLIN" },
  { id: "OPT-19", name: "AP Performance Benchmark", domain: "Target & Jitter Verification", implementedIn: "TS+KOTLIN" },
  { id: "OPT-20", name: "AP Resource Governance", domain: "Accessibility & Cost Invariants", implementedIn: "TS+KOTLIN" },
];

export const AP_RUNTIME_OPTIMIZATION_ARTIFACTS = {
  engineKotlin: "apps/android/app/src/main/java/com/accesspower/aura/performance/APRuntimeOptimizationEngine.kt",
  bufferPoolKotlin: "apps/android/app/src/main/java/com/accesspower/aura/performance/APAudioBufferPool.kt",
  dynamicModelManagerKotlin: "apps/android/app/src/main/java/com/accesspower/aura/performance/APDynamicModelManager.kt",
  latencyMonitorKotlin: "apps/android/app/src/main/java/com/accesspower/aura/performance/APLatencyMonitor.kt",
  proguardRules: "apps/android/app/proguard-rules.pro",
  tsEngine: "src/lib/runtime-optimization-engine.ts",
} as const;

export interface APRuntimeOptimizationConfig {
  monitoringIntervalMs: number;
  minimumAvailableRamMB: number;
  preferredAvailableRamMB: number;
  lowBatteryThreshold: number;
  criticalBatteryThreshold: number;
  maximumInferenceThreads: number;
  minimumInferenceThreads: number;
  enableAdaptiveOptimization: boolean;
  enableAutomaticCloudSwitch: false;
  profileCooldownMs: number;
}

export const DEFAULT_RUNTIME_OPTIMIZATION_CONFIG: APRuntimeOptimizationConfig = {
  monitoringIntervalMs: 10_000,
  minimumAvailableRamMB: 512,
  preferredAvailableRamMB: 1024,
  lowBatteryThreshold: 20,
  criticalBatteryThreshold: 10,
  maximumInferenceThreads: 4,
  minimumInferenceThreads: 1,
  enableAdaptiveOptimization: true,
  enableAutomaticCloudSwitch: false,
  profileCooldownMs: 30_000,
};

export interface APDeviceResourceSnapshot {
  timestampMs: number;
  totalRamMB: number;
  availableRamMB: number;
  processRamMB: number;
  lowMemory: boolean;
  cpuCores: number;
  batteryPercentage: number | null;
  charging: boolean;
  powerSaveMode: boolean;
  thermalStatus: number | null;
  supportedABIs: string[];
  networkAvailable?: boolean;
}

export interface APOptimizationDecision {
  profile: APPerformanceProfile;
  memoryPressure: APResourcePressure;
  inferenceThreads: number;
  allowAdvancedLocalModels: boolean;
  allowBackgroundInference: boolean;
  releaseIdleModels: boolean;
  reduceAudioProcessing: boolean;
  cloudFallbackSuggested: boolean;
  automaticCloudSwitch: false;
  accessibilityFeedbackPreserved: true;
  reason: string;
}

export interface APRuntimeOptimizationTarget {
  applyInferenceThreads(threads: number): Promise<void>;
  setAdvancedModelsEnabled(enabled: boolean): Promise<void>;
  setBackgroundInferenceEnabled(enabled: boolean): Promise<void>;
  releaseIdleModels(): Promise<void>;
  setReducedAudioProcessing(enabled: boolean): Promise<void>;
}

export class APRuntimeOptimizationEngine {
  private lastApplied: APOptimizationDecision | null = null;
  private lastProfileChangeMs = 0;
  private latestSnapshot: APDeviceResourceSnapshot | null = null;
  private latestDecision: APOptimizationDecision | null = null;
  private released = false;

  constructor(
    private readonly captureSnapshot: () => APDeviceResourceSnapshot,
    private readonly target: APRuntimeOptimizationTarget,
    private readonly config: APRuntimeOptimizationConfig = DEFAULT_RUNTIME_OPTIMIZATION_CONFIG,
    private readonly clockMs: () => number = () => Date.now()
  ) {
    if (config.monitoringIntervalMs < 1000) {
      throw new Error("monitoringIntervalMs trebuie să fie >= 1000 ms.");
    }
    if (config.minimumInferenceThreads <= 0 || config.maximumInferenceThreads < config.minimumInferenceThreads) {
      throw new Error("Configurație invalidă pentru thread-urile de inferență.");
    }
    if (config.minimumAvailableRamMB <= 0 || config.preferredAvailableRamMB < config.minimumAvailableRamMB) {
      throw new Error("Praguri RAM invalide.");
    }
    if (
      config.criticalBatteryThreshold < 0 ||
      config.criticalBatteryThreshold > 100 ||
      config.lowBatteryThreshold < config.criticalBatteryThreshold ||
      config.lowBatteryThreshold > 100
    ) {
      throw new Error("Praguri baterie invalide.");
    }
    if (config.enableAutomaticCloudSwitch !== false) {
      throw new Error("Comutarea automată către servicii cloud plătite este strict interzisă.");
    }
  }

  evaluate(resources: APDeviceResourceSnapshot): APOptimizationDecision {
    const memoryPressure: APResourcePressure = resources.lowMemory
      ? "CRITICAL"
      : resources.availableRamMB < this.config.minimumAvailableRamMB
        ? "HIGH"
        : resources.availableRamMB < this.config.preferredAvailableRamMB
          ? "MODERATE"
          : "NORMAL";

    const severeThermal = (resources.thermalStatus ?? 0) >= ANDROID_THERMAL_STATUS_SEVERE;
    const criticalBattery =
      !resources.charging &&
      resources.batteryPercentage !== null &&
      resources.batteryPercentage <= this.config.criticalBatteryThreshold;
    const lowBattery =
      !resources.charging &&
      resources.batteryPercentage !== null &&
      resources.batteryPercentage <= this.config.lowBatteryThreshold;

    const profile: APPerformanceProfile = severeThermal
      ? "THERMAL_PROTECTION"
      : memoryPressure === "CRITICAL" || memoryPressure === "HIGH"
        ? "MEMORY_PROTECTION"
        : criticalBattery
          ? "ULTRA_LOW_POWER"
          : lowBattery || resources.powerSaveMode
            ? "ENERGY_SAVER"
            : resources.charging &&
                resources.thermalStatus === ANDROID_THERMAL_STATUS_NONE &&
                memoryPressure === "NORMAL"
              ? "PERFORMANCE"
              : "BALANCED";

    const desiredThreads =
      profile === "ULTRA_LOW_POWER" ||
      profile === "THERMAL_PROTECTION" ||
      profile === "MEMORY_PROTECTION"
        ? 1
        : profile === "ENERGY_SAVER" || profile === "BALANCED"
          ? 2
          : 4;

    const coreCap = Math.max(1, resources.cpuCores);
    const maxAllowed = Math.min(this.config.maximumInferenceThreads, coreCap);
    const minAllowed = Math.min(this.config.minimumInferenceThreads, maxAllowed);
    const inferenceThreads = Math.max(minAllowed, Math.min(maxAllowed, desiredThreads));

    const constrained =
      profile === "ULTRA_LOW_POWER" ||
      profile === "THERMAL_PROTECTION" ||
      profile === "MEMORY_PROTECTION";

    return {
      profile,
      memoryPressure,
      inferenceThreads,
      allowAdvancedLocalModels: !constrained && memoryPressure === "NORMAL",
      allowBackgroundInference: profile === "PERFORMANCE",
      releaseIdleModels: constrained || memoryPressure !== "NORMAL",
      reduceAudioProcessing: constrained,
      cloudFallbackSuggested: constrained,
      automaticCloudSwitch: false,
      accessibilityFeedbackPreserved: true,
      reason: `Profile=${profile}; RAM=${resources.availableRamMB}MB; Thermal=${resources.thermalStatus}; Battery=${resources.batteryPercentage}`,
    };
  }

  async optimizeOnce(): Promise<APOptimizationDecision> {
    if (this.released) {
      throw new Error("APRuntimeOptimizationEngine a fost deja eliberat.");
    }
    const snapshot = this.captureSnapshot();
    this.latestSnapshot = snapshot;
    const next = this.evaluate(snapshot);
    this.latestDecision = next;

    if (this.config.enableAdaptiveOptimization) {
      await this.applyDecision(next);
    }
    return next;
  }

  private async applyDecision(next: APOptimizationDecision): Promise<void> {
    const previous = this.lastApplied;
    const now = this.clockMs();
    const urgent =
      next.profile === "THERMAL_PROTECTION" ||
      next.profile === "MEMORY_PROTECTION" ||
      next.profile === "ULTRA_LOW_POWER";

    if (
      !urgent &&
      previous !== null &&
      previous.profile !== next.profile &&
      now - this.lastProfileChangeMs < this.config.profileCooldownMs
    ) {
      return;
    }

    if (previous?.inferenceThreads !== next.inferenceThreads) {
      await this.target.applyInferenceThreads(next.inferenceThreads);
    }
    if (previous?.allowAdvancedLocalModels !== next.allowAdvancedLocalModels) {
      await this.target.setAdvancedModelsEnabled(next.allowAdvancedLocalModels);
    }
    if (previous?.allowBackgroundInference !== next.allowBackgroundInference) {
      await this.target.setBackgroundInferenceEnabled(next.allowBackgroundInference);
    }
    if (previous?.reduceAudioProcessing !== next.reduceAudioProcessing) {
      await this.target.setReducedAudioProcessing(next.reduceAudioProcessing);
    }
    if (next.releaseIdleModels) {
      await this.target.releaseIdleModels();
    }
    if (previous?.profile !== next.profile) {
      this.lastProfileChangeMs = now;
    }
    this.lastApplied = next;
  }

  release(): void {
    this.released = true;
  }

  getDiagnostics() {
    return {
      module: "AP Runtime Optimization",
      version: "1.0.0",
      resources: this.latestSnapshot,
      recommendedDecision: this.latestDecision,
      lastAppliedDecision: this.lastApplied,
      automaticCloudSwitch: false as const,
      accessibilityPreserved: true as const,
      released: this.released,
    };
  }
}

export class APAudioBufferPool {
  private readonly available: Float32Array[] = [];
  private readonly leased = new Set<Float32Array>();
  private created = 0;
  private reused = 0;
  private exhausted = 0;

  constructor(
    private readonly bufferSize = 512,
    private readonly maximumBuffers = 32
  ) {
    if (bufferSize <= 0 || maximumBuffers <= 0) {
      throw new Error("Dimensiunea și numărul maxim de buffere trebuie să fie pozitive.");
    }
  }

  acquire(): Float32Array | null {
    let buffer: Float32Array;
    if (this.available.length > 0) {
      this.reused += 1;
      buffer = this.available.shift()!;
    } else if (this.created < this.maximumBuffers) {
      this.created += 1;
      buffer = new Float32Array(this.bufferSize);
    } else {
      this.exhausted += 1;
      return null;
    }

    this.leased.add(buffer);
    return buffer;
  }

  release(buffer: Float32Array): boolean {
    if (!this.leased.delete(buffer)) {
      return false;
    }
    // Elimină datele audio reziduale înainte de reutilizare (protecție confidențialitate).
    buffer.fill(0);
    this.available.push(buffer);
    return true;
  }

  trimIdleBuffers(): void {
    while (this.available.length > 0) {
      const buf = this.available.shift()!;
      buf.fill(0);
      this.created -= 1;
    }
  }

  diagnostics() {
    return {
      bufferSize: this.bufferSize,
      maximumBuffers: this.maximumBuffers,
      allocatedBuffers: this.created,
      availableBuffers: this.available.length,
      leasedBuffers: this.leased.size,
      reusedBuffers: this.reused,
      exhaustionEvents: this.exhausted,
      allocatedPayloadBytes: this.created * this.bufferSize * Float32Array.BYTES_PER_ELEMENT,
    };
  }
}

export interface APManagedNeuralModel {
  readonly id: string;
  readonly estimatedRamMB: number;
  load(): Promise<void>;
  unload(): Promise<void>;
  isLoaded(): boolean;
}

export interface APManagedModelStatus {
  id: string;
  loaded: boolean;
  activeLeases: number;
  estimatedRamMB: number;
  lastUsedMs: number;
  pinned: boolean;
}

export class APModelLease {
  private released = false;

  constructor(
    public readonly modelId: string,
    private readonly onRelease: () => void
  ) {}

  release(): void {
    if (this.released) return;
    this.released = true;
    this.onRelease();
  }
}

interface ManagedModelEntry {
  model: APManagedNeuralModel;
  leases: number;
  lastUsedMs: number;
  pinned: boolean;
}

export class APDynamicModelManager {
  private readonly entries = new Map<string, ManagedModelEntry>();

  constructor(
    private readonly maximumModelRamMB = 1024,
    private readonly clockMs: () => number = () => Date.now()
  ) {
    if (maximumModelRamMB <= 0) {
      throw new Error("Bugetul RAM pentru modele trebuie să fie pozitiv.");
    }
  }

  register(model: APManagedNeuralModel, pinned = false): void {
    if (this.entries.has(model.id)) {
      throw new Error(`Modelul '${model.id}' este deja înregistrat.`);
    }
    if (model.estimatedRamMB <= 0) {
      throw new Error(`RAM estimat invalid pentru '${model.id}'.`);
    }
    if (model.isLoaded()) {
      throw new Error(`Modelul '${model.id}' trebuie să fie descărcat la înregistrare.`);
    }
    this.entries.set(model.id, {
      model,
      leases: 0,
      lastUsedMs: 0,
      pinned,
    });
  }

  private estimatedLoadedRamMB(): number {
    let total = 0;
    for (const entry of this.entries.values()) {
      if (entry.model.isLoaded()) {
        total += entry.model.estimatedRamMB;
      }
    }
    return total;
  }

  async acquire(modelId: string): Promise<APModelLease> {
    const entry = this.entries.get(modelId);
    if (!entry) {
      throw new Error(`Model neînregistrat: ${modelId}`);
    }

    if (!entry.model.isLoaded()) {
      const required = entry.model.estimatedRamMB;
      await this.evictIdleModels(required);

      if (this.estimatedLoadedRamMB() + required > this.maximumModelRamMB) {
        throw new Error("Bugetul RAM pentru modele este insuficient");
      }

      try {
        await entry.model.load();
        if (!entry.model.isLoaded()) {
          throw new Error(`Modelul '${modelId}' nu a devenit activ după load().`);
        }
      } catch (err) {
        try {
          await entry.model.unload();
        } catch {}
        throw err;
      }
    }

    entry.leases += 1;
    entry.lastUsedMs = this.clockMs();
    return new APModelLease(modelId, () => {
      if (entry.leases <= 0) {
        throw new Error(`Lease inconsistent pentru modelul '${modelId}'.`);
      }
      entry.leases -= 1;
      entry.lastUsedMs = this.clockMs();
    });
  }

  private async evictIdleModels(requiredRamMB: number): Promise<void> {
    const candidates = Array.from(this.entries.values())
      .filter((e) => e.leases === 0 && !e.pinned && e.model.isLoaded())
      .sort((a, b) => a.lastUsedMs - b.lastUsedMs);

    for (const candidate of candidates) {
      if (this.estimatedLoadedRamMB() + requiredRamMB <= this.maximumModelRamMB) {
        break;
      }
      await candidate.model.unload();
    }
  }

  async releaseIdleModels(): Promise<void> {
    for (const entry of this.entries.values()) {
      if (entry.leases === 0 && !entry.pinned && entry.model.isLoaded()) {
        await entry.model.unload();
      }
    }
  }

  getStatus(): APManagedModelStatus[] {
    return Array.from(this.entries.values()).map((entry) => ({
      id: entry.model.id,
      loaded: entry.model.isLoaded(),
      activeLeases: entry.leases,
      estimatedRamMB: entry.model.estimatedRamMB,
      lastUsedMs: entry.lastUsedMs,
      pinned: entry.pinned,
    }));
  }
}

export type APLatencyStage =
  | "AUDIO_CAPTURE"
  | "SPEECH_DENOISING"
  | "VOICE_ACTIVITY_DETECTION"
  | "SPEECH_RECOGNITION"
  | "INTELLIGENCE_FIRST_TOKEN"
  | "INTELLIGENCE_COMPLETION"
  | "SPEECH_SYNTHESIS"
  | "AUDIO_PLAYBACK_START"
  | "BARGE_IN"
  | "END_TO_END";

export interface APLatencyStatistics {
  stage: APLatencyStage;
  samples: number;
  averageMs: number;
  p50Ms: number;
  p95Ms: number;
  maximumMs: number;
  jitterMs: number;
}

export class APLatencyMonitor {
  private readonly samples = new Map<APLatencyStage, number[]>();

  constructor(private readonly maximumSamplesPerStage = 256) {
    if (maximumSamplesPerStage <= 0) {
      throw new Error("maximumSamplesPerStage trebuie să fie pozitiv.");
    }
  }

  begin(): number {
    return performance.now();
  }

  end(stage: APLatencyStage, startedAtMs: number): number {
    const elapsedMs = Math.max(0, Math.round(performance.now() - startedAtMs));
    this.record(stage, elapsedMs);
    return elapsedMs;
  }

  record(stage: APLatencyStage, durationMs: number): void {
    if (!Number.isFinite(durationMs) || durationMs < 0) {
      throw new Error("Durata măsurată nu poate fi negativă.");
    }
    const queue = this.samples.get(stage) ?? [];
    if (queue.length >= this.maximumSamplesPerStage) {
      queue.shift();
    }
    queue.push(durationMs);
    this.samples.set(stage, queue);
  }

  statistics(): APLatencyStatistics[] {
    const out: APLatencyStatistics[] = [];
    for (const [stage, values] of this.samples.entries()) {
      if (values.length === 0) continue;
      const sorted = [...values].sort((a, b) => a - b);
      const percentile = (p: number) => {
        const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
        return sorted[index]!;
      };
      const avg = sorted.reduce((acc, v) => acc + v, 0) / sorted.length;
      out.push({
        stage,
        samples: sorted.length,
        averageMs: Number(avg.toFixed(2)),
        p50Ms: percentile(0.5),
        p95Ms: percentile(0.95),
        maximumMs: sorted[sorted.length - 1]!,
        jitterMs: sorted[sorted.length - 1]! - sorted[0]!,
      });
    }
    return out;
  }

  reset(): void {
    this.samples.clear();
  }
}

export type APNeuralPrecision = "FP32" | "FP16" | "BF16" | "INT8" | "INT4";

export const QUANTIZATION_MEMORY_GB_PER_BILLION_PARAMS: Record<APNeuralPrecision, number> = {
  FP32: 4.0,
  FP16: 2.0,
  BF16: 2.0,
  INT8: 1.0,
  INT4: 0.5,
};

export interface APNeuralMemoryEstimate {
  billionParameters: number;
  precision: APNeuralPrecision;
  parameterMemoryGB: number;
  reductionVsFp32Percent: number;
  caveat: string;
}

export function calculateNeuralParameterMemoryGB(
  billionParameters: number,
  precision: APNeuralPrecision
): APNeuralMemoryEstimate {
  if (!Number.isFinite(billionParameters) || billionParameters <= 0) {
    throw new Error("Numărul de parametri (în miliarde) trebuie să fie pozitiv.");
  }
  const gbPerB = QUANTIZATION_MEMORY_GB_PER_BILLION_PARAMS[precision];
  const parameterMemoryGB = Number((billionParameters * gbPerB).toFixed(2));
  const fp32GB = billionParameters * QUANTIZATION_MEMORY_GB_PER_BILLION_PARAMS.FP32;
  const reductionVsFp32Percent = Math.round(((fp32GB - parameterMemoryGB) / fp32GB) * 100);

  return {
    billionParameters,
    precision,
    parameterMemoryGB,
    reductionVsFp32Percent,
    caveat:
      "Estimare matematică strict pentru parametri; nu include KV-cache, activări, buffere și overhead runtime ONNX.",
  };
}

export interface APQuantizationCompatibilityEntry {
  modelId: string;
  modelName: string;
  recommendedPrecision: APModelQuantization;
  rationale: string;
  preserveRomanianDiacritics: boolean;
}

export const AP_QUANTIZATION_COMPATIBILITY_MATRIX: readonly APQuantizationCompatibilityEntry[] = [
  {
    modelId: "silero-vad-v5",
    modelName: "Silero VAD v5",
    recommendedPrecision: "FP32",
    rationale: "Model foarte mic (<20 MB); cuantizarea arbitrară nu aduce câștig real și poate afecta detecția vocalei.",
    preserveRomanianDiacritics: true,
  },
  {
    modelId: "gtcrn-denoiser",
    modelName: "GTCRN Speech Denoiser",
    recommendedPrecision: "FP32",
    rationale: "Supresor ușor de zgomot; FP32 păstrează claritatea spectrală pentru consoanele românești.",
    preserveRomanianDiacritics: true,
  },
  {
    modelId: "piper-mihai-ro-medium",
    modelName: "Piper Mihai RO Medium",
    recommendedPrecision: "FP32",
    rationale: "Nu se cuantizează arbitrar fără verificare auditivă a naturaleții și diacriticelor în română.",
    preserveRomanianDiacritics: true,
  },
  {
    modelId: "sherpa-whisper-base-int8",
    modelName: "Sherpa-ONNX Whisper Base INT8",
    recommendedPrecision: "INT8",
    rationale: "Variantă pre-cuantizată Sherpa-ONNX recomandată inițial pentru echilibru RAM/viteză pe ARM64.",
    preserveRomanianDiacritics: true,
  },
  {
    modelId: "sherpa-whisper-small-int8",
    modelName: "Sherpa-ONNX Whisper Small INT8",
    recommendedPrecision: "INT8",
    rationale: "Variantă avansată încărcată dinamic doar când profilul și RAM-ul disponibil o permit.",
    preserveRomanianDiacritics: true,
  },
];

export const AP_MODEL_LOADING_STRATEGY = [
  { component: "Silero VAD", modelId: "silero-vad-v5", policy: "Activ în timpul sesiunii vocale", execution: "LOCAL" },
  { component: "GTCRN Denoiser", modelId: "gtcrn-denoiser", policy: "Activ când procesarea zgomotului este necesară", execution: "LOCAL" },
  { component: "Keyword Spotter", modelId: "sherpa-kws-zipformer-ro", policy: "Activ doar în standby autorizat", execution: "LOCAL" },
  { component: "Whisper Local", modelId: "sherpa-whisper-base-int8", policy: "Încărcat dinamic prin lease pentru transcriere", execution: "LOCAL" },
  { component: "Piper Mihai", modelId: "piper-mihai-ro-medium", policy: "Păstrat temporar cald în conversații continue dacă RAM permite", execution: "LOCAL" },
  { component: "LLM Local", modelId: "gemma-litert-local", policy: "Încărcat exclusiv dacă dispozitivul și profilul permit", execution: "LOCAL" },
  { component: "GPT-OSS Groq", modelId: "groq-gpt-oss-20b", policy: "Acces cloud fără încărcare în RAM local (doar cu AP Cost Guard)", execution: "CLOUD" },
] as const;

export const AP_CONVERSATIONAL_LATENCY_TARGETS = [
  { stage: "VOICE_ACTIVITY_DETECTION", operation: "Procesare cadru VAD", targetLabel: "5–20 ms", targetMaxMs: 20 },
  { stage: "BARGE_IN", operation: "Detectare întrerupere vocală", targetLabel: "100–300 ms", targetMaxMs: 300 },
  { stage: "AUDIO_PLAYBACK_START", operation: "Oprire redare audio", targetLabel: "Sub 150 ms după confirmare", targetMaxMs: 150 },
  { stage: "SPEECH_RECOGNITION", operation: "Transcriere segment scurt", targetLabel: "200–1.500 ms", targetMaxMs: 1500 },
  { stage: "INTELLIGENCE_FIRST_TOKEN", operation: "Primul token AI cloud", targetLabel: "200–800 ms", targetMaxMs: 800 },
  { stage: "SPEECH_SYNTHESIS", operation: "Primul segment Piper", targetLabel: "100–500 ms", targetMaxMs: 500 },
  { stage: "END_TO_END", operation: "Începerea răspunsului vocal", targetLabel: "700–2.500 ms", targetMaxMs: 2500 },
] as const;

export const AP_HARDWARE_ACCELERATION_POLICY = {
  targetDevice: "Samsung Galaxy S26 FE (ARM64)",
  assumeGpuOrNpuFromChipName: false,
  verifiedBaselineBackend: "CPU" as APComputeBackend,
  requireRuntimeOperatorCheckForAccelerator: true,
  initialConfigurableModelRamBudgetMB: 1024,
  initialConfigurableMaxInferenceThreads: 4,
  longRunStabilityHorizonsMinutes: [15, 30, 60, 120, 480] as const,
  untestedEightHourStabilityClaimForbidden: true,
} as const;

export interface APLocalCloudRouteInput {
  decision: APOptimizationDecision;
  networkAvailable: boolean;
  costGuardAuthorized: boolean;
  remainingMonthlyBudgetEUR: number;
}

export interface APLocalCloudRouteResult {
  backend: APComputeBackend;
  useLocal: boolean;
  allowPaidCloud: boolean;
  reason: string;
}

export function evaluateLocalCloudRouting(input: APLocalCloudRouteInput): APLocalCloudRouteResult {
  // Indisponibilitatea sau presiunea resurselor locale NU autorizează automat cheltuieli cloud.
  const canUsePaidCloud =
    input.networkAvailable &&
    input.costGuardAuthorized &&
    input.remainingMonthlyBudgetEUR > 0;

  if (input.decision.cloudFallbackSuggested && canUsePaidCloud) {
    return {
      backend: "CLOUD",
      useLocal: false,
      allowPaidCloud: true,
      reason: "Presiune locală ridicată și solicitare cloud autorizată explicit prin AP Cost Guard.",
    };
  }

  return {
    backend: "CPU",
    useLocal: true,
    allowPaidCloud: false,
    reason: input.decision.cloudFallbackSuggested
      ? "Presiune locală detectată, dar procesarea rămâne locală (buget/autorizare cloud indisponibilă; zero costuri neautorizate)."
      : "Procesare locală prioritară conform politicii AP Agent – AURA.",
  };
}

export function detectWebRuntimeCapabilities(): {
  environment: "WEB_BROWSER" | "NODE_CONTAINER";
  hardwareConcurrency: number;
  deviceMemoryGB: number | null;
  online: boolean;
  androidNpuVerified: false;
  note: string;
} {
  const hasNavigator = typeof navigator !== "undefined";
  const hardwareConcurrency = hasNavigator && typeof navigator.hardwareConcurrency === "number"
    ? navigator.hardwareConcurrency
    : 1;
  const deviceMemoryGB =
    hasNavigator && "deviceMemory" in navigator && typeof (navigator as Navigator & { deviceMemory?: number }).deviceMemory === "number"
      ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null
      : null;
  const online = hasNavigator && typeof navigator.onLine === "boolean" ? navigator.onLine : true;

  return {
    environment: hasNavigator ? "WEB_BROWSER" : "NODE_CONTAINER",
    hardwareConcurrency,
    deviceMemoryGB,
    online,
    androidNpuVerified: false,
    note: "Telemetrie web/container; valorile reale Samsung Galaxy S26 FE se obțin exclusiv din build-ul Android nativ.",
  };
}

export const RUNTIME_OPTIMIZATION_SPEC = {
  moduleId: "022",
  name: "AP Runtime Optimization",
  packageName: "com.accesspower.aura.performance",
  kotlinClasses: [
    "APRuntimeOptimizationEngine",
    "APAudioBufferPool",
    "APDynamicModelManager",
    "APLatencyMonitor",
  ],
  componentsCount: AP_RUNTIME_OPT_20_COMPONENTS.length,
  registeredCatalogCount: INITIAL_MODEL_CATALOG_DESCRIPTORS.length,
  defaultModelRamBudgetMB: 1024,
  defaultMaxInferenceThreads: 4,
  defaultMonthlyBudgetEUR: COST_GUARD_SPEC.defaultMonthlyLimitEUR,
  maxMonthlyBudgetEUR: COST_GUARD_SPEC.hardMonthlyCeilingEUR,
  automaticCloudSwitchAllowed: false,
  automaticMicrophoneRestartAllowed: false,
  kotlinCompiledInWebContainer: false,
} as const;

export function getRuntimeOptimizationSummary(): string {
  return `Modulul 022 (${RUNTIME_OPTIMIZATION_SPEC.name}) integrează cele ${RUNTIME_OPTIMIZATION_SPEC.componentsCount} componente adaptive (profiluri RAM/baterie/termic, APAudioBufferPool cu zeroizare, APDynamicModelManager cu buget configurabil ${RUNTIME_OPTIMIZATION_SPEC.defaultModelRamBudgetMB} MB și APLatencyMonitor per etapă), cu procesare locală prioritară și comutare cloud automată dezactivată.`;
}
