/**
 * Modulele Access Power și dosarul fiecăruia: adresă, stadiu, obiectiv, note, pași următori.
 * Stau pe dispozitiv (și se sincronizează ca „modules”). Agentul le citește la cererile despre module
 * și la briefingul de dimineață, și le poate actualiza prin acțiunile module_*.
 *
 * Notă: agentul NU acționează în interiorul aplicațiilor celorlalte module (nu au încă o legătură/API).
 * Aici ține evidența și te ajută să decizi; acțiunile din module rămân la tine sau vin când le legăm.
 */
import { recordTombstone } from "./sync-tombstones";

export interface ApModuleDef {
  id: string;
  name: string;
  desc: string;
  defaultStatus: string;
  aliases: string[];
}

export const AP_MODULES: ApModuleDef[] = [
  { id: "hunter", name: "Hunter", desc: "Discovery • ANAF • Bilanț • Dosar PDF", defaultStatus: "activ", aliases: ["hunter"] },
  { id: "hub", name: "Hub", desc: "Ecosistem & comunitate", defaultStatus: "în lucru", aliases: ["hub", "comunitate"] },
  { id: "agency", name: "Agency", desc: "Servicii, media, publishing", defaultStatus: "idee", aliases: ["agency", "agenție", "agentie", "agenția", "agentia"] },
  { id: "studio", name: "Studio", desc: "Creare, editare, PDF, AI", defaultStatus: "publicat", aliases: ["studio"] },
  { id: "academy", name: "Academy", desc: "Training & educație", defaultStatus: "idee", aliases: ["academy", "academia", "academie"] },
  { id: "etichal-upa", name: "Etichal UPA", desc: "Unități protejate • Instituții & companii", defaultStatus: "în lucru", aliases: ["etichal", "etihal", "etical", "upa"] },
  { id: "accesspower-ai", name: "AccessPower.ai", desc: "Marketplace • 9 categorii", defaultStatus: "în lucru", aliases: ["accesspower.ai", "access power ai", "marketplace"] },
  { id: "magazine", name: "Business Disability Magazine", desc: "Revistă • Business & dizabilitate", defaultStatus: "publicat", aliases: ["magazine", "revista", "revistă", "business disability", "bdm"] },
];

export const MODULE_STATUSES = ["idee", "în lucru", "publicat", "activ", "pe pauză"] as const;

export interface ModuleStep {
  id: string;
  text: string;
  date?: string; // YYYY-MM-DD
  done: boolean;
  doneAt?: string;
}

export interface ModuleState {
  id: string;
  url?: string;
  /** Panoul de administrare / redacția (opțional), ex. https://.../redactie */
  adminUrl?: string;
  status?: string;
  goal?: string;
  notes: Array<{ at: string; text: string }>;
  steps: ModuleStep[];
  updatedAt: string;
}

const KEY = "ap_modules_v1";
const MAX_NOTES = 10;
const MAX_STEPS = 30;

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadModuleStates(): ModuleState[] {
  try {
    const v = JSON.parse(storage()?.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((m) => m && typeof m.id === "string") : [];
  } catch {
    return [];
  }
}

function saveModuleStates(list: ModuleState[]): void {
  try {
    storage()?.setItem(KEY, JSON.stringify(list));
    if (typeof window !== "undefined") window.dispatchEvent(new Event("ap-device-data-changed"));
  } catch {
    /* ignorăm */
  }
}

export function getModuleState(id: string): ModuleState {
  return loadModuleStates().find((m) => m.id === id) || { id, notes: [], steps: [], updatedAt: "" };
}

function put(state: ModuleState): ModuleState {
  const next = { ...state, updatedAt: new Date().toISOString() };
  saveModuleStates([next, ...loadModuleStates().filter((m) => m.id !== state.id)]);
  return next;
}

/** Găsește modulul după nume sau poreclă („revista”, „etichal”, „upa”). */
export function findModule(text: string): ApModuleDef | undefined {
  const q = fold(text || "").trim();
  if (!q) return undefined;
  return (
    AP_MODULES.find((m) => fold(m.name) === q || m.id === q || m.aliases.some((a) => fold(a) === q)) ||
    AP_MODULES.find((m) => m.aliases.some((a) => new RegExp(`(^|[^a-z0-9])${fold(a).replace(/[.]/g, "\\.")}([^a-z0-9]|$)`).test(q)))
  );
}

/** Modulele pomenite într-un text (pentru a decide dacă intră în context). */
export function modulesMentioned(text: string): ApModuleDef[] {
  const q = ` ${fold(text || "")} `;
  return AP_MODULES.filter((m) => m.aliases.some((a) => new RegExp(`[^a-z0-9]${fold(a).replace(/[.]/g, "\\.")}[^a-z0-9]`).test(q)));
}

export function updateModuleInfo(id: string, patch: { url?: string; adminUrl?: string; status?: string; goal?: string }): ModuleState {
  const s = getModuleState(id);
  if (patch.url !== undefined) s.url = /^https:\/\//.test(patch.url.trim()) ? patch.url.trim().slice(0, 300) : undefined;
  if (patch.adminUrl !== undefined) s.adminUrl = /^https:\/\//.test(patch.adminUrl.trim()) ? patch.adminUrl.trim().slice(0, 300) : undefined;
  if (patch.status !== undefined) s.status = patch.status.trim().slice(0, 40) || undefined;
  if (patch.goal !== undefined) s.goal = patch.goal.trim().slice(0, 300) || undefined;
  return put(s);
}

export function addModuleNote(id: string, text: string): ModuleState | null {
  const t = text.trim().slice(0, 400);
  if (!t) return null;
  const s = getModuleState(id);
  s.notes = [{ at: new Date().toISOString(), text: t }, ...s.notes].slice(0, MAX_NOTES);
  return put(s);
}

export function addModuleStep(id: string, text: string, date?: string): ModuleState | null {
  const t = text.trim().slice(0, 200);
  if (!t) return null;
  const s = getModuleState(id);
  const step: ModuleStep = {
    id: `st_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    text: t,
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined,
    done: false,
  };
  // Pașii terminați vechi ies primii când lista se umple.
  const open = s.steps.filter((x) => !x.done);
  const done = s.steps.filter((x) => x.done);
  s.steps = [step, ...open, ...done].slice(0, MAX_STEPS);
  return put(s);
}

export type StepResult = { ok: true; step: ModuleStep } | { ok: false; reason: string };

/** Bifează un pas după text (o singură potrivire), ca la sarcini. */
export function completeModuleStep(id: string, textOrId: string): StepResult {
  const s = getModuleState(id);
  const q = fold(textOrId).trim();
  const open = s.steps.filter((x) => !x.done);
  const matches = open.filter((x) => x.id === textOrId || fold(x.text).includes(q) || (q.length > 3 && q.includes(fold(x.text))));
  if (matches.length === 0) return { ok: false, reason: `nu am găsit pasul „${textOrId}”` };
  if (matches.length > 1) return { ok: false, reason: `se potrivesc ${matches.length} pași; spune-l mai exact` };
  const now = new Date().toISOString();
  s.steps = s.steps.map((x) => (x.id === matches[0]!.id ? { ...x, done: true, doneAt: now } : x));
  put(s);
  return { ok: true, step: { ...matches[0]!, done: true, doneAt: now } };
}

export function removeModuleStep(id: string, stepId: string): void {
  const s = getModuleState(id);
  s.steps = s.steps.filter((x) => x.id !== stepId);
  put(s);
}

export function clearModuleState(id: string): void {
  recordTombstone("modules", id);
  saveModuleStates(loadModuleStates().filter((m) => m.id !== id));
}

/** Rezumatul pentru agent: doar modulele cu ceva în dosar, scurt. */
export function modulesSnapshot(onlyIds?: string[], now: Date = new Date()): string {
  const today = now.toISOString().slice(0, 10);
  const states = loadModuleStates();
  const lines: string[] = [];
  for (const def of AP_MODULES) {
    if (def.id === "hunter") continue; // Hunter are rezumatul lui
    if (onlyIds && !onlyIds.includes(def.id)) continue;
    const s = states.find((x) => x.id === def.id);
    const status = s?.status || def.defaultStatus;
    const open = (s?.steps || []).filter((x) => !x.done);
    const due = open.filter((x) => x.date && x.date <= today);
    const parts = [`${def.name} (${status})`];
    if (s?.url || s?.adminUrl) parts.push(`se poate deschide${s?.adminUrl ? " (și administrarea)" : ""} cu open_module`);
    if (s?.goal) parts.push(`obiectiv: ${s.goal}`);
    if (open.length) parts.push(`pași deschiși: ${open.slice(0, 5).map((x) => x.text + (x.date ? ` [${x.date}]` : "")).join("; ")}`);
    if (due.length) parts.push(`CU TERMEN AZI SAU DEPĂȘIT: ${due.map((x) => x.text).join("; ")}`);
    if (s?.notes[0]) parts.push(`ultima notă: ${s.notes[0].text}`);
    lines.push(`- ${parts.join(" · ")}`);
  }
  return lines.length ? `Data de azi: ${today}. Modulele Access Power:\n${lines.join("\n")}`.slice(0, 3000) : "";
}

/** Adresa de deschis pentru un modul: aplicația sau administrarea. */
export function moduleOpenUrl(id: string, target: "app" | "admin" = "app"): string | undefined {
  const s = getModuleState(id);
  return target === "admin" ? s.adminUrl || s.url : s.url;
}
