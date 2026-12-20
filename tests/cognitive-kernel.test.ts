import test from "node:test";
import assert from "node:assert/strict";
import {
  assessEmotionalToneCautiously,
  buildAdaptiveCognitiveHint,
  buildContextSnapshot,
  buildWorldModel,
  COGNITIVE_LOOP_17,
  CONTEXT_AXES,
  DECISION_CRITERIA,
  detectTemporalPatterns,
  evaluateDecisionAlternatives,
  focusAttention,
  REASONING_MODES,
  recordVersionedProcedure,
  rollbackProcedure,
  runCognitiveLoop,
  selectReasoningModes,
  simulateScenarios,
} from "../src/sdk/cognitive-kernel";

test("Cognitive Kernel V1.0: exposes 10 context axes, 14 reasoning modes, 10 criteria, and 17 loop stages", () => {
  assert.equal(CONTEXT_AXES.length, 10);
  assert.equal(REASONING_MODES.length, 14);
  assert.equal(DECISION_CRITERIA.length, 10);
  assert.equal(COGNITIVE_LOOP_17.length, 17);

  const modes = selectReasoningModes("Dacă comparăm riscurile strategice și cauzele blocajului?");
  assert.ok(modes.includes("deductiv"));
  assert.ok(modes.includes("strategic"));
  assert.ok(modes.includes("multicriterial"));
});

test("Cognitive Kernel V1.0: world model separates observed vs estimated and focusAttention preserves interrupted goal", () => {
  const mems = [
    { id: "1", key: "CUI Client", value: "14399840", memoryType: "relationala" as const, source: "ANAF", confidence: 0.95, priority: 1 as const, createdAt: "", updatedAt: "", validFrom: "", sharedWith: ["AP Agent" as const] },
    { id: "2", key: "Estimare buget", value: "poate 5000 lei limita", memoryType: "financiar" as any, source: "chat", confidence: 0.5, priority: 2 as const, createdAt: "", updatedAt: "", validFrom: "", sharedWith: ["AP Agent" as const] },
  ];
  const wm = buildWorldModel({ memories: mems, edges: [{ id: "e1", fromId: "1", relation: "legat_de", toLabel: "Contract", createdAt: "" }], tasks: [], reminders: [], routines: [] });
  assert.equal(wm.observedEntities, 1);
  assert.equal(wm.estimatedEntities, 1);
  assert.equal(wm.relations, 1);
  assert.equal(wm.constraints, 1);

  const attn = focusAttention("Verifică CUI Client", mems, "Planificare trimestru");
  assert.equal(attn.interruptedGoal, "Planificare trimestru");
  assert.equal(attn.selectedMemoryKeys[0], "CUI Client");
});

test("Cognitive Kernel V1.0: multicriteria decision engine, 3-scenario simulation, tone & temporal intelligence", () => {
  const ranked = evaluateDecisionAlternatives([
    { id: "a", label: "Optiune buna", scores: { relevanta: 9, beneficiu: 9, cost: 10, timp: 8, risc: 9, reversibilitate: 9, complexitate: 8, accesibilitate: 9, impact_imediat: 8, impact_termen_lung: 9 } },
    { id: "b", label: "Optiune scumpa", scores: { relevanta: 6, beneficiu: 6, cost: 2, timp: 4, risc: 3, reversibilitate: 3, complexitate: 3, accesibilitate: 5, impact_imediat: 5, impact_termen_lung: 4 } },
  ]);
  assert.equal(ranked[0]?.id, "a");
  assert.ok(ranked[0]!.totalScore > ranked[1]!.totalScore);

  const sims = simulateScenarios("Lansare modul", 70, "medium");
  assert.equal(sims.length, 3);
  assert.ok(sims[0]!.estimatedOutcomePct > sims[1]!.estimatedOutcomePct);
  assert.ok(sims[1]!.estimatedOutcomePct > sims[2]!.estimatedOutcomePct);

  assert.equal(assessEmotionalToneCautiously("URGENT! blocat!!").urgency, "urgent");
  assert.equal(assessEmotionalToneCautiously("Mă simt cam obosit azi").communicationStyle, "suportiv");

  const temp = detectTemporalPatterns([], [{ id: "r1", title: "Plată", remindAt: new Date(Date.now() - 3600_000).toISOString(), repeat: "once", active: true, fired: false }], []);
  assert.equal(temp.overdueCount, 1);

  const snap = buildContextSnapshot("Analiză buget client azi");
  assert.ok(snap.activeAxes.includes("financiar"));
  assert.ok(snap.activeAxes.includes("relational"));

  const hint = buildAdaptiveCognitiveHint("Compară bugetul clientului", 5, false);
  assert.ok(hint.includes("Cognitive Kernel V1.0"));
});

test("Cognitive Kernel V1.0: runs 17-stage cognitive loop cleanly and supports procedure versioning", () => {
  const res = runCognitiveLoop({
    prompt: "Compară opțiunile strategice pentru proiectul curent",
    memories: [],
    tasks: [],
    reminders: [],
    routines: [],
    online: true,
  });
  assert.equal(res.stagesExecuted.length, 17);
  assert.ok(res.durationMs >= 0);

  // Without localStorage in Node, verify safe non-crashing behavior
  const v = recordVersionedProcedure("Audit rapid", ["pas 1", "pas 2"]);
  assert.ok(Array.isArray(v));
  assert.equal(rollbackProcedure("Inexistent", 1), null);
});
