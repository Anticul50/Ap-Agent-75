/**
 * Ecranul făcut pe loc. Modelul alege doar PIESELE și de unde se iau datele; cifrele, listele și tabelele le pune aplicația din datele tale.
 * Nu trece nimic din afara listei de piese: nici HTML, nici cod, nici linkuri sau imagini. Butoanele trimit doar acțiuni existente, cu aceleași confirmări.
 */
import { classifyAction } from "../sdk/action-policy";
import { apiFetch } from "./access-key";
import type { AgentAction, CalendarEvent, Reminder, Task } from "./agent-types";
import { fmtLei, type FinanceEntry } from "./finance";
import { foldText, localList, newId } from "./local-list";
import type { SiteOffer } from "./site-offer";
import { dayOf, dayText, itemText, type ThingRecord } from "./things";

export const SOURCES = { tasks: "Sarcini", reminders: "Mementouri", calendar: "Calendar", things: "Lucrurile mele", offers: "Oferte", invoices: "Facturi neîncasate", money: "Venituri și cheltuieli", conversation: "Conversație" } as const;
export type Source = keyof typeof SOURCES;
export type Piece =
  | { type: "heading" | "text"; text: string }
  | { type: "checklist"; label: string; items: string[] }
  | { type: "data"; label: string; source: Source; view: "list" | "table" | "number" | "chart"; period?: Period; query?: string }
  | { type: "field" | "date"; name: string; label: string }
  | { type: "choice"; name: string; label: string; options: string[] }
  | { type: "slider"; name: string; label: string; min: number; max: number }
  | { type: "button"; label: string; action: AgentAction };
export type Period = "azi" | "maine" | "saptamana" | "luna";
export interface ScreenPlan {
  title: string;
  pieces: Piece[];
}
export interface SavedScreen {
  id: string;
  query: string;
  plan: ScreenPlan;
  updatedAt: string;
}
export const MAX_PIECES = 30;
/** Se păstrează ecranul gol, nu și datele: la redeschidere sunt proaspete. */
export const savedScreens = localList<SavedScreen>("ap_saved_screens_v1", 20, (s) => typeof s?.id === "string" && Array.isArray(s?.plan?.pieces));

const BAD = /https?:|www\.|javascript:|data:|<\/?[a-z!]|\bon\w+\s*=/i;
class Refused extends Error {}
const say = (v: unknown, max: number, need = true): string => {
  const s = typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim().slice(0, max) : "";
  if (BAD.test(s)) throw new Refused("Ecranul cerea linkuri sau cod.");
  if (need && !s) throw new Refused("Ecranul avea o piesă goală.");
  return s;
};
const name = (v: unknown) => {
  const s = String(v ?? "");
  if (!/^[a-z][a-z0-9_]{0,30}$/i.test(s)) throw new Refused("Ecranul avea un câmp fără nume.");
  return s;
};
/** Acțiuni care nu au ce căuta pe un buton făcut de model. */
const NEVER = new Set(["screen_make", "autonomy_set", "grant_permission", "mcp_call", "clear_chat"]);
function action(v: any): AgentAction {
  const type = String(v?.type || "");
  if (NEVER.has(type) || classifyAction({ type } as AgentAction) === "blocked") throw new Refused(`Butonul cerea o acțiune necunoscută: ${type.slice(0, 40)}.`);
  const out: Record<string, string> = { type };
  for (const [k, x] of Object.entries(v)) if (k !== "type" && /^[a-zA-Z]{2,24}$/.test(k) && (typeof x === "string" || typeof x === "number")) out[k] = String(x).slice(0, 1000);
  return out as unknown as AgentAction;
}

/** Aruncă o eroare la orice piesă care nu e în listă. */
export function readPlan(raw: any): ScreenPlan {
  const list = raw?.pieces;
  if (!Array.isArray(list) || !list.length) throw new Refused("Nu am primit un ecran bun.");
  if (list.length > MAX_PIECES) throw new Refused(`Ecranul are mai mult de ${MAX_PIECES} de piese.`);
  const pieces = list.map((p: any): Piece => {
    switch (p?.type) {
      case "heading":
      case "text":
        return { type: p.type, text: say(p.text, 400) };
      case "checklist":
        return { type: "checklist", label: say(p.label, 80), items: (Array.isArray(p.items) ? p.items : []).slice(0, 20).map((x: unknown) => say(x, 160)) };
      case "data": {
        if (!Object.hasOwn(SOURCES, p.source)) throw new Refused("Ecranul cerea date dintr-un loc necunoscut.");
        const view = ["list", "table", "number", "chart"].includes(p.view) ? p.view : "list";
        return { type: "data", source: p.source, view, label: say(p.label, 80, false) || SOURCES[p.source as Source], ...(["azi", "maine", "saptamana", "luna"].includes(p.period) ? { period: p.period } : {}), ...(p.query ? { query: say(p.query, 80, false) } : {}) };
      }
      case "field":
      case "date":
        return { type: p.type, name: name(p.name), label: say(p.label, 80) };
      case "choice": {
        const options = (Array.isArray(p.options) ? p.options : []).slice(0, 12).map((x: unknown) => say(x, 80));
        if (options.length < 2) throw new Refused("O alegere are nevoie de cel puțin două variante.");
        return { type: "choice", name: name(p.name), label: say(p.label, 80), options };
      }
      case "slider": {
        const min = Number(p.min);
        const max = Number(p.max);
        if (!(max > min)) throw new Refused("Glisorul nu avea limite bune.");
        return { type: "slider", name: name(p.name), label: say(p.label, 80), min, max };
      }
      case "button":
        return { type: "button", label: say(p.label, 60), action: action(p.action) };
      default:
        throw new Refused(`Piesă necunoscută: ${String(p?.type).slice(0, 40)}.`);
    }
  });
  return { title: say(raw.title, 80), pieces };
}

/** Câmpurile completate intră în acțiune: „{{suma}}”. */
export const fillAction = (a: AgentAction, values: Record<string, string>): AgentAction =>
  Object.fromEntries(Object.entries(a).map(([k, v]) => [k, k !== "type" && typeof v === "string" ? v.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, n) => values[n] || "") : v])) as unknown as AgentAction;
export const missingFields = (a: AgentAction, values: Record<string, string>): string[] => [...JSON.stringify(a).matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]!).filter((n) => !values[n]?.trim());

// ───────── Datele tale ─────────

export interface ScreenSources {
  tasks: Task[];
  reminders: Reminder[];
  calendar: CalendarEvent[];
  things: ThingRecord[];
  offers: SiteOffer[];
  finance: FinanceEntry[];
  messages: Array<{ role: string; text: string }>;
}
export interface DataRows {
  columns: string[];
  rows: string[][];
  /** Suma, unde are sens (facturi, bani). */
  total?: number;
}
const when = (iso?: string) => (iso ? `${dayText(iso)}${/T\d/.test(iso) ? `, ${iso.slice(11, 16)}` : ""}` : "");
const isoDay = (s?: string) => (/^\d{4}-\d{2}-\d{2}/.test(s || "") ? s!.slice(0, 10) : "");
/** Termenul unei sarcini poate fi și un cuvânt: „Astăzi”. */
const taskDay = (s: string | undefined, today: string) => isoDay(s) || (/^(?:azi|astazi)$/.test(foldText(s || "").trim()) ? today : "");
export function periodDays(p: Period | undefined, now: Date): [string, string] | null {
  if (!p) return null;
  const d = (n: number) => dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
  if (p === "azi") return [d(0), d(0)];
  if (p === "maine") return [d(1), d(1)];
  if (p === "saptamana") return [d(0), d(6)];
  return [dayOf(new Date(now.getFullYear(), now.getMonth(), 1)), dayOf(new Date(now.getFullYear(), now.getMonth() + 1, 0))];
}
const roots = (s: string) => foldText(s).split(/[^a-z0-9]+/).filter((w) => w.length > 2).map((w) => (w.length > 4 ? w.slice(0, Math.max(4, w.length - 2)) : w));

export function rowsFor(p: Extract<Piece, { type: "data" }>, s: ScreenSources, now = new Date()): DataRows {
  const range = periodDays(p.period, now);
  const today = dayOf(now);
  const need = roots(p.query || "");
  type Row = { day: string; cells: string[]; amount?: number };
  // Sarcinile și facturile trecute de termen rămân vizibile la „azi”: sunt tot de făcut.
  const late = p.source === "tasks" || p.source === "invoices";
  const pick = (rows: Row[]) =>
    rows
      .filter((r) => !range || (r.day && ((r.day >= range[0] && r.day <= range[1]) || (late && p.period === "azi" && r.day < today))))
      .filter((r) => !need.length || need.some((w) => roots(r.cells.join(" ")).some((x) => x.startsWith(w) || w.startsWith(x))))
      .sort((a, b) => (a.day || "9").localeCompare(b.day || "9"));
  let columns: string[] = [];
  let rows: Row[] = [];
  switch (p.source) {
    case "tasks":
      columns = ["Sarcină", "Termen", "Prioritate"];
      rows = pick(s.tasks.filter((t) => !t.completed).map((t) => ({ day: taskDay(t.dueDate, today), cells: [t.title, isoDay(t.dueDate) ? when(t.dueDate) : t.dueDate || "fără termen", t.priority] })));
      break;
    case "reminders":
      columns = ["Memento", "Când"];
      rows = pick(s.reminders.filter((r) => r.active && !(r.fired && r.repeat === "once")).map((r) => ({ day: r.repeat === "once" ? isoDay(r.remindAt) : isoDay(r.remindAt) < today ? today : isoDay(r.remindAt), cells: [r.title, r.repeat === "once" ? when(r.remindAt) : `${r.repeat === "daily" ? "zilnic" : "în zilele lucrătoare"}, ${r.remindAt.slice(11, 16)}`] })));
      break;
    case "calendar":
      columns = ["Eveniment", "Când", "Unde"];
      rows = pick(s.calendar.filter((e) => isoDay(e.startIso) >= today || range).map((e) => ({ day: isoDay(e.startIso), cells: [e.title, when(e.startIso), e.location || "nu am"] })));
      break;
    case "things":
      columns = ["Lucru", "Ultima dată", "Garanție", "Verificare"];
      rows = pick(s.things.map((t) => ({ day: t.nextCheck || t.warranty || "", cells: [t.name, t.history[0] ? itemText(t.history[0]) : "nu am", dayText(t.warranty) || "nu am", dayText(t.nextCheck) || "nu am"] })));
      break;
    case "offers":
      columns = ["Client", "Site", "Făcută"];
      rows = pick(s.offers.map((o) => ({ day: isoDay(o.updatedAt), cells: [o.client || "nu am", o.audit.host, when(isoDay(o.updatedAt))] })));
      break;
    case "invoices":
      columns = ["Client", "Sumă", "Termen"];
      rows = pick(s.finance.filter((f) => f.kind === "factura" && !f.paid).map((f) => ({ day: isoDay(f.dueDate || f.date), amount: f.amount, cells: [f.party, fmtLei(f.amount), f.dueDate ? when(f.dueDate) : "nu am"] })));
      break;
    case "money":
      columns = ["Ce", "Sumă", "Data"];
      rows = pick(s.finance.filter((f) => f.kind !== "factura").map((f) => ({ day: isoDay(f.date), amount: f.kind === "cheltuiala" ? -f.amount : f.amount, cells: [f.party || f.note || f.category || "fără nume", `${f.kind === "cheltuiala" ? "-" : "+"}${fmtLei(f.amount)}`, when(f.date)] })));
      break;
    case "conversation":
      columns = ["Cine", "Ce a spus"];
      rows = need.length ? pick(s.messages.filter((m) => m.text.trim() && !m.text.startsWith("[")).map((m) => ({ day: "", cells: [m.role === "user" ? "Tu" : "Aura", m.text.replace(/\s+/g, " ").slice(0, 200)] }))).slice(-6) : [];
      if (range) rows = [];
  }
  return { columns, rows: rows.slice(0, 40).map((r) => r.cells), ...(rows.some((r) => r.amount !== undefined) ? { total: Math.round(rows.reduce((a, r) => a + (r.amount || 0), 0) * 100) / 100 } : {}) };
}

// ───────── Cum se face ─────────

/** „Ziua de azi” nu are nevoie de model. */
export const todayPlan: ScreenPlan = {
  title: "Ziua de azi",
  pieces: [
    { type: "data", source: "calendar", view: "list", period: "azi", label: "Întâlniri" },
    { type: "data", source: "reminders", view: "list", period: "azi", label: "Mementouri" },
    { type: "data", source: "tasks", view: "list", period: "azi", label: "Sarcini cu termen azi sau trecut" },
    { type: "data", source: "tasks", view: "number", label: "Sarcini deschise în total" },
  ],
};
/** Fără AI: tot ce am despre subiect, din fiecare loc în care chiar există ceva. */
export function plainPlan(query: string, s: ScreenSources, now = new Date()): ScreenPlan {
  const subject = query.replace(/^(?:[iî]nt[aâ]lnirea|discu[tț]ia|proiectul|clientul)\s+(?:cu\s+)?/i, "").trim() || query;
  const pieces = (Object.keys(SOURCES) as Source[]).map((source) => ({ type: "data" as const, source, view: "table" as const, label: SOURCES[source], query: subject })).filter((p) => rowsFor(p, s, now).rows.length);
  return { title: query.slice(0, 80), pieces: pieces.length ? pieces : [{ type: "text", text: `Nu am date despre „${subject}” în sarcini, mementouri, calendar, lucruri, oferte, bani sau conversație.` }] };
}
export async function planScreen(query: string, s: ScreenSources, now = new Date()): Promise<{ plan: ScreenPlan; note: string }> {
  if (/^(?:ziua|ziua de azi|azi|programul (?:de|pe) azi)$/.test(foldText(query).trim())) return { plan: todayPlan, note: "" };
  try {
    const have = (Object.keys(SOURCES) as Source[]).filter((k) => k !== "conversation").map((k) => `${k}: ${rowsFor({ type: "data", source: k, view: "list", label: "" }, s, now).rows.length}`);
    const r = await apiFetch("/api/screen-plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, have, today: dayOf(now) }) });
    const d = await r.json().catch(() => null);
    if (!r.ok) throw new Error(d?.error || "Modelul AI nu răspunde");
    return { plan: readPlan(d), note: "" };
  } catch (e: any) {
    return { plan: plainPlan(query, s, now), note: `Făcut fără AI, doar cu ce am găsit. ${e?.message || ""}`.trim() };
  }
}

export function keepScreen(query: string, plan: ScreenPlan): SavedScreen {
  const old = savedScreens.get().find((x) => foldText(x.query) === foldText(query));
  const next: SavedScreen = { id: old?.id || newId(), query, plan, updatedAt: new Date().toISOString() };
  savedScreens.set([next, ...savedScreens.get().filter((x) => x.id !== next.id)].slice(0, 20));
  return next;
}
export const findSaved = (query: string) => savedScreens.get().find((x) => foldText(x.query) === foldText(query) || foldText(x.plan.title) === foldText(query));

export function parseScreenCommand(raw: string): AgentAction | null {
  const t = raw.trim().replace(/[?!.]+$/, "");
  if (/^(?:arat[ăa](?:-mi)? |deschide )?(?:ecranul cu )?ziua de (?:azi|ast[ăa]zi)$/i.test(t)) return { type: "screen_make", query: "ziua de azi" };
  const m = /^(?:te rog |aura,? )?(?:(?:f[ăa]|creeaz[ăa]|preg[ăa]te[sș]te|deschide)(?:-mi)? )?(?:un )?ecran(?:ul)? (?:pentru|cu|despre|de) (.{3,160})$/i.exec(t);
  return m ? { type: "screen_make", query: m[1]!.trim() } : null;
}

export function parseScreenVoiceCommand(raw: string): { reply: string; action: any } | null {
  const norm = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[.!?]+$/, "")
    .trim();

  if (/^(?:fa-mi|fa|creeaza|arata-mi|arata|deschide)\s+(?:un\s+)?ecran(?:\s+pentru)?\s+(.+)$/.test(norm)) {
    const m = /^(?:fa-mi|fa|creeaza|arata-mi|arata|deschide)\s+(?:un\s+)?ecran(?:\s+pentru)?\s+(.+)$/.exec(norm);
    const q = m ? m[1]!.trim() : "";
    return {
      reply: `Îți pregătesc ecranul pentru „${q}”.`,
      action: { type: "screen_make", query: q, title: `Ecran pentru ${q}` },
    };
  }

  if (/^(?:arata-mi|arata|prezinta-mi)\s+(?:ziua|ziua de azi)$/.test(norm)) {
    return {
      reply: "Îți afișez ecranul zilei de azi.",
      action: { type: "screen_make", query: "ziua de azi", title: "Ziua de azi - Sinteză" },
    };
  }

  if (/^ecran\s+pentru\s+(.+)$/.test(norm)) {
    const m = /^ecran\s+pentru\s+(.+)$/.exec(norm);
    const q = m ? m[1]!.trim() : "";
    return {
      reply: `Îți deschid ecranul pentru „${q}”.`,
      action: { type: "screen_make", query: q, title: `Ecran pentru ${q}` },
    };
  }

  return null;
}

