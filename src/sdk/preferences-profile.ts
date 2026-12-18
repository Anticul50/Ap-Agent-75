/**
 * Profilul de preferințe aprobate (Specificația de antrenare, §1 „Reguli și profil aprobat”).
 *
 * O preferință intră aici DOAR când utilizatorul o confirmă și alege unde se aplică:
 *  - "proiect": doar când proiectul activ are același nume;
 *  - "general": peste tot.
 * O corecție „doar aici” NU devine preferință (rămâne cel mult ca exemplu de evaluare).
 * Se aplică imediat, prin context; nu e antrenare și nu schimbă modelul.
 */

import { recordTombstone, touchStamp } from "../lib/sync-tombstones";

export type PreferenceScope = "proiect" | "general";

export interface ApprovedPreference {
  id: string;
  text: string;
  scope: PreferenceScope;
  /** Numele proiectului, pentru scope = "proiect". */
  project?: string;
  createdAt: string;
  /** De unde vine: o corecție la un răspuns sau adăugată manual. */
  source: "corectie" | "manual";
}

const PREFS_KEY = "ap_preferences_v1";
const PROJECT_KEY = "ap_active_project_v1";
export const MAX_PREFERENCE_CHARS = 300;
const MAX_PREFERENCES_IN_PROMPT = 40;

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadPreferences(): ApprovedPreference[] {
  try {
    const raw = storage()?.getItem(PREFS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((p) => p && typeof p.text === "string" && p.text.trim()) : [];
  } catch {
    return [];
  }
}

function savePreferences(list: ApprovedPreference[]): void {
  try {
    storage()?.setItem(PREFS_KEY, JSON.stringify(list));
    if (typeof window !== "undefined") window.dispatchEvent(new Event("ap-device-data-changed"));
  } catch {
    /* stocare indisponibilă: preferința se pierde, aplicația merge mai departe */
  }
}

export function addPreference(input: { text: string; scope: PreferenceScope; project?: string; source?: ApprovedPreference["source"] }): ApprovedPreference | null {
  const text = input.text.trim().slice(0, MAX_PREFERENCE_CHARS);
  if (!text) return null;
  const project = input.scope === "proiect" ? (input.project || getActiveProject()).trim() : undefined;
  if (input.scope === "proiect" && !project) return null;
  const list = loadPreferences();
  // Aceeași regulă, același domeniu: nu o dublăm.
  const dup = list.find((p) => p.text.toLowerCase() === text.toLowerCase() && p.scope === input.scope && (p.project || "") === (project || ""));
  if (dup) return dup;
  const pref: ApprovedPreference = {
    id: `pref_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    text,
    scope: input.scope,
    project,
    createdAt: new Date().toISOString(),
    source: input.source || "corectie",
  };
  savePreferences([pref, ...list]);
  return pref;
}

export function removePreference(id: string): void {
  recordTombstone("preferences", id);
  savePreferences(loadPreferences().filter((p) => p.id !== id));
}

export function getActiveProject(): string {
  try {
    return (storage()?.getItem(PROJECT_KEY) || "").trim();
  } catch {
    return "";
  }
}

export function setActiveProject(name: string): void {
  try {
    storage()?.setItem(PROJECT_KEY, name.trim().slice(0, 80));
    touchStamp("activeProject");
  } catch {
    /* ignorăm */
  }
}

/** Preferințele care se aplică acum: generale + cele ale proiectului activ. */
export function preferencesForTurn(list: ApprovedPreference[] = loadPreferences(), project: string = getActiveProject()): string[] {
  const p = project.trim().toLowerCase();
  return list
    .filter((x) => x.scope === "general" || (p && x.scope === "proiect" && (x.project || "").trim().toLowerCase() === p))
    .slice(0, MAX_PREFERENCES_IN_PROMPT)
    .map((x) => (x.scope === "proiect" ? `[proiect ${x.project}] ${x.text}` : x.text));
}

/** Pe server: curăță ce vine de la aplicație și face blocul pentru instrucțiuni. */
export function renderPreferencesForPrompt(raw: unknown): string {
  if (!Array.isArray(raw)) return "";
  const items = raw
    .filter((x): x is string => typeof x === "string")
    .map((x) => x.replace(/\s+/g, " ").trim().slice(0, MAX_PREFERENCE_CHARS))
    .filter(Boolean)
    .slice(0, MAX_PREFERENCES_IN_PROMPT);
  if (items.length === 0) return "";
  return (
    "\n\nPreferințe aprobate de utilizator (confirmate de el; aplică-le, dar nu inventa altele și nu le extinde peste ce spun; " +
    "dacă una intră în conflict cu legea sau cu siguranța, spune asta):\n" +
    items.map((t) => `- ${t}`).join("\n")
  );
}
