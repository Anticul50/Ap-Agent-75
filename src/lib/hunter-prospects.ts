import { recordTombstone } from "./sync-tombstones";

/**
 * Prospecții Hunter: firmele urmărite, cu etapă, ultimul contact și pasul următor.
 * Stau pe dispozitiv (localStorage). Agentul le primește ca rezumat scurt doar la cererile despre Hunter
 * și le poate actualiza prin acțiunile hunter_save_company / hunter_update_prospect.
 */

export const PROSPECT_STAGES = [
  "identificat",
  "calificat",
  "contactat",
  "discuție",
  "ofertă",
  "negociere",
  "câștigat",
  "pierdut",
] as const;
export type ProspectStage = (typeof PROSPECT_STAGES)[number];

export interface HunterProspect {
  key: string;
  name: string;
  cui?: string;
  stage: ProspectStage;
  lastContact?: string; // YYYY-MM-DD
  nextStep?: string;
  nextDate?: string; // YYYY-MM-DD
  notes: Array<{ at: string; text: string }>;
  updatedAt: string;
}

const KEY = "ap_hunter_prospects_v1";
const SAVED_KEY = "ap_hunter_saved"; // căutările salvate din ecranul Hunter
const MAX_NOTES = 5;

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(s\.?r\.?l\.?|s\.?a\.?|srl|sa)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const cleanCui = (v?: string) => (v || "").replace(/^ro/i, "").replace(/\D/g, "");

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadProspects(): HunterProspect[] {
  try {
    const raw = storage()?.getItem(KEY);
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function saveProspects(list: HunterProspect[]): void {
  try {
    storage()?.setItem(KEY, JSON.stringify(list));
    if (typeof window !== "undefined") window.dispatchEvent(new Event("ap-device-data-changed"));
  } catch {
    /* stocare indisponibilă */
  }
}

export function normalizeStage(raw?: string): ProspectStage | undefined {
  if (!raw) return undefined;
  const f = fold(raw);
  return PROSPECT_STAGES.find((s) => fold(s) === f || f.startsWith(fold(s).slice(0, 5)));
}

/** Găsește un prospect după CUI sau nume (exact, apoi conținut). */
export function findProspect(list: HunterProspect[], nameOrCui: string, exactOnly = false): HunterProspect[] {
  const cui = cleanCui(nameOrCui);
  if (cui.length >= 4) {
    const byCui = list.filter((p) => cleanCui(p.cui) === cui);
    if (byCui.length) return byCui;
  }
  const q = fold(nameOrCui);
  if (!q) return [];
  const exact = list.filter((p) => fold(p.name) === q);
  if (exact.length || exactOnly) return exact;
  return list.filter((p) => fold(p.name).includes(q) || q.includes(fold(p.name)));
}

const today = () => new Date().toISOString().slice(0, 10);

export type ProspectResult = { ok: true; prospect: HunterProspect; created: boolean } | { ok: false; reason: string };

/** Adaugă sau actualizează un prospect. Dacă numele se potrivește cu mai multe firme, nu ghicește. */
export function upsertProspect(input: {
  name?: string;
  cui?: string;
  stage?: string;
  nextStep?: string;
  nextDate?: string;
  note?: string;
  contactedNow?: boolean;
  createIfMissing?: boolean;
}): ProspectResult {
  const list = loadProspects();
  const ident = input.cui || input.name || "";
  if (!ident.trim()) return { ok: false, reason: "lipsește numele sau CUI-ul firmei" };
  // La adăugare: doar potrivire exactă (CUI sau nume), ca „Dacia Service” să nu devină „Dacia”.
  const matches = input.cui && cleanCui(input.cui).length >= 4
    ? findProspect(list, input.cui, true)
    : findProspect(list, ident, Boolean(input.createIfMissing));
  if (matches.length > 1) return { ok: false, reason: `se potrivesc ${matches.length} firme (${matches.map((m) => m.name).join(", ")}); spune CUI-ul` };
  const stage = normalizeStage(input.stage);
  if (input.stage && !stage) return { ok: false, reason: `etapă necunoscută „${input.stage}”` };
  const now = new Date().toISOString();
  let p = matches[0];
  let created = false;
  if (!p) {
    if (!input.createIfMissing) return { ok: false, reason: `firma „${ident}” nu e în lista Hunter` };
    p = {
      key: cleanCui(input.cui) || fold(input.name || ident),
      name: (input.name || ident).trim().slice(0, 120),
      cui: cleanCui(input.cui) || undefined,
      stage: stage || "identificat",
      notes: [],
      updatedAt: now,
    };
    created = true;
  } else {
    p = { ...p, notes: [...p.notes] };
    if (stage) p.stage = stage;
    if (input.cui && !p.cui) p.cui = cleanCui(input.cui);
  }
  if (input.nextStep !== undefined) p.nextStep = input.nextStep.trim().slice(0, 200) || undefined;
  if (input.nextDate !== undefined) p.nextDate = /^\d{4}-\d{2}-\d{2}$/.test(input.nextDate) ? input.nextDate : undefined;
  if (input.contactedNow || (stage && ["contactat", "discuție", "ofertă", "negociere"].includes(stage))) p.lastContact = today();
  if (input.note?.trim()) p.notes = [{ at: now, text: input.note.trim().slice(0, 300) }, ...p.notes].slice(0, MAX_NOTES);
  p.updatedAt = now;
  saveProspects([p, ...list.filter((x) => x.key !== p!.key)]);
  return { ok: true, prospect: p, created };
}

export function removeProspect(key: string): void {
  recordTombstone("hunterProspects", key);
  saveProspects(loadProspects().filter((p) => p.key !== key));
}

function loadSavedLabels(): string[] {
  try {
    const raw = storage()?.getItem(SAVED_KEY);
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.map((s: any) => String(s?.label || s?.companyName || "")).filter(Boolean) : [];
  } catch {
    return [];
  }
}

/**
 * Rezumatul trimis agentului (doar la cererile despre Hunter). Scurt, ca să nu umfle consumul.
 */
export function hunterSnapshot(now: Date = new Date()): string {
  const prospects = loadProspects();
  const saved = loadSavedLabels();
  if (prospects.length === 0 && saved.length === 0) return "";
  const d = now.toISOString().slice(0, 10);
  const counts = PROSPECT_STAGES.map((s) => `${s}: ${prospects.filter((p) => p.stage === s).length}`).join(", ");
  const due = prospects.filter((p) => p.nextDate && p.nextDate <= d && p.stage !== "câștigat" && p.stage !== "pierdut");
  const stale = prospects.filter((p) => {
    if (!p.lastContact || ["câștigat", "pierdut"].includes(p.stage) || p.nextDate) return false;
    return (now.getTime() - new Date(p.lastContact).getTime()) / 86400000 > 7;
  });
  const line = (p: HunterProspect) =>
    `- ${p.name}${p.cui ? ` (CUI ${p.cui})` : ""}: ${p.stage}` +
    (p.lastContact ? `, ultimul contact ${p.lastContact}` : "") +
    (p.nextStep ? `, urmează: ${p.nextStep}${p.nextDate ? ` (${p.nextDate})` : ""}` : "") +
    (p.notes[0] ? `; notă: ${p.notes[0].text}` : "");
  const out = [
    `Data de azi: ${d}. Prospecți Hunter: ${prospects.length} (${counts}).`,
    due.length ? `Cu termen azi sau depășit:\n${due.slice(0, 10).map(line).join("\n")}` : "",
    stale.length ? `Fără pas următor și fără contact de peste 7 zile: ${stale.slice(0, 10).map((p) => p.name).join(", ")}` : "",
    prospects.length ? `Lista (cele mai recente 30):\n${prospects.slice(0, 30).map(line).join("\n")}` : "",
    saved.length ? `Căutări salvate în Hunter (${saved.length}): ${saved.slice(0, 20).join("; ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return out.slice(0, 4000);
}
