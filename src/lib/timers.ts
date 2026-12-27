/** Cronometre: numărătoare inversă („cronometru 10 minute pentru paste”) și cronometru simplu, fără model AI. */
import { foldText, localList, newId } from "./local-list";

export interface Timer {
  id: string;
  label: string;
  /** Numărătoare inversă: momentul final. Lipsește la cronometrul simplu. */
  endsAt?: number;
  startedAt: number;
  rang?: boolean;
}

export const timers = localList<Timer>("ap_timers_v1", 10, (t) => typeof t?.id === "string" && typeof t.startedAt === "number");

const WORDS: Record<string, number> = {
  un: 1, o: 1, unu: 1, una: 1, doi: 2, doua: 2, trei: 3, patru: 4, cinci: 5, sase: 6, sapte: 7, opt: 8, noua: 9, zece: 10,
  unsprezece: 11, doisprezece: 12, douasprezece: 12, cincisprezece: 15, douazeci: 20, treizeci: 30, patruzeci: 40, cincizeci: 50, saizeci: 60,
};
const NUM = `(\\d+(?:[.,]\\d+)?|${Object.keys(WORDS).sort((a, b) => b.length - a.length).join("|")})(?: si (cinci|jumatate))?`;
const UNIT: Array<[string, number]> = [["(?:ore|ora|h)", 3600], ["(?:minute|minut|min)", 60], ["(?:secunde|secunda|sec)", 1]];

/** Durata dintr-un text, în secunde; 0 când nu e nicio durată. */
export function parseDuration(text: string): number {
  let t = ` ${foldText(text)} `.replace(/ (?:un )?sfert de ora /, " 15 minute ").replace(/ (?:o )?jumatate de ora /, " 30 minute ").replace(/ (?:o )?jumatate de minut /, " 30 secunde ");
  let total = 0;
  for (const [unit, seconds] of UNIT) {
    const m = new RegExp(`(?<= )${NUM} ?(?:de )?${unit}( si jumatate)?(?=[ ,.!?])`).exec(t);
    if (!m) continue;
    const base = WORDS[m[1]!] ?? Number(m[1]!.replace(",", "."));
    total += (base + (m[2] === "cinci" ? 5 : m[2] || m[3] ? 0.5 : 0)) * seconds;
    t = t.replace(m[0], " ");
  }
  return Math.round(total);
}

export function durationText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const part = (n: number, one: string, many: string) => (n === 0 ? "" : n === 1 ? one : `${n}${n % 100 >= 20 || (n > 0 && n % 100 === 0) ? " de" : ""} ${many}`);
  return [part(Math.floor(s / 3600), "o oră", "ore"), part(Math.floor((s % 3600) / 60), "un minut", "minute"), part(s % 60, "o secundă", "secunde")].filter(Boolean).join(" și ") || "0 secunde";
}

export type TimerCommand = { op: "start"; seconds: number; label: string } | { op: "stop" | "read" };

const NOUN = "(?:cronometru\\w*|timer\\w*|numaratoare\\w* inversa)";
export function parseTimerCommand(raw: string): TimerCommand | null {
  const t = foldText(raw).replace(/[.!?]+$/, "");
  if (!new RegExp(`\\b${NOUN}`).test(t)) return null;
  if (new RegExp(`^(?:te rog )?(?:opreste|anuleaza|sterge|inchide)(?:-mi)? ${NOUN}`).test(t)) return { op: "stop" };
  if (/^(?:cat (?:mai )?(?:e|este|am|a ramas|arata)|cat timp|arata)/.test(t)) return { op: "read" };
  if (!new RegExp(`^(?:te rog )?(?:(?:porneste|pune|seteaza|da|fa|incepe|vreau|mai pune)(?:-mi)? )?(?:un |o |inca un )?${NOUN}`).test(t)) return null;
  const seconds = parseDuration(t);
  if (!seconds && !new RegExp(`^(?:te rog )?(?:porneste|incepe|pune|vreau)(?:-mi)? (?:un )?${NOUN}$|^${NOUN}$`).test(t)) return null;
  const label = /\bpentru\s+(.+)$/i.exec(raw.trim().replace(/[.!?]+$/, ""))?.[1] || "";
  return { op: "start", seconds, label: parseDuration(label) ? "" : label.slice(0, 60) };
}

export function startTimer(seconds: number, label = "", now = Date.now()): Timer {
  if (seconds > 24 * 3600) throw new Error("Un cronometru poate avea cel mult 24 de ore. Pentru mai mult, pune un memento.");
  const t: Timer = { id: newId(), label: label.trim(), startedAt: now, ...(seconds > 0 ? { endsAt: now + seconds * 1000 } : {}) };
  timers.set([...timers.get(), t]);
  return t;
}

export const timerName = (t: Timer) => (t.label ? `Cronometrul pentru ${t.label}` : "Cronometrul");
export const timerSeconds = (t: Timer, now = Date.now()) => (t.endsAt ? Math.max(0, Math.ceil((t.endsAt - now) / 1000)) : Math.floor((now - t.startedAt) / 1000));

export function readTimers(now = Date.now()): string {
  const list = timers.get();
  if (!list.length) return "Nu merge niciun cronometru.";
  return list.map((t) => (t.endsAt ? (t.endsAt <= now ? `${timerName(t)} a sunat.` : `${timerName(t)} mai are ${durationText(timerSeconds(t, now))}.`) : `${timerName(t)} merge de ${durationText(timerSeconds(t, now))}.`)).join(" ");
}

export function stopTimers(id?: string, now = Date.now()): string {
  const list = timers.get();
  if (!list.length) return "Nu merge niciun cronometru.";
  const gone = id ? list.filter((t) => t.id === id) : list;
  timers.set(list.filter((t) => !gone.includes(t)));
  return gone.map((t) => (t.endsAt ? `${timerName(t)} e oprit.` : `${timerName(t)}: ${durationText(timerSeconds(t, now))}.`)).join(" ");
}

/** Cronometrele ajunse la final care încă nu au sunat; le marchează ca să sune o singură dată. */
export function takeDueTimers(now = Date.now()): Timer[] {
  const due = timers.get().filter((t) => t.endsAt && t.endsAt <= now && !t.rang);
  if (due.length) timers.set(timers.get().map((t) => (due.includes(t) ? { ...t, rang: true } : t)));
  return due;
}
