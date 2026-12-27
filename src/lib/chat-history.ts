/**
 * Memoria discuțiilor: fiecare mesaj rămâne pe dispozitiv (IndexedDB), ca Aura să poată răspunde la „ce am vorbit despre…”.
 * Nu are ecran separat, nu pleacă în cloud; intră doar în backupul criptat. Se oprește și se șterge din Setări → Memorie.
 */
import type { AgentAction } from "./agent-types";
import { foldText } from "./local-list";

export interface OldMessage {
  id: string;
  role: "user" | "model";
  text: string;
  at: number;
}
const MAX = 30_000;
const OFF_KEY = "ap_history_off_v1";
const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
/** Păstrăm doar dacă nu ai oprit nici istoricul, nici păstrarea conversațiilor în general. */
export const historyOn = () => read(OFF_KEY) !== "1";
export const setHistoryOn = (on: boolean) => (on ? localStorage.removeItem(OFF_KEY) : localStorage.setItem(OFF_KEY, "1"));

let opening: Promise<IDBDatabase> | null = null;
const db = () =>
  (opening ??= new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open("ap-chat-history", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("messages", { keyPath: "id" }).createIndex("at", "at");
    r.onsuccess = () => {
      r.result.onversionchange = () => {
        r.result.close();
        opening = null;
      };
      ok(r.result);
    };
    r.onerror = () => no(r.error);
  }).catch((e) => {
    opening = null;
    throw e;
  }));
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const d = await db();
  return new Promise((ok, no) => {
    const tx = d.transaction("messages", mode);
    const req = fn(tx.objectStore("messages"));
    tx.oncomplete = () => ok(req ? req.result : undefined);
    tx.onerror = tx.onabort = () => no(tx.error || new Error("Nu am putut citi istoricul."));
  });
}
export const allOldMessages = async (): Promise<OldMessage[]> => (await run<OldMessage[]>("readonly", (s) => s.index("at").getAll())) || [];
export const addOldMessages = (list: OldMessage[]) => run("readwrite", (s) => list.forEach((m) => s.put(m)));
export const clearHistory = async () => {
  saved.clear();
  await run("readwrite", (s) => void s.clear());
};

const saved = new Map<string, number>();
/** Ce merită păstrat: ce ai scris și ce ți s-a răspuns, nu datele interne trimise modelului. */
export function keepable(m: { id: string; role: string; text: string }): boolean {
  const t = String(m.text || "").trim();
  return m.id !== "1" && t.length > 1 && !/^\[(?:Date\b|Drive\]|Aplicația AP Agent\])/i.test(t);
}
export async function rememberMessages(messages: Array<{ id: string; role: string; text: string }>, now = Date.now()): Promise<void> {
  if (!historyOn()) return;
  const fresh = messages.filter((m) => keepable(m) && saved.get(m.id) !== m.text.length);
  if (!fresh.length) return;
  const first = saved.size === 0;
  fresh.forEach((m) => saved.set(m.id, m.text.length));
  // Id-ul mesajelor începe cu momentul lor; unde nu, e acum.
  const at = (id: string) => {
    const n = Number(/^\d{13}/.exec(id)?.[0]);
    return n > 1.6e12 && n <= now + 60_000 ? n : now;
  };
  await addOldMessages(fresh.map((m) => ({ id: m.id, role: m.role === "user" ? "user" : "model", text: m.text.slice(0, 4000), at: at(m.id) })));
  if (first) {
    const n = (await run<number>("readonly", (s) => s.count())) || 0;
    if (n > MAX) {
      const old = (await allOldMessages()).slice(0, n - MAX);
      await run("readwrite", (s) => old.forEach((m) => s.delete(m.id)));
    }
  }
}

const DAY = 86_400_000;
const LUNI = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"];
const NUM: Record<string, number> = { o: 1, un: 1, una: 1, doua: 2, doi: 2, trei: 3, patru: 4, cinci: 5, sase: 6, sapte: 7, opt: 8, zece: 10 };
const PERIOD = `azi|astazi|ieri|alaltaieri|aseara|saptamana (?:trecuta|asta|aceasta)|luna (?:trecuta|asta|aceasta)|acum (?:\\d+|${Object.keys(NUM).join("|")}) (?:zile|zi|saptamani|saptamana|luni|luna)|in (?:${LUNI.join("|")})(?: \\d{4})?`;
/** „săptămâna trecută” → de când până când. */
export function periodOf(text: string, now = new Date()): { from: number; to: number } | null {
  const t = foldText(text);
  const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const span = (from: number, to: number) => ({ from, to });
  if (/\b(?:azi|astazi)\b/.test(t)) return span(day0, day0 + DAY);
  if (/\balaltaieri\b/.test(t)) return span(day0 - 2 * DAY, day0 - DAY);
  if (/\b(?:ieri|aseara)\b/.test(t)) return span(day0 - DAY, day0);
  const monday = day0 - ((now.getDay() + 6) % 7) * DAY;
  if (/saptamana trecuta/.test(t)) return span(monday - 7 * DAY, monday);
  if (/saptamana (?:asta|aceasta)/.test(t)) return span(monday, day0 + DAY);
  const month = (y: number, m: number) => span(new Date(y, m, 1).getTime(), new Date(y, m + 1, 1).getTime());
  if (/luna trecuta/.test(t)) return month(now.getFullYear(), now.getMonth() - 1);
  if (/luna (?:asta|aceasta)/.test(t)) return month(now.getFullYear(), now.getMonth());
  const ago = /acum (\S+) (zi|saptaman|lun)/.exec(t);
  if (ago) {
    const n = Number(ago[1]) || NUM[ago[1]!] || 1;
    const [unit, slack] = ago[2] === "zi" ? [DAY, 1] : ago[2] === "saptaman" ? [7 * DAY, 4] : [30 * DAY, 15];
    return span(day0 - n * unit - slack * DAY, day0 - n * unit + (slack + 1) * DAY);
  }
  const m = new RegExp(`\\bin (${LUNI.join("|")})(?: (\\d{4}))?`).exec(t);
  if (!m) return null;
  const i = LUNI.indexOf(m[1]!);
  return month(m[2] ? Number(m[2]) : now.getFullYear() - (i > now.getMonth() ? 1 : 0), i);
}

const SMALL = new Set("am ai a au cu de la in pe si sau ce cum cand care despre din pentru cel cea un o ne noi eu tu mi ti sa ca nu mai e este sunt fost lui ei lor asta acela vorbit discutat zis spus aura".split(" "));
/** Rădăcina: „facturile”, „facturii” și „factură” se întâlnesc. */
const root = (w: string) => (w.length > 4 ? w.slice(0, Math.max(4, w.length - 3)) : w);
const words = (s: string) => foldText(s).split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !SMALL.has(w));

export interface OldTalk {
  at: number;
  lines: OldMessage[];
  score: number;
}
/** Discuțiile care se potrivesc, cele mai bune întâi. O pauză de 45 de minute începe altă discuție. */
export function findTalks(all: OldMessage[], query: string, period: { from: number; to: number } | null, max = 5): OldTalk[] {
  const list = all.filter((m) => !period || (m.at >= period.from && m.at < period.to)).sort((a, b) => a.at - b.at);
  const q = [...new Set(words(query).map(root))];
  const talks: OldMessage[][] = [];
  for (const m of list) {
    const last = talks.at(-1)?.at(-1);
    if (last && m.at - last.at < 45 * 60_000) talks.at(-1)!.push(m);
    else talks.push([m]);
  }
  if (!q.length) return period ? talks.slice(-max).map((lines) => ({ at: lines[0]!.at, lines: lines.slice(0, 14), score: 1 })) : [];
  const count = new Map(q.map((w) => [w, 0]));
  const hitsOf = (m: OldMessage) => {
    const have = words(m.text);
    return q.filter((w) => have.some((h) => h.startsWith(w)));
  };
  const scored = talks.map((t) => {
    const per = t.map(hitsOf);
    const found = new Set(per.flat());
    found.forEach((w) => count.set(w, count.get(w)! + 1));
    return { t, per, found };
  });
  const weight = (w: string) => Math.log(1 + talks.length / (count.get(w) || 1)); // cuvintele rare spun mai mult
  const total = q.reduce((s, w) => s + weight(w), 0);
  return scored
    .map(({ t, per, found }) => {
      const near = new Set<number>();
      per.forEach((h, i) => h.length && [i - 1, i, i + 1, i + 2].forEach((k) => t[k] && near.add(k)));
      return { at: t[0]!.at, lines: [...near].sort((a, b) => a - b).slice(0, 14).map((i) => t[i]!), score: [...found].reduce((s, w) => s + weight(w), 0) / total };
    })
    .filter((x) => x.score >= 0.5)
    .sort((a, b) => b.score - a.score || b.at - a.at)
    .slice(0, max);
}
const when = (ms: number) => new Date(ms).toLocaleString("ro-RO", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const talksText = (talks: OldTalk[], perLine = 500) =>
  talks.map((t) => `— ${when(t.at)}\n${t.lines.map((m) => `${m.role === "user" ? "Utilizatorul" : "Aura"}: ${m.text.replace(/\s+/g, " ").slice(0, perLine)}`).join("\n")}`).join("\n\n");

export function parseHistoryCommand(raw: string): AgentAction | null {
  const t = foldText(raw).replace(/[.!?]+$/, "").replace(/^(?:te rog |aura,? )/, "");
  const act = (query: string): AgentAction => {
    const period = new RegExp(`(?:^| )(${PERIOD})(?= |$)`).exec(query)?.[1] || "";
    return { type: "history_search", query: query.replace(period, " ").replace(/\s+/g, " ").trim(), value: period };
  };
  const about = /^(?:(?:mai stii|iti amintesti|adu-ti aminte|spune-mi) )?(?:ce|cand|unde) (?:am|ai|ti-am|mi-ai) (?:mai )?(?:vorbit|discutat|zis|spus|ziceam|stabilit|hotarat)(?: noi)? (.+)$/.exec(t);
  if (about && (/^(?:.* )?(?:despre|de|cu privire la|legat de) \S/.test(` ${about[1]}`) || new RegExp(`^(?:${PERIOD})$`).test(about[1]!))) return act(about[1]!.replace(/\b(?:despre|cu privire la|legat de)\b/, " "));
  const find = /^(?:cauta|gaseste)(?:-mi)? (?:in )?(?:discutiile|conversatiile|discutii|conversatii|istoricul|istoric)(?: vechi| noastre| trecute)*(?: (?:despre|dupa|cu))? (.+)$/.exec(t);
  return find ? act(find[1]!) : null;
}
