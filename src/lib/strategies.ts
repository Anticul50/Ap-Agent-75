/**
 * Analizele strategice urmărite: întrebarea, ultima rulare și rezumatul (șansa țintei, scenarii).
 * „Analistul strategic” din echipă le reevaluează săptămânal și spune ce s-a schimbat.
 * Se sincronizează între dispozitive (state-sync: „strategies”).
 */
import type { WorkJob } from "../sdk/deep-work";

const KEY = "ap_strategies_v1";

export type TrackedStrategy = {
  id: string;
  title: string;
  question: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  lastJobId?: string;
  lastRunAt?: string;
  lastSummary?: string; // ex. „șansa țintei 34%; realist 62 clienți (pesimist 31, optimist 118)”
  history?: Array<{ at: string; summary: string }>;
};

export function loadStrategies(): TrackedStrategy[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function save(list: TrackedStrategy[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(-30)));
  } catch {}
  try {
    window.dispatchEvent(new CustomEvent("ap-strategies-updated"));
  } catch {}
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Notează o analiză nouă (sau o reia pe cea cu aceeași întrebare). */
export function trackStrategy(question: string, title: string, jobId?: string): TrackedStrategy {
  const list = loadStrategies();
  const now = new Date().toISOString();
  let s = list.find((x) => norm(x.question) === norm(question));
  if (!s) {
    s = { id: `st_${Date.now().toString(36)}`, title: title.slice(0, 90) || question.slice(0, 90), question: question.slice(0, 2000), active: true, createdAt: now, updatedAt: now, history: [] };
    list.push(s);
  }
  if (jobId) s.lastJobId = jobId;
  s.lastRunAt = now;
  s.updatedAt = now;
  save(list);
  return s;
}

export function setStrategyActive(id: string, active: boolean) {
  const list = loadStrategies();
  const s = list.find((x) => x.id === id);
  if (s) {
    s.active = active;
    s.updatedAt = new Date().toISOString();
    save(list);
  }
}

/** Rezumatul scurt al unei analize terminate. */
export function summarizeStrategy(job: WorkJob): string {
  const o = job.strategy;
  if (!o?.scenarios) return "";
  const u = o.model?.unit ? ` ${o.model.unit}` : "";
  const r = (n: number) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : "—");
  const p = o.scenarios.monteCarlo?.probTarget;
  return `${p !== null && p !== undefined ? `șansa țintei ${Math.round(p * 100)}%; ` : ""}realist ${r(o.scenarios.realist)}${u} (pesimist ${r(o.scenarios.pessimist)}, optimist ${r(o.scenarios.optimist)}); încredere ${o.confidence}`;
}

/** Când o analiză se termină: îi salvăm rezumatul și istoricul. */
export function recordStrategyResult(job: WorkJob) {
  if (job.kind !== "strategy" || job.state !== "done") return;
  const list = loadStrategies();
  const s = list.find((x) => x.lastJobId === job.id) || list.find((x) => norm(x.question) === norm(job.goal.split("\n\nAnaliza anterioară")[0]));
  if (!s) return;
  const summary = summarizeStrategy(job);
  if (!summary) return;
  s.lastSummary = summary;
  s.history = [...(s.history || []), { at: new Date().toISOString(), summary }].slice(-12);
  s.updatedAt = new Date().toISOString();
  save(list);
}

/** Întrebarea pentru o reevaluare: include rezultatul anterior, ca agentul să spună ce s-a schimbat. */
export function reevaluationGoal(s: TrackedStrategy): string {
  return s.lastSummary
    ? `${s.question}\n\nAnaliza anterioară (${(s.lastRunAt || "").slice(0, 10)}): ${s.lastSummary}. Reevaluează cu informațiile noi și spune clar ce s-a schimbat față de data trecută și de ce.`
    : s.question;
}

export function strategiesSnapshot(): string {
  const list = loadStrategies().filter((s) => s.active);
  if (!list.length) return "";
  return `ANALIZE STRATEGICE URMĂRITE (reevaluate săptămânal): ${list
    .slice(0, 8)
    .map((s) => `„${s.title}”${s.lastSummary ? ` — ultima: ${s.lastSummary}` : " — în lucru"}`)
    .join("; ")}.`;
}
