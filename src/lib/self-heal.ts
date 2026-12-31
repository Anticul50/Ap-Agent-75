/**
 * Aura învață din ce nu i-a ieșit: strânge greșelile, caută cauza și îți propune o reparație. Nimic nu se schimbă fără „Pune”.
 * O reparație e fie o metodă nouă (intră în Competențe), fie un text pentru cine schimbă codul. Regulile de confirmare nu se pot atinge de aici.
 */
import type { AgentAction } from "./agent-types";
import { apiFetch } from "./access-key";
import { foldText, localList, newId } from "./local-list";
import { ownSkills, skillText, type OwnSkill } from "./own-skills";

export interface Fault {
  id: string;
  at: string;
  /** Ce ai cerut. */
  request: string;
  /** Ce n-a mers sau ce ai corectat. */
  what: string;
  kind: "failed" | "corrected";
  times: number;
  /** Trecută prin analiză. */
  seen?: boolean;
}
type Skill = Pick<OwnSkill, "name" | "when" | "steps" | "avoid">;
export interface Fix {
  id: string;
  request: string;
  what: string;
  cause: string;
  kind: "method" | "code";
  skill?: Skill;
  prompt?: string;
  state: "new" | "on" | "no" | "off";
  skillId?: string;
  updatedAt: string;
}
export const faults = localList<Fault>("ap_faults_v1", 200, (f) => typeof f?.id === "string" && typeof f.what === "string" && typeof f.request === "string");
export const fixes = localList<Fix>("ap_fixes_v1", 40, (f) => typeof f?.id === "string" && typeof f.cause === "string");

/** Parole, coduri, chei, carduri și numere lungi nu intră în jurnal. */
export const withoutSecrets = (s: string) =>
  s
    .replace(/\b(?:sk|pk|ghp|gho|github_pat|AIza|xox[abp]|ya29)[-_.A-Za-z0-9]{8,}/g, "[ascuns]")
    .replace(/\bBearer\s+\S+/gi, "[ascuns]")
    .replace(/((?:parol[aăe]\w*|password|pin(?:ul)?|cod(?:ul)?|cheia?|key|token|secret)\s*(?:este|e|:|=|sunt)?\s*)[„"']?(?=\S*\d|\S{8,})\S+/gi, "$1[ascuns]")
    .replace(/\b\d[\d .-]{6,}\d\b/g, "[număr]")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[e-mail]")
    .replace(/https?:\/\/\S+/g, "[link]")
    .replace(/\s+/g, " ")
    .trim();

/** Refuzuri normale, nu greșeli: ai spus tu nu, lipsește un pas al tău sau nu există ce ai cerut. */
const NOT_FAULT = /m-ai oprit|ai spus nu|anulat|nu am internet|failed to fetch|instaleaza versiunea|da-mi (?:intai )?voie|porneste intai|leaga intai|spune-mi|alege intai|pune intai|limita (?:de|zilnica)|plafon|deja|nu am (?:notat|nici|un lucru)|nu ascultam|nu gasesc poze|in aplicatia android/;
export const isFault = (what: string) => !NOT_FAULT.test(foldText(what));
const CORRECTION = /^(?:nu asta (?:am cerut|voiam|vreau)|n-ai inteles|nu ai inteles|ai inteles gresit|ai gresit|gresit|nu e (?:bine|corect|asta)|refa\b|mai incearca o data|iar ai gresit)|\b(?:nu asta am cerut|n-ai inteles|nu ai inteles|ai inteles gresit|ai gresit)\b/;
export const isCorrection = (text: string) => text.length < 300 && CORRECTION.test(foldText(text).trim());

const same = (a: string, b: string) => foldText(a).replace(/„[^”]*”|\d+/g, "") === foldText(b).replace(/„[^”]*”|\d+/g, "");
export function noteFault(request: string, what: string, kind: Fault["kind"], now = new Date()): boolean {
  const w = withoutSecrets(what.replace(/^✗\s*/, "")).slice(0, 300);
  // Mesajele interne cu date din afară nu sunt cereri ale tale.
  const r = request.startsWith("[") ? "" : withoutSecrets(request).slice(0, 400);
  if (!w || !r || (kind === "failed" && !isFault(w))) return false;
  const list = faults.get();
  const old = list.find((f) => f.kind === kind && same(f.what, w) && (kind === "failed" || f.request === r));
  const next: Fault = old ? { ...old, request: r, at: now.toISOString(), times: old.times + 1 } : { id: newId(), at: now.toISOString(), request: r, what: w, kind, times: 1 };
  try {
    faults.set([next, ...list.filter((f) => f.id !== next.id)].slice(0, 200));
    return true;
  } catch {
    return false;
  }
}

/** Ce merită văzut întâi: corecturile tale, apoi ce s-a repetat. */
export const toAnalyze = (list = faults.get()) => list.filter((f) => !f.seen).sort((a, b) => Number(b.kind === "corrected") - Number(a.kind === "corrected") || b.times - a.times || b.at.localeCompare(a.at)).slice(0, 3);

export interface Finding {
  i: number;
  cause: string;
  kind: "method" | "code" | "none";
  skill?: Skill;
  prompt?: string;
}
/** Un singur apel AI pentru cel mult trei greșeli. Întoarce câte reparații propune. */
export async function analyzeFaults(ask: (list: Array<Pick<Fault, "request" | "what" | "kind" | "times">>) => Promise<Finding[]> = askServer): Promise<number> {
  const picked = toAnalyze();
  if (!picked.length) return 0;
  const found = await ask(picked.map(({ request, what, kind, times }) => ({ request, what, kind, times })));
  const at = new Date().toISOString();
  const made = found.flatMap((x): Fix[] => {
    const f = picked[x.i];
    if (!f || x.kind === "none" || !x.cause || (x.kind === "method" ? !x.skill : !x.prompt)) return [];
    return [{ id: newId(), request: f.request, what: f.what, cause: x.cause, kind: x.kind, skill: x.kind === "method" ? x.skill : undefined, prompt: x.kind === "code" ? x.prompt : undefined, state: "new", updatedAt: at }];
  });
  if (made.length) fixes.set([...made, ...fixes.get()].slice(0, 40));
  const ids = new Set(picked.map((f) => f.id));
  faults.set(faults.get().map((f) => (ids.has(f.id) ? { ...f, seen: true } : f)));
  return made.length;
}
async function askServer(list: unknown[]): Promise<Finding[]> {
  const r = await apiFetch("/api/self-heal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ faults: list }) });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.error || "Nu am putut căuta cauza acum.");
  return Array.isArray(d?.found) ? d.found : [];
}

const DAY_KEY = "ap_faults_day_v1";
/** O dată pe zi, la prima deschidere, doar dacă e ceva nou. */
export async function dailyAnalysis(today: string, analyze = analyzeFaults): Promise<number> {
  try {
    if (localStorage.getItem(DAY_KEY) === today || !toAnalyze().length) return 0;
    localStorage.setItem(DAY_KEY, today);
  } catch {
    return 0;
  }
  return analyze().catch(() => 0);
}

const setFix = (id: string, change: Partial<Fix>) => fixes.set(fixes.get().map((f) => (f.id === id ? { ...f, ...change, updatedAt: new Date().toISOString() } : f)));
/** Pune metoda în Competențe: de acum intră la cererile de acest fel. */
export function applyFix(id: string): void {
  const f = fixes.get().find((x) => x.id === id);
  if (!f?.skill || f.state === "on") return;
  const skill: OwnSkill = { id: newId(), ...f.skill, uses: 0, version: 1, updatedAt: new Date().toISOString() };
  ownSkills.set([skill, ...ownSkills.get()].slice(0, 40));
  setFix(id, { state: "on", skillId: skill.id });
}
export function undoFix(id: string): void {
  const f = fixes.get().find((x) => x.id === id);
  if (f?.skillId) ownSkills.set(ownSkills.get().filter((s) => s.id !== f.skillId));
  setFix(id, { state: "off", skillId: undefined });
}
export const refuseFix = (id: string) => setFix(id, { state: "no" });

export interface Trial {
  before: string;
  after: string;
}
/** Aceeași cerere, întrebată de două ori: fără și cu metodă. `ask` nu execută nimic; întoarce răspunsul și acțiunile pe care le-ar face. */
export async function tryFix(f: Fix, ask: (request: string, method: string) => Promise<string>): Promise<Trial> {
  if (!f.skill) throw new Error("Doar metodele se pot încerca.");
  const before = await ask(f.request, "");
  return { before, after: await ask(f.request, `Metodă învățată; folosește-o pentru cererea asta: ${skillText(f.skill)}`) };
}

export function parseHealCommand(raw: string): AgentAction | null {
  return /^(?:aura,? )?(?:ce ai gresit(?: (?:azi|ieri|in ultima vreme))?|ce nu ti-a iesit|arata(?:-mi)? greselile(?: tale)?|repara-te(?: singura)?|ce ai de reparat)[?.!]*$/.test(foldText(raw).trim()) ? { type: "self_heal_analyze" } : null;
}
