import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  AP_NATIVE_BUILD_ARTIFACTS,
  AP_NATIVE_BUILD_RECONCILIATION,
  EXISTING_APPS_ANDROID_CONFIG,
  TARGET_021_NATIVE_BUILD_SPEC,
  estimateGitHubActionsCost,
  getNativeBuildSummary,
} from "../src/lib/native-build-engine";

test("Module 021: AP Native Build scaffold files exist on disk and match ARM64 spec", () => {
  for (const relPath of Object.values(AP_NATIVE_BUILD_ARTIFACTS)) {
    const abs = path.resolve(relPath);
    assert.ok(fs.existsSync(abs), `Lipsește artefactul 021: ${relPath}`);
  }

  const cmake = fs.readFileSync(path.resolve(AP_NATIVE_BUILD_ARTIFACTS.cmakeLists), "utf8");
  assert.ok(cmake.includes("max-page-size=16384"), "CMake trebuie să includă aliniere 16 KB");

  const proguard = fs.readFileSync(path.resolve(AP_NATIVE_BUILD_ARTIFACTS.proguardRules), "utf8");
  assert.ok(proguard.includes("com.k2fsa.sherpa.onnx.**"));
  assert.ok(proguard.includes("com.accesspower.aura.voice.**"));

  const workflow = fs.readFileSync(path.resolve(AP_NATIVE_BUILD_ARTIFACTS.auraNativeWorkflow), "utf8");
  assert.ok(workflow.includes("sha256sum --check SHA256SUMS"));
  assert.ok(workflow.includes("apksigner"));
  assert.ok(workflow.includes("apps/android"));

  assert.equal(EXISTING_APPS_ANDROID_CONFIG.compileSdk, 36);
  assert.equal(TARGET_021_NATIVE_BUILD_SPEC.compileSdk, 36);
  assert.ok(AP_NATIVE_BUILD_RECONCILIATION.some((r) => r.status === "RECONCILE_BEFORE_RELEASE"));
  assert.ok(getNativeBuildSummary().includes("021"));
});

test("Module 021: GitHub Actions cost estimator computes monthly quota compliance accurately", () => {
  const within = estimateGitHubActionsCost({
    dailyBuilds: 4,
    minutesPerBuild: 15,
    monthlyQuotaMinutes: 2000,
  });
  assert.equal(within.totalMonthlyBuilds, 120);
  assert.equal(within.consumedMinutes, 1800);
  assert.equal(within.overQuotaMinutes, 0);
  assert.equal(within.withinFreeQuota, true);

  const exceeded = estimateGitHubActionsCost({
    dailyBuilds: 6,
    minutesPerBuild: 15,
    monthlyQuotaMinutes: 2000,
  });
  assert.equal(exceeded.consumedMinutes, 2700);
  assert.equal(exceeded.overQuotaMinutes, 700);
  assert.equal(exceeded.withinFreeQuota, false);
});
