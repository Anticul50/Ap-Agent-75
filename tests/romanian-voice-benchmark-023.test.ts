import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  APPersonalSpeechAdapter,
  APRomanianCorpusRegistry,
  APRomanianTtsEvaluation,
  APRomanianVoiceBenchmark,
  AP_ACCESS_POWER_VOCABULARY_SUGGESTIONS,
  AP_ROMANIAN_BENCHMARK_20_COMPONENTS,
  AP_ROMANIAN_BENCHMARK_ARTIFACTS,
  AP_ROMANIAN_CORPUS_PLANNED_VOLUME,
  AP_ROMANIAN_SEED_CORPUS,
  ROMANIAN_VOICE_BENCHMARK_SPEC,
  calculateSimpleWer,
  getRomanianVoiceBenchmarkSummary,
  selectOptimalVoiceConfiguration,
} from "../src/lib/romanian-voice-benchmark";

test("Module 023: Kotlin/TS artifacts exist, ProGuard preserves benchmark package, and seed corpus has 15 items toward 1500 planned", () => {
  for (const relPath of Object.values(AP_ROMANIAN_BENCHMARK_ARTIFACTS)) {
    assert.ok(fs.existsSync(path.resolve(relPath)), `Lipsește artefactul 023: ${relPath}`);
  }

  const proguard = fs.readFileSync(
    path.resolve(AP_ROMANIAN_BENCHMARK_ARTIFACTS.proguardRules),
    "utf8"
  );
  assert.ok(proguard.includes("com.accesspower.aura.benchmark.**"));

  assert.equal(AP_ROMANIAN_BENCHMARK_20_COMPONENTS.length, 20);
  assert.equal(AP_ROMANIAN_SEED_CORPUS.length, 15);
  const plannedTotal = AP_ROMANIAN_CORPUS_PLANNED_VOLUME.reduce((acc, b) => acc + b.plannedCount, 0);
  assert.equal(plannedTotal, 1500);
  assert.equal(ROMANIAN_VOICE_BENCHMARK_SPEC.realAudioRecordedYet, false);
  assert.equal(ROMANIAN_VOICE_BENCHMARK_SPEC.kotlinCompiledInWebContainer, false);
  assert.ok(getRomanianVoiceBenchmarkSummary().includes("023"));
});

test("Module 023: APRomanianVoiceBenchmark normalizes Romanian cedillas, computes exact WER/CER/NER/RTF, and aggregates cleanly", () => {
  const bench = new APRomanianVoiceBenchmark();

  // Cedilla ş/ţ normalized to comma-below ș/ț
  assert.equal(bench.normalizeRomanian("Ştiinţa şi înţelegerea!"), "știința și înțelegerea");
  assert.equal(
    bench.normalizeRomanian("Ştiinţa şi înţelegerea!", false),
    "stiinta si intelegerea"
  );

  // Backtrace S/D/I check: ["buna", "dimineata", "aura"] vs ["buna", "seara", "aura", "acum"]
  // => 1 substitution (dimineata->seara), 0 deletions, 1 insertion (acum), refLength=3
  const ed = bench.editDistance(["buna", "dimineata", "aura"], ["buna", "seara", "aura", "acum"]);
  assert.equal(ed.substitutions, 1);
  assert.equal(ed.deletions, 0);
  assert.equal(ed.insertions, 1);
  assert.equal(ed.totalErrors, 2);
  assert.equal(ed.referenceLength, 3);

  const simple = calculateSimpleWer({
    referenceWords: 100,
    substitutions: 5,
    deletions: 2,
    insertions: 1,
  });
  assert.equal(simple.percent, 8);

  const ro007 = {
    ...AP_ROMANIAN_SEED_CORPUS.find((c) => c.id === "RO-007")!,
    durationSeconds: 4.0,
  };
  // Missing one diacritic & slight mismatch in words ("Integreaza Sherpa ONNX cu AP Agent si AP Orchestrator")
  const r1 = bench.evaluate({
    testCase: ro007,
    recognizedText: "Integreaza Sherpa ONNX cu AP Agent si AP Orchestrator.",
    provider: "Sherpa-ONNX",
    modelId: "whisper-base-int8",
    processingTimeMs: 1000,
    estimatedCostEUR: 0,
    localProcessing: true,
  });

  // With diacritics preserved: 2 word errors ("integreaza", "si") / 9 reference words
  assert.equal(r1.wordErrors.substitutions, 2);
  assert.equal(r1.wordErrors.referenceLength, 9);
  // Diacritics-insensitive: 0 errors!
  assert.equal(r1.diacriticsInsensitiveErrors.totalErrors, 0);
  // Entity boundary recognition ("Sherpa ONNX", "AP Agent", "AP Orchestrator" => 3/3)
  assert.equal(r1.expectedEntities, 3);
  assert.equal(r1.recognizedEntities, 3);

  const ro004 = {
    ...AP_ROMANIAN_SEED_CORPUS.find((c) => c.id === "RO-004")!,
    durationSeconds: 2.0,
  };
  const r2 = bench.evaluate({
    testCase: ro004,
    recognizedText: "Analizează prevederile Legii 448 din 2006.",
    provider: "Sherpa-ONNX",
    modelId: "whisper-base-int8",
    processingTimeMs: 500,
    estimatedCostEUR: 0,
    localProcessing: true,
  });

  // Refuses non-zero cost marked as localProcessing
  assert.throws(() =>
    bench.evaluate({
      testCase: ro004,
      recognizedText: "Analizează prevederile Legii 448 din 2006.",
      provider: "Sherpa-ONNX",
      modelId: "whisper-base-int8",
      processingTimeMs: 500,
      estimatedCostEUR: 0.01,
      localProcessing: true,
    })
  );

  const report = bench.aggregate([r1, r2]);
  assert.equal(report.completedTests, 2);
  assert.equal(report.diacriticsInsensitiveWER, 0);
  assert.equal(report.entityRecognitionRate, 1);
  // (1000 + 500)ms / (4 + 2)s = 1.5s / 6s = 0.25 RTF
  assert.equal(report.realTimeFactor, 0.25);
  assert.equal(report.totalEstimatedCostEUR, 0);
});

test("Module 023: APRomanianCorpusRegistry enforces split separation and honest zero recorded audio count", () => {
  const registry = new APRomanianCorpusRegistry();
  const diag = registry.diagnostics();
  assert.equal(diag.plannedTargetExamples, 1500);
  assert.equal(diag.registeredSeedExamples, 15);
  assert.equal(diag.recordedAndVerifiedAudioExamples, 0);
  assert.equal(diag.audioRecordedYet, false);

  // Reject split contamination under same ID
  assert.throws(() =>
    registry.register({
      id: "RO-001",
      referenceText: "Bună dimineața",
      category: "GENERAL_CONVERSATION",
      split: "ADAPTATION",
    })
  );
});

test("Module 023: APPersonalSpeechAdapter enforces confirmation gate, single-pass replacement, and sensitiveCommand lock", () => {
  const adapter = new APPersonalSpeechAdapter(3);

  // Unapproved suggestion is ignored even if registered
  adapter.registerCorrection(AP_ACCESS_POWER_VOCABULARY_SUGGESTIONS[2]!); // Sharpa Onix -> Sherpa-ONNX
  const unapproved = adapter.adapt("Pornește Sharpa Onix pentru transcriere.");
  assert.equal(unapproved.adaptedText, "Pornește Sharpa Onix pentru transcriere.");
  assert.equal(unapproved.appliedCorrections.length, 0);

  // Approve with >= 3 confirmations + cascade test
  adapter.registerCorrection({
    recognizedPhrase: "Sharpa Onix",
    correctedPhrase: "Sherpa-ONNX",
    confirmedOccurrences: 3,
    userApproved: true,
    enabled: true,
  });
  adapter.registerCorrection({
    recognizedPhrase: "Ape agent",
    correctedPhrase: "AP Agent",
    confirmedOccurrences: 4,
    userApproved: true,
    enabled: true,
  });

  const adapted = adapter.adapt("Deschide Ape agent cu Sharpa Onix acum.");
  assert.equal(adapted.originalText, "Deschide Ape agent cu Sharpa Onix acum.");
  assert.equal(adapted.adaptedText, "Deschide AP Agent cu Sherpa-ONNX acum.");
  assert.equal(adapted.appliedCorrections.length, 2);

  // Sensitive commands (financial/permissions) MUST never be rewritten
  const sensitive = adapter.adapt("Transferă 100 EUR către Ape agent.", true);
  assert.equal(sensitive.adaptedText, sensitive.originalText);
  assert.equal(sensitive.appliedCorrections.length, 0);

  // Can inspect and disable rule cleanly
  assert.equal(adapter.listCorrections().length, 2);
  adapter.setEnabled("Ape agent", false);
  const disabledPass = adapter.adapt("Deschide Ape agent.");
  assert.equal(disabledPass.adaptedText, "Deschide Ape agent.");
});

test("Module 023: Piper TTS evaluation sheet starts unvalidated and configuration selector fails closed on unmeasured or unauthorized cloud options", () => {
  const tts = new APRomanianTtsEvaluation();
  assert.equal(tts.summary().evaluatedCount, 0);
  assert.equal(tts.summary().individualAverage, null);
  assert.equal(tts.summary().isValidatedMultiListenerMos, false);

  tts.setCriterionScore("naturalness", 5);
  tts.setCriterionScore("diacriticsPronunciation", 4);
  assert.equal(tts.summary().evaluatedCount, 2);
  assert.equal(tts.summary().individualAverage, 4.5);
  assert.equal(tts.summary().isValidatedMultiListenerMos, false);

  // Selector refuses unmeasured candidate and unauthorized paid cloud candidate
  const noSelection = selectOptimalVoiceConfiguration(
    [
      {
        id: "unmeasured-local",
        sttModelId: "whisper-base-int8",
        ttsModelId: "piper-mihai-medium",
        denoiserId: "GTCRN",
        execution: "LOCAL",
        securityPassed: true,
        privacyPassed: true,
        accessibilityPassed: true,
        micStopSafetyPassed: true,
        costGuardApproved: true,
        estimatedMonthlyCostEUR: 0,
        requiredRamMB: 600,
        measuredWer: null,
        measuredEntityRate: null,
        measuredRtf: null,
        measuredP95LatencyMs: null,
      },
      {
        id: "unauthorized-cloud",
        sttModelId: "groq-whisper-large-v3-turbo",
        ttsModelId: "piper-mihai-medium",
        denoiserId: "NONE",
        execution: "CLOUD_AUTHORIZED",
        securityPassed: true,
        privacyPassed: true,
        accessibilityPassed: true,
        micStopSafetyPassed: true,
        costGuardApproved: true,
        estimatedMonthlyCostEUR: 1.5,
        requiredRamMB: 200,
        measuredWer: 0.04,
        measuredEntityRate: 0.99,
        measuredRtf: 0.15,
        measuredP95LatencyMs: 600,
      },
    ],
    {
      availableRamMB: 2048,
      costGuardPaidAuthorized: false,
      remainingMonthlyBudgetEUR: 0,
      allowCloudModels: false,
    }
  );
  assert.equal(noSelection.selected, null);
  assert.equal(noSelection.rejected.length, 2);

  // When a measured local config satisfies all safety & accessibility gates, selector picks it first
  const localWin = selectOptimalVoiceConfiguration(
    [
      {
        id: "measured-local-base",
        sttModelId: "whisper-base-int8",
        ttsModelId: "piper-mihai-medium",
        denoiserId: "GTCRN",
        execution: "LOCAL",
        securityPassed: true,
        privacyPassed: true,
        accessibilityPassed: true,
        micStopSafetyPassed: true,
        costGuardApproved: true,
        estimatedMonthlyCostEUR: 0,
        requiredRamMB: 600,
        measuredWer: 0.07,
        measuredEntityRate: 0.97,
        measuredRtf: 0.35,
        measuredP95LatencyMs: 900,
      },
    ],
    {
      availableRamMB: 2048,
      costGuardPaidAuthorized: false,
      remainingMonthlyBudgetEUR: 0,
      allowCloudModels: false,
    }
  );
  assert.equal(localWin.selected?.id, "measured-local-base");
});
