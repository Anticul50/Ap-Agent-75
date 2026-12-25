import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateAlphaCodeVariants,
  fetchAlphaFoldStructure,
  isValidUniProtId,
  parseAlphaFoldPrediction,
  runAlphaGoMonteCarlo,
} from "../src/server/alpha-systems-engine.server";
import { computeJaxGrad, parseCsvXY, trainKerasModel } from "../src/lib/tfjs-jax-keras";
import { calculateWcagContrast } from "../src/server/pomelli-engine.server";
import { julesRouter, safeResolveSrcFile } from "../src/server/jules-router.server";
import { calculateCostEur } from "../src/sdk/pricing.config";

test("1. AlphaFold validează UniProt și parsează structuri reale fără date inventate", async () => {
  assert.equal(isValidUniProtId("P01308"), true);
  assert.equal(isValidUniProtId("A0A024R1R8"), true);
  assert.equal(isValidUniProtId("nu-e-cod"), false);

  await assert.rejects(
    () => fetchAlphaFoldStructure("INVALID"),
    /UniProt valid/i
  );

  const parsed = parseAlphaFoldPrediction(
    [
      {
        uniprotAccession: "P01308",
        uniprotId: "INS_HUMAN",
        uniprotDescription: "Insulin",
        organismScientificName: "Homo sapiens",
        globalMetricValue: 81.45,
        pdbUrl: "https://alphafold.ebi.ac.uk/files/AF-P01308-F1-model_v4.pdb",
        uniprotEnd: 110,
      },
    ],
    "P01308"
  );
  assert.equal(parsed.proteinName, "Insulin");
  assert.equal(parsed.organism, "Homo sapiens");
  assert.equal(parsed.confidencePlddt, 81.45);
  assert.equal(parsed.entryUrl, "https://alphafold.ebi.ac.uk/entry/P01308");
});

test("2. AlphaGo Monte Carlo și AlphaCode sandbox izolat funcționează real", () => {
  // Deterministic PRNG pentru rezultat reproductibil
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const mc = runAlphaGoMonteCarlo(
    [
      { label: "A", winProbability: 0.9, winPayoff: 100, lossPayoff: 0 },
      { label: "B", winProbability: 0.2, winPayoff: 100, lossPayoff: -10 },
    ],
    2000,
    rng
  );
  assert.equal(mc.attribution, "motor propriu AP, inspirat de Alpha");
  assert.equal(mc.monteCarlo?.bestOption, "A");
  assert.ok((mc.monteCarlo?.options[0]?.simulatedMean ?? 0) > 80);

  const ac = evaluateAlphaCodeVariants(
    [
      { approach: "Rău", code: "function solve(arr) { return arr.length; }" },
      { approach: "Bun", code: "function solve(arr) { return arr.filter((x) => x % 2 === 0).reduce((a, b) => a + b, 0); }" },
      { approach: "Blocat rețea", code: "function solve() { return fetch('https://example.com'); }" },
    ],
    [
      { input: [1, 2, 3, 4], expected: 6 },
      { input: [1, 3, 5], expected: 0 },
    ]
  );
  assert.equal(ac[0]?.executionMode, "browser_sandbox");
  assert.equal(ac[0]?.passedAll, false);
  assert.equal(ac[1]?.executionMode, "browser_sandbox");
  assert.equal(ac[1]?.passedAll, false);
  assert.equal(ac[2]?.executionMode, "blocked");
  assert.ok(ac[2]?.blockedReason?.includes("rețea"));
});

test("3. JAX tf.grad și Keras tf.sequential calculează real cu @tensorflow/tfjs", async () => {
  const g = computeJaxGrad("quadratic", 3, { a: 2, b: -4, c: 1, steps: 5 });
  // f(x) = 2x^2 - 4x + 1 => f'(3) = 4*3 - 4 = 8
  assert.ok(Math.abs(g.gradient - 8) < 1e-3, `gradient așteptat 8, primit ${g.gradient}`);
  assert.ok(Math.abs(g.finiteDiffCheck - 8) < 1e-2);

  const pts = parseCsvXY("x,y\n1,3\n2,5\n3,7\n4,9");
  assert.equal(pts.length, 4);

  const keras = await trainKerasModel(pts, { epochs: 25, learningRate: 0.08, predictX: 5 });
  assert.equal(keras.lossHistory.length, 25);
  assert.ok(keras.finalLoss <= keras.initialLoss, "eroarea ar trebui să scadă sau să rămână redusă");
  assert.ok(Number.isFinite(keras.predictedY));
});

test("8. Pomelli calculează contrastul WCAG 2.2 real", () => {
  const bw = calculateWcagContrast("#000000", "#ffffff");
  assert.equal(bw.ratio, 21);
  assert.equal(bw.aaaNormal, true);
  const low = calculateWcagContrast("#777777", "#888888");
  assert.equal(low.aaNormal, false);
});

test("9. Jules blochează fișierele protejate, cere AP_ACCESS_KEY și dezactivează /execute direct", async () => {
  assert.equal(safeResolveSrcFile("src/hooks/use-gemini-live.ts").ok, false);
  assert.equal(safeResolveSrcFile("src/lib/access-guard.server.ts").ok, false);
  assert.equal(safeResolveSrcFile("src/lib/safe-fetch.server.ts").ok, false);
  assert.equal(safeResolveSrcFile("src/sdk/pricing.config.ts").ok, false);
  assert.equal(safeResolveSrcFile("src/server/jules-router.server.ts").ok, false);
  assert.equal(safeResolveSrcFile("src/components/JulesEngineeringPanel.tsx").ok, false);
  assert.equal(safeResolveSrcFile("src/components/SomeSafeWidget.tsx").ok, true);

  // Verificăm ruta /preview fără AP_ACCESS_KEY setat -> 403
  const prevKey = process.env.AP_ACCESS_KEY;
  delete process.env.AP_ACCESS_KEY;
  const invoke = (method: string, url: string, body: unknown, headers: Record<string, string> = {}) =>
    new Promise<{ status: number; body: any }>((resolve) => {
      const req: any = {
        method,
        url,
        body,
        headers,
        get: (name: string) => headers[name.toLowerCase()],
      };
      const res: any = {
        statusCode: 200,
        status(code: number) {
          this.statusCode = code;
          return this;
        },
        json(payload: any) {
          resolve({ status: this.statusCode, body: payload });
          return this;
        },
      };
      (julesRouter as any).handle(req, res, () => resolve({ status: 404, body: {} }));
    });

  try {
    const r403 = await invoke("POST", "/preview", { prompt: "x", filePath: "src/components/SomeSafeWidget.tsx" });
    assert.equal(r403.status, 403);

    process.env.AP_ACCESS_KEY = "secret-test";
    const r401 = await invoke("POST", "/preview", { prompt: "x", filePath: "src/components/SomeSafeWidget.tsx" });
    assert.equal(r401.status, 401);

    const rExec = await invoke(
      "POST",
      "/execute",
      { prompt: "x" },
      { "x-ap-key": "secret-test" }
    );
    assert.equal(rExec.status, 409);
  } finally {
    if (prevKey === undefined) delete process.env.AP_ACCESS_KEY;
    else process.env.AP_ACCESS_KEY = prevKey;
  }
});

test("10. Costurile pentru gemini-4-neon și gemini-decision-2 sunt calculate exact", () => {
  const neon = calculateCostEur("gemini-4-neon", 1_000_000, 1_000_000);
  assert.equal(neon.isUnknown, false);
  assert.ok(Math.abs(neon.costEur! - 18 * 0.92) < 1e-6);

  const dec = calculateCostEur("gemini-decision-2", 1_000_000, 0);
  assert.equal(dec.isUnknown, false);
  assert.ok(Math.abs(dec.costEur! - 0.1 * 0.92) < 1e-6);
});
