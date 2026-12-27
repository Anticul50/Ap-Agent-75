/**
 * AP Strategic Intelligence — „Analiza strategică”, modul intern al AP Agent.
 *
 *   întrebare → cercetare (cu surse) → dovezi (fapt / estimare, încredere) → model (ipoteze + formulă)
 *   → scenarii, simulare Monte Carlo, sensibilitate (CALCULATE ÎN COD, nu de model)
 *   → red team (contestă concluzia) → recomandare cu nivel de încredere → raport.
 *
 * Fără infrastructură nouă: folosește aceleași funcții de model / căutare ca „Lucrul în fundal”.
 */
import { fitNotes, inParallel, MAX_HELPERS, type DeepWorkDeps, type WorkJob, type WorkSource } from "./deep-work";

// ───────────────────────── Tipuri ─────────────────────────

export interface Evidence {
  claim: string;
  source?: number; // indice în job.sources (1-based), dacă există
  date?: string;
  type: "fapt" | "estimare" | "ipoteză";
  confidence: "ridicată" | "medie" | "scăzută";
}

export interface Assumption {
  id: string; // identificator folosit în formulă (litere mici, cifre, _)
  name: string;
  unit?: string;
  low: number;
  base: number;
  high: number;
  rationale?: string;
  evidence?: number[]; // indici în lista de dovezi (1-based)
}

export interface StrategyModel {
  question: string;
  metric: string; // ce se calculează (ex. „clienți plătitori în martie 2027”)
  unit?: string;
  target?: number; // ținta utilizatorului
  direction: "atleast" | "atmost"; // ținta e atinsă dacă rezultatul ≥ (sau ≤) țintă
  formula: string; // ex. "leads_per_month * months * conversion"
  assumptions: Assumption[];
}

export interface ScenarioResult {
  pessimist: number;
  realist: number;
  optimist: number;
  monteCarlo: { runs: number; p10: number; p50: number; p90: number; mean: number; probTarget: number | null };
  sensitivity: Array<{ id: string; name: string; atLow: number; atHigh: number; swing: number }>;
  pessimistValues: Record<string, number>;
  optimistValues: Record<string, number>;
}

export interface RedTeam {
  weaknesses: string[];
  missingData: string[];
  alternatives: string[];
  killCriteria: string[];
}

export interface StrategyOutcome {
  model: StrategyModel;
  evidence: Evidence[];
  scenarios: ScenarioResult;
  redTeam: RedTeam;
  verdict: string;
  confidence: "ridicată" | "medie" | "scăzută";
  computedAt: string;
}

// ───────────────────────── Formula (evaluator sigur, fără eval) ─────────────────────────

type Tok = { t: "num"; v: number } | { t: "id"; v: string } | { t: "op"; v: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] || ""))) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      const v = Number(src.slice(i, j));
      if (!Number.isFinite(v)) throw new Error(`Număr invalid în formulă: ${src.slice(i, j)}`);
      out.push({ t: "num", v });
      i = j;
      continue;
    }
    if (/[a-zA-Z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[a-zA-Z0-9_]/.test(src[j])) j++;
      out.push({ t: "id", v: src.slice(i, j).toLowerCase() });
      i = j;
      continue;
    }
    if ("+-*/(),".includes(c)) {
      out.push({ t: "op", v: c });
      i++;
      continue;
    }
    throw new Error(`Caracter nepermis în formulă: „${c}”`);
  }
  return out;
}

type Node =
  | { k: "num"; v: number }
  | { k: "var"; v: string }
  | { k: "neg"; a: Node }
  | { k: "bin"; op: string; a: Node; b: Node }
  | { k: "fn"; name: string; args: Node[] };

const FUNCS = new Set(["min", "max", "round", "ceil", "floor"]);

/** Compilează formula într-un arbore (doar + - * / paranteze, min, max, round, ceil, floor). */
export function parseFormula(src: string): Node {
  const toks = tokenize(String(src || ""));
  let p = 0;
  const peek = () => toks[p];
  const take = () => toks[p++];
  const expectOp = (v: string) => {
    const t = take();
    if (!t || t.t !== "op" || t.v !== v) throw new Error(`Formula: lipsește „${v}”`);
  };
  function expr(): Node {
    let n = term();
    while (peek()?.t === "op" && (peek()!.v === "+" || peek()!.v === "-")) {
      const op = (take() as any).v;
      n = { k: "bin", op, a: n, b: term() };
    }
    return n;
  }
  function term(): Node {
    let n = factor();
    while (peek()?.t === "op" && (peek()!.v === "*" || peek()!.v === "/")) {
      const op = (take() as any).v;
      n = { k: "bin", op, a: n, b: factor() };
    }
    return n;
  }
  function factor(): Node {
    const t = take();
    if (!t) throw new Error("Formula se termină prea devreme");
    if (t.t === "num") return { k: "num", v: t.v };
    if (t.t === "op" && t.v === "-") return { k: "neg", a: factor() };
    if (t.t === "op" && t.v === "(") {
      const n = expr();
      expectOp(")");
      return n;
    }
    if (t.t === "id") {
      if (peek()?.t === "op" && peek()!.v === "(") {
        if (!FUNCS.has(t.v)) throw new Error(`Funcție nepermisă: ${t.v}`);
        take();
        const args: Node[] = [expr()];
        while (peek()?.t === "op" && peek()!.v === ",") {
          take();
          args.push(expr());
        }
        expectOp(")");
        return { k: "fn", name: t.v, args };
      }
      return { k: "var", v: t.v };
    }
    throw new Error(`Formula: „${(t as any).v}” neașteptat`);
  }
  const n = expr();
  if (p < toks.length) throw new Error("Formula are caractere în plus la final");
  return n;
}

export function formulaVars(n: Node, acc = new Set<string>()): Set<string> {
  if (n.k === "var") acc.add(n.v);
  else if (n.k === "neg") formulaVars(n.a, acc);
  else if (n.k === "bin") {
    formulaVars(n.a, acc);
    formulaVars(n.b, acc);
  } else if (n.k === "fn") n.args.forEach((a) => formulaVars(a, acc));
  return acc;
}

export function evalFormula(n: Node, vals: Record<string, number>): number {
  switch (n.k) {
    case "num":
      return n.v;
    case "var": {
      if (!(n.v in vals)) throw new Error(`Formula folosește „${n.v}”, care nu e o ipoteză`);
      return vals[n.v];
    }
    case "neg":
      return -evalFormula(n.a, vals);
    case "bin": {
      const a = evalFormula(n.a, vals);
      const b = evalFormula(n.b, vals);
      if (n.op === "+") return a + b;
      if (n.op === "-") return a - b;
      if (n.op === "*") return a * b;
      return b === 0 ? 0 : a / b;
    }
    case "fn": {
      const xs = n.args.map((a) => evalFormula(a, vals));
      if (n.name === "min") return Math.min(...xs);
      if (n.name === "max") return Math.max(...xs);
      if (n.name === "round") return Math.round(xs[0]);
      if (n.name === "ceil") return Math.ceil(xs[0]);
      return Math.floor(xs[0]);
    }
  }
}

// ───────────────────────── Validare model ─────────────────────────

/** Curăță și verifică modelul: ipoteze numerice, low ≤ base ≤ high, formula folosește doar ipotezele. */
export function validateModel(raw: any): { model?: StrategyModel; error?: string } {
  try {
    const assumptions: Assumption[] = (Array.isArray(raw?.assumptions) ? raw.assumptions : [])
      .slice(0, 12)
      .map((a: any) => {
        const id = String(a?.id || "").toLowerCase().replace(/[^a-z0-9_]/g, "_").replace(/^_+|_+$/g, "");
        const nums = [Number(a?.low), Number(a?.base), Number(a?.high)];
        if (!id || nums.some((x) => !Number.isFinite(x))) return null;
        const [low, base, high] = [...nums].sort((x, y) => x - y);
        return {
          id,
          name: String(a?.name || id).slice(0, 120),
          unit: a?.unit ? String(a.unit).slice(0, 30) : undefined,
          low,
          base,
          high,
          rationale: a?.rationale ? String(a.rationale).slice(0, 400) : undefined,
          evidence: Array.isArray(a?.evidence) ? a.evidence.map(Number).filter((x: number) => Number.isInteger(x) && x > 0).slice(0, 6) : [],
        } as Assumption;
      })
      .filter(Boolean) as Assumption[];
    if (!assumptions.length) return { error: "modelul nu are ipoteze numerice" };
    const tree = parseFormula(String(raw?.formula || ""));
    const ids = new Set(assumptions.map((a) => a.id));
    const unknown = [...formulaVars(tree)].filter((v) => !ids.has(v));
    if (unknown.length) return { error: `formula folosește variabile necunoscute: ${unknown.join(", ")}` };
    const target = raw?.target === null || raw?.target === undefined || raw?.target === "" ? undefined : Number(raw.target);
    return {
      model: {
        question: String(raw?.question || "").slice(0, 600),
        metric: String(raw?.metric || "rezultat").slice(0, 160),
        unit: raw?.unit ? String(raw.unit).slice(0, 30) : undefined,
        target: Number.isFinite(target as number) ? (target as number) : undefined,
        direction: raw?.direction === "atmost" ? "atmost" : "atleast",
        formula: String(raw.formula).slice(0, 400),
        assumptions,
      },
    };
  } catch (e: any) {
    return { error: e?.message || String(e) };
  }
}

// ───────────────────────── Calcule ─────────────────────────

/** Generator pseudo-aleator cu sămânță (rezultate reproductibile). */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Distribuție triunghiulară (min, cel mai probabil, max). */
export function triangular(u: number, a: number, c: number, b: number): number {
  if (b <= a) return c;
  const f = (c - a) / (b - a);
  return u < f ? a + Math.sqrt(u * (b - a) * (c - a)) : b - Math.sqrt((1 - u) * (b - a) * (b - c));
}

function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function computeScenarios(model: StrategyModel, runs = 5000, seed = 20261218): ScenarioResult {
  const tree = parseFormula(model.formula);
  const base: Record<string, number> = Object.fromEntries(model.assumptions.map((a) => [a.id, a.base]));
  const f = (vals: Record<string, number>) => evalFormula(tree, vals);
  const better = (x: number, y: number) => (model.direction === "atleast" ? x > y : x < y);

  // Sensibilitate: fiecare ipoteză la minim / maxim, restul la valoarea de bază.
  const sensitivity = model.assumptions
    .map((a) => {
      const atLow = f({ ...base, [a.id]: a.low });
      const atHigh = f({ ...base, [a.id]: a.high });
      return { id: a.id, name: a.name, atLow, atHigh, swing: Math.abs(atHigh - atLow) };
    })
    .sort((x, y) => y.swing - x.swing);

  // Pesimist / optimist: fiecare ipoteză la capătul nefavorabil / favorabil (după efectul ei asupra rezultatului).
  const pessimistValues: Record<string, number> = {};
  const optimistValues: Record<string, number> = {};
  for (const s of sensitivity) {
    const a = model.assumptions.find((x) => x.id === s.id)!;
    const highIsBetter = better(s.atHigh, s.atLow);
    optimistValues[a.id] = highIsBetter ? a.high : a.low;
    pessimistValues[a.id] = highIsBetter ? a.low : a.high;
  }

  // Monte Carlo: ipotezele variază independent (triunghiular low / base / high).
  const rnd = mulberry32(seed);
  const outs: number[] = [];
  let hits = 0;
  for (let i = 0; i < runs; i++) {
    const vals: Record<string, number> = {};
    for (const a of model.assumptions) vals[a.id] = triangular(rnd(), a.low, a.base, a.high);
    const y = f(vals);
    outs.push(y);
    if (model.target !== undefined && (model.direction === "atleast" ? y >= model.target : y <= model.target)) hits++;
  }
  outs.sort((x, y) => x - y);
  const mean = outs.reduce((s, x) => s + x, 0) / Math.max(1, outs.length);

  return {
    pessimist: f({ ...base, ...pessimistValues }),
    realist: f(base),
    optimist: f({ ...base, ...optimistValues }),
    monteCarlo: {
      runs,
      p10: quantile(outs, model.direction === "atleast" ? 0.1 : 0.9),
      p50: quantile(outs, 0.5),
      p90: quantile(outs, model.direction === "atleast" ? 0.9 : 0.1),
      mean,
      probTarget: model.target === undefined ? null : hits / runs,
    },
    sensitivity,
    pessimistValues,
    optimistValues,
  };
}

// ───────────────────────── Raport (tabelele le scrie codul) ─────────────────────────

const fmt = (n: number) => {
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  const d = abs >= 100 ? 0 : abs >= 10 ? 1 : abs >= 1 ? 2 : 3;
  return n.toLocaleString("ro-RO", { maximumFractionDigits: d, minimumFractionDigits: 0 });
};
const pct = (x: number) => `${Math.round(x * 100)}%`;

export function renderReport(o: StrategyOutcome, sources: WorkSource[], narrative: string): string {
  const m = o.model;
  const s = o.scenarios;
  const u = m.unit ? ` ${m.unit}` : "";
  const lines: string[] = [];
  lines.push(`# Analiză strategică`, ``, `**Întrebarea:** ${m.question || "—"}`, ``);
  lines.push(`## Verdict`, ``, o.verdict, ``, `**Încredere:** ${o.confidence}.`, ``);
  if (m.target !== undefined && s.monteCarlo.probTarget !== null) {
    lines.push(
      `**Șansa estimată să atingi ținta** (${m.direction === "atleast" ? "cel puțin" : "cel mult"} ${fmt(m.target)}${u}): **${pct(s.monteCarlo.probTarget)}** ` +
        `(simulare cu ${s.monteCarlo.runs.toLocaleString("ro-RO")} de variante ale ipotezelor).`,
      ``
    );
  }
  lines.push(`## Scenarii: ${m.metric}`, ``, `| Scenariu | Rezultat |`, `|---|---|`);
  lines.push(`| Pesimist | ${fmt(s.pessimist)}${u} |`, `| Realist | ${fmt(s.realist)}${u} |`, `| Optimist | ${fmt(s.optimist)}${u} |`);
  lines.push(
    `| Simulare: 8 din 10 cazuri între | ${fmt(Math.min(s.monteCarlo.p10, s.monteCarlo.p90))} și ${fmt(Math.max(s.monteCarlo.p10, s.monteCarlo.p90))}${u} (median ${fmt(s.monteCarlo.p50)}) |`,
    ``
  );
  lines.push(`Calculul: \`${m.metric} = ${m.formula}\``, ``);
  lines.push(`## Ipoteze`, ``, `| Ipoteză | Pesimist | Realist | Optimist | Pe ce se bazează |`, `|---|---|---|---|---|`);
  for (const a of m.assumptions) {
    const au = a.unit ? ` ${a.unit}` : "";
    const ev = a.evidence?.length ? ` (dovezi ${a.evidence.map((n) => `#${n}`).join(", ")})` : " (fără dovadă: ipoteză)";
    lines.push(`| ${a.name} | ${fmt(s.pessimistValues[a.id])}${au} | ${fmt(a.base)}${au} | ${fmt(s.optimistValues[a.id])}${au} | ${(a.rationale || "").replace(/\|/g, "/")}${ev} |`);
  }
  lines.push(``, `## Ce contează cel mai mult (sensibilitate)`, ``, `| Ipoteză | La minim | La maxim | Diferență |`, `|---|---|---|---|`);
  for (const x of s.sensitivity) lines.push(`| ${x.name} | ${fmt(x.atLow)}${u} | ${fmt(x.atHigh)}${u} | ${fmt(x.swing)}${u} |`);
  if (s.sensitivity[0]) lines.push(``, `Cea mai importantă ipoteză: **${s.sensitivity[0].name}** — pe ea merită verificat primul.`);
  lines.push(``, `## Dovezi`, ``);
  if (!o.evidence.length) lines.push(`Nicio dovadă găsită: analiza se sprijină doar pe ipoteze.`);
  o.evidence.forEach((e, i) => {
    const src = e.source && sources[e.source - 1] ? ` [${e.source}]` : "";
    lines.push(`${i + 1}. ${e.claim}${src} — *${e.type}, încredere ${e.confidence}${e.date ? `, ${e.date}` : ""}*`);
  });
  const rt = o.redTeam;
  lines.push(``, `## Red team: ce ar putea fi greșit`, ``);
  rt.weaknesses.forEach((w) => lines.push(`- ${w}`));
  if (rt.alternatives.length) {
    lines.push(``, `**Alte explicații posibile:**`);
    rt.alternatives.forEach((w) => lines.push(`- ${w}`));
  }
  if (rt.missingData.length) {
    lines.push(``, `**Date care ar schimba concluzia:**`);
    rt.missingData.forEach((w) => lines.push(`- ${w}`));
  }
  if (rt.killCriteria.length) {
    lines.push(``, `**Semnale de oprire / reevaluare:**`);
    rt.killCriteria.forEach((w) => lines.push(`- ${w}`));
  }
  if (narrative.trim()) lines.push(``, `## Recomandare`, ``, narrative.trim());
  lines.push(``, `---`, `*Cifrele din tabele sunt calculate de AP Agent din ipotezele de mai sus, nu estimate de modelul AI. Schimbă o ipoteză și cere „refă analiza”.*`);
  return lines.join("\n");
}

// ───────────────────────── Fluxul complet ─────────────────────────

function parseJson<T>(text: string): T | null {
  const t = String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(t) as T;
  } catch {
    const m = t.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
      return JSON.parse(m[0]) as T;
    } catch {
      return null;
    }
  }
}

const strList = (x: any, n = 8) => (Array.isArray(x) ? x.map(String).map((s) => s.trim()).filter(Boolean).slice(0, n) : []);

export async function runStrategy(job: WorkJob & { strategy?: StrategyOutcome }, deps: DeepWorkDeps): Promise<WorkJob> {
  const now = () => new Date().toISOString();
  const touch = (phase?: string) => {
    if (phase) job.phase = phase;
    job.updatedAt = now();
    deps.onUpdate(job);
  };
  const addSources = (list?: WorkSource[]) => {
    for (const s of list || []) {
      if (!s?.url || job.sources.some((x) => x.url === s.url)) continue;
      job.sources.push({ title: (s.title || s.url).slice(0, 160), url: s.url });
      if (job.sources.length >= 25) break;
    }
  };
  const sys = deps.baseSystem;
  try {
    // 1. Plan
    touch("Planific analiza");
    const plan =
      parseJson<{ queries?: string[]; metric?: string }>(
        (
          await deps.llm(
            `Întrebarea strategică a utilizatorului:\n${job.goal}\n\nPlanifică cercetarea: 3–5 căutări pe internet care aduc FAPTE și CIFRE (piață, prețuri, concurenți, rate de conversie tipice, cicluri de vânzare, reglementări). ` +
              `Răspunde DOAR JSON: {"queries":["..."],"metric":"ce trebuie estimat, concret"}`,
            { system: sys, json: true, timeoutMs: 60000 }
          )
        ).text
      ) || {};
    const queries = strList(plan.queries, 5);
    job.steps = (queries.length ? queries : [job.goal.slice(0, 200)]).map((q, i) => ({ id: `q${i + 1}`, title: `Caut: ${q.slice(0, 90)}`, kind: "search" as const, input: q, status: "pending" as const }));
    touch("Cercetez");

    // 2. Cercetare
    const phase = () => {
      const n = job.steps.filter((x) => x.status === "running").length;
      return n > 1 ? `Cercetează ${n} ajutoare deodată` : "Cercetez";
    };
    const notes = (
      await inParallel(job.steps, MAX_HELPERS, async (step) => {
        step.status = "running";
        touch(phase());
        try {
          const r = await deps.llm(
            `Caută pe internet și notează fapte și cifre utile, fiecare cu sursa (titlu + adresă) și data.\nÎntrebarea: ${job.goal.slice(0, 1200)}\nCăutare: ${step.input}\nSpune clar ce n-ai găsit.`,
            { system: sys, search: true, timeoutMs: 90000 }
          );
          addSources(r.sources);
          step.status = "done";
          step.note = `${r.sources?.length || 0} surse`;
          return `[Căutare: ${step.input}]\n${r.text.slice(0, 5000)}`;
        } catch (e: any) {
          step.status = "failed";
          step.note = String(e?.message || e).slice(0, 160);
          return "";
        } finally {
          touch(phase());
        }
      })
    ).filter(Boolean);
    const sourcesList = job.sources.map((s, i) => `[${i + 1}] ${s.title} — ${s.url}`).join("\n") || "(niciuna)";

    // 3. Dovezi
    touch("Extrag dovezile");
    const evRaw =
      parseJson<{ evidence?: any[] }>(
        (
          await deps.llm(
            `Din notele de mai jos extrage dovezile relevante pentru întrebare. Fiecare: afirmația (scurtă, cu cifra), sursa (numărul [n] din lista de surse, sau null), data dacă există, ` +
              `tipul ("fapt" = confirmat de sursă, "estimare" = cifră aproximativă dintr-o sursă, "ipoteză" = fără sursă) și încrederea ("ridicată"/"medie"/"scăzută"). Nu inventa surse.\n\n` +
              `Întrebarea: ${job.goal.slice(0, 1200)}\n\nNote:\n${fitNotes(notes, 20_000)}\n\nSurse:\n${sourcesList}\n\n` +
              `Răspunde DOAR JSON: {"evidence":[{"claim":"...","source":1,"date":"...","type":"fapt","confidence":"medie"}]}`,
            { json: true, timeoutMs: 60000 }
          )
        ).text
      ) || {};
    const types = ["fapt", "estimare", "ipoteză"];
    const confs = ["ridicată", "medie", "scăzută"];
    const evidence: Evidence[] = (Array.isArray(evRaw.evidence) ? evRaw.evidence : [])
      .filter((e: any) => e && typeof e.claim === "string" && e.claim.trim())
      .slice(0, 20)
      .map((e: any) => {
        const src = Number(e.source);
        const validSrc = Number.isInteger(src) && src >= 1 && src <= job.sources.length ? src : undefined;
        return {
          claim: String(e.claim).slice(0, 300),
          source: validSrc,
          date: e.date ? String(e.date).slice(0, 40) : undefined,
          // fără sursă validă nu poate fi „fapt”
          type: (validSrc ? (types.includes(e.type) ? e.type : "estimare") : "ipoteză") as Evidence["type"],
          confidence: (confs.includes(e.confidence) ? e.confidence : "medie") as Evidence["confidence"],
        };
      });

    // 4. Model (ipoteze + formulă), cu o reîncercare dacă e invalid
    touch("Construiesc modelul");
    const evList = evidence.map((e, i) => `#${i + 1} ${e.claim} (${e.type}, ${e.confidence})`).join("\n") || "(nicio dovadă)";
    const modelPrompt =
      `Construiește un model cantitativ simplu pentru întrebare.\nÎntrebarea: ${job.goal.slice(0, 1500)}\nCe se estimează: ${plan.metric || "rezultatul cerut"}\n\nDovezi:\n${evList}\n\n` +
      `Reguli: 3–8 ipoteze numerice, fiecare cu id (litere mici și _), nume, unitate, low/base/high realiste (low = pesimist, high = optimist), justificare și dovezile pe care se sprijină (numerele #). ` +
      `Formula combină ipotezele (doar + - * / paranteze, min, max, round, ceil, floor; fără alte variabile). Dacă utilizatorul are o țintă, pune-o în target și direcția ("atleast" = cel puțin, "atmost" = cel mult).\n` +
      `Răspunde DOAR JSON: {"question":"...","metric":"...","unit":"...","target":100,"direction":"atleast","formula":"a * b","assumptions":[{"id":"a","name":"...","unit":"...","low":1,"base":2,"high":3,"rationale":"...","evidence":[1]}]}`;
    let v = validateModel(parseJson((await deps.llm(modelPrompt, { system: sys, json: true, timeoutMs: 90000 })).text));
    if (!v.model) {
      v = validateModel(
        parseJson((await deps.llm(`${modelPrompt}\n\nVarianta anterioară era invalidă: ${v.error}. Corectează.`, { system: sys, json: true, timeoutMs: 90000 })).text)
      );
    }
    if (!v.model) throw new Error(`Nu am putut construi un model valid (${v.error}).`);
    const model = v.model;
    if (!model.question) model.question = job.goal.slice(0, 600);

    // 5. Calcule (în cod)
    touch("Calculez scenariile");
    const scenarios = computeScenarios(model);

    // 6. Red team
    touch("Red team: contest concluzia");
    const summary =
      `Model: ${model.metric} = ${model.formula}\nIpoteze: ${model.assumptions.map((a) => `${a.name} ${a.low}/${a.base}/${a.high}${a.unit ? " " + a.unit : ""}`).join("; ")}\n` +
      `Pesimist ${fmt(scenarios.pessimist)}, realist ${fmt(scenarios.realist)}, optimist ${fmt(scenarios.optimist)}` +
      (scenarios.monteCarlo.probTarget !== null ? `; șansa țintei ${pct(scenarios.monteCarlo.probTarget)}` : "") +
      `\nCea mai sensibilă ipoteză: ${scenarios.sensitivity[0]?.name || "—"}`;
    const rt =
      parseJson<any>(
        (
          await deps.llm(
            `Ești echipa „red team”: atacă această analiză cinstit și concret. Caută ipoteze prea optimiste, lucruri care lipsesc din model, alte explicații, riscuri, ` +
              `și semnale clare după care strategia trebuie oprită sau schimbată.\n\nÎntrebarea: ${job.goal.slice(0, 1200)}\n${summary}\n\nDovezi:\n${evList}\n\n` +
              `Răspunde DOAR JSON: {"weaknesses":["..."],"missingData":["..."],"alternatives":["..."],"killCriteria":["..."]}`,
            { json: true, timeoutMs: 60000 }
          )
        ).text
      ) || {};
    const redTeam: RedTeam = {
      weaknesses: strList(rt.weaknesses),
      missingData: strList(rt.missingData),
      alternatives: strList(rt.alternatives, 5),
      killCriteria: strList(rt.killCriteria, 5),
    };

    // 7. Verdict + recomandare
    touch("Formulez recomandarea");
    const fin =
      parseJson<{ verdict?: string; confidence?: string; recommendation?: string }>(
        (
          await deps.llm(
            `Pe baza analizei, formulează: verdictul (2–3 propoziții, direct: e realist sau nu și de ce), încrederea ("ridicată"/"medie"/"scăzută", ținând cont de cât din model e dovedit vs presupus) ` +
              `și recomandarea (pași concreți, în ordine, cu ce verifici întâi; ce faci dacă apar semnalele de oprire). Folosește DOAR cifrele de mai jos, nu inventa altele.\n\n` +
              `Întrebarea: ${job.goal.slice(0, 1200)}\n${summary}\n\nRed team: ${redTeam.weaknesses.join("; ")}\nDate lipsă: ${redTeam.missingData.join("; ")}\n\n` +
              `Răspunde DOAR JSON: {"verdict":"...","confidence":"medie","recommendation":"markdown cu pași numerotați"}`,
            { system: sys, json: true, timeoutMs: 90000 }
          )
        ).text
      ) || {};
    const outcome: StrategyOutcome = {
      model,
      evidence,
      scenarios,
      redTeam,
      verdict: String(fin.verdict || "Vezi scenariile și ipotezele de mai jos.").slice(0, 1200),
      confidence: (confs.includes(String(fin.confidence)) ? fin.confidence : "medie") as StrategyOutcome["confidence"],
      computedAt: now(),
    };
    job.strategy = outcome;
    job.result = renderReport(outcome, job.sources, String(fin.recommendation || ""));
    const proven = evidence.filter((e) => e.type !== "ipoteză").length;
    job.verification = `Cifrele sunt calculate în cod din ${model.assumptions.length} ipoteze; ${proven} din ${evidence.length} dovezi au sursă.`;
    job.state = "done";
    touch("Gata");
  } catch (e: any) {
    job.state = "failed";
    job.error = String(e?.message || e).slice(0, 300);
    touch("Eșuat");
  }
  return job;
}
