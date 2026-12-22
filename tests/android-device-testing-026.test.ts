import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  AP_24_DEVICE_TESTING_DELIVERABLES,
  AP_ANDROID_30_VALIDATION_COMPONENTS,
  AP_ANDROID_DEVICE_TESTING_ARTIFACTS,
  AP_BACKGROUND_MIC_EXECUTION_POLICY,
  AP_ENDURANCE_SCENARIOS,
  AP_NATIVE_RUNTIME_VERIFICATION_TARGETS,
  AP_OFFLINE_AND_HYBRID_POLICY,
  AP_PRIORITY_ANDROID_DEVICES,
  AP_VOICE_TESTING_MATRIX,
  ANDROID_THERMAL_STATUS,
  APAdaptiveDeviceProtectionController,
  buildDeviceTestingDeliverablesReport,
  deriveDynamicRuntimeAdaptation,
  evaluateDeviceReleaseGate,
  evaluateDeviceResourcePressure,
  shouldAbortEnduranceTest,
  shouldAllowAutomaticNetworkRetry,
  simulateBatteryIntelligence,
  type APDeviceSnapshot,
  type APDeviceValidationRecord,
} from "../src/lib/android-device-testing-engine";

const WORKSPACE_ROOT = process.cwd();

test("Module 026: Kotlin artifacts, ProGuard rules, CI secret scan & component registries exist cleanly", () => {
  for (const relPath of Object.values(AP_ANDROID_DEVICE_TESTING_ARTIFACTS)) {
    const fullPath = path.join(WORKSPACE_ROOT, relPath);
    assert.equal(fs.existsSync(fullPath), true, `Missing artifact: ${relPath}`);
  }

  const proguard = fs.readFileSync(
    path.join(WORKSPACE_ROOT, AP_ANDROID_DEVICE_TESTING_ARTIFACTS.proguardRules),
    "utf8"
  );
  assert.match(proguard, /-keep class com\.accesspower\.aura\.testing\.\*\*/);

  const ci = fs.readFileSync(
    path.join(WORKSPACE_ROOT, AP_ANDROID_DEVICE_TESTING_ARTIFACTS.ciWorkflow),
    "utf8"
  );
  assert.match(ci, /Potential API key pattern detected inside APK/);

  assert.equal(AP_ANDROID_30_VALIDATION_COMPONENTS.length, 30);
  assert.equal(AP_NATIVE_RUNTIME_VERIFICATION_TARGETS.length, 11);
  assert.equal(AP_ENDURANCE_SCENARIOS.length, 10);
  assert.equal(AP_VOICE_TESTING_MATRIX.length, 15);
  assert.equal(AP_24_DEVICE_TESTING_DELIVERABLES.length, 24);
  assert.equal(AP_OFFLINE_AND_HYBRID_POLICY.defaultApiBudgetEur, 0);
  assert.equal(AP_BACKGROUND_MIC_EXECUTION_POLICY.autoRestartMicrophoneAfterReboot, false);
  assert.equal(AP_BACKGROUND_MIC_EXECUTION_POLICY.autoRestartMicrophoneAfterExplicitStop, false);

  for (const target of AP_PRIORITY_ANDROID_DEVICES) {
    assert.equal(target.hardcodedSpecsAllowed, false);
    assert.equal(target.totalRamMB, null);
    assert.equal(target.cpuCores, null);
    assert.equal(target.gpuModel, null);
  }
});

test("Module 026: Dynamic adaptation, resource pressure & adaptive protection hysteresis + protected recovery", () => {
  const highEndSnapshot: APDeviceSnapshot = {
    manufacturer: "Samsung",
    model: "RuntimeDetectedFlagship",
    androidVersion: "16",
    sdkVersion: 36,
    supportedAbis: ["arm64-v8a"],
    cpuCores: 8,
    totalRamMB: 8192,
    availableRamMB: 3600,
    availableStorageMB: 45_000,
    batteryPercentage: 85,
    batteryTemperatureC: 31.2,
    thermalStatus: ANDROID_THERMAL_STATUS.NONE,
    charging: true,
    powerSaveMode: false,
    lowMemory: false,
    timestampMs: 1_000,
  };

  const modestSnapshot: APDeviceSnapshot = {
    ...highEndSnapshot,
    model: "RuntimeDetectedMidrange",
    totalRamMB: 5600,
    availableRamMB: 1050,
    cpuCores: 8,
    batteryPercentage: 18,
    powerSaveMode: true,
  };

  const adaptHigh = deriveDynamicRuntimeAdaptation(highEndSnapshot);
  const adaptModest = deriveDynamicRuntimeAdaptation(modestSnapshot);
  assert.equal(adaptHigh.arm64Supported, true);
  assert.equal(adaptHigh.recommendedThreads, 4);
  assert.equal(adaptHigh.preferredQuantization, "int8");
  assert.equal(adaptHigh.automaticPaidCloudSwitch, false);

  assert.equal(adaptModest.recommendedThreads, 1);
  assert.equal(adaptModest.preferredQuantization, "int8_lite");
  assert.equal(adaptModest.allowOptionalWarmModels, false);

  assert.equal(evaluateDeviceResourcePressure(highEndSnapshot), "NORMAL");
  assert.equal(evaluateDeviceResourcePressure(modestSnapshot), "WARNING");
  assert.equal(
    evaluateDeviceResourcePressure({ ...highEndSnapshot, thermalStatus: ANDROID_THERMAL_STATUS.CRITICAL }),
    "CRITICAL"
  );

  const controller = new APAdaptiveDeviceProtectionController(15_000, 900, 39.5);
  // 1) Normal -> Performance (charging)
  const d1 = controller.evaluate(
    {
      device: highEndSnapshot,
      processRamPssMB: 180,
      javaHeapUsedMB: 42,
      nativeHeapAllocatedMB: 96,
      processCpuPercentOfOneCore: 45,
      pressure: "NORMAL",
      timestampMs: 10_000,
    },
    10_000,
    { anyModelInActiveUse: true, preferPerformanceWhenCharging: true }
  );
  assert.equal(d1.mode, "PERFORMANCE");

  // 2) Escalate immediately to LOW_RESOURCE even with active inference -> never release active models
  const d2 = controller.evaluate(
    {
      device: { ...highEndSnapshot, availableRamMB: 700 },
      processRamPssMB: 210,
      javaHeapUsedMB: 50,
      nativeHeapAllocatedMB: 120,
      processCpuPercentOfOneCore: 110,
      pressure: "HIGH",
      timestampMs: 12_000,
    },
    12_000,
    { anyModelInActiveUse: true }
  );
  assert.equal(d2.mode, "LOW_RESOURCE");
  assert.equal(d2.releaseUnusedModelsAllowed, false);
  assert.equal(d2.automaticPaidCloudFallback, false);

  // 3) Hysteresis blocks premature relaxation inside 15s window
  const d3 = controller.evaluate(
    {
      device: highEndSnapshot,
      processRamPssMB: 170,
      javaHeapUsedMB: 40,
      nativeHeapAllocatedMB: 90,
      processCpuPercentOfOneCore: 30,
      pressure: "NORMAL",
      timestampMs: 15_000,
    },
    15_000,
    { anyModelInActiveUse: false }
  );
  assert.equal(d3.mode, "LOW_RESOURCE");

  // 4) Critical thermal triggers PROTECTED & refuses automatic exit until recoverFromProtected checks pass
  const d4 = controller.evaluate(
    {
      device: { ...highEndSnapshot, batteryTemperatureC: 46.0 },
      processRamPssMB: 220,
      javaHeapUsedMB: 52,
      nativeHeapAllocatedMB: 130,
      processCpuPercentOfOneCore: 95,
      pressure: "CRITICAL",
      timestampMs: 20_000,
    },
    20_000,
    { anyModelInActiveUse: false }
  );
  assert.equal(d4.mode, "PROTECTED");
  assert.equal(d4.pauseHeavyInference, true);
  assert.equal(d4.releaseUnusedModelsAllowed, true);

  const deniedRecovery = controller.recoverFromProtected(
    { ...highEndSnapshot, batteryTemperatureC: 41.2 },
    25_000
  );
  assert.equal(deniedRecovery.recovered, false);
  assert.equal(deniedRecovery.mode, "PROTECTED");

  const allowedRecovery = controller.recoverFromProtected(highEndSnapshot, 40_000);
  assert.equal(allowedRecovery.recovered, true);
  assert.equal(allowedRecovery.mode, "EFFICIENT");
});

test("Module 026: Battery simulation, endurance cutoffs, network retry safety & fail-closed release gate", () => {
  const batterySim = simulateBatteryIntelligence({
    batteryCapacityMah: 4500,
    standbyMa: 100,
    activeMa: 650,
    activeProcessingPercent: 30,
    durationHours: 8,
  });
  assert.equal(batterySim.isTheoreticalSimulation, true);
  assert.equal(batterySim.measuredOnRealPhone, false);
  assert.equal(batterySim.estimatedConsumedMah, 2120);
  assert.equal(batterySim.estimatedDrainPercent, 47.1);
  assert.equal(batterySim.theoreticalAutonomyHours, 17.0);

  const abortCheck = shouldAbortEnduranceTest({
    thermalCritical: true,
    repeatedErrorsCount: 1,
    drainPerHourPercent: 8,
    uncontrolledMicrophoneState: false,
  });
  assert.equal(abortCheck.abort, true);

  assert.equal(
    shouldAllowAutomaticNetworkRetry({
      idempotent: false,
      canIncurBillableCost: true,
      hasExplicitUserRetryConsent: false,
    }).retryAllowed,
    false
  );
  assert.equal(
    shouldAllowAutomaticNetworkRetry({
      idempotent: true,
      canIncurBillableCost: false,
      hasExplicitUserRetryConsent: false,
    }).retryAllowed,
    true
  );

  // Release gate must reject simulated/emulator passes and missing physical passes
  const simulatedRecords: APDeviceValidationRecord[] = AP_ANDROID_30_VALIDATION_COMPONENTS.map(
    (c, idx) => ({
      id: c.id,
      environment: idx % 2 === 0 ? "SIMULATED" : "EMULATOR",
      status: "PASSED",
      measuredDeviceModel: "Emulator",
      evidenceHashSha256: "abc123",
    })
  );

  const blockedGate = evaluateDeviceReleaseGate({
    records: simulatedRecords,
    signals: {
      nativeCrashesDetected: 0,
      jniErrorsDetected: 0,
      significantMemoryLeaksDetected: 0,
      uncontrolledOverheatingEvents: 0,
      unauthorizedMicActivations: 0,
      unauthorizedCloudSpendCents: 0,
      accessibilityRegressions: 0,
      incompatibleModelsDetected: 0,
      dataLossEvents: 0,
    },
    apkValidation: {
      arm64OnlyAbi: true,
      manifestVerified: true,
      permissionsMinimized: true,
      nativeLibrariesIntegrityVerified: true,
      signatureVerified: true,
      debugInstallAndBootVerifiedOnDevice: false,
      embeddedApiKeysFound: false,
      autoPublished: false,
    },
  });
  assert.equal(blockedGate.releaseAuthorized, false);
  assert.equal(blockedGate.physicalDevicePassedCount, 0);
  assert.equal(blockedGate.simulatedCount, 15);
  assert.equal(blockedGate.emulatorCount, 15);

  const deliverables = buildDeviceTestingDeliverablesReport(blockedGate);
  assert.equal(deliverables.length, 24);
  assert.equal(deliverables[0].status, "IMPLEMENTED_CODE_AND_TS");
  assert.equal(deliverables[22].status, "REQUIRES_PHYSICAL_DEVICE_OR_CI");

  // Authorize only when all 30 physical device passes exist alongside verified APK and clean safety signals
  const physicalRecords: APDeviceValidationRecord[] = AP_ANDROID_30_VALIDATION_COMPONENTS.map(
    (c) => ({
      id: c.id,
      environment: "PHYSICAL_DEVICE",
      status: "PASSED",
      measuredDeviceModel: "Samsung Galaxy S26 FE",
      evidenceHashSha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    })
  );

  const authorizedGate = evaluateDeviceReleaseGate({
    records: physicalRecords,
    signals: {
      nativeCrashesDetected: 0,
      jniErrorsDetected: 0,
      significantMemoryLeaksDetected: 0,
      uncontrolledOverheatingEvents: 0,
      unauthorizedMicActivations: 0,
      unauthorizedCloudSpendCents: 0,
      accessibilityRegressions: 0,
      incompatibleModelsDetected: 0,
      dataLossEvents: 0,
    },
    apkValidation: {
      arm64OnlyAbi: true,
      manifestVerified: true,
      permissionsMinimized: true,
      nativeLibrariesIntegrityVerified: true,
      signatureVerified: true,
      debugInstallAndBootVerifiedOnDevice: true,
      embeddedApiKeysFound: false,
      autoPublished: false,
    },
    romanianVoiceSelection: {
      selected: {
        id: "ro-local-v1",
        sttModelId: "whisper-local-ro",
        ttsModelId: "piper-mihai-ro",
        denoiserId: "GTCRN",
        execution: "LOCAL",
        securityPassed: true,
        privacyPassed: true,
        accessibilityPassed: true,
        micStopSafetyPassed: true,
        costGuardApproved: true,
        estimatedMonthlyCostEUR: 0,
        requiredRamMB: 600,
        measuredWer: 0.08,
        measuredEntityRate: 0.94,
        measuredRtf: 0.35,
        measuredP95LatencyMs: 620,
      },
    },
    accessibilityReport: { accessibilityGatePassed: true },
  });
  assert.equal(authorizedGate.releaseAuthorized, true);
  assert.equal(authorizedGate.physicalDevicePassedCount, 30);
  assert.equal(authorizedGate.remainingBlockers.length, 0);
});
