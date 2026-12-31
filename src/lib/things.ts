/**
 * Lucrurile tale și povestea lor: ce s-a făcut, când, cine, cât a costat, garanția și următoarea verificare.
 * Fișele stau pe dispozitiv (IndexedDB) și intră în backupul criptat. Ce nu ai spus rămâne gol.
 */
import type { AgentAction, Reminder } from "./agent-types";
import { apiFetch } from "./access-key";
import { parseAmount } from "./finance";
import { foldText, newId } from "./local-list";

export interface ThingHistoryItem {
  /** AAAA-LL-ZZ sau gol, dacă nu ai spus când. */
  date: string;
  action: string;
  actor?: string;
  cost?: number;
  notedAt?: string;
}
export interface ThingRecord {
  id: string;
  name: string;
  photos: string[];
  serial?: string;
  model?: string;
  location?: string;
  history: ThingHistoryItem[];
  warranty?: string;
  nextCheck?: string;
  updatedAt: string;
}
/** Ce ai spus despre un lucru, înainte de salvare. */
export interface ThingNote {
  name: string;
  item?: ThingHistoryItem;
  serial?: string;
  model?: string;
  location?: string;
  warranty?: string;
  nextCheck?: string;
}

// ───────── Păstrarea ─────────

const KEY = "ap_things_v1";
const valid = (t: any): t is ThingRecord => typeof t?.id === "string" && typeof t.name === "string";
const tidy = (t: any): ThingRecord => ({ ...t, photos: Array.isArray(t.photos) ? t.photos.filter((p: any) => typeof p === "string" && p.startsWith("data:image/")).slice(0, 3) : [], history: Array.isArray(t.history) ? t.history.filter((h: any) => h?.action) : [] });
const readOld = (): ThingRecord[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter(valid).map(tidy) : [];
  } catch {
    return [];
  }
};

let cache: ThingRecord[] = readOld();
const listeners = new Set<() => void>();
const show = (list: ThingRecord[]) => {
  cache = [...list].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  listeners.forEach((f) => f());
};
export const things = { get: () => cache, subscribe: (f: () => void) => (listeners.add(f), () => void listeners.delete(f)) };

let opening: Promise<IDBDatabase> | null = null;
const database = () =>
  (opening ??= new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open("ap-things-db", 1);
    r.onupgradeneeded = () => void (r.result.objectStoreNames.contains("things") || r.result.createObjectStore("things", { keyPath: "id" }));
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  }));
const run = async <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> => {
  const tx = (await database()).transaction("things", mode);
  const req = fn(tx.objectStore("things"));
  return new Promise((ok, no) => {
    tx.oncomplete = () => ok(req ? req.result : undefined);
    tx.onabort = tx.onerror = () => no(tx.error || new Error("Memoria telefonului e plină."));
  });
};
/** Fără IndexedDB (navigare privată), fișele rămân în memoria simplă, fără poze. */
const writeSimple = (list: ThingRecord[]) => localStorage.setItem(KEY, JSON.stringify(list.map((t) => ({ ...t, photos: [] }))));

export async function loadThings(): Promise<ThingRecord[]> {
  if (typeof indexedDB === "undefined") return cache;
  try {
    const have = ((await run<ThingRecord[]>("readonly", (s) => s.getAll())) || []).filter(valid).map(tidy);
    const old = readOld().filter((o) => !have.some((h) => h.id === o.id));
    if (old.length) await run("readwrite", (s) => old.forEach((t) => s.put(t)));
    localStorage.removeItem(KEY); // de acum doar în IndexedDB: pozele nu mai încarcă memoria mică
    show([...have, ...old]);
  } catch {
    /* rămâne ce era în memoria simplă */
  }
  return cache;
}
export async function saveThing(t: ThingRecord): Promise<ThingRecord> {
  const next = tidy({ ...t, updatedAt: new Date().toISOString() });
  const list = [next, ...cache.filter((x) => x.id !== t.id)];
  if (typeof indexedDB === "undefined") writeSimple(list);
  else await run("readwrite", (s) => s.put(next)).catch(() => writeSimple(list));
  show(list);
  return next;
}
export async function deleteThing(id: string): Promise<void> {
  const list = cache.filter((x) => x.id !== id);
  if (typeof indexedDB === "undefined") writeSimple(list);
  else await run("readwrite", (s) => s.delete(id)).catch(() => writeSimple(list));
  show(list);
}
/** Din backup: nu șterge nimic; la același lucru rămâne fișa mai nouă. */
export async function restoreThings(list: unknown): Promise<number> {
  const ok = (Array.isArray(list) ? list : []).filter(valid).map(tidy).filter((t) => !(cache.find((x) => x.id === t.id)?.updatedAt! >= t.updatedAt));
  if (!ok.length) return 0;
  const all = [...ok, ...cache.filter((x) => !ok.some((t) => t.id === x.id))];
  if (typeof indexedDB === "undefined") writeSimple(all);
  else await run("readwrite", (s) => ok.forEach((t) => s.put(t)));
  show(all);
  return ok.length;
}

// ───────── Datele calendaristice ─────────

const pad = (n: number) => String(n).padStart(2, "0");
export const dayOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const LUNI = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"];
const NUM: Record<string, number> = { o: 1, un: 1, una: 1, doi: 2, doua: 2, trei: 3, patru: 4, cinci: 5, sase: 6, sapte: 7, opt: 8, noua: 9, zece: 10 };
const count = (s: string) => Number(s) || NUM[s] || 0;
const DATE = `(?:azi|astazi|ieri|alaltaieri|acum (?:\\d+|${Object.keys(NUM).join("|")}) (?:zile|zi|saptamani|saptamana|luni|luna|ani|an)|\\d{1,2}[./]\\d{1,2}(?:[./]\\d{4})?|(?:\\d{1,2} )?(?:${LUNI.join("|")})(?: \\d{4})?)`;
const shift = (now: Date, n: number, unit: string) => {
  const d = new Date(now);
  if (unit.startsWith("zi")) d.setDate(d.getDate() + n);
  else if (unit.startsWith("sapt")) d.setDate(d.getDate() + 7 * n);
  else if (unit.startsWith("lun")) d.setMonth(d.getMonth() + n);
  else d.setFullYear(d.getFullYear() + n);
  return dayOf(d);
};
/** „azi”, „5 martie”, „acum 3 luni” → zi. Fără an: în trecut pentru ce s-a făcut, în viitor pentru ce urmează. */
export function dayFrom(text: string, now: Date, ahead = false): string {
  const t = foldText(text).trim();
  if (/^(?:azi|astazi)$/.test(t)) return dayOf(now);
  if (t === "ieri") return shift(now, -1, "zi");
  if (t === "alaltaieri") return shift(now, -2, "zi");
  const ago = /^acum (\S+) (\S+)$/.exec(t);
  if (ago) return shift(now, -count(ago[1]!), ago[2]!);
  const num = /^(\d{1,2})[./](\d{1,2})(?:[./](\d{4}))?$/.exec(t);
  const word = new RegExp(`^(?:(\\d{1,2}) )?(${LUNI.join("|")})(?: (\\d{4}))?$`).exec(t);
  const [d, m, y] = num ? [Number(num[1]), Number(num[2]), Number(num[3])] : word ? [Number(word[1]) || 1, LUNI.indexOf(word[2]!) + 1, Number(word[3])] : [0, 0, 0];
  if (!d || !m || m > 12 || d > 31) return "";
  const at = (year: number) => `${year}-${pad(m)}-${pad(d)}`;
  if (y) return at(y);
  const year = now.getFullYear();
  const today = dayOf(now);
  return ahead ? (at(year) < today ? at(year + 1) : at(year)) : at(year) > today ? at(year - 1) : at(year);
}
export const dayText = (iso?: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  return m ? `${Number(m[3])} ${LUNI[Number(m[2]) - 1]} ${m[1]}` : "";
};

// ───────── Ce spui ─────────

const WORK = /revizi|repar|schimb|inlocui|curat|verific|cumpar|servic|mont|garanti|\bseri[ae]\b|instal/;
/** Caută în text fără diacritice, dar taie din textul scris de tine (aceeași lungime, literă cu literă). */
const same = (s: string) => [...s].map((c) => foldText(c)[0] || c).join("");
const clean = (s: string) => s.replace(/\s+/g, " ").replace(/^[\s,.:;–-]+|[\s,.:;–-]+$/g, "").replace(/\s+(?:de|cu|pe|la|și|si)$/i, "").trim();
const big = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** „centrala, revizie făcută azi de Mihai, 250 de lei, următoarea verificare 5 martie”. */
export function noteFrom(text: string, now = new Date()): ThingNote | null {
  let rest = text.normalize("NFC").trim();
  const take = (re: RegExp): RegExpExecArray | null => {
    const m = re.exec(same(rest));
    if (!m) return null;
    const groups = m.map((g, i) => (i && g ? rest.slice(m.index + m[0].indexOf(g), m.index + m[0].indexOf(g) + g.length) : g)) as unknown as RegExpExecArray;
    rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`;
    return groups;
  };
  const out: ThingNote = { name: "" };
  const cost = take(/(\d[\d.]*(?:,\d{1,2})?)\s*(?:de\s+)?(?:lei|ron)\b/);
  const next = take(new RegExp(`(?:urmatoarea|viitoarea)(?: (?:verificare|revizie|schimbare|curatare))?(?: e(?:ste)?)?(?: (?:pe|in|la))? (${DATE})`));
  const nextIn = next ? null : take(/(?:urmatoarea|viitoarea)(?: (?:verificare|revizie|schimbare|curatare))? peste (\S+) (zile|saptamani|saptamana|luni|luna|ani|an)/);
  const till = take(new RegExp(`(?:in )?garanti\\w*(?: (?:pana )?(?:pe|la|in))? (${DATE})`));
  const years = till ? null : take(/(?:cu )?garanti\w*(?: de)? (\S+) (luni|luna|ani|an)\b/);
  const serial = take(/\bseri(?:a|e|al)(?: number)?\s*:?\s*([a-z0-9][a-z0-9/-]{3,30})/);
  const model = take(/\bmodel(?:ul)?\s*:?\s*([a-z0-9][a-z0-9 -]{1,30}?)(?=\s*(?:,|$))/);
  const place = take(/(?:,|^)\s*(?:e|este|sta|se afla) ((?:in|la|pe) [a-z ]{2,40}?)(?=\s*(?:,|$))/);
  const when = take(new RegExp(`(?:\\b(?:pe|in|din) )?\\b(${DATE})\\b`));
  // Omul: „de Mihai”, „cu Ion Popescu” – cu literă mare, altfel ar putea fi orice.
  const who = /(?:^|\s)(?:de|cu|de către)\s+(\p{Lu}[\p{L}-]+(?:\s+\p{Lu}[\p{L}-]+)?)/u.exec(rest);
  if (who) rest = rest.replace(who[0], " ");
  const parts = rest.split(",").map(clean).filter(Boolean);
  let action = "";
  const verb = /^(?:ca |că )?(?:am|a fost|s-a|i-am|le-am)\s+(\S+)\s+(.+)$/i.exec(parts[0] || "");
  if (verb) {
    const at = /^(.+?)\s+(?:la|de la|din)\s+(.+)$/i.exec(verb[2]!);
    out.name = clean(at ? at[2]! : verb[2]!);
    action = clean([verb[1], at ? at[1] : "", ...parts.slice(1)].filter(Boolean).join(" "));
  } else {
    const at = parts.length === 1 ? /^(.+?)\s+(?:la|pentru)\s+(.+)$/i.exec(parts[0]!) : null;
    out.name = clean((at ? at[2]! : parts[0] || "").replace(/^(?:că|ca)\s+/i, ""));
    action = clean(at ? at[1]! : parts.slice(1).join(", "));
  }
  out.name = big(out.name).slice(0, 80);
  if (out.name.length < 2) return null;
  const day = when ? dayFrom(when[1]!, now) : "";
  if (action || cost || who) out.item = { date: day, action: (action || "intervenție").slice(0, 200), actor: who?.[1], cost: cost ? parseAmount(cost[1]!) || undefined : undefined, notedAt: dayOf(now) };
  if (next) out.nextCheck = dayFrom(next[1]!, now, true);
  else if (nextIn && count(foldText(nextIn[1]!))) out.nextCheck = shift(now, count(foldText(nextIn[1]!)), foldText(nextIn[2]!));
  if (till) out.warranty = dayFrom(till[1]!, now, true);
  else if (years && count(foldText(years[1]!))) out.warranty = shift(day ? new Date(`${day}T12:00`) : now, count(foldText(years[1]!)), foldText(years[2]!));
  if (serial) out.serial = serial[1]!.toUpperCase();
  if (model) out.model = clean(model[1]!);
  if (place) out.location = clean(place[1]!);
  return out;
}
export const noteOf = (act: AgentAction, now = new Date()): ThingNote | null => noteFrom([act.title, act.value].filter(Boolean).join(", "), now);

const stem = (w: string) => (w.length > 5 ? w.slice(0, Math.max(5, w.length - 3)) : w.length > 3 ? w.slice(0, w.length - 1) : w);
const SKIP = new Set("care cand cat unde despre pentru ultima data oara dintre mea meu mele mei din the asta acesta aceasta schimbat facut".split(" "));
const words = (s: string) => foldText(s).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !SKIP.has(w)).map(stem);
/** Lucrul numit de tine; la mai multe potriviri la fel de bune nu ghicește. */
export function findThing(name: string, list = things.get()): ThingRecord | null {
  const q = words(name);
  if (!q.length) return null;
  const exact = list.filter((t) => foldText(t.name) === foldText(name.trim()));
  if (exact.length === 1) return exact[0]!;
  const scored = list.map((t) => ({ t, n: words(`${t.name} ${t.model || ""}`).filter((w) => q.some((x) => w === x || (w.length > 3 && x.length > 3 && (w.startsWith(x) || x.startsWith(w))))).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);
  return scored.length && scored[0]!.n > (scored[1]?.n || 0) ? scored[0]!.t : null;
}

export const itemText = (h: ThingHistoryItem) => `${h.action}${h.date ? `, ${dayText(h.date)}` : ""}${h.actor ? `, ${h.actor}` : ""}${h.cost ? `, ${String(h.cost).replace(".", ",")} lei` : ""}`;
export const noteText = (n: ThingNote) =>
  [n.item && itemText(n.item), n.model && `model ${n.model}`, n.serial && `seria ${n.serial}`, n.location, n.warranty && `garanție până pe ${dayText(n.warranty)}`, n.nextCheck && `următoarea verificare pe ${dayText(n.nextCheck)}`].filter(Boolean).join("; ");

/** Fișa cum va arăta după salvare. */
export function applyNote(n: ThingNote, list = things.get()): { thing: ThingRecord; isNew: boolean } {
  const old = findThing(n.name, list);
  const base: ThingRecord = old || { id: newId(), name: n.name, photos: [], history: [], updatedAt: "" };
  return {
    isNew: !old,
    thing: { ...base, serial: n.serial || base.serial, model: n.model || base.model, location: n.location || base.location, warranty: n.warranty || base.warranty, nextCheck: n.nextCheck || (n.item?.date && base.nextCheck && base.nextCheck <= n.item.date ? undefined : base.nextCheck), history: n.item ? [n.item, ...base.history].sort((a, b) => (b.date || b.notedAt || "").localeCompare(a.date || a.notedAt || "")) : base.history },
  };
}

/** Mementourile unui lucru: în ziua verificării și cu două săptămâni înainte de sfârșitul garanției, la 9 dimineața. */
export function thingReminders(t: ThingRecord, now = new Date()): Reminder[] {
  const make = (kind: string, title: string, day: string): Reminder[] => (day > dayOf(now) ? [{ id: `thing-${t.id}-${kind}`, title, remindAt: `${day}T09:00`, repeat: "once", active: true, fired: false }] : []);
  const early = t.warranty ? shift(new Date(`${t.warranty}T12:00`), -14, "zi") : "";
  return [...(t.nextCheck ? make("verificare", `Verificare: ${t.name}`, t.nextCheck) : []), ...(t.warranty ? make("garantie", `Expiră garanția la ${t.name}, pe ${dayText(t.warranty)}`, early > dayOf(now) ? early : t.warranty) : [])];
}
export const isReminderOf = (id: string, r: { id: string }) => r.id.startsWith(`thing-${id}-`);

/** Ce apare la confirmare: fișa întreagă și mementourile puse. */
export function thingAddLabel(act: AgentAction, now = new Date()): string {
  const n = noteOf(act, now);
  if (!n) return "notez un lucru";
  const { thing, isNew } = applyNote(n);
  const rem = n.warranty || n.nextCheck ? thingReminders(thing, now) : [];
  return `${isNew ? "adaug" : "completez fișa pentru"} „${thing.name}”: ${noteText(n) || "fără alte detalii"}${rem.length ? `; pun ${rem.length === 1 ? "memento" : "mementouri"} pe ${rem.map((r) => dayText(r.remindAt)).join(" și ")}` : ""}`;
}

export function answerAboutThings(act: AgentAction, list = things.get(), now = new Date()): string {
  const q = String(act.query || act.title || "").trim();
  const kind = String(act.value || "about");
  if (!list.length) return "✗ Nu am niciun lucru notat încă. Spune, de exemplu: „ține minte centrala, revizie făcută azi”";
  const today = dayOf(now);
  if (kind === "warranty" || kind === "check") {
    const of = (t: ThingRecord) => (kind === "warranty" ? t.warranty : t.nextCheck) || "";
    const has = list.filter(of).sort((a, b) => of(a).localeCompare(of(b)));
    if (!has.length) return kind === "warranty" ? "✗ Nu am nicio garanție notată" : "✗ Nu am nicio verificare notată";
    return `✓ ${has.slice(0, 8).map((t) => `${t.name}: ${of(t) < today ? (kind === "warranty" ? "a expirat pe " : "trebuia făcută pe ") : kind === "warranty" ? "garanție până pe " : "verificare pe "}${dayText(of(t))}`).join("; ")}`;
  }
  const thing = findThing(q, list);
  if (kind === "last") {
    const need = words(q);
    const score = (t: ThingRecord, h: ThingHistoryItem) => {
      const hay = words(`${h.action} ${t.name}`);
      return need.filter((w) => hay.some((x) => x === w || x.startsWith(w) || w.startsWith(x))).length;
    };
    const hits = list.flatMap((t) => t.history.map((h) => ({ t, h, n: score(t, h) }))).filter((x) => x.n > 0);
    const best = Math.max(0, ...hits.map((x) => x.n));
    const hit = hits.filter((x) => x.n === best && best * 2 > need.length - 1).sort((a, b) => (b.h.date || b.h.notedAt || "").localeCompare(a.h.date || a.h.notedAt || ""))[0];
    if (!hit) return `✗ Nu am notat nimic despre „${q}”`;
    if (!hit.h.date) return `✓ ${hit.t.name}: ${itemText(hit.h)}. Nu mi-ai spus data; mi-ai notat asta pe ${dayText(hit.h.notedAt)}`;
    return `✓ ${hit.t.name}: ${itemText(hit.h)}`;
  }
  if (!thing) return `✗ Nu am un lucru cu numele „${q}”`;
  return `✓ ${aboutThing(thing)}`;
}
export const aboutThing = (t: ThingRecord) =>
  `${t.name}: ${[t.model && `model ${t.model}`, t.serial && `seria ${t.serial}`, t.location, ...t.history.slice(0, 4).map(itemText), t.warranty && `garanție până pe ${dayText(t.warranty)}`, t.nextCheck && `următoarea verificare pe ${dayText(t.nextCheck)}`].filter(Boolean).join("; ") || "nu am alte detalii"}`;

export function parseThingCommand(raw: string): AgentAction | null {
  const t = foldText(raw).trim().replace(/[?!.]+$/, "").replace(/^(?:te rog |aura,? )/, "");
  if (/^(?:ce|care) garantii (?:expira|am|mai am|se termina|sunt)\b/.test(t) || /^cand (?:expira|se termina) garantiile$/.test(t)) return { type: "thing_query", value: "warranty" };
  if (/^(?:ce|care) (?:verificari|revizii) (?:urmeaza|am|vin|mai am)\b/.test(t)) return { type: "thing_query", value: "check" };
  const last = /^cand (?:am|a fost|s-a|mi-a|mi s-a) (.+)$/.exec(t);
  if (last && WORK.test(last[1]!)) return { type: "thing_query", value: "last", query: last[1]!.replace(/\bultima (?:data|oara)\b/, "").replace(/\s+/g, " ").trim() };
  const about = /^(?:ce stii (?:tu )?despre|(?:arata(?:-mi)? )?(?:istoricul|fisa)(?: (?:la|pentru|lui|de la))?) (.+)$/.exec(t);
  if (about && findThing(about[1]!)) return { type: "thing_query", value: "about", query: about[1]! };
  const del = /^sterge (?:lucrul|fisa(?: (?:la|pentru|de la))?) (.+)$/.exec(t);
  if (del) return { type: "thing_delete", title: findThing(del[1]!)?.name || del[1]! };
  const note = /^\s*(?:te rog\s+|aura,?\s+)?(?:[țtţ]ine\s+minte|noteaz[ăa]|re[țtţ]ine)(?:\s+c[ăa])?\s*[:,]?\s+(\S.{3,400})$/is.exec(raw);
  if (note && WORK.test(foldText(note[1]!))) {
    const n = noteFrom(note[1]!);
    // Fără un lucru clar („ține minte că Ana repară mașini”) rămâne o amintire obișnuită.
    if (n && (n.item || n.warranty || n.nextCheck || n.serial) && n.name.split(" ").length <= 5) return { type: "thing_add", title: "", value: note[1]!.trim() };
  }
  return null;
}
export const asksWhatIsThis = (text: string) => /^(?:aura,? )?(?:ce (?:e|este) (?:asta|acesta|aceasta|lucrul asta)|ce lucru e(?:ste)?(?: asta)?|recunoaste(?: lucrul| asta)?|ce stii despre asta|ce e cu asta)\s*[?.!]*$/.test(foldText(text).trim());

// ───────── Recunoașterea din poză ─────────

export interface Recognized {
  thing: ThingRecord | null;
  how: "qr" | "serie" | "ai" | "nimic";
  /** Ce se vede în poză, după model. */
  seen?: string;
}
export interface RecognizeDeps {
  qr: (img: Blob) => Promise<string>;
  /** Textul din poză, citit pe dispozitiv. */
  text: (img: Blob) => Promise<string>;
  ask: (img: Blob, list: ThingRecord[]) => Promise<{ i: number; seen: string }>;
}
const bare = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
/** Întâi codul QR, apoi seria, abia la urmă modelul AI. Poza pleacă de pe dispozitiv doar la ultimul pas. */
export async function recognizeThing(img: Blob, list: ThingRecord[], d: RecognizeDeps): Promise<Recognized> {
  const code = /^ap-thing:(.+)$/.exec((await d.qr(img).catch(() => "")).trim())?.[1];
  const byCode = code ? list.find((t) => t.id === code) : undefined;
  if (byCode) return { thing: byCode, how: "qr" };
  if (list.some((t) => bare(t.serial || "").length >= 5)) {
    const text = bare(await d.text(img).catch(() => ""));
    const hit = list.filter((t) => bare(t.serial || "").length >= 5 && text.includes(bare(t.serial!)));
    if (hit.length === 1) return { thing: hit[0]!, how: "serie" };
  }
  if (!list.length) return { thing: null, how: "nimic" };
  const r = await d.ask(img, list);
  return { thing: list[r.i] || null, how: list[r.i] ? "ai" : "nimic", seen: r.seen };
}
const base64 = async (b: Blob) => {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
export const recognizeDeps: RecognizeDeps = {
  qr: async (img) => {
    const Detector = (window as any).BarcodeDetector;
    if (!Detector) return ""; // browserul nu citește coduri: rămân seria și modelul
    return String((await new Detector({ formats: ["qr_code"] }).detect(await createImageBitmap(img)))[0]?.rawValue || "");
  },
  text: async (img) => {
    const { ocrModelsReady, recognizeImageLocally } = await import("./local-ocr");
    return (await ocrModelsReady()) ? (await recognizeImageLocally(img)).text : "";
  },
  ask: async (img, list) => {
    const { shrinkPhoto } = await import("./photo-tools");
    const small = await shrinkPhoto(new File([img], "lucru.jpg", { type: img.type || "image/jpeg" }), 1000);
    const r = await apiFetch("/api/thing-match", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image: await base64(small), mime: small.type, things: list.map((t) => ({ name: t.name, model: t.model, location: t.location, serial: t.serial })) }) });
    const d = await r.json().catch(() => null);
    if (!r.ok) throw new Error(d?.error || "Nu am putut recunoaște lucrul acum.");
    return { i: Number.isInteger(d?.i) ? d.i : -1, seen: String(d?.seen || "") };
  },
};
/** Răspunsul: sigur la cod și serie, „pare a fi” la model. */
export const recognizedText = (r: Recognized) =>
  !r.thing
    ? `Nu recunosc printre lucrurile tale.${r.seen ? ` În poză văd: ${r.seen}.` : ""}`
    : r.how === "ai"
      ? `Pare a fi „${r.thing.name}”, dar nu sunt sigură. E el? ${aboutThing(r.thing)}.`
      : `${aboutThing(r.thing)}. L-am recunoscut după ${r.how === "qr" ? "codul QR" : "serie"}.`;

/** Poza fișei: mică, fără locul unde a fost făcută. */
export async function thumbnail(file: Blob): Promise<string> {
  const { shrinkPhoto } = await import("./photo-tools");
  const f = await shrinkPhoto(new File([file], "poza.jpg", { type: file.type || "image/jpeg" }), 480);
  return `data:${f.type || "image/jpeg"};base64,${await base64(f)}`;
}
