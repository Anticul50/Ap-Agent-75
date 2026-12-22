import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  ANDROID_THERMAL_STATUS_NONE,
  ANDROID_THERMAL_STATUS_SEVERE,
  APAudioBufferPool,
  APDynamicModelManager,
  APLatencyMonitor,
  APRuntimeOptimizationEngine,
  AP_CONVERSATIONAL_LATENCY_TARGETS,
  AP_HARDWARE_ACCELERATION_POLICY,
  AP_QUANTIZATION_COMPATIBILITY_MATRIX,
  AP_RUNTIME_OPTIMIZATION_ARTIFACTS,
  AP_RUNTIME_OPT_20_COMPONENTS,
  DEFAULT_RUNTIME_OPTIMIZATION_CONFIG,
  RUNTIME_OPTIMIZATION_SPEC,
  calculateNeuralParameterMemoryGB,
  detectWebRuntimeCapabilities,
  evaluateLocalCloudRouting,
  getRuntimeOptimizationSummary,
  type APDeviceResourceSnapshot,
  type APManagedNeuralModel,
  type APRuntimeOptimizationTarget,
} from "../src/lib/runtime-optimization-engine";

function makeSnapshot(overrides: Partial<APDeviceResourceSnapshot> = {}): APDeviceResourceSnapshot {
  return {
    timestampMs: 1_700_000_000_000,
    totalRamMB: 8192,
    availableRamMB: 3072,
    processRamMB: 180,
    lowMemory: false,
    cpuCores: 8,
    batteryPercentage: 75,
    charging: false,
    powerSaveMode: false,
    thermalStatus: ANDROID_THERMAL_STATUS_NONE,
    supportedABIs: ["arm64-v8a"],
    networkAvailable: true,
    ...overrides,
  };
}

test("Module 022: Kotlin/TS artifacts exist on disk and ProGuard preserves performance classes", () => {
  for (const relPath of Object.values(AP_RUNTIME_OPTIMIZATION_ARTIFACTS)) {
    assert.ok(fs.existsSync(path.resolve(relPath)), `Lipsește artefactul 022: ${relPath}`);
  }

  const proguard = fs.readFileSync(
    path.resolve(AP_RUNTIME_OPTIMIZATION_ARTIFACTS.proguardRules),
    "utf8"
  );
  assert.ok(proguard.includes("com.accesspower.aura.performance.**"));

  assert.equal(AP_RUNTIME_OPT_20_COMPONENTS.length, 20);
  assert.equal(RUNTIME_OPTIMIZATION_SPEC.automaticCloudSwitchAllowed, false);
  assert.equal(RUNTIME_OPTIMIZATION_SPEC.automaticMicrophoneRestartAllowed, false);
  assert.equal(RUNTIME_OPTIMIZATION_SPEC.kotlinCompiledInWebContainer, false);
  assert.equal(AP_HARDWARE_ACCELERATION_POLICY.assumeGpuOrNpuFromChipName, false);
  assert.equal(AP_HARDWARE_ACCELERATION_POLICY.untestedEightHourStabilityClaimForbidden, true);
  assert.ok(AP_CONVERSATIONAL_LATENCY_TARGETS.length >= 7);
  assert.ok(AP_QUANTIZATION_COMPATIBILITY_MATRIX.length >= 5);
  assert.ok(getRuntimeOptimizationSummary().includes("022"));
});

test("Module 022: APRuntimeOptimizationEngine evaluates all 6 profiles and respects cooldown & urgent bypass", async () => {
  let snapshot = makeSnapshot();
  let now = 100_000;
  const calls: { threads: number[]; idleReleases: number } = { threads: [], idleReleases: 0 };

  const target: APRuntimeOptimizationTarget = {
    applyInferenceThreads: async (threads) => {
      calls.threads.push(threads);
    },
    setAdvancedModelsEnabled: async () => {},
    setBackgroundInferenceEnabled: async () => {},
    releaseIdleModels: async () => {
      calls.idleReleases += 1;
    },
    setReducedAudioProcessing: async () => {},
  };

  const engine = new APRuntimeOptimizationEngine(
    () => snapshot,
    target,
    DEFAULT_RUNTIME_OPTIMIZATION_CONFIG,
    () => now
  );

  // 1. Default Balanced (3 GB free, 75% battery, not charging)
  const dBalanced = await engine.optimizeOnce();
  assert.equal(dBalanced.profile, "BALANCED");
  assert.equal(dBalanced.inferenceThreads, 2);
  assert.equal(dBalanced.automaticCloudSwitch, false);
  assert.equal(dBalanced.accessibilityFeedbackPreserved, true);

  // 2. Switch to PERFORMANCE while charging — blocked inside 30s cooldown
  snapshot = makeSnapshot({ charging: true, thermalStatus: ANDROID_THERMAL_STATUS_NONE });
  now += 5_000;
  await engine.optimizeOnce();
  assert.equal(engine.getDiagnostics().lastAppliedDecision?.profile, "BALANCED");

  // 3. Past 30s cooldown -> applies PERFORMANCE (4 threads)
  now += 35_000;
  await engine.optimizeOnce();
  assert.equal(engine.getDiagnostics().lastAppliedDecision?.profile, "PERFORMANCE");
  assert.equal(engine.getDiagnostics().lastAppliedDecision?.inferenceThreads, 4);
  assert.equal(engine.getDiagnostics().lastAppliedDecision?.allowBackgroundInference, true);

  // 4. Urgent THERMAL_PROTECTION bypasses cooldown immediately
  now += 2_000;
  snapshot = makeSnapshot({ thermalStatus: ANDROID_THERMAL_STATUS_SEVERE });
  const dThermal = await engine.optimizeOnce();
  assert.equal(dThermal.profile, "THERMAL_PROTECTION");
  assert.equal(dThermal.inferenceThreads, 1);
  assert.equal(engine.getDiagnostics().lastAppliedDecision?.profile, "THERMAL_PROTECTION");
  assert.ok(calls.idleReleases >= 1);

  // 5. Direct evaluate() checks for MEMORY_PROTECTION, ULTRA_LOW_POWER, ENERGY_SAVER
  const dMem = engine.evaluate(makeSnapshot({ lowMemory: true }));
  assert.equal(dMem.profile, "MEMORY_PROTECTION");
  assert.equal(dMem.memoryPressure, "CRITICAL");

  const dUltraLow = engine.evaluate(makeSnapshot({ batteryPercentage: 8, charging: false }));
  assert.equal(dUltraLow.profile, "ULTRA_LOW_POWER");

  const dSaver = engine.evaluate(makeSnapshot({ powerSaveMode: true }));
  assert.equal(dSaver.profile, "ENERGY_SAVER");
});

test("Module 022: APAudioBufferPool reuses zeroed buffers and tracks exhaustion accurately", () => {
  const pool = new APAudioBufferPool(16, 2);

  const b1 = pool.acquire()!;
  const b2 = pool.acquire()!;
  assert.ok(b1 && b2);
  assert.equal(pool.acquire(), null);

  b1.fill(0.75);
  assert.equal(pool.release(b1), true);
  assert.equal(pool.release(b1), false); // double release ignored

  // Privacy: buffer is zeroed before reuse
  assert.equal(b1.every((v) => v === 0), true);

  const b3 = pool.acquire()!;
  assert.strictEqual(b3, b1);

  const diag = pool.diagnostics();
  assert.equal(diag.reusedBuffers, 1);
  assert.equal(diag.exhaustionEvents, 1);
  assert.equal(diag.leasedBuffers, 2);

  pool.release(b2);
  pool.release(b3);
  pool.trimIdleBuffers();
  assert.equal(pool.diagnostics().allocatedBuffers, 0);
});

test("Module 022: APDynamicModelManager enforces RAM ceiling, leases, pinned models, and LRU eviction", async () => {
  let time = 1000;
  const manager = new APDynamicModelManager(1000, () => ++time);

  const makeModel = (id: string, ram: number, failLoad = false): APManagedNeuralModel => {
    let loaded = false;
    return {
      id,
      estimatedRamMB: ram,
      isLoaded: () => loaded,
      load: async () => {
        if (failLoad) throw new Error("Simulated load failure");
        loaded = true;
      },
      unload: async () => {
        loaded = false;
      },
    };
  };

  const vad = makeModel("silero-vad", 100);
  const piper = makeModel("piper-mihai", 500);
  const whisper = makeModel("whisper-small", 500);
  const broken = makeModel("broken-model", 100, true);

  manager.register(vad, true); // pinned
  manager.register(piper, false);
  manager.register(whisper, false);
  manager.register(broken, false);

  const vadLease = await manager.acquire("silero-vad");
  vadLease.release();
  vadLease.release(); // idempotent release

  const piperLease = await manager.acquire("piper-mihai");
  // Cannot evict active-leased piper or pinned vad when loading 500 MB whisper (100+500+500 > 1000)
  await assert.rejects(() => manager.acquire("whisper-small"), /Bugetul RAM/);

  // Release piper so it becomes an idle LRU candidate; acquiring whisper should evict piper automatically
  piperLease.release();
  const whisperLease = await manager.acquire("whisper-small");
  assert.equal(vad.isLoaded(), true);
  assert.equal(piper.isLoaded(), false);
  assert.equal(whisper.isLoaded(), true);

  // Failed load unloads cleanly without leaving active lease
  await assert.rejects(() => manager.acquire("broken-model"), /Simulated load failure/);
  assert.equal(broken.isLoaded(), false);

  whisperLease.release();
  await manager.releaseIdleModels();
  // Pinned VAD stays loaded; unpinned idle whisper unloads
  assert.equal(vad.isLoaded(), true);
  assert.equal(whisper.isLoaded(), false);
});

test("Module 022: APLatencyMonitor, quantization calculator, and local-first Cost Guard routing", () => {
  const monitor = new APLatencyMonitor(5);
  [10, 20, 30, 40, 50, 100].forEach((ms) => monitor.record("SPEECH_RECOGNITION", ms));
  const stats = monitor.statistics().find((s) => s.stage === "SPEECH_RECOGNITION")!;
  assert.equal(stats.samples, 5); // oldest sample (10) evicted
  assert.equal(stats.p50Ms, 40);
  assert.equal(stats.p95Ms, 100);
  assert.equal(stats.maximumMs, 100);
  assert.equal(stats.jitterMs, 80);

  const est3B = calculateNeuralParameterMemoryGB(3, "INT8");
  assert.equal(est3B.parameterMemoryGB, 3);
  assert.equal(est3B.reductionVsFp32Percent, 75);

  const est3BFp16 = calculateNeuralParameterMemoryGB(3, "FP16");
  assert.equal(est3BFp16.parameterMemoryGB, 6);
  assert.equal(est3BFp16.reductionVsFp32Percent, 50);

  const engine = new APRuntimeOptimizationEngine(
    () => makeSnapshot({ lowMemory: true }),
    {
      applyInferenceThreads: async () => {},
      setAdvancedModelsEnabled: async () => {},
      setBackgroundInferenceEnabled: async () => {},
      releaseIdleModels: async () => {},
      setReducedAudioProcessing: async () => {},
    }
  );
  const constrainedDecision = engine.evaluate(makeSnapshot({ lowMemory: true }));

  // Local pressure WITHOUT Cost Guard approval / budget MUST stay local
  const blockedCloud = evaluateLocalCloudRouting({
    decision: constrainedDecision,
    networkAvailable: true,
    costGuardAuthorized: false,
    remainingMonthlyBudgetEUR: 0,
  });
  assert.equal(blockedCloud.useLocal, true);
  assert.equal(blockedCloud.allowPaidCloud, false);

  // With explicit Cost Guard authorization + remaining budget + network -> cloud fallback allowed
  const authorizedCloud = evaluateLocalCloudRouting({
    decision: constrainedDecision,
    networkAvailable: true,
    costGuardAuthorized: true,
    remainingMonthlyBudgetEUR: 4.5,
  });
  assert.equal(authorizedCloud.backend, "CLOUD");
  assert.equal(authorizedCloud.allowPaidCloud, true);

  const webCaps = detectWebRuntimeCapabilities();
  assert.equal(webCaps.androidNpuVerified, false);
});
