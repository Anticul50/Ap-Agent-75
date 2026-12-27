/**
 * Abilități pe care Aura și le scrie singură, din munca terminată: cum a făcut, în pași, ca data viitoare să iasă din prima.
 * Rămâne doar metoda, nu și datele din treaba respectivă. Le vezi, le schimbi și le ștergi în Setări → Competențe.
 */
import type { AgentAction } from "./agent-types";
import { apiFetch } from "./access-key";
import { foldText, localList, newId } from "./local-list";

export interface OwnSkill {
  id: string;
  name: string;
  /** Când se folosește. */
  when: string;
  steps: string[];
  avoid: string[];
  uses: number;
  version: number;
  updatedAt: string;
  /** Varianta de dinainte, dacă cea nouă nu e mai bună. */
  before?: { when: string; steps: string[]; avoid: string[] };
}
export const ownSkills = localList<OwnSkill>("ap_own_skills_v1", 40, (s) => typeof s?.id === "string" && typeof s.name === "string" && Array.isArray(s.steps) && Array.isArray(s.avoid));
const OFF_KEY = "ap_own_skills_off_v1";
export const learningOn = () => {
  try {
    return localStorage.getItem(OFF_KEY) !== "1";
  } catch {
    return true;
  }
};
export const setLearningOn = (on: boolean) => (on ? localStorage.removeItem(OFF_KEY) : localStorage.setItem(OFF_KEY, "1"));

const SMALL = new Set("care pentru despre cand este sunt vreau face faci fac facut trebuie poti mie acest aceasta foarte doar daca unde cum din sau".split(" "));
const roots = (s: string) => new Set(foldText(s).split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !SMALL.has(w)).map((w) => (w.length > 5 ? w.slice(0, w.length - 2) : w).slice(0, 7)));
/** Abilitățile potrivite pentru cererea asta: cel puțin două cuvinte comune cu numele sau cu „când se folosește”. */
export function skillsFor(text: string, list = ownSkills.get(), max = 2): OwnSkill[] {
  const q = roots(text);
  return list
    .map((s) => ({ s, hits: [...roots(`${s.name} ${s.when}`)].filter((w) => q.has(w)).length }))
    .filter((x) => x.hits >= 2)
    .sort((a, b) => b.hits - a.hits || b.s.uses - a.s.uses)
    .slice(0, max)
    .map((x) => x.s);
}
export const skillText = (s: Pick<OwnSkill, "name" | "when" | "steps" | "avoid">) => `„${s.name}” (când: ${s.when})\n${s.steps.map((x, i) => `${i + 1}. ${x}`).join("\n")}${s.avoid.length ? `\nDe evitat: ${s.avoid.join("; ")}` : ""}`;
/** Rândurile pentru model; numără și folosirea. */
export function skillsForTurn(text: string): string[] {
  const found = skillsFor(text);
  if (!found.length) return [];
  const ids = new Set(found.map((s) => s.id));
  try {
    ownSkills.set(ownSkills.get().map((s) => (ids.has(s.id) ? { ...s, uses: s.uses + 1 } : s)));
  } catch {}
  return found.map((s) => `Metodă învățată din munca ta de dinainte; folosește-o dacă se potrivește, cererea de acum are întâietate: ${skillText(s)}`);
}

export interface Lesson {
  goal: string;
  /** Ce s-a întâmplat: pașii lucrați sau schimbul de mesaje cu corecturile. */
  course: string;
}
/** Scrie sau îmbunătățește o abilitate. null = nu era nimic de învățat. */
export async function learnFrom(l: Lesson): Promise<{ skill: OwnSkill; improved: boolean } | null> {
  const old = skillsFor(l.goal, ownSkills.get(), 1)[0];
  const r = await apiFetch("/api/skill-learn", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...l, existing: old ? skillText(old) : "" }) }).catch(() => null);
  const d = await r?.json().catch(() => null);
  if (!r?.ok) throw new Error(d?.error || "Nu am putut învăța acum. Verifică internetul.");
  if (!d?.skill) return null;
  const base = { when: d.skill.when, steps: d.skill.steps, avoid: d.skill.avoid, updatedAt: new Date().toISOString() };
  const skill: OwnSkill = old && d.improves ? { ...old, ...base, version: old.version + 1, before: { when: old.when, steps: old.steps, avoid: old.avoid } } : { id: newId(), name: d.skill.name, uses: 0, version: 1, ...base };
  ownSkills.set([skill, ...ownSkills.get().filter((s) => s.id !== skill.id)]);
  return { skill, improved: skill.version > 1 };
}

const fold = (s: string) => foldText(s).replace(/[.!]+$/, "").replace(/,/g, "");
const HAPPY = /^(?:(?:da|super|ok|gata) )?(?:perfect|exact asa|asa e bine|asa (?:sa faci|il vreau|o vreau|vreau)|foarte bine|e bun(?:a)? asa|acum e bine|bravo)(?: (?:asa|acum|multumesc|mersi))*$/;
const FIX = /\b(?:nu asa|nu e bine|nu-i bine|mai scurt|mai lung|mai simplu|refa|schimba|altfel|ai gresit|gresit|lipseste|adauga|scoate|fara |in loc de|prea lung|prea complicat|nu voiam|vreau sa fie)\b/;
/** „Perfect” după cel puțin o corectură: atunci s-a aflat cum îți place treaba. */
export function lessonFromChat(messages: Array<{ role: string; text: string }>, text: string, force = false): Lesson | null {
  if (!force && !HAPPY.test(fold(text))) return null;
  const recent = messages.filter((m) => m.text?.trim()).slice(-14);
  const mine = recent.filter((m) => m.role === "user");
  const fixAt = mine.findIndex((m, i) => i > 0 && FIX.test(foldText(m.text)));
  if (!force && fixAt < 1) return null;
  const goal = (fixAt > 0 ? mine[fixAt - 1] : [...mine].reverse().find((m) => m.text.length > 25))?.text || "";
  if (goal.length < 12) return null;
  const from = recent.findIndex((m) => m.text === goal);
  return { goal: goal.slice(0, 1200), course: recent.slice(from).map((m) => `${m.role === "user" ? "Utilizatorul" : "Aura"}: ${m.text.slice(0, 1500)}`).join("\n") };
}

export function parseSkillCommand(raw: string): AgentAction | null {
  const t = fold(raw).replace(/^(?:te rog |aura,? )/, "").replace(/\?+$/, "");
  if (/^(?:(?:tine|sa tii) minte cum (?:ai facut|se face)|invata (?:din asta|cum ai facut)|fa(?:-ti)? o abilitate din asta|asa sa faci (?:mereu|de fiecare data|si data viitoare))$/.test(t)) return { type: "skill_learn", value: "chat" };
  if (/^(?:ce (?:abilitati|metode) (?:ai invatat|ti-ai facut|stii singura)|ce ai invatat (?:singura|din munca ta))$/.test(t)) return { type: "skill_learn", value: "list" };
  return null;
}
