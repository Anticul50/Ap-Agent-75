/**
 * Anticipare: recunoaște tipare din ce faci și PREGĂTEȘTE propuneri. Nu execută nimic singur.
 *
 * - Datele rămân pe dispozitiv (jurnal de activitate, ~90 de zile).
 * - Fiecare propunere are o explicație („De ce?”) construită din tiparul observat.
 * - Răspunsul tău contează: ce respingi de două ori nu mai apare; dacă accepți puțin, propune mai rar.
 *
 * Statistică simplă și explicabilă, nu un model antrenat: cu datele unei singure persoane e mai sigur.
 */
import type { AgentAction } from "../lib/agent-types";

export interface ActivityEntry {
  ts: string; // ISO
  actionType: string;
  outcome: string;
}

export interface AnticipationFeedback {
  shown: number;
  accepted: number;
  rejectedByPattern: Record<string, number>;
  disabledPatterns: string[];
  handledToday: Record<string, string>; // cheie propunere -> dată (YYYY-MM-DD)
}

export interface Suggestion {
  key: string; // unic pe zi
  patternKey: string;
  title: string;
  why: string;
  action: AgentAction | null; // null = doar informare
}

export const ACTIVITY_RETENTION_DAYS = 90;
export const ACTIVITY_MAX_ENTRIES = 2000;

export const EMPTY_FEEDBACK: AnticipationFeedback = {
  shown: 0,
  accepted: 0,
  rejectedByPattern: {},
  disabledPatterns: [],
  handledToday: {},
};

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ["duminică", "luni", "marți", "miercuri", "joi", "vineri", "sâmbătă"];

const pad = (n: number) => String(n).padStart(2, "0");
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Doar tipurile de activitate din care merită învățat (acțiuni executate efectiv). */
const LEARNABLE: Record<string, "add_task" | "add_reminder" | "info"> = {
  voice_add_task: "add_task",
  voice_add_reminder: "add_reminder",
  hunter_company_lookup: "info",
};

/** Subiectul unei activități, fără date, ore și numere, ca să se poată compara între zile. */
export function normalizeSubject(outcome: string): string {
  return outcome
    .replace(/\(.*?\)/g, " ")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[0-9]+/g, " ")
    .replace(/[^\p{L}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 6)
    .join(" ");
}

function cleanTitle(outcome: string): string {
  return outcome.replace(/\(.*?\)/g, "").trim();
}

/** Păstrează doar ultimele 90 de zile și maximum 2000 de intrări. */
export function pruneActivity(entries: ActivityEntry[], now: Date): ActivityEntry[] {
  const minTs = now.getTime() - ACTIVITY_RETENTION_DAYS * DAY_MS;
  return entries.filter((e) => Date.parse(e.ts) >= minTs).slice(-ACTIVITY_MAX_ENTRIES);
}

function proposalFor(kind: "add_task" | "add_reminder" | "info", title: string, now: Date, hour: number): AgentAction | null {
  if (kind === "add_task") return { type: "add_task", title, dueDate: "Astăzi" } as AgentAction;
  if (kind === "add_reminder") {
    const at = new Date(now);
    at.setHours(hour, 0, 0, 0);
    if (at.getTime() <= now.getTime()) at.setTime(now.getTime() + 15 * 60 * 1000);
    const remindAt = `${dayKey(at)}T${pad(at.getHours())}:${pad(at.getMinutes())}`;
    return { type: "add_reminder", title, remindAt, repeat: "once" } as AgentAction;
  }
  return null;
}

export function evaluateAnticipations(input: {
  activity: ActivityEntry[];
  feedback: AnticipationFeedback;
  openTaskTitles?: string[];
  now?: Date;
}): Suggestion[] {
  const now = input.now ?? new Date();
  const today = dayKey(now);
  const fb = input.feedback;
  const disabled = new Set(fb.disabledPatterns);
  const out: Suggestion[] = [];

  const events = input.activity
    .map((e) => ({ ...e, d: new Date(e.ts), kind: LEARNABLE[e.actionType], subject: normalizeSubject(e.outcome) }))
    .filter((e) => e.kind && e.subject && !Number.isNaN(e.d.getTime()));

  const doneToday = new Set(events.filter((e) => dayKey(e.d) === today).map((e) => `${e.actionType}|${e.subject}`));
  const open = new Set((input.openTaskTitles ?? []).map(normalizeSubject));

  // Grupare pe (tip, subiect)
  const groups = new Map<string, typeof events>();
  for (const e of events) {
    const k = `${e.actionType}|${e.subject}`;
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }

  for (const [k, list] of groups) {
    if (doneToday.has(k)) continue;
    const first = list[list.length - 1]!;
    const title = cleanTitle(first.outcome);
    if (first.kind === "add_task" && open.has(first.subject)) continue;

    // a) Tipar săptămânal: aceeași zi a săptămânii, aceeași oră (±1 h), în cel puțin 3 săptămâni din ultimele 6.
    const recent6w = list.filter((e) => now.getTime() - e.d.getTime() <= 42 * DAY_MS);
    const sameWeekday = recent6w.filter((e) => e.d.getDay() === now.getDay());
    const weeks = new Set(sameWeekday.map((e) => Math.floor(e.d.getTime() / (7 * DAY_MS))));
    if (weeks.size >= 3) {
      const hours = sameWeekday.map((e) => e.d.getHours()).sort((a, b) => a - b);
      const typical = hours[Math.floor(hours.length / 2)]!;
      const spread = hours.every((h) => Math.abs(h - typical) <= 1);
      const nowH = now.getHours();
      if (spread && nowH >= typical - 2 && nowH <= typical) {
        const patternKey = `weekly:${k}`;
        if (!disabled.has(patternKey)) {
          out.push({
            key: `${patternKey}:${today}`,
            patternKey,
            title: `${first.kind === "add_reminder" ? "Memento obișnuit" : first.kind === "info" ? "De obicei acum" : "Sarcină obișnuită"}: ${title}`,
            why: `În ultimele 6 săptămâni ai făcut asta de ${weeks.size} ori ${WEEKDAYS[now.getDay()]}, în jurul orei ${pad(typical)}:00.`,
            action: proposalFor(first.kind!, title, now, typical),
          });
          continue;
        }
      }
    }

    // b) Obicei zilnic: în cel puțin 4 zile diferite din ultimele 14, la ore apropiate.
    const recent2w = list.filter((e) => now.getTime() - e.d.getTime() <= 14 * DAY_MS);
    const days = new Set(recent2w.map((e) => dayKey(e.d)));
    if (days.size >= 4) {
      const hours = recent2w.map((e) => e.d.getHours()).sort((a, b) => a - b);
      const typical = hours[Math.floor(hours.length / 2)]!;
      const nowH = now.getHours();
      if (nowH >= typical - 2 && nowH <= typical) {
        const patternKey = `daily:${k}`;
        if (!disabled.has(patternKey)) {
          out.push({
            key: `${patternKey}:${today}`,
            patternKey,
            title: `${first.kind === "add_reminder" ? "Memento" : first.kind === "info" ? "De obicei acum" : "Sarcină"}: ${title}`,
            why: `Ai făcut asta în ${days.size} zile din ultimele două săptămâni, de obicei pe la ${pad(typical)}:00.`,
            action: proposalFor(first.kind!, title, now, typical),
          });
        }
      }
    }
  }

  // c) Secvențe: după A urmează de obicei B (în 30 de minute, de cel puțin 3 ori).
  const sorted = [...events].sort((a, b) => a.d.getTime() - b.d.getTime());
  const pairs = new Map<string, number>();
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length && sorted[j]!.d.getTime() - sorted[i]!.d.getTime() <= 30 * 60 * 1000; j++) {
      const a = `${sorted[i]!.actionType}|${sorted[i]!.subject}`;
      const b = `${sorted[j]!.actionType}|${sorted[j]!.subject}`;
      if (a !== b) pairs.set(`${a}=>${b}`, (pairs.get(`${a}=>${b}`) ?? 0) + 1);
    }
  }
  for (const [pair, count] of pairs) {
    if (count < 3) continue;
    const [a, b] = pair.split("=>") as [string, string];
    if (!doneToday.has(a) || doneToday.has(b)) continue;
    const patternKey = `sequence:${pair}`;
    if (disabled.has(patternKey)) continue;
    const bEvent = sorted.filter((e) => `${e.actionType}|${e.subject}` === b).pop()!;
    const aEvent = sorted.filter((e) => `${e.actionType}|${e.subject}` === a).pop()!;
    const title = cleanTitle(bEvent.outcome);
    out.push({
      key: `${patternKey}:${today}`,
      patternKey,
      title: `Urmează de obicei: ${title}`,
      why: `De ${count} ori, după „${cleanTitle(aEvent.outcome)}” ai făcut și „${title}” în aceeași jumătate de oră.`,
      action: proposalFor(bEvent.kind!, title, now, now.getHours()),
    });
  }

  // Filtrare după răspunsurile tale
  const filtered = out.filter(
    (s) => (fb.rejectedByPattern[s.patternKey] ?? 0) < 2 && fb.handledToday[s.key] !== today
  );
  const unique = Array.from(new Map(filtered.map((s) => [s.key, s])).values());
  // Dacă accepți sub 30% (după minimum 10 propuneri), propune mai rar.
  const lowAcceptance = fb.shown >= 10 && fb.accepted / fb.shown < 0.3;
  return unique.slice(0, lowAcceptance ? 1 : 3);
}

export function applyFeedback(
  fb: AnticipationFeedback,
  s: Suggestion,
  kind: "accept" | "reject" | "disable",
  now: Date = new Date()
): AnticipationFeedback {
  const next: AnticipationFeedback = {
    ...fb,
    shown: fb.shown + 1,
    rejectedByPattern: { ...fb.rejectedByPattern },
    disabledPatterns: [...fb.disabledPatterns],
    handledToday: { ...fb.handledToday, [s.key]: dayKey(now) },
  };
  if (kind === "accept") next.accepted = fb.accepted + 1;
  if (kind === "reject") next.rejectedByPattern[s.patternKey] = (fb.rejectedByPattern[s.patternKey] ?? 0) + 1;
  if (kind === "disable" && !next.disabledPatterns.includes(s.patternKey)) next.disabledPatterns.push(s.patternKey);
  // Curăță marcajele „tratat azi” mai vechi de o zi.
  const today = dayKey(now);
  for (const [k, d] of Object.entries(next.handledToday)) if (d !== today) delete next.handledToday[k];
  return next;
}
