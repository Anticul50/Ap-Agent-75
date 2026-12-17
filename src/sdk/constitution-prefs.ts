/**
 * Constituția pe dispozitiv: completările tale (aplicate la fiecare cerere, sub lege și termenii furnizorilor)
 * și jurnalul refuzurilor ocolite (ce a refuzat un model și cine a răspuns în locul lui).
 */
import { touchStamp } from "../lib/sync-tombstones";

const AMEND_KEY = "ap_constitution_amendments_v1";
const LOG_KEY = "ap_refusal_log_v1";
export const MAX_AMENDMENTS_CHARS = 2000;

export function getAmendments(): string {
  try {
    return (localStorage.getItem(AMEND_KEY) || "").slice(0, MAX_AMENDMENTS_CHARS);
  } catch {
    return "";
  }
}

export function setAmendments(text: string): void {
  try {
    localStorage.setItem(AMEND_KEY, text.slice(0, MAX_AMENDMENTS_CHARS));
    touchStamp("constitution");
  } catch {
    /* ignorăm */
  }
}

export interface RefusalLogEntry {
  at: string;
  request: string;
  notes: string[];
  provider?: string;
}

export function loadRefusalLog(): RefusalLogEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(LOG_KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** Notele serverului care arată o reîncercare constituțională sau o rutare către alt model. */
export function logRefusalIfAny(request: string, notes: unknown, provider?: string): void {
  if (!Array.isArray(notes) || notes.length === 0) return;
  const list = notes.map(String).filter((n) => /refuz|constitu|reîncerc|reincerc|alt model|rutat|deschis/i.test(n));
  if (list.length === 0) return;
  try {
    const next = [{ at: new Date().toISOString(), request: request.slice(0, 200), notes: list, provider }, ...loadRefusalLog()].slice(0, 50);
    localStorage.setItem(LOG_KEY, JSON.stringify(next));
  } catch {
    /* ignorăm */
  }
}

export function clearRefusalLog(): void {
  try {
    localStorage.removeItem(LOG_KEY);
  } catch {
    /* ignorăm */
  }
}

/** Pe server: blocul de completări, curățat. */
export function renderAmendmentsForPrompt(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const t = raw.replace(/\r/g, "").trim().slice(0, MAX_AMENDMENTS_CHARS);
  if (!t) return "";
  return (
    "\n\nCompletările utilizatorului la Constituție (le aplici; rămân sub lege, sub termenii obligatorii ai furnizorilor " +
    "și sub regulile de siguranță ale aplicației, Art. 46 și 60):\n" +
    t
  );
}
