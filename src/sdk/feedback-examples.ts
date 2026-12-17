/**
 * Exemple din lucrul real, cu acordul utilizatorului (Specificația de antrenare, §2–§3).
 *
 * Reguli:
 *  - fiecare exemplu are O SINGURĂ destinație: evaluare, antrenare sau nimic.
 *    Astfel, un caz de evaluare nu ajunge niciodată în antrenare (§1 „Evaluare”).
 *  - acordul de a păstra exemplul e separat de acordul de a-l folosi la antrenare (§2).
 *  - nimic nu pleacă din aplicație automat: exportul e manual (fișier JSONL).
 *  - retragerea: ștergerea unui exemplu îl scoate din orice export viitor; dacă intrase deja
 *    într-o antrenare, trebuie refăcut adaptorul (vezi docs/EVALUARE_SI_ANTRENARE.md, §6).
 */

import { recordTombstone } from "../lib/sync-tombstones";

export type FeedbackVerdict = "bun" | "slab";
export type FeedbackDestination = "evaluare" | "antrenare" | "nimic";
export type FeedbackScope = "doar-aici" | "proiect" | "general";

export interface FeedbackExample {
  id: string;
  createdAt: string;
  /** Proveniența: lucru real, în aplicație. Cazurile sintetice stau în eval/cases.jsonl. */
  provenance: "lucru-real";
  validatedByUser: true;
  language: "ro";
  verdict: FeedbackVerdict;
  /** Cererea utilizatorului (textul mesajului anterior). */
  request: string;
  /** Răspunsul dat de agent, așa cum a fost. */
  response: string;
  /** Cine a răspuns (Constituția, Art. 48), dacă se știe. */
  engineNote?: string;
  /** Cum trebuia să arate răspunsul (opțional). */
  betterAnswer?: string;
  /** De ce: motivul alegerii sau regula. */
  reason?: string;
  scope: FeedbackScope;
  project?: string;
  destination: FeedbackDestination;
  /** Acord separat pentru antrenare (§2). Fără el, destinația nu poate fi „antrenare”. */
  trainingConsent: boolean;
}

const KEY = "ap_feedback_examples_v1";
const MAX_EXAMPLES = 500;
const MAX_FIELD = 6000;

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadFeedbackExamples(): FeedbackExample[] {
  try {
    const raw = storage()?.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveAll(list: FeedbackExample[]): boolean {
  try {
    storage()?.setItem(KEY, JSON.stringify(list.slice(0, MAX_EXAMPLES)));
    return true;
  } catch {
    return false;
  }
}

const clip = (s: string | undefined) => (s ? s.slice(0, MAX_FIELD) : undefined);

export function addFeedbackExample(input: Omit<FeedbackExample, "id" | "createdAt" | "provenance" | "validatedByUser" | "language">): FeedbackExample | null {
  // Acordul pentru antrenare e obligatoriu pentru destinația „antrenare”.
  const destination: FeedbackDestination = input.destination === "antrenare" && !input.trainingConsent ? "evaluare" : input.destination;
  const ex: FeedbackExample = {
    ...input,
    destination,
    request: clip(input.request) || "",
    response: clip(input.response) || "",
    betterAnswer: clip(input.betterAnswer?.trim()) || undefined,
    reason: clip(input.reason?.trim()) || undefined,
    id: `fb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    provenance: "lucru-real",
    validatedByUser: true,
    language: "ro",
  };
  return saveAll([ex, ...loadFeedbackExamples()]) ? ex : null;
}

export function removeFeedbackExample(id: string): void {
  recordTombstone("feedback", id);
  saveAll(loadFeedbackExamples().filter((e) => e.id !== id));
}

export function countByDestination(list: FeedbackExample[] = loadFeedbackExamples()): Record<FeedbackDestination, number> {
  const out: Record<FeedbackDestination, number> = { evaluare: 0, antrenare: 0, nimic: 0 };
  for (const e of list) out[e.destination] = (out[e.destination] || 0) + 1;
  return out;
}

/**
 * Export JSONL pentru o singură destinație. „nimic” nu se exportă niciodată.
 * Pentru antrenare: doar exemplele cu acord explicit.
 */
export function exportJsonl(destination: "evaluare" | "antrenare", list: FeedbackExample[] = loadFeedbackExamples()): string {
  return list
    .filter((e) => e.destination === destination && (destination !== "antrenare" || e.trainingConsent))
    .map((e) => JSON.stringify(e))
    .join("\n");
}
