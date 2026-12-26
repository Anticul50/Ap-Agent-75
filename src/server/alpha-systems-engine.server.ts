import fs from "node:fs";
import { askAi, assertAiBudget, parseJsonReply } from "../lib/ai.server";
import { durableFile } from "../lib/durable-data.server";

export type AlphaEngineId = "AlphaFold" | "AlphaGo" | "AlphaZero" | "AlphaCode";

export const UNIPROT_REGEX =
  /^(?:[OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9](?:[A-Z][A-Z0-9]{2}[0-9]){1,2})(?:-\d+)?$/i;

export interface AlphaFoldStructure {
  uniprotAccession: string;
  uniprotId: string;
  proteinName: string;
  organism: string;
  confidencePlddt: number | null;
  entryUrl: string;
  pdbUrl: string | null;
  cifUrl: string | null;
  paeImageUrl: string | null;
  sequenceLength: number | null;
  modelCreatedDate: string | null;
}

export interface MonteCarloOptionInput {
  label: string;
  winProbability: number; // procent 0..100 (1 = 1%, 0.5 = 0.5%)
  winPayoff: number;
  lossPayoff: number;
}

export interface MonteCarloOptionResult {
  label: string;
  winProbability: number;
  winPayoff: number;
  lossPayoff: number;
  theoreticalExpectedValue: number;
  simulatedMean: number;
  simulatedWinRate: number;
  stdDev: number;
  p10: number;
  p50: number;
  p90: number;
  iterations: number;
}

export interface AlphaZeroRound {
  round: number;
  plan: string;
  critique: string;
}

export interface AlphaCodeTestCase {
  input: unknown;
  expected: unknown;
}

export interface AlphaCodeVariantResult {
  id: number;
  approach: string;
  code: string;
  passedAll: boolean;
  passedCount: number;
  totalTests: number;
  executionMode?: "browser_sandbox" | "blocked";
  blockedReason?: string;
  testDetails: Array<{
    input: unknown;
    expected: unknown;
    actual?: unknown;
    passed: boolean;
    error?: string;
  }>;
}

export interface AlphaEngineResult {
  id: string;
  engine: AlphaEngineId;
  query: string;
  analysis: string;
  structuredSteps: string[];
  risksOrConstraints: string[];
  attribution?: string;
  alphaFold?: AlphaFoldStructure;
  monteCarlo?: {
    iterations: number;
    bestOption: string;
    options: MonteCarloOptionResult[];
  };
  alphaZeroRounds?: AlphaZeroRound[];
  alphaCode?: {
    modelUsed: string;
    selectedVariantId: number | null;
    variants: AlphaCodeVariantResult[];
  };
  metrics: {
    modelUsed: string;
    latencyMs: number;
    stepsEvaluated: number;
    mode:
      | "alphafold_public_api"
      | "monte_carlo_local"
      | "iterative_plan_critique"
      | "browser_iframe_sandbox";
  };
  timestamp: string;
}

let alphaRuns: AlphaEngineResult[] = [];
const alphaStore = durableFile("alpha-runs.json", {
  reload: loadAlphaRuns,
});

function loadAlphaRuns(): void {
  try {
    if (fs.existsSync(alphaStore.path)) {
      const parsed = JSON.parse(fs.readFileSync(alphaStore.path, "utf8"));
      if (Array.isArray(parsed)) alphaRuns = parsed.slice(0, 40);
    }
  } catch {
    // ignore corrupt local cache
  }
}
loadAlphaRuns();

function saveRun(result: AlphaEngineResult): AlphaEngineResult {
  alphaRuns = [result, ...alphaRuns].slice(0, 40);
  alphaStore.write(JSON.stringify(alphaRuns, null, 2));
  return result;
}

export function getAlphaHistory(): AlphaEngineResult[] {
  return [...alphaRuns];
}

export function isValidUniProtId(raw: string): boolean {
  return UNIPROT_REGEX.test(raw.trim());
}

export function parseAlphaFoldPrediction(raw: unknown, fallbackAccession: string): AlphaFoldStructure {
  const arr = Array.isArray(raw) ? raw : [];
  if (arr.length === 0 || !arr[0] || typeof arr[0] !== "object") {
    throw new Error(`AlphaFold DB nu a găsit nicio structură pentru codul UniProt „${fallbackAccession}”.`);
  }
  const entry = arr[0] as Record<string, any>;
  const accession = String(entry.uniprotAccession || fallbackAccession).trim().toUpperCase();
  const confidenceRaw = Number(entry.globalMetricValue);
  const seqLen =
    typeof entry.uniprotSequence === "string"
      ? entry.uniprotSequence.length
      : Number.isFinite(Number(entry.uniprotEnd))
      ? Number(entry.uniprotEnd)
      : null;

  return {
    uniprotAccession: accession,
    uniprotId: String(entry.uniprotId || accession),
    proteinName: String(entry.uniprotDescription || entry.proteinName || "Proteină neidentificată"),
    organism: String(entry.organismScientificName || "Organism nespecificat"),
    confidencePlddt: Number.isFinite(confidenceRaw) ? Number(confidenceRaw.toFixed(2)) : null,
    entryUrl: `https://alphafold.ebi.ac.uk/entry/${encodeURIComponent(accession)}`,
    pdbUrl: typeof entry.pdbUrl === "string" && entry.pdbUrl.startsWith("https://") ? entry.pdbUrl : null,
    cifUrl: typeof entry.cifUrl === "string" && entry.cifUrl.startsWith("https://") ? entry.cifUrl : null,
    paeImageUrl:
      typeof entry.paeImageUrl === "string" && entry.paeImageUrl.startsWith("https://")
        ? entry.paeImageUrl
        : null,
    sequenceLength: seqLen && seqLen > 0 ? seqLen : null,
    modelCreatedDate: typeof entry.modelCreatedDate === "string" ? entry.modelCreatedDate : null,
  };
}

export async function fetchAlphaFoldStructure(
  uniprotInput: string,
  fetchImpl: typeof fetch = fetch
): Promise<AlphaEngineResult> {
  const code = String(uniprotInput || "").trim().toUpperCase();
  if (!isValidUniProtId(code)) {
    throw new Error(
      "Introdu un cod UniProt valid (ex.: P01308 pentru insulină umană, P69905 pentru hemoglobina alfa, P04637 pentru proteina p53). Format: 6 sau 10 caractere alfanumerice (de ex. P01308 sau A0A024R1R8)."
    );
  }

  const started = Date.now();
  const apiUrl = `https://alphafold.ebi.ac.uk/api/prediction/${encodeURIComponent(code)}`;
  const resp = await fetchImpl(apiUrl, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });

  if (resp.status === 404) {
    throw new Error(`Codul UniProt „${code}” nu există în baza publică AlphaFold DB (HTTP 404).`);
  }
  if (!resp.ok) {
    throw new Error(`AlphaFold DB a răspuns cu HTTP ${resp.status}. Încearcă din nou mai târziu.`);
  }

  const payload = await resp.json();
  const structure = parseAlphaFoldPrediction(payload, code);
  const latencyMs = Date.now() - started;

  return saveRun({
    id: `alphafold-${Date.now()}`,
    engine: "AlphaFold",
    query: code,
    analysis: `${structure.proteinName} (${structure.uniprotAccession}) — ${structure.organism}. Încredere medie (pLDDT): ${
      structure.confidencePlddt !== null ? `${structure.confidencePlddt}/100` : "indisponibilă"
    }.`,
    structuredSteps: [
      `Cod UniProt: ${structure.uniprotAccession} (${structure.uniprotId})`,
      `Organism: ${structure.organism}`,
      `Încredere medie pLDDT: ${structure.confidencePlddt !== null ? structure.confidencePlddt : "N/A"}`,
      `Lungime secvență: ${structure.sequenceLength ?? "N/A"} aminoacizi`,
      `Structură 3D: ${structure.entryUrl}`,
    ],
    risksOrConstraints: [
      structure.confidencePlddt !== null && structure.confidencePlddt < 70
        ? "Încredere pLDDT sub 70: unele regiuni pot fi dezordonate sau mai puțin sigure."
        : "Încrederea provine direct din câmpul globalMetricValue al AlphaFold DB.",
    ],
    alphaFold: structure,
    metrics: {
      modelUsed: "AlphaFold DB API (public, fără cheie)",
      latencyMs,
      stepsEvaluated: 1,
      mode: "alphafold_public_api",
    },
    timestamp: new Date().toISOString(),
  });
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return Number(sorted[idx]!.toFixed(2));
}

export function runAlphaGoMonteCarlo(
  optionsInput: MonteCarloOptionInput[],
  iterationsRaw = 5000,
  rng: () => number = Math.random
): AlphaEngineResult {
  const started = Date.now();
  const iterations = Math.min(50_000, Math.max(100, Math.floor(Number(iterationsRaw) || 5000)));
  if (!Array.isArray(optionsInput) || optionsInput.length < 2) {
    throw new Error("Introdu cel puțin 2 opțiuni cu șanse și câștiguri pentru simularea Monte Carlo.");
  }

  const normalized = optionsInput.slice(0, 10).map((opt, i) => {
    const label = String(opt?.label || "").trim();
    if (!label) {
      throw new Error(`Opțiunea #${i + 1} nu are nume.`);
    }
    const hasProb = opt?.winProbability !== undefined && opt?.winProbability !== null && String(opt.winProbability).trim() !== "";
    const hasWin = opt?.winPayoff !== undefined && opt?.winPayoff !== null && String(opt.winPayoff).trim() !== "";
    const hasLoss = opt?.lossPayoff !== undefined && opt?.lossPayoff !== null && String(opt.lossPayoff).trim() !== "";
    if (!hasProb || !hasWin || !hasLoss) {
      const missing: string[] = [];
      if (!hasProb) missing.push("șansa de câștig");
      if (!hasWin) missing.push("suma câștigată");
      if (!hasLoss) missing.push("pierderea/costul în caz de eșec");
      throw new Error(`Pentru „${label}” lipsesc cifre reale (${missing.join(", ")}). Spune-mi-le ca să pot calcula, nu le inventez.`);
    }

    const rawProbInput =
      typeof opt.winProbability === "string"
        ? (opt.winProbability as string).trim().replace(/%$/, "").replace(",", ".")
        : opt.winProbability;
    const winProbabilityPct = Number(rawProbInput);
    const winPayoff = Number(opt.winPayoff);
    const lossPayoff = Number(opt.lossPayoff);

    if (!Number.isFinite(winProbabilityPct) || winProbabilityPct < 0 || winProbabilityPct > 100) {
      throw new Error(`Probabilitatea pentru „${label}” trebuie să fie un procent între 0 și 100 (1 = 1%, 0,5 = 0,5%).`);
    }
    if (!Number.isFinite(winPayoff) || !Number.isFinite(lossPayoff)) {
      throw new Error(`Câștigurile/pierderile pentru „${label}” trebuie să fie numere valide.`);
    }
    const probFraction = winProbabilityPct / 100;
    return { label, winProbabilityPct, probFraction, winPayoff, lossPayoff };
  });

  const results: MonteCarloOptionResult[] = normalized.map((opt) => {
    let sum = 0;
    let sumSq = 0;
    let wins = 0;
    const samples: number[] = [];

    for (let i = 0; i < iterations; i++) {
      const won = rng() < opt.probFraction;
      const val = won ? opt.winPayoff : opt.lossPayoff;
      if (won) wins++;
      sum += val;
      sumSq += val * val;
      samples.push(val);
    }

    samples.sort((a, b) => a - b);
    const mean = sum / iterations;
    const variance = Math.max(0, sumSq / iterations - mean * mean);
    const theoreticalEV = opt.probFraction * opt.winPayoff + (1 - opt.probFraction) * opt.lossPayoff;

    return {
      label: opt.label,
      winProbability: Number(opt.winProbabilityPct.toFixed(4)),
      winPayoff: opt.winPayoff,
      lossPayoff: opt.lossPayoff,
      theoreticalExpectedValue: Number(theoreticalEV.toFixed(2)),
      simulatedMean: Number(mean.toFixed(2)),
      simulatedWinRate: Number(((wins / iterations) * 100).toFixed(2)),
      stdDev: Number(Math.sqrt(variance).toFixed(2)),
      p10: percentile(samples, 0.1),
      p50: percentile(samples, 0.5),
      p90: percentile(samples, 0.9),
      iterations,
    };
  });

  results.sort((a, b) => b.simulatedMean - a.simulatedMean);
  const best = results[0]!;
  const latencyMs = Date.now() - started;

  return saveRun({
    id: `alphago-${Date.now()}`,
    engine: "AlphaGo",
    query: results.map((r) => r.label).join(" vs "),
    analysis: `Pe ${iterations.toLocaleString("ro-RO")} simulări Monte Carlo, cea mai bună opțiune este „${best.label}” cu media simulată ${best.simulatedMean} (valoarea așteptată teoretică: ${best.theoreticalExpectedValue}, rată de câștig: ${best.simulatedWinRate}%).`,
    structuredSteps: results.map(
      (r, idx) =>
        `#${idx + 1} ${r.label}: medie simulată ${r.simulatedMean}, EV teoretic ${r.theoreticalExpectedValue}, rată câștig ${r.simulatedWinRate}%, dev. std. ${r.stdDev}`
    ),
    risksOrConstraints: [
      "Rezultatul depinde strict de probabilitățile și câștigurile introduse manual.",
      "Deviația standard mare indică risc ridicat chiar și atunci când media este pozitivă.",
    ],
    attribution: "motor propriu AP, inspirat de Alpha",
    monteCarlo: {
      iterations,
      bestOption: best.label,
      options: results,
    },
    metrics: {
      modelUsed: "Monte Carlo local (Node.js)",
      latencyMs,
      stepsEvaluated: iterations * results.length,
      mode: "monte_carlo_local",
    },
    timestamp: new Date().toISOString(),
  });
}

export async function runAlphaZeroIterative(taskDescription: string): Promise<AlphaEngineResult> {
  const goal = String(taskDescription || "").trim().slice(0, 2000);
  if (!goal) {
    throw new Error("Descrie obiectivul pentru procesul iterativ în 3 runde.");
  }

  assertAiBudget(0.03, "alphazero-iterative");

  const started = Date.now();
  const rounds: AlphaZeroRound[] = [];
  let lastModel = "askAi";
  let previousPlan = "";
  let previousCritique = "";

  for (let round = 1; round <= 3; round++) {
    const planPrompt =
      round === 1
        ? `Obiectiv: "${goal}".\nScrie un plan concret și structurat (Runda 1/3) în limba română.`
        : `Obiectiv: "${goal}".\nPlanul anterior (Runda ${round - 1}):\n${previousPlan}\n\nCritica anterioară:\n${previousCritique}\n\nRefă și îmbunătățește planul rezolvând criticile concrete (Runda ${round}/3), în limba română.`;

    const planOut = await askAi({
      messages: [{ role: "user", content: planPrompt }],
      maxTokens: 700,
      taskId: `alphazero-plan-r${round}`,
    });
    const planText = planOut.text.trim();
    lastModel = planOut.model;

    const critiquePrompt = `Ești un critic exigent. Analizează planul de mai jos pentru obiectivul "${goal}":\n\n${planText}\n\nIdentifică slăbiciuni, presupuneri nespuse, riscuri și cel puțin 2 îmbunătățiri concrete. Răspunde în limba română.`;

    const critiqueOut = await askAi({
      messages: [{ role: "user", content: critiquePrompt }],
      maxTokens: 500,
      taskId: `alphazero-critique-r${round}`,
    });
    const critiqueText = critiqueOut.text.trim();
    lastModel = critiqueOut.model;

    rounds.push({
      round,
      plan: planText,
      critique: critiqueText,
    });
    previousPlan = planText;
    previousCritique = critiqueText;
  }

  const latencyMs = Date.now() - started;

  return saveRun({
    id: `alphazero-${Date.now()}`,
    engine: "AlphaZero",
    query: goal,
    analysis: rounds[2]!.plan,
    structuredSteps: rounds.map((r) => `Runda ${r.round}: plan + critică completate.`),
    risksOrConstraints: [rounds[2]!.critique.slice(0, 600)],
    attribution: "motor propriu AP, inspirat de Alpha",
    alphaZeroRounds: rounds,
    metrics: {
      modelUsed: lastModel,
      latencyMs,
      stepsEvaluated: 3,
      mode: "iterative_plan_critique",
    },
    timestamp: new Date().toISOString(),
  });
}

const FORBIDDEN_CODE_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\brequire\s*\(/, reason: "Apelul require() este blocat." },
  { pattern: /\bimport\s+[\s\S]*?\bfrom\b|\bimport\s*\(/, reason: "Importurile sunt blocate." },
  { pattern: /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/, reason: "Accesul la rețea este blocat." },
  { pattern: /\b(?:process|global|globalThis|Buffer|module|exports|__dirname|__filename)\b/, reason: "Accesul la mediul Node.js / variabile de mediu este blocat." },
  { pattern: /\b(?:constructor|__proto__|prototype)\b/, reason: "Accesul la constructor / lanțul de prototipuri este blocat." },
  { pattern: /\b(?:eval|Function)\s*\(/, reason: "Execuția dinamică eval/Function este blocată." },
  { pattern: /\b(?:setTimeout|setInterval|setImmediate)\b/, reason: "Cronometrele asincrone sunt blocate." },
  { pattern: /\b(?:fs|http|https|net|tls|dns|child_process)\b/, reason: "Modulele de sistem sunt blocate." },
];

/**
 * Validare statică pe server — serverul NU execută niciodată cod generat.
 * Execuția reală are loc exclusiv în browser, într-un iframe sandbox="allow-scripts"
 * fără allow-same-origin, cu CSP care blochează rețeaua și timeout strict.
 */
export function evaluateAlphaCodeVariants(
  variants: Array<{ approach?: string; code: string }>,
  testCases: AlphaCodeTestCase[]
): AlphaCodeVariantResult[] {
  return variants.slice(0, 3).map((v, idx) => {
    const code = String(v.code || "").trim();
    const approach = String(v.approach || `Varianta ${idx + 1}`).trim();
    const forbidden = FORBIDDEN_CODE_PATTERNS.find((f) => f.pattern.test(code));
    if (forbidden) {
      return {
        id: idx + 1,
        approach,
        code,
        passedAll: false,
        passedCount: 0,
        totalTests: testCases.length,
        executionMode: "blocked",
        blockedReason: forbidden.reason,
        testDetails: testCases.map((tc) => ({
          input: tc.input,
          expected: tc.expected,
          passed: false,
          error: forbidden.reason,
        })),
      };
    }

    return {
      id: idx + 1,
      approach,
      code,
      passedAll: false,
      passedCount: 0,
      totalTests: testCases.length,
      executionMode: "browser_sandbox",
      testDetails: testCases.map((tc) => ({
        input: tc.input,
        expected: tc.expected,
        passed: false,
      })),
    };
  });
}

export async function runAlphaCodeIsolated(
  taskDescription: string,
  testCasesInput: AlphaCodeTestCase[]
): Promise<AlphaEngineResult> {
  const goal = String(taskDescription || "").trim().slice(0, 2000);
  if (!goal) {
    throw new Error("Descrie problema de programare pentru AlphaCode.");
  }
  if (!Array.isArray(testCasesInput) || testCasesInput.length === 0) {
    throw new Error("Adaugă cel puțin un exemplu (input și rezultat așteptat) pentru testare izolată.");
  }

  const started = Date.now();
  const prompt = [
    `Scrie EXACT 3 variante diferite în JavaScript pur (ES2020) care definesc o funcție numită \`solve(input)\`.`,
    `Cerință: ${goal}`,
    `Exemple de testare (JSON): ${JSON.stringify(testCasesInput.slice(0, 12))}`,
    `Reguli stricte: FĂRĂ require, import, fetch, process, fs, eval, constructor, prototype, setTimeout sau acces la rețea.`,
    `Răspunde STRICT cu JSON valid: {"variants":[{"approach":"scurt nume","code":"function solve(input) { ... }"},{"approach":"...","code":"..."},{"approach":"...","code":"..."}]}`,
  ].join("\n\n");

  const aiOut = await askAi({
    messages: [{ role: "user", content: prompt }],
    responseFormat: "json",
    maxTokens: 2000,
    taskId: "alphacode-generate",
  });

  const parsed = parseJsonReply<{ variants?: Array<{ approach?: string; code?: string }> }>(aiOut.text);
  const rawVariants = Array.isArray(parsed?.variants)
    ? parsed!.variants.filter((v) => v && typeof v.code === "string" && v.code.trim())
    : [];

  if (rawVariants.length === 0) {
    throw new Error("Modelul AI nu a returnat variante JavaScript valide în format JSON.");
  }

  const evaluated = evaluateAlphaCodeVariants(
    rawVariants.map((v) => ({ approach: v.approach, code: String(v.code) })),
    testCasesInput.slice(0, 12)
  );
  const latencyMs = Date.now() - started;
  const readyCount = evaluated.filter((v) => !v.blockedReason).length;

  return saveRun({
    id: `alphacode-${Date.now()}`,
    engine: "AlphaCode",
    query: goal,
    analysis:
      readyCount > 0
        ? `${readyCount} din ${evaluated.length} variante sunt validate static și pregătite pentru execuție izolată în browser (iframe sandbox). Serverul nu execută cod generat.`
        : `Toate cele ${evaluated.length} variante au fost blocate de verificarea statică.`,
    structuredSteps: evaluated.map((v) =>
      v.blockedReason
        ? `Varianta #${v.id} (${v.approach}): blocată (${v.blockedReason})`
        : `Varianta #${v.id} (${v.approach}): pregătită pentru rulare în sandbox-ul browserului`
    ),
    risksOrConstraints: [
      "Serverul nu execută cod generat. Variantele rulează exclusiv în browser, într-un iframe sandbox=\"allow-scripts\" fără allow-same-origin, cu CSP fără rețea și limită de timp de 1500 ms.",
    ],
    attribution: "motor propriu AP, inspirat de Alpha",
    alphaCode: {
      modelUsed: aiOut.model,
      selectedVariantId: null,
      variants: evaluated,
    },
    metrics: {
      modelUsed: aiOut.model,
      latencyMs,
      stepsEvaluated: evaluated.length,
      mode: "browser_iframe_sandbox",
    },
    timestamp: new Date().toISOString(),
  });
}

export async function runAlphaEngineSimulation(
  engine: AlphaEngineId,
  taskDescription: string,
  extra?: {
    options?: MonteCarloOptionInput[];
    iterations?: number;
    testCases?: AlphaCodeTestCase[];
  }
): Promise<AlphaEngineResult> {
  if (engine === "AlphaFold") {
    return fetchAlphaFoldStructure(taskDescription);
  }
  if (engine === "AlphaGo") {
    return runAlphaGoMonteCarlo(extra?.options || [], extra?.iterations);
  }
  if (engine === "AlphaZero") {
    return runAlphaZeroIterative(taskDescription);
  }
  return runAlphaCodeIsolated(taskDescription, extra?.testCases || []);
}
