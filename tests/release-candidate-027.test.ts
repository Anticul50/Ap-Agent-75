import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  AP_18_RELEASE_GATES,
  AP_27_MODULES_MASTER_INVENTORY,
  AP_RELEASE_CANDIDATE_027_ARTIFACTS,
  AURA_RC1_VERSION,
  APCompositionRoot,
  APModelLeaseManager,
  DEFAULT_AP_COMPOSITION_CONFIG,
  buildReleaseCandidateGovernanceBundle,
  createDefaultCompositionFactory,
  evaluateReleaseCandidateGates,
  scanRealProjectInventory,
  type APReleaseGateEntry,
} from "../src/lib/release-candidate-engine";
import { INITIAL_MODEL_CATALOG_DESCRIPTORS } from "../src/lib/model-registry-bridge";

const WORKSPACE_ROOT = process.cwd();

test("Module 027: RC1 Kotlin/TS/CI artifacts, 27-module inventory, real workspace scan & generated manifests exist", () => {
  for (const relPath of Object.values(AP_RELEASE_CANDIDATE_027_ARTIFACTS)) {
    assert.equal(fs.existsSync(path.join(WORKSPACE_ROOT, relPath)), true, `Missing artifact: ${relPath}`);
  }

  const proguard = fs.readFileSync(
    path.join(WORKSPACE_ROOT, AP_RELEASE_CANDIDATE_027_ARTIFACTS.proguardRules),
    "utf8"
  );
  assert.match(proguard, /-keep class com\.accesspower\.aura\.release\.\*\*/);

  assert.equal(AURA_RC1_VERSION, "1.0.0-RC1");
  assert.equal(AP_27_MODULES_MASTER_INVENTORY.length, 27);
  assert.equal(AP_18_RELEASE_GATES.length, 18);

  const inventory = scanRealProjectInventory(WORKSPACE_ROOT);
  assert.equal(inventory.workspaceAvailable, true);
  assert.ok(inventory.srcLibTsCount >= 90);
  assert.ok(inventory.androidKotlinCount >= 18);
  assert.ok(inventory.runtimeDependenciesCount > 20);
  assert.equal(inventory.modulesTracked, 27);

  // Verify real generated RC1 manifests exist and match structure
  for (const file of [
    "artifacts/rc1/source-manifest.json",
    "artifacts/rc1/dependency-sbom.json",
    "artifacts/rc1/model-manifest.json",
    "artifacts/rc1/release-candidate-manifest.json",
    "artifacts/rc1/SHA256SUMS",
  ]) {
    assert.equal(fs.existsSync(path.join(WORKSPACE_ROOT, file)), true, `Missing generated manifest: ${file}`);
  }

  const bundle = buildReleaseCandidateGovernanceBundle(WORKSPACE_ROOT, "test-rev-027");
  assert.equal(bundle.releaseCandidateManifest.apkGeneratedInThisEnvironment, false);
  assert.equal(bundle.releaseCandidateManifest.releaseGateReport.releaseAuthorized, false);
  assert.equal(bundle.releaseCandidateManifest.releaseGateReport.autoPublishAuthorized, false);
  assert.ok(bundle.sourceManifest.totalTrackedFiles >= 20);
  assert.ok(bundle.dependencySbom.components.length >= 25);
});

test("Module 027: APCompositionRoot enforces single ownership, rollback, no auto-mic, no auto-cloud & Romanian wake-word gate", async () => {
  // Rejects duplicate resource ownership
  const duplicateFactory = {
    createOrderedComponents: () => [
      { id: "c1", uniqueResourceOwner: "android.audio.mic", initialize: async () => {}, shutdown: async () => {}, healthCheck: async () => true },
      { id: "c2", uniqueResourceOwner: "android.audio.mic", initialize: async () => {}, shutdown: async () => {}, healthCheck: async () => true },
    ],
  };
  const dupRoot = new APCompositionRoot(duplicateFactory);
  const dupStatus = await dupRoot.initialize();
  assert.equal(dupStatus.state, "DEGRADED");
  assert.match(dupStatus.lastError ?? "", /Ownership duplicat/);

  // Rollback runs in reverse order when a later component fails
  const shutdownOrder: string[] = [];
  const failingFactory = createDefaultCompositionFactory({
    "ap-device-intelligence": {
      shutdown: async () => {
        shutdownOrder.push("ap-device-intelligence");
      },
    },
    "ap-model-lease-registry": {
      shutdown: async () => {
        shutdownOrder.push("ap-model-lease-registry");
      },
    },
    "ap-cost-guard-validator": {
      initialize: async () => {
        throw new Error("simulated-init-failure");
      },
    },
  });
  const failingRoot = new APCompositionRoot(failingFactory);
  const failedStatus = await failingRoot.initialize();
  assert.equal(failedStatus.state, "DEGRADED");
  assert.deepEqual(shutdownOrder, ["ap-model-lease-registry", "ap-device-intelligence"]);

  // Normal initialization keeps microphone off, wake word off (until RO model validated) and blocks unauthorized cloud mode
  const root = new APCompositionRoot();
  const ready = await root.initialize();
  assert.equal(ready.state, "READY");
  assert.equal(ready.microphoneActive, false);
  assert.equal(ready.wakeWordEnabled, false);
  assert.equal(ready.localCognitiveReady, false);
  assert.match(ready.offlineDisclosureMessage, /Modelul cognitiv local nu este instalat/);

  assert.equal(root.requestMicrophoneActivation(false), false);
  assert.equal(root.requestMicrophoneActivation(true), true);
  assert.equal(root.getStatus().microphoneActive, true);
  root.stopMicrophone();
  assert.equal(root.getStatus().microphoneActive, false);

  const deniedCloud = root.setExecutionMode("HYBRID", {
    explicitUserCloudConsent: false,
    costGuardApproved: false,
  });
  assert.equal(deniedCloud.applied, false);
  assert.equal(deniedCloud.mode, "LOCAL_FIRST");

  // Local failure never switches automatically to cloud
  const afterLocalErr = root.handleLocalExecutionError("local-stt-timeout");
  assert.equal(afterLocalErr.executionMode, "LOCAL_ONLY");
  assert.equal(afterLocalErr.state, "DEGRADED");

  const released = await root.shutdown();
  assert.equal(released.state, "RELEASED");
  assert.equal(released.initializedComponents.length, 0);

  // Wake word only enabled when explicitly validated for Romanian
  const roWakeRoot = new APCompositionRoot(
    createDefaultCompositionFactory(),
    new APModelLeaseManager(),
    { ...DEFAULT_AP_COMPOSITION_CONFIG, wakeWordModelValidatedForRomanian: true }
  );
  const roWakeStatus = await roWakeRoot.initialize();
  assert.equal(roWakeStatus.wakeWordEnabled, true);
});

test("Module 027: APModelLeaseManager blocks eviction during active leases & APReleaseCandidateEngine enforces all 18 gates", () => {
  const leaseMgr = new APModelLeaseManager();
  const sampleModel = INITIAL_MODEL_CATALOG_DESCRIPTORS[0]!;

  // Reject unreviewed license
  const rejected = leaseMgr.register({
    descriptor: { ...sampleModel, license: { ...sampleModel.license, reviewed: false } },
    sha256Verified: true,
    hardwareCompatible: true,
    installedLocally: true,
  });
  assert.equal(rejected.accepted, false);

  // Register reviewed & compatible model
  const accepted = leaseMgr.register({
    descriptor: { ...sampleModel, license: { ...sampleModel.license, reviewed: true, spdxId: "MIT" } },
    sha256Verified: true,
    hardwareCompatible: true,
    installedLocally: true,
  });
  assert.equal(accepted.accepted, true);

  const lease = leaseMgr.acquireLease(sampleModel.id, "whisper-worker-1");
  assert.ok(lease);
  assert.equal(leaseMgr.activeLeaseCount(sampleModel.id), 1);
  assert.equal(leaseMgr.canSafelyUnload(sampleModel.id), false);
  assert.equal(leaseMgr.isAnyModelActive(), true);

  assert.equal(leaseMgr.releaseLease(sampleModel.id, lease.leaseId), true);
  assert.equal(leaseMgr.canSafelyUnload(sampleModel.id), true);
  assert.equal(leaseMgr.isAnyModelActive(), false);

  // Release Candidate 18-gate evaluation: mismatched revision/hash must fail
  const validSha = "a".repeat(64);
  const mismatchedEntries: APReleaseGateEntry[] = AP_18_RELEASE_GATES.map((g, idx) => ({
    gateId: g.gateId,
    status: "PASSED",
    codeRevision: idx === 5 ? "stale-rev" : "rev-rc1",
    artifactSha256: validSha,
    evidenceReference: `evidence/${g.gateId}.json`,
    notes: "ok",
  }));

  const blocked = evaluateReleaseCandidateGates({
    expectedRevision: "rev-rc1",
    expectedArtifactSha256: validSha,
    entries: mismatchedEntries,
    safety: {
      compileErrors: 0,
      nativeErrors: 0,
      criticalVulnerabilities: 0,
      unauthorizedSpendCents: 0,
      privacyViolations: 0,
      accessibilityRegressions: 0,
      unverifiedModelsCount: 0,
    },
  });
  assert.equal(blocked.releaseAuthorized, false);
  assert.equal(blocked.autoPublishAuthorized, false);
  assert.equal(blocked.passedGatesCount, 17);

  // All 18 gates matched & zero safety defects -> releaseAuthorized=true, autoPublishAuthorized still false
  const alignedEntries: APReleaseGateEntry[] = AP_18_RELEASE_GATES.map((g) => ({
    gateId: g.gateId,
    status: "PASSED",
    codeRevision: "rev-rc1",
    artifactSha256: validSha,
    evidenceReference: `evidence/${g.gateId}.json`,
    notes: "verified",
  }));

  const authorized = evaluateReleaseCandidateGates({
    expectedRevision: "rev-rc1",
    expectedArtifactSha256: validSha,
    entries: alignedEntries,
    safety: {
      compileErrors: 0,
      nativeErrors: 0,
      criticalVulnerabilities: 0,
      unauthorizedSpendCents: 0,
      privacyViolations: 0,
      accessibilityRegressions: 0,
      unverifiedModelsCount: 0,
    },
  });
  assert.equal(authorized.releaseAuthorized, true);
  assert.equal(authorized.autoPublishAuthorized, false);
  assert.equal(authorized.passedGatesCount, 18);
  assert.equal(authorized.blockingReasons.length, 0);
});
