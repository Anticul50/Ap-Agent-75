/**
 * „Creierul lent” al AP Agent: o sarcină mare se lucrează în pași, cu verificare, în fundal.
 *   planific → (caut / citesc / gândesc) → scriu → verific → corectez o dată → gata
 * Motorul e independent de furnizor: primește funcțiile de model și de citit pagini (injectate de server).
 */

export type StepKind = "search" | "read" | "think";
export type StepStatus = "pending" | "running" | "done" | "failed";

export interface WorkStep {
  id: string;
  title: string;
  kind: StepKind;
  input: string;
  status: StepStatus;
  note?: string;
}

export interface WorkSource {
  title: string;
  url: string;
}

export interface WorkJob {
  id: string;
  title: string;
  goal: string;
  createdAt: string;
  updatedAt: string;
  state: "running" | "done" | "failed";
  phase: string;
  steps: WorkStep[];
  result?: string;
  sources: WorkSource[];
  verification?: string;
  error?: string;
  /** „work” = lucru în fundal obișnuit; „strategy” = analiză strategică (vezi strategy.ts). */
  kind?: "work" | "strategy";
  /** Rezultatul structurat al analizei strategice (model, scenarii, dovezi, red team). */
  strategy?: any;
}

export interface LlmOptions {
  system?: string;
  json?: boolean;
  search?: boolean;
  timeoutMs?: number;
}

export interface DeepWorkDeps {
  llm: (prompt: string, opts?: LlmOptions) => Promise<{ text: string; sources?: WorkSource[] }>;
  readUrl: (url: string) => Promise<{ title: string; text: string }>;
  /** Instrucțiunile de bază (Constituție, preferințe, competențe potrivite obiectivului). */
  baseSystem: string;
  onUpdate: (job: WorkJob) => void;
}

const MAX_STEPS = 6;
const NOTE_CHARS = 5000;

const now = () => new Date().toISOString();

function parseJson<T>(text: string): T | null {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(t) as T;
  } catch {
    const m = t.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        return JSON.parse(m[0]) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function newJob(goal: string, title?: string): WorkJob {
  const t = (title || goal).replace(/\s+/g, " ").trim().slice(0, 90);
  return {
    id: `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title: t || "Sarcină",
    goal: goal.slice(0, 6000),
    createdAt: now(),
    updatedAt: now(),
    state: "running",
    phase: "Planific",
    steps: [],
    sources: [],
  };
}

function addSources(job: WorkJob, list?: WorkSource[]) {
  for (const s of list || []) {
    if (!s?.url || job.sources.some((x) => x.url === s.url)) continue;
    job.sources.push({ title: (s.title || s.url).slice(0, 160), url: s.url });
    if (job.sources.length >= 25) break;
  }
}

export async function runJob(job: WorkJob, deps: DeepWorkDeps): Promise<WorkJob> {
  const touch = (phase?: string) => {
    if (phase) job.phase = phase;
    job.updatedAt = now();
    deps.onUpdate(job);
  };
  const urlsInGoal = Array.from(new Set(job.goal.match(/https?:\/\/[^\s)>\]"']+/g) || [])).slice(0, 4);

  try {
    // 1. Plan
    touch("Planific");
    const planRaw = await deps.llm(
      `Obiectivul utilizatorului:\n${job.goal}\n\n` +
        (urlsInGoal.length ? `Linkuri date de utilizator (citește-le dacă sunt relevante): ${urlsInGoal.join(" ")}\n\n` : "") +
        `Fă un plan scurt de lucru, de 2–${MAX_STEPS} pași, ca să obții un rezultat bun și verificabil. ` +
        `Tipuri de pas: "search" (căutare pe internet; input = interogarea), "read" (citește o pagină; input = adresa https exactă, doar dacă o știi sigur), ` +
        `"think" (analiză pe notele adunate; input = ce analizezi). Nu pune pași de livrare: livrarea vine după. ` +
        `Răspunde DOAR JSON: {"steps":[{"title":"...","kind":"search|read|think","input":"..."}],"deliverable":"ce livrezi, concret, în una-două propoziții"}`,
      { system: deps.baseSystem, json: true, timeoutMs: 60000 }
    );
    const plan = parseJson<{ steps?: Array<{ title?: string; kind?: string; input?: string }>; deliverable?: string }>(planRaw.text) || {};
    const kinds: StepKind[] = ["search", "read", "think"];
    job.steps = (plan.steps || [])
      .filter((s) => s && typeof s.input === "string" && s.input.trim())
      .slice(0, MAX_STEPS)
      .map((s, i) => ({
        id: `s${i + 1}`,
        title: String(s.title || s.input).slice(0, 120),
        kind: kinds.includes(s.kind as StepKind) ? (s.kind as StepKind) : "think",
        input: String(s.input).slice(0, 500),
        status: "pending" as StepStatus,
      }));
    // Linkurile date de utilizator se citesc mereu.
    for (const u of urlsInGoal) {
      if (!job.steps.some((s) => s.kind === "read" && s.input === u)) {
        job.steps.unshift({ id: `u${job.steps.length + 1}`, title: `Citesc ${u.slice(0, 70)}`, kind: "read", input: u, status: "pending" });
      }
    }
    job.steps = job.steps.slice(0, MAX_STEPS + urlsInGoal.length);
    if (job.steps.length === 0) {
      job.steps = [{ id: "s1", title: "Caut informații", kind: "search", input: job.goal.slice(0, 200), status: "pending" }];
    }
    const deliverable = String(plan.deliverable || "Răspunsul complet la obiectiv.").slice(0, 400);
    touch("Lucrez");

    // 2. Pașii
    const notes: string[] = [];
    for (const step of job.steps) {
      step.status = "running";
      touch(`Lucrez: ${step.title}`);
      try {
        if (step.kind === "read") {
          const page = await deps.readUrl(step.input);
          notes.push(`[Citit: ${page.title || step.input} — ${step.input}]\n${page.text.slice(0, NOTE_CHARS)}`);
          addSources(job, [{ title: page.title || step.input, url: step.input }]);
          step.note = `Citit (${Math.min(page.text.length, NOTE_CHARS)} caractere)`;
        } else if (step.kind === "search") {
          const r = await deps.llm(
            `Caută pe internet și notează faptele utile pentru obiectiv, fiecare cu sursa (titlu + adresă) și data, dacă există.\n` +
              `Obiectiv: ${job.goal.slice(0, 1500)}\nCăutare: ${step.input}\nNotează doar ce ai găsit; spune clar ce n-ai găsit.`,
            { system: deps.baseSystem, search: true, timeoutMs: 90000 }
          );
          notes.push(`[Căutare: ${step.input}]\n${r.text.slice(0, NOTE_CHARS)}`);
          addSources(job, r.sources);
          step.note = `${r.sources?.length || 0} surse`;
        } else {
          const r = await deps.llm(
            `Obiectiv: ${job.goal.slice(0, 1500)}\nPas de analiză: ${step.input}\n\nNote adunate până acum:\n${notes.join("\n\n").slice(-12000) || "(nimic încă)"}\n\n` +
              `Fă analiza cerută, concret, separând faptele din note de deducțiile tale.`,
            { system: deps.baseSystem, timeoutMs: 90000 }
          );
          notes.push(`[Analiză: ${step.input}]\n${r.text.slice(0, NOTE_CHARS)}`);
          step.note = "Gata";
        }
        step.status = "done";
      } catch (e: any) {
        step.status = "failed";
        step.note = String(e?.message || e).slice(0, 160);
        notes.push(`[Pas eșuat: ${step.title}: ${step.note}]`);
      }
      touch();
    }

    // 3. Scriu
    touch("Scriu rezultatul");
    const sourcesList = job.sources.map((s, i) => `[${i + 1}] ${s.title} — ${s.url}`).join("\n");
    const writePrompt =
      `Obiectivul utilizatorului:\n${job.goal}\n\nCe trebuie livrat: ${deliverable}\n\nNote de lucru:\n${notes.join("\n\n").slice(-30000)}\n\n` +
      `Surse disponibile:\n${sourcesList || "(niciuna)"}\n\n` +
      `Scrie rezultatul final în română, complet și concret. Pune trimiteri [n] la surse pentru fapte. ` +
      `Separă clar: ce e confirmat din surse, ce e deducția ta, ce n-ai putut verifica. Fără introduceri și fără umplutură.`;
    let draft = (await deps.llm(writePrompt, { system: deps.baseSystem, timeoutMs: 120000 })).text;

    // 4. Verific (alt apel, cu ochi critic), apoi corectez o dată
    touch("Verific");
    const check = await deps.llm(
      `Verifică acest rezultat față de obiectiv și de note. Caută: afirmații fără sursă sau contrazise de note, părți din obiectiv nerezolvate, ` +
        `trimiteri [n] la surse inexistente, generalități fără conținut.\n\nObiectiv:\n${job.goal.slice(0, 3000)}\n\nNote:\n${notes.join("\n\n").slice(-15000)}\n\n` +
        `Surse:\n${sourcesList || "(niciuna)"}\n\nRezultat:\n${draft.slice(0, 20000)}\n\n` +
        `Răspunde DOAR JSON: {"ok": true|false, "issues": ["problemă concretă", ...]}`,
      { json: true, timeoutMs: 60000 }
    );
    const verdict = parseJson<{ ok?: boolean; issues?: string[] }>(check.text) || { ok: true, issues: [] };
    const issues = (verdict.issues || []).map(String).filter(Boolean).slice(0, 8);
    if (verdict.ok === false && issues.length) {
      touch("Corectez");
      draft = (
        await deps.llm(
          `${writePrompt}\n\nVarianta anterioară:\n${draft.slice(0, 20000)}\n\nProbleme găsite la verificare (rezolvă-le pe toate; ce nu se poate verifica, spune explicit):\n- ${issues.join("\n- ")}\n\nScrie varianta corectată, completă.`,
          { system: deps.baseSystem, timeoutMs: 120000 }
        )
      ).text;
      job.verification = `Verificat: am corectat ${issues.length === 1 ? "o problemă" : `${issues.length} probleme`} (${issues.slice(0, 3).join("; ")}${issues.length > 3 ? "…" : ""}).`;
    } else {
      job.verification = "Verificat: nicio problemă găsită la verificare.";
    }
    job.result = draft.trim();
    job.state = "done";
    touch("Gata");
  } catch (e: any) {
    job.state = "failed";
    job.error = String(e?.message || e).slice(0, 300);
    touch("Oprit");
  }
  return job;
}
