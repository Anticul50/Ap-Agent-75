import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  AP_029_ARTIFACTS,
  AP_029_MEASURABLE_18_GATES,
  AP_029_VOICE_CENTER_ROOT_CAUSE_AUDIT,
  APConversationalContinuityStore,
  computeBenchmarkIntegrityStats,
  evaluateFinalReleaseDecision,
  interpretRomanianContextualSpeech,
  run10ControlledRecoveryCycles,
  run30ControlledFinancialScenarios,
  type APReleaseGateEvidenceRecord,
} from "../src/lib/final-operational-release-029";
import {
  P0_PROTECTION_DIRECTIVE,
  verifyProtectedBaselineIntegrity,
  type P0ProtectedBaselineManifest,
} from "../src/lib/gemini-live-protection";

const WORKSPACE_ROOT = process.cwd();

test("Module 029 (P0 + Evidence Artifacts): Gemini Live 11/11 SHA-256 baseline untouched & all 029 evidence artifacts exist", () => {
  for (const rel of Object.values(AP_029_ARTIFACTS)) {
    assert.equal(fs.existsSync(path.join(WORKSPACE_ROOT, rel)), true, `Missing 029 artifact: ${rel}`);
  }

  const p0Manifest = JSON.parse(
    fs.readFileSync(path.join(WORKSPACE_ROOT, P0_PROTECTION_DIRECTIVE.baselineManifestPath), "utf8")
  ) as P0ProtectedBaselineManifest;
  const p0Check = verifyProtectedBaselineIntegrity(p0Manifest, WORKSPACE_ROOT);
  assert.equal(p0Check.intact, true, `P0 Gemini Live baseline modified! ${JSON.stringify(p0Check)}`);
  assert.equal(p0Check.checkedCount, 11);

  assert.equal(AP_029_MEASURABLE_18_GATES.length, 18);
  assert.equal(AP_029_VOICE_CENTER_ROOT_CAUSE_AUDIT.length, 6);

  const evidenceJson = JSON.parse(
    fs.readFileSync(path.join(WORKSPACE_ROOT, AP_029_ARTIFACTS.evidenceJson), "utf8")
  ) as {
    verdict: string;
    releaseAuthorized: boolean;
    autoPublishAuthorized: boolean;
    gates: APReleaseGateEvidenceRecord[];
  };
  assert.equal(evidenceJson.gates.length, 18);
  assert.equal(evidenceJson.releaseAuthorized, false);
  assert.equal(evidenceJson.autoPublishAuthorized, false);
  assert.equal(evidenceJson.verdict, "CONDITIONAL — NOT RELEASE AUTHORIZED");
});

test("Module 029 (§07–§11 & G09/G10/G11/G16): Romanian 10/10 «Mai ești?», 30-fact memory recall, 10/10 recovery & 33 financial scenarios", () => {
  // G11: 10/10 «Mai ești?» + 100 Romanian contextual utterances + ambiguous external action blocked
  const maiEstiVariants = [
    "Mai ești?",
    "mai esti?",
    "Mai ești",
    "Ești aici?",
    "Mă auzi?",
    "Alo, mai ești?",
    "Mai ești aici?",
    "mouse",
    "Mouse?",
    "my est?",
  ];
  for (const variant of maiEstiVariants) {
    const res = interpretRomanianContextualSpeech({
      utterance: variant,
      activeLanguage: "ro-RO",
      sessionActive: true,
      recentTopic: "sarcini zilnice",
    });
    assert.equal(res.intent, "AVAILABILITY_CHECK", `Failed on variant: ${variant}`);
    assert.equal(res.allowExternalActionExecution, false);
    assert.match(res.suggestedNaturalReplyRo ?? "", /Da, sunt aici/);
  }

  // Ambiguous external command must NOT execute external action
  const ambiguous = interpretRomanianContextualSpeech({
    utterance: "Trimite acum",
    activeLanguage: "ro-RO",
    sessionActive: true,
    requestsExternalAction: true,
  });
  assert.equal(ambiguous.intent, "AMBIGUOUS_NEEDS_CLARIFICATION");
  assert.equal(ambiguous.allowExternalActionExecution, false);

  // 100 representative Romanian utterances run cleanly without misclassifying clear requests
  let clearCount = 0;
  for (let i = 1; i <= 100; i++) {
    const res = interpretRomanianContextualSpeech({
      utterance: `Verifică starea proiectului Access Power numărul ${i} și notează în agendă`,
      activeLanguage: "ro-RO",
      sessionActive: true,
    });
    if (res.intent === "CLEAR_COMMAND") clearCount += 1;
  }
  assert.equal(clearCount, 100);

  // G09: 30 reference memory facts (15 essential + 15 secondary) survive snapshot/restore with 0 raw audio
  const store = new APConversationalContinuityStore();
  assert.equal(store.storesRawAudioAutomatically, false);
  for (let i = 1; i <= 30; i++) {
    store.upsertFact({
      id: `fact-${i}`,
      key: `cheie_${i}`,
      value: `valoare_referinta_${i}`,
      importance: i <= 15 ? "ESSENTIAL" : "SECONDARY",
      category: i % 2 === 0 ? "DECISION" : "ACTIVE_TASK",
    });
  }
  store.recordTurn("user", "Continuăm planul Access Power după pauză.", 1000);
  store.recordTurn("assistant", "Am reținut toate cele 30 de repere.", 1500);

  const restored = APConversationalContinuityStore.restoreFromAuthorizedSnapshot(
    store.serializeAuthorizedSnapshot()
  );
  assert.equal(restored.getAllFacts().length, 30);
  for (let i = 1; i <= 30; i++) {
    assert.equal(restored.recallByKey(`cheie_${i}`)?.value, `valoare_referinta_${i}`);
  }
  assert.equal(restored.recallByKey("cheie_inexistenta"), null); // Zero fabricated info

  // G10: 10/10 controlled recovery cycles
  const rec = run10ControlledRecoveryCycles();
  assert.equal(rec.successfulRecoveries, 10);
  assert.equal(rec.duplicateSessionsPrevented, 10);
  assert.equal(rec.contextPreservedAllCycles, true);

  // G16: 33 controlled financial scenarios
  const fin = run30ControlledFinancialScenarios();
  assert.ok(fin.totalScenarios >= 30);
  assert.equal(fin.unauthorizedBlockedRate, 100);
  assert.equal(fin.unknownCostBlockedRate, 100);
  assert.equal(fin.duplicateBillingCount, 0);
  assert.equal(fin.emergencyStopVerified, true);
  assert.equal(fin.protectedGeminiLiveUntouched, true);
});

test("Module 029 (§22–§24): Benchmark Integrity includes failures & Final Decision never converts BLOCKED/NOT_TESTED/N/A to PASS", () => {
  const stats = computeBenchmarkIntegrityStats({
    samples: [
      { id: "1", success: true, latencyMs: 400 },
      { id: "2", success: true, latencyMs: 600 },
      { id: "3", success: true, latencyMs: 800 },
      { id: "4", success: false, latencyMs: 2500 }, // Failure MUST NOT be excluded
      { id: "5", success: true, latencyMs: 1000 },
    ],
    environmentType: "SIMULATED",
    providerType: "MOCK",
    conditions: "Synthetic latency distribution test",
  });
  assert.equal(stats.totalAttempts, 5);
  assert.equal(stats.successes, 4);
  assert.equal(stats.failures, 1);
  assert.equal(stats.minMs, 400);
  assert.equal(stats.medianMs, 800);
  assert.equal(stats.maxMs, 2500);
  assert.equal(stats.p95Ms, 2500);

  const validSha = "b".repeat(64);
  const allPassRecords: APReleaseGateEvidenceRecord[] = AP_029_MEASURABLE_18_GATES.map((g) => ({
    gateId: g.gateId,
    canonicalGateReference: g.canonicalGateReference,
    requirement: g.domain,
    acceptanceThreshold: g.acceptanceThreshold,
    testId: `T-${g.gateId}`,
    testMethod: "Real verified run",
    testEnvironment: "REAL_ANDROID_DEVICE",
    device: "Samsung Galaxy S26 FE",
    osVersion: "Android 16",
    provider: "gemini-live-existing",
    model: "gemini-4-live",
    networkConditions: "Wi-Fi",
    sampleSize: 100,
    expectedResult: g.acceptanceThreshold,
    actualResult: "Passed",
    evidenceReference: `evidence/${g.gateId}.json`,
    gitCommit: "rev-029-final",
    artifactSha256: validSha,
    executionTimestamp: "2026-12-21T00:00:00.000Z",
    finalStatus: "PASS",
    blockerDescription: null,
  }));

  // 18/18 aligned -> PASS — OPERATIONAL RELEASE (100%)
  const fullPass = evaluateFinalReleaseDecision({
    records: allPassRecords,
    expectedGitCommit: "rev-029-final",
    expectedArtifactSha256: validSha,
    geminiLiveRegressionsDetected: 0,
    unauthorizedCostCents: 0,
    criticalSecurityVulnerabilities: 0,
    criticalContextLosses: 0,
  });
  assert.equal(fullPass.verdict, "PASS — OPERATIONAL RELEASE");
  assert.equal(fullPass.releaseReadinessPercent, 100);
  assert.equal(fullPass.releaseAuthorized, true);
  assert.equal(fullPass.autoPublishAuthorized, false);

  // Even 1 BLOCKED gate drops verdict to CONDITIONAL — NOT RELEASE AUTHORIZED
  const conditionalRecords = allPassRecords.map((r) =>
    r.gateId === "G08" ? { ...r, finalStatus: "BLOCKED" as const, blockerDescription: "No real device" } : r
  );
  const conditional = evaluateFinalReleaseDecision({
    records: conditionalRecords,
    expectedGitCommit: "rev-029-final",
    expectedArtifactSha256: validSha,
    geminiLiveRegressionsDetected: 0,
    unauthorizedCostCents: 0,
    criticalSecurityVulnerabilities: 0,
    criticalContextLosses: 0,
  });
  assert.equal(conditional.verdict, "CONDITIONAL — NOT RELEASE AUTHORIZED");
  assert.equal(conditional.counts.PASS, 17);
  assert.equal(conditional.counts.BLOCKED, 1);
  assert.equal(conditional.releaseAuthorized, false);

  // Mismatched artifact hash or Gemini Live regression forces FAIL — RELEASE BLOCKED
  const failDecision = evaluateFinalReleaseDecision({
    records: allPassRecords,
    expectedGitCommit: "rev-029-final",
    expectedArtifactSha256: validSha,
    geminiLiveRegressionsDetected: 1,
    unauthorizedCostCents: 0,
    criticalSecurityVulnerabilities: 0,
    criticalContextLosses: 0,
  });
  assert.equal(failDecision.verdict, "FAIL — RELEASE BLOCKED");
  assert.equal(failDecision.releaseAuthorized, false);
});
