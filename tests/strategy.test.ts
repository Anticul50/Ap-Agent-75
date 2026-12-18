/** Analiza strategică: formula sigură, validarea modelului, scenarii / Monte Carlo / sensibilitate, flux complet simulat. */
import test from "node:test";
import assert from "node:assert/strict";
import { computeScenarios, evalFormula, parseFormula, renderReport, runStrategy, triangular, validateModel } from "../src/sdk/strategy";
import { newJob } from "../src/sdk/deep-work";

test("Formula: operații, paranteze, funcții permise; fără cod arbitrar", () => {
  const f = (s: string, v: Record<string, number> = {}) => evalFormula(parseFormula(s), v);
  assert.equal(f("2 + 3 * 4"), 14);
  assert.equal(f("(2 + 3) * 4"), 20);
  assert.equal(f("-a + b", { a: 1, b: 5 }), 4);
  assert.equal(f("min(a, b, 3)", { a: 10, b: 7 }), 3);
  assert.equal(f("round(a / 3)", { a: 10 }), 3);
  assert.equal(f("a / 0", { a: 5 }), 0, "împărțirea la zero nu aruncă");
  assert.throws(() => parseFormula("process.exit(1)"), /nepermis/);
  assert.throws(() => parseFormula("constructor(1)"), /nepermisă/);
  assert.throws(() => parseFormula("a * (b + 1"), /lipsește/);
  assert.throws(() => f("a * x", { a: 1 }), /nu e o ipoteză/);
});

test("Model: ipoteze ordonate low ≤ base ≤ high, variabile necunoscute respinse", () => {
  const ok = validateModel({ metric: "clienți", target: "100", formula: "leads * conv", assumptions: [{ id: "Leads", low: 300, base: 100, high: 200 }, { id: "conv", low: 0.01, base: 0.03, high: 0.05 }] });
  assert.ok(ok.model);
  assert.deepEqual([ok.model!.assumptions[0].low, ok.model!.assumptions[0].base, ok.model!.assumptions[0].high], [100, 200, 300]);
  assert.equal(ok.model!.target, 100);
  assert.equal(ok.model!.assumptions[0].id, "leads");
  const bad = validateModel({ formula: "leads * pret", assumptions: [{ id: "leads", low: 1, base: 2, high: 3 }] });
  assert.match(bad.error || "", /necunoscute: pret/);
  assert.match(validateModel({ formula: "a", assumptions: [] }).error || "", /ipoteze/);
});

test("Triunghiular: rămâne în interval, moda la base", () => {
  for (let u = 0; u <= 1; u += 0.05) {
    const x = triangular(u, 10, 20, 50);
    assert.ok(x >= 10 && x <= 50);
  }
  assert.equal(triangular(0.3, 5, 5, 5), 5);
});

const widget = () =>
  validateModel({
    question: "100 de clienți AP Widget până în martie 2027?",
    metric: "clienți plătitori în martie 2027",
    unit: "clienți",
    target: 100,
    direction: "atleast",
    formula: "leads_luna * luni * conversie",
    assumptions: [
      { id: "leads_luna", name: "Contacte calificate pe lună", low: 60, base: 120, high: 250 },
      { id: "luni", name: "Luni rămase", low: 3, base: 3, high: 3 },
      { id: "conversie", name: "Rata de conversie", low: 0.05, base: 0.12, high: 0.2 },
    ],
  }).model!;

test("Scenarii: pesimist ≤ realist ≤ optimist, Monte Carlo reproductibil, sensibilitate ordonată", () => {
  const m = widget();
  const s = computeScenarios(m);
  assert.equal(Math.round(s.realist), 43); // 120 * 3 * 0.12
  assert.equal(Math.round(s.pessimist), 9); // 60 * 3 * 0.05
  assert.equal(Math.round(s.optimist), 150); // 250 * 3 * 0.2
  assert.ok(s.monteCarlo.probTarget! > 0 && s.monteCarlo.probTarget! < 0.5, `șansă ${s.monteCarlo.probTarget}`);
  assert.ok(s.monteCarlo.p10 <= s.monteCarlo.p50 && s.monteCarlo.p50 <= s.monteCarlo.p90);
  assert.deepEqual(computeScenarios(m).monteCarlo, s.monteCarlo, "aceeași sămânță = aceleași rezultate");
  assert.equal(s.sensitivity[0].id, "leads_luna", "contactele contează cel mai mult");
  assert.equal(s.sensitivity.at(-1)!.swing, 0, "lunile sunt fixe");
});

test("Scenarii pentru țintă „cel mult” (ex. costuri): pesimist = cel mai mare", () => {
  const m = validateModel({ metric: "cost", target: 1000, direction: "atmost", formula: "ore * tarif", assumptions: [{ id: "ore", low: 10, base: 20, high: 40 }, { id: "tarif", low: 30, base: 40, high: 50 }] }).model!;
  const s = computeScenarios(m);
  assert.equal(s.pessimist, 2000);
  assert.equal(s.optimist, 300);
  assert.ok(s.monteCarlo.probTarget! > 0.3);
});

test("Fluxul complet (model AI simulat): dovezi, model, calcul în cod, red team, raport", async () => {
  const calls: string[] = [];
  const llm = async (prompt: string, opts?: any) => {
    calls.push(prompt.slice(0, 40));
    if (prompt.startsWith("Întrebarea strategică")) return { text: JSON.stringify({ queries: ["piața widget accesibilitate România", "prețuri widget accesibilitate"], metric: "clienți" }) };
    if (opts?.search) return { text: "Piața: 2.000 de firme vizate. Preț mediu 30 €/lună.", sources: [{ title: "Studiu piață", url: "https://exemplu.ro/studiu" }] };
    if (prompt.startsWith("Din notele")) return { text: JSON.stringify({ evidence: [{ claim: "2.000 de firme vizate", source: 1, type: "fapt", confidence: "medie" }, { claim: "conversie 12%", source: 99, type: "fapt", confidence: "ridicată" }] }) };
    if (prompt.startsWith("Construiește")) {
      if (!calls.some((c) => c.startsWith("Construiește") && c !== prompt.slice(0, 40)) && !prompt.includes("invalidă"))
        return { text: JSON.stringify({ formula: "leads * necunoscut", assumptions: [{ id: "leads", low: 1, base: 2, high: 3 }] }) };
      return { text: JSON.stringify({ question: "100 clienți?", metric: "clienți", unit: "clienți", target: 100, direction: "atleast", formula: "leads_luna * luni * conversie", assumptions: [{ id: "leads_luna", name: "Contacte", low: 60, base: 120, high: 250, evidence: [1] }, { id: "luni", name: "Luni", low: 3, base: 3, high: 3 }, { id: "conversie", name: "Conversie", low: 0.05, base: 0.12, high: 0.2, evidence: [2] }] }) };
    }
    if (prompt.startsWith("Ești echipa")) return { text: JSON.stringify({ weaknesses: ["Conversia de 12% nu e dovedită"], missingData: ["Rata reală de răspuns la oferte"], alternatives: [], killCriteria: ["Sub 20 de clienți până în ianuarie"] }) };
    return { text: JSON.stringify({ verdict: "Ținta e puțin probabilă fără mai multe contacte.", confidence: "scăzută", recommendation: "1. Testează conversia pe 50 de contacte." }) };
  };
  const job: any = newJob("Analizează dacă e realist să ajung la 100 de clienți pentru AP Widget până în martie 2027.");
  job.kind = "strategy";
  await runStrategy(job, { llm, readUrl: async () => ({ title: "", text: "" }), baseSystem: "test", onUpdate: () => {} });
  assert.equal(job.state, "done", job.error);
  assert.equal(job.strategy.model.formula, "leads_luna * luni * conversie", "modelul invalid a fost refăcut");
  assert.equal(job.strategy.evidence[1].type, "ipoteză", "sursa inventată (99) nu poate fi „fapt”");
  assert.equal(Math.round(job.strategy.scenarios.realist), 43);
  assert.equal(job.strategy.confidence, "scăzută");
  assert.match(job.result, /Șansa estimată să atingi ținta/);
  assert.match(job.result, /\| Realist \| 43,2 clienți \|/);
  assert.match(job.result, /Red team/);
  assert.match(job.result, /Sub 20 de clienți/);
  assert.match(job.verification, /calculate în cod/);
  assert.equal(job.sources.length, 1);
});

test("Raport: tabelele vin din cod chiar și fără recomandare", () => {
  const m = widget();
  const out = renderReport({ model: m, evidence: [], scenarios: computeScenarios(m), redTeam: { weaknesses: [], missingData: [], alternatives: [], killCriteria: [] }, verdict: "V", confidence: "medie", computedAt: "" }, [], "");
  assert.match(out, /Nicio dovadă găsită/);
  assert.match(out, /Cea mai importantă ipoteză: \*\*Contacte calificate pe lună\*\*/);
  assert.match(out, /fără dovadă: ipoteză/);
});
