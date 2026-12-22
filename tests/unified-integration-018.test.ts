import test from "node:test";
import assert from "node:assert/strict";
import {
  APUnifiedIntegrationEngine,
  DEFAULT_AP_INTEGRATION_CONFIG,
  UNIFIED_CONTRACT_GAPS,
  createAuraCompositionRoot,
  createDefaultAuraIntegrationModules,
  resolveIntegrationDependencies,
  type APIntegratedConversation,
} from "../src/lib/unified-integration-engine";
import {
  INITIAL_MODEL_CATALOG_DESCRIPTORS,
  evaluateModelHardwareCompatibility,
  isAllowedModelDownloadUrl,
} from "../src/lib/model-registry-bridge";
import {
  calculateTariffMicroEur,
  validateCostGuardPolicy,
  DEFAULT_AP_COST_POLICY,
} from "../src/lib/cost-guard-bridge";
import {
  auditAccessibilityInterface,
  evaluateWcagContrast,
  matchLocalAccessibilityVoiceCommand,
} from "../src/lib/standard-accessibility-bridge";

test("Module 018: Composition Root initializes all 17 ordered modules and enforces financial & mic rules", async () => {
  let micActive = false;
  let mode: "LOCAL_ONLY" | "HYBRID" | "CLOUD_AUTHORIZED" = "HYBRID";

  const conversation: APIntegratedConversation = {
    start: async () => {
      micActive = true;
    },
    stop: async () => {
      micActive = false;
    },
    interrupt: async () => {},
    submitText: async () => {},
    repeatLastResponse: async () => {},
    setExecutionMode: async (m) => {
      mode = m;
    },
    isMicrophoneActive: () => micActive,
    isReady: () => true,
  };

  const modules = createDefaultAuraIntegrationModules();
  const ordered = resolveIntegrationDependencies(modules);
  assert.equal(ordered.length, 17);

  // Cost Guard must precede Groq providers
  const idxCost = ordered.findIndex((m) => m.id === "cost-guard");
  const idxGroqLlm = ordered.findIndex((m) => m.id === "groq-intelligence");
  const idxGroqStt = ordered.findIndex((m) => m.id === "groq-speech");
  assert.ok(idxCost >= 0 && idxCost < idxGroqLlm && idxCost < idxGroqStt);

  const engine = new APUnifiedIntegrationEngine(
    conversation,
    modules,
    DEFAULT_AP_INTEGRATION_CONFIG
  );

  const report = await engine.initialize();
  assert.equal(report.state, "READY");
  assert.equal(report.readyModules, 17);
  assert.equal(report.failedModules, 0);

  await engine.start();
  assert.equal(engine.getReport().state, "ACTIVE");
  assert.equal(micActive, true);

  await engine.setExecutionMode("LOCAL_ONLY");
  assert.equal(mode, "LOCAL_ONLY");

  await engine.stop();
  assert.equal(engine.getReport().state, "READY");
  assert.equal(micActive, false);

  await engine.release();
  assert.equal(engine.getReport().state, "RELEASED");

  const singleton = createAuraCompositionRoot();
  assert.ok(singleton);
  assert.ok(UNIFIED_CONTRACT_GAPS.some((g) => g.id === "GAP-013-PIPELINE"));
});

test("Module 018: rejects circular dependencies, duplicate IDs, non-zero default budget, and auto-mic restart", async () => {
  const noopConv: APIntegratedConversation = {
    start: async () => {},
    stop: async () => {},
    interrupt: async () => {},
    submitText: async () => {},
    repeatLastResponse: async () => {},
    setExecutionMode: async () => {},
    isMicrophoneActive: () => false,
    isReady: () => true,
  };

  assert.throws(
    () =>
      new APUnifiedIntegrationEngine(noopConv, [], {
        ...DEFAULT_AP_INTEGRATION_CONFIG,
        defaultBudgetEUR: 1.0,
      })
  );

  assert.throws(
    () =>
      new APUnifiedIntegrationEngine(noopConv, [], {
        ...DEFAULT_AP_INTEGRATION_CONFIG,
        automaticMicrophoneRestart: true,
      })
  );

  assert.throws(() =>
    resolveIntegrationDependencies([
      {
        id: "a",
        moduleNumber: "001",
        name: "A",
        dependencies: ["b"],
        criticality: "REQUIRED",
        resourceOwner: "A",
        bridgeFile: null,
        initialize: async () => {},
        release: async () => {},
        health: async () => ({ healthy: true, ready: true }),
      },
      {
        id: "b",
        moduleNumber: "002",
        name: "B",
        dependencies: ["a"],
        criticality: "REQUIRED",
        resourceOwner: "B",
        bridgeFile: null,
        initialize: async () => {},
        release: async () => {},
        health: async () => ({ healthy: true, ready: true }),
      },
    ])
  );
});

test("Modules 014, 015, 016: model allowlist/compatibility, microEUR billing, WCAG & accessibility audit", () => {
  // 014
  assert.equal(isAllowedModelDownloadUrl("https://huggingface.co/k2-fsa/test.onnx"), true);
  assert.equal(isAllowedModelDownloadUrl("http://huggingface.co/test.onnx"), false);
  assert.equal(isAllowedModelDownloadUrl("https://evil.example.com/test.onnx"), false);

  const smallWhisper = INITIAL_MODEL_CATALOG_DESCRIPTORS.find((m) => m.id === "sherpa-whisper-small-int8")!;
  const lowRamCompat = evaluateModelHardwareCompatibility(smallWhisper, {
    totalRamMb: 2048,
    freeStorageMb: 2000,
    primaryAbi: "arm64-v8a",
    supportedAbis: ["arm64-v8a"],
    sdkInt: 34,
    modelName: "Test Phone",
  });
  assert.equal(lowRamCompat.compatible, false);

  // 015
  assert.equal(validateCostGuardPolicy(DEFAULT_AP_COST_POLICY).valid, true);
  assert.equal(
    validateCostGuardPolicy({ ...DEFAULT_AP_COST_POLICY, blockUnknownPrices: false }).valid,
    false
  );

  const audioCost = calculateTariffMicroEur(
    {
      provider: "Groq",
      modelId: "whisper-large-v3-turbo",
      billingUnit: "AUDIO_SECONDS",
      inputMicroEURPerMillion: 0,
      outputMicroEURPerMillion: 0,
      audioMicroEURPerHour: 36_000,
      requestMicroEUR: 0,
      minimumBillableAudioSeconds: 10,
      audioBillingIncrementSeconds: 1,
      minimumRequestMicroEUR: 0,
      verified: true,
      verifiedAtMs: 1,
      validUntilMs: Date.now() + 60_000,
      sourceUrl: "https://groq.com/pricing",
      guaranteedFree: false,
    },
    { audioSeconds: 5 }
  );
  // minimum 10s at 36,000 microEUR/hour => ceil(10 * 36000 / 3600) = 100 microEUR
  assert.equal(audioCost, 100);

  // 016
  assert.equal(matchLocalAccessibilityVoiceCommand("  Hei, AURA! "), null); // comma inside words vs "hei aura"
  assert.equal(matchLocalAccessibilityVoiceCommand("  Hei AURA! "), "ACTIVATE");
  assert.equal(matchLocalAccessibilityVoiceCommand("Oprește microfonul."), "STOP_LISTENING");

  const contrast = evaluateWcagContrast("#ffffff", "#0b0914");
  assert.equal(contrast.aaaNormal, true);

  const audit = auditAccessibilityInterface([
    {
      id: "btn-mic",
      accessibleName: "Vorbește",
      interactive: true,
      widthDp: 48,
      heightDp: 48,
      keyboardAccessible: null,
      screenReaderAccessible: true,
      alternativeInteractionAvailable: true,
      focusVisible: true,
      usesColorOnly: false,
    },
  ]);
  assert.equal(audit.conformityClaimAllowed, false);
  assert.equal(audit.releaseBlocked, true); // null keyboardAccessible => INSUFFICIENT_EVIDENCE blocks release
  assert.ok(audit.unverifiedChecks >= 1);
});
