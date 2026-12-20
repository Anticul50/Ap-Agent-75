import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeIntent9D,
  buildPersonalUserModel,
  COGNITIVE_STAGES,
  COST_GUARD_TIERS,
  EXECUTION_STEPS,
  HORIZONS,
  memoryTierCoverage,
  planMultiHorizon,
  REMEDIATION_STEPS,
  REQUIRED_20_MEMORY_TIERS,
  runAutoRemediationProtocol,
  selectHybridMode,
  selfVerifyOutcome,
} from "../src/sdk/ap-agent-core";
import { MEMORY_TYPES } from "../src/lib/agent-memory";

test("AP AGENT core: exposes all 20 required memory tiers registered in MEMORY_TYPES", () => {
  const registered = new Set(MEMORY_TYPES.map((t) => t.id));
  assert.equal(REQUIRED_20_MEMORY_TIERS.length, 20);
  for (const tier of REQUIRED_20_MEMORY_TIERS) {
    assert.ok(registered.has(tier.id), `Missing memory tier ${tier.id} in MEMORY_TYPES`);
  }
  const coverage = memoryTierCoverage([
    {
      id: "1",
      key: "Eroare API",
      value: "429 limit",
      memoryType: "a_erorilor",
      source: "test",
      confidence: 1,
      priority: 1,
      createdAt: "",
      updatedAt: "",
      validFrom: "",
      sharedWith: ["AP Agent"],
    },
  ]);
  assert.equal(coverage.find((c) => c.id === "a_erorilor")?.count, 1);
});

test("AP AGENT core: 9D intent analysis normalizes STT fillers and detects ambiguity", () => {
  const clean = analyzeIntent9D("ăăă caută firma firma Dedeman și verifică bugetul luna aceasta?", {
    hasMemory: true,
    openTasksCount: 3,
    isVoice: true,
  });
  assert.ok(!clean.normalizedInput.includes("ăăă"));
  assert.equal(clean.perspectives.financiara.includes("buget"), true);
  assert.equal(Object.keys(clean.perspectives).length, 9);
  assert.equal(clean.needsClarification, false);

  const vague = analyzeIntent9D("fă asta");
  assert.equal(vague.needsClarification, true);
});

test("AP AGENT core: builds personal user model and 8-horizon plan", () => {
  const model = buildPersonalUserModel({
    memories: [
      {
        id: "m1",
        key: "Stil",
        value: "direct în limba română",
        memoryType: "preferentiala",
        source: "test",
        confidence: 1,
        priority: 1,
        createdAt: "",
        updatedAt: "",
        validFrom: "",
        sharedWith: ["AP Agent"],
      },
    ],
    tasks: [
      { id: "t1", title: "Rezolvă urgent raportul", category: "Muncă", priority: "ridicată", status: "Planificată", completed: false },
      { id: "t2", title: "Strategie 2030", category: "Muncă", priority: "medie", status: "Planificată", completed: false },
    ],
    routines: [{ id: "r1", title: "Briefing", triggerTime: "08:30", days: "Zilnic", prompt: "rezumat", active: true }],
    reminders: [],
  });
  assert.equal(model.preferinte.length, 1);
  assert.equal(model.rutine.length, 1);

  assert.equal(HORIZONS.length, 8);
  const plan = planMultiHorizon(
    [{ id: "t1", title: "Rezolvă urgent", category: "Muncă", priority: "ridicată", status: "Planificată", completed: false }],
    []
  );
  assert.equal(plan.imediat.length, 1);
});

test("AP AGENT core: cognitive cycle (15), execution (10), remediation (10), cost guard (8), hybrid & self-verify", () => {
  assert.equal(COGNITIVE_STAGES.length, 15);
  assert.equal(EXECUTION_STEPS.length, 10);
  assert.equal(REMEDIATION_STEPS.length, 10);
  assert.equal(COST_GUARD_TIERS.length, 8);

  const rem = runAutoRemediationProtocol("HTTP 429 quota exceeded");
  assert.equal(rem.errorClass, "quota");
  assert.equal(rem.shouldRetrySameMethod, false);

  const off = selectHybridMode({ online: false, complexity: "deep" });
  assert.equal(off.mode, "LOCAL");
  assert.equal(off.targetExtraCostEur, 0);

  const priv = selectHybridMode({ online: true, complexity: "deep", sensitiveData: true });
  assert.equal(priv.mode, "LOCAL");

  const ok = selfVerifyOutcome({
    understoodIntent: true,
    usedRelevantInfo: true,
    choseRightMethod: true,
    alignedWithGoal: true,
    actuallyExecuted: true,
    hasVerifiableEvidence: true,
    noContradictions: true,
    canImprove: false,
    authorizedStepsRemaining: false,
  });
  assert.equal(ok.passed, true);
  assert.equal(ok.score, 1);
});
