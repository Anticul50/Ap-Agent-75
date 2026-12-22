import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  APProtectedUniversalVoiceRegistry,
  P0_MANDATORY_ACCEPTANCE_CRITERIA,
  P0_NON_REGRESSION_CHECKS,
  P0_OPTIONAL_EXTENSION_PROVIDER_IDS,
  P0_PROTECTED_GEMINI_LIVE_FILES,
  P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID,
  P0_PROTECTION_DIRECTIVE,
  canModifyFileUnderP0,
  evaluateP0ProtectionAcceptance,
  isProtectedGeminiLiveFile,
  verifyProtectedBaselineIntegrity,
  type P0ProtectedBaselineManifest,
} from "../src/lib/gemini-live-protection";

const WORKSPACE_ROOT = process.cwd();

test("028-P0: Frozen Gemini Live Protected Baseline manifest exists and all 11 protected files match SHA-256 identically", () => {
  const manifestPath = path.join(WORKSPACE_ROOT, P0_PROTECTION_DIRECTIVE.baselineManifestPath);
  const sumsPath = path.join(WORKSPACE_ROOT, P0_PROTECTION_DIRECTIVE.baselineChecksumsPath);
  const kotlinGuardPath = path.join(
    WORKSPACE_ROOT,
    "apps/android/app/src/main/java/com/accesspower/aura/voice/protection/APGeminiLiveProtectionGuard.kt"
  );
  const proguardPath = path.join(WORKSPACE_ROOT, "apps/android/app/proguard-rules.pro");

  assert.equal(fs.existsSync(manifestPath), true, "Missing protected-baseline-manifest.json");
  assert.equal(fs.existsSync(sumsPath), true, "Missing P0 SHA256SUMS");
  assert.equal(fs.existsSync(kotlinGuardPath), true, "Missing APGeminiLiveProtectionGuard.kt");
  assert.match(fs.readFileSync(proguardPath, "utf8"), /-keep class com\.accesspower\.aura\.voice\.protection\.\*\*/);

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as P0ProtectedBaselineManifest;
  assert.equal(manifest.baselineStatus, "PROTECTED_BASELINE");
  assert.equal(manifest.protectedFiles.length, P0_PROTECTED_GEMINI_LIVE_FILES.length);
  assert.equal(manifest.detectedGeminiLiveConfig.freeAccessPreserved, true);
  assert.equal(manifest.detectedGeminiLiveConfig.languageCode, "ro-RO");

  // Live SHA-256 check proves zero unauthorized modifications to any protected Gemini Live file
  const integrity = verifyProtectedBaselineIntegrity(manifest, WORKSPACE_ROOT);
  assert.equal(integrity.intact, true, `Baseline drift detected: ${JSON.stringify(integrity)}`);
  assert.equal(integrity.checkedCount, P0_PROTECTED_GEMINI_LIVE_FILES.length);
  assert.deepEqual(integrity.missingFiles, []);
  assert.deepEqual(integrity.modifiedFiles, []);

  // Tampered hash must be detected immediately
  const tamperedManifest: P0ProtectedBaselineManifest = {
    ...manifest,
    protectedFiles: manifest.protectedFiles.map((f, i) =>
      i === 0 ? { ...f, sha256: "0".repeat(64) } : f
    ),
  };
  const tamperedResult = verifyProtectedBaselineIntegrity(tamperedManifest, WORKSPACE_ROOT);
  assert.equal(tamperedResult.intact, false);
  assert.equal(tamperedResult.modifiedFiles.length, 1);
});

test("028-P0: Clean Room, auto-refactor & unauthorized edits are blocked on protected Gemini Live files", () => {
  assert.equal(isProtectedGeminiLiveFile("src/hooks/use-gemini-live.ts"), true);
  assert.equal(isProtectedGeminiLiveFile("src/lib/live-client.ts"), true);
  assert.equal(isProtectedGeminiLiveFile("server.ts"), true);
  assert.equal(isProtectedGeminiLiveFile("src/lib/gemini-live-protection.ts"), false);

  assert.equal(
    canModifyFileUnderP0("src/hooks/use-gemini-live.ts", {
      explicitUserAuthorization: true,
      operationType: "CLEAN_ROOM",
    }).allowed,
    false
  );
  assert.equal(
    canModifyFileUnderP0("src/lib/live-client.ts", {
      explicitUserAuthorization: false,
      operationType: "MANUAL_AUTHORIZED",
    }).allowed,
    false
  );
  assert.equal(
    canModifyFileUnderP0("src/lib/live-client.ts", {
      explicitUserAuthorization: true,
      operationType: "MANUAL_AUTHORIZED",
    }).allowed,
    true
  );
  assert.equal(
    canModifyFileUnderP0("src/lib/gemini-live-protection.ts", {
      explicitUserAuthorization: false,
      operationType: "CLEAN_ROOM",
    }).allowed,
    true
  );
});

test("028-P0: Default provider stays Gemini Live, optional providers stay additive, revert works & quota notice never auto-migrates to paid", () => {
  const registry = new APProtectedUniversalVoiceRegistry();
  assert.equal(registry.getDefaultProviderId(), P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID);
  assert.equal(registry.getActiveProviderId(), P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID);

  // Attempting to overwrite Gemini Live fails
  assert.equal(
    registry.registerOptionalProvider({
      id: P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID,
      displayName: "Fake Override",
      category: "OPTIONAL_CLOUD",
      optional: true,
      featureFlagKey: "fake",
      preservesExistingFreeAccess: false,
    }).registered,
    false
  );

  // Registering all optional providers must NOT alter default or active provider
  for (const id of P0_OPTIONAL_EXTENSION_PROVIDER_IDS) {
    const res = registry.registerOptionalProvider({
      id,
      displayName: `Optional ${id}`,
      category: id === "ap-voice-local" || id === "moshi" ? "OPTIONAL_LOCAL" : "OPTIONAL_CLOUD",
      optional: true,
      featureFlagKey: `voice.optional.${id}`,
      preservesExistingFreeAccess: true,
    });
    assert.equal(res.registered, true);
  }
  assert.equal(registry.getDefaultProviderId(), P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID);
  assert.equal(registry.getActiveProviderId(), P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID);

  // Automatic switch without explicit user selection is blocked
  const autoSwitch = registry.selectProvider("groq-voice", {
    explicitUserSelection: false,
    costGuardApproved: true,
  });
  assert.equal(autoSwitch.switched, false);
  assert.equal(registry.getActiveProviderId(), P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID);

  // Explicit user switch without Cost Guard approval is blocked
  const unpaidSwitch = registry.selectProvider("openai-realtime", {
    explicitUserSelection: true,
    costGuardApproved: false,
  });
  assert.equal(unpaidSwitch.switched, false);

  // Explicit user switch with Cost Guard approval succeeds, and instant revert to Gemini Live works
  const okSwitch = registry.selectProvider("elevenlabs", {
    explicitUserSelection: true,
    costGuardApproved: true,
  });
  assert.equal(okSwitch.switched, true);
  assert.equal(registry.getActiveProviderId(), "elevenlabs");

  const reverted = registry.revertToGeminiLive();
  assert.equal(reverted.activeProviderId, P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID);
  assert.equal(registry.getActiveProviderId(), P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID);

  // Quota/free-access notice never auto-migrates to paid
  const notice = registry.handleFreeAccessAvailabilityChange("quota window reached");
  assert.equal(notice.migratedAutomaticallyToPaid, false);
  assert.match(notice.userNotification, /NU a migrat automat/);

  // Non-regression checklist & mandatory 9-criteria acceptance gate
  assert.equal(P0_NON_REGRESSION_CHECKS.length, 12);
  assert.equal(P0_MANDATORY_ACCEPTANCE_CRITERIA.length, 9);

  const failedGate = evaluateP0ProtectionAcceptance({
    geminiLiveContinuesWorking: true,
    freeAccessUnmodified: true,
    existingVoiceInfrastructureUnaffected: true,
    noUnauthorizedCostsIntroduced: true,
    additionalProvidersIndependentAndOptional: true,
    userCanSelectDesiredProvider: true,
    revertToGeminiLiveAvailable: true,
    noFunctionalOrAccessibilityRegressions: true,
    protectedFilesUnmodifiedWithoutAuthorization: false,
  });
  assert.equal(failedGate.accepted, false);
  assert.deepEqual(failedGate.failedCriteria, ["protectedFilesUnmodifiedWithoutAuthorization"]);

  const passedGate = evaluateP0ProtectionAcceptance({
    geminiLiveContinuesWorking: true,
    freeAccessUnmodified: true,
    existingVoiceInfrastructureUnaffected: true,
    noUnauthorizedCostsIntroduced: true,
    additionalProvidersIndependentAndOptional: true,
    userCanSelectDesiredProvider: true,
    revertToGeminiLiveAvailable: true,
    noFunctionalOrAccessibilityRegressions: true,
    protectedFilesUnmodifiedWithoutAuthorization: true,
  });
  assert.equal(passedGate.accepted, true);
  assert.deepEqual(passedGate.failedCriteria, []);
});
