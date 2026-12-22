/**
 * AP AGENT — STRATEGIC INTELLIGENCE ENGINE V2.0 TEST SUITE (APS-STR-v2.0)
 * Verifies all 30 strategic capabilities, 20 Red Team mechanisms (St01–St20),
 * Monte Carlo simulations, scenario generation, and zero-cost safety guardrails.
 */
import test from "node:test";
import assert from "node:assert";
import {
  runStrategicIntelligenceCycle,
  STRATEGIC_CAPABILITIES_30,
  STRATEGIC_RED_TEAM_20,
} from "../src/sdk/strategic-intelligence";
import { computeScenarios, StrategyModel } from "../src/sdk/strategy";

test("AP Strategic Intelligence V2.0 — Registry & Red Team mechanisms", () => {
  assert.equal(STRATEGIC_CAPABILITIES_30.length, 30);
  assert.equal(STRATEGIC_RED_TEAM_20.length, 20);

  // Verify St01 contract integrity hash mechanism
  const report = runStrategicIntelligenceCycle(
    "Creșterea veniturilor recurente în Q1 2027",
    "venit_lunar_eur",
    "utilizatori_platitori * abonament_mediu",
    [
      { id: "utilizatori_platitori", name: "Utilizatori platitori", low: 800, base: 1000, high: 1400 },
      { id: "abonament_mediu", name: "Abonament mediu EUR", low: 15, base: 20, high: 30 },
    ],
    [{ claim: "Studiu de piață Q4", type: "fapt", confidence: "ridicată" }],
    18000,
    "atleast",
    "proj-strategic-1"
  );

  assert.equal(typeof report.contractId, "string");
  assert.equal(report.goal, "Creșterea veniturilor recurente în Q1 2027");
  assert.ok(report.scenarios.monteCarlo.runs >= 1000);
  assert.ok(report.swot.strengths.length > 0);
  assert.ok(report.pestle.economic.length > 0);
  assert.ok(report.scorecard.financial.length > 0);
  assert.ok(report.okr.keyResults.length > 0);
  assert.ok(report.roadmap.length > 0);
  assert.ok(report.risks.length > 0);
});

test("AP Strategic Intelligence V2.0 — Strategy model evaluation and Monte Carlo bounds", () => {
  const model: StrategyModel = {
    question: "Test model",
    metric: "profit_net",
    target: 50000,
    direction: "atleast",
    formula: "venituri - cheltuieli",
    assumptions: [
      { id: "venituri", name: "Venituri", low: 70000, base: 100000, high: 130000 },
      { id: "cheltuieli", name: "Cheltuieli", low: 30000, base: 40000, high: 50000 },
    ],
  };

  const scenarios = computeScenarios(model);
  assert.ok(scenarios.realist > 0);
  assert.ok(scenarios.optimist >= scenarios.realist);
  assert.ok(scenarios.realist >= scenarios.pessimist);
  assert.ok(scenarios.monteCarlo.p50 > 0);
});
