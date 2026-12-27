/**
 * Răspuns prin vibrații, fără sunet și fără ecran.
 * Vibrația însoțește mereu textul și notificările — nu le înlocuiește.
 * Respectă orele de liniște din ap_bg_listen_v1, cu excepția semnalului „urgent”.
 */
import { useSyncExternalStore } from "react";
import { inQuietHours } from "../platform/native-bridge";
import { foldText, localList } from "./local-list";

export type HapticKind = "yes" | "no" | "urgent" | "confirm" | "message" | "done";
export type HapticIntensity = "low" | "medium" | "high";
export type VipPatternId = "p1" | "p2" | "p3" | "p4" | "p5";

export const MAX_VIP_PEOPLE = 5;
export const HAPTICS_STORAGE_KEY = "ap_haptics_v1";

export interface HapticModel {
  kind: HapticKind;
  label: string;
  rhythm: string;
  /** Durate în milisecunde: [vibrație, pauză, vibrație, ...]. */
  timings: readonly number[];
}

export interface VipPattern {
  id: VipPatternId;
  label: string;
  rhythm: string;
  timings: readonly number[];
}

export interface VipPerson {
  id: string;
  name: string;
  patternId: VipPatternId;
}

export interface HapticsPrefs {
  id: "haptics";
  /** Implicit oprit, ca telefonul să nu vibreze neașteptat. */
  enabled: boolean;
  intensity: HapticIntensity;
  /** Cel mult 5 persoane alese, fiecare cu model propriu de vibrație. */
  people: VipPerson[];
  updatedAt: string;
}

export const HAPTIC_MODELS: readonly HapticModel[] = [
  { kind: "yes", label: "Da", rhythm: "O bătaie scurtă și fermă", timings: [75] },
  { kind: "no", label: "Nu", rhythm: "Două bătăi scurte și rapide", timings: [65, 80, 65] },
  { kind: "urgent", label: "Urgent", rhythm: "Trei bătăi rapide, pauză, apoi două lungi (memento-uri la oră; trece și peste orele de liniște)", timings: [90, 65, 90, 65, 90, 170, 150, 70, 150] },
  { kind: "confirm", label: "Așteaptă „da”-ul tău", rhythm: "Una scurtă, apoi una lungă", timings: [70, 110, 240] },
  { kind: "message", label: "Ți-a scris cineva", rhythm: "Două bătăi potrivite, cu pauză clară", timings: [110, 150, 110] },
  { kind: "done", label: "Am terminat", rhythm: "Una lungă, apoi una scurtă", timings: [230, 100, 80] },
] as const;

export const VIP_PATTERNS: readonly VipPattern[] = [
  { id: "p1", label: "Model 1 — trei bătăi scurte", rhythm: "Trei bătăi scurte, egale", timings: [60, 75, 60, 75, 60] },
  { id: "p2", label: "Model 2 — două scurte, una lungă", rhythm: "Două scurte urmate de una lungă", timings: [65, 85, 65, 85, 220] },
  { id: "p3", label: "Model 3 — două bătăi lungi", rhythm: "Două bătăi lungi, calme", timings: [210, 140, 210] },
  { id: "p4", label: "Model 4 — una lungă, două scurte", rhythm: "Una lungă urmată de două scurte", timings: [220, 90, 65, 80, 65] },
  { id: "p5", label: "Model 5 — două perechi scurte", rhythm: "Două bătăi scurte, pauză, încă două scurte", timings: [60, 70, 60, 190, 60, 70, 60] },
] as const;

export const INTENSITY_OPTIONS: readonly { value: HapticIntensity; label: string }[] = [
  { value: "low", label: "Ușoară" },
  { value: "medium", label: "Medie" },
  { value: "high", label: "Puternică" },
] as const;

const INTENSITY_AMPLITUDE: Record<HapticIntensity, number> = {
  low: 90,
  medium: 175,
  high: 255,
};

const INTENSITY_DURATION_SCALE: Record<HapticIntensity, number> = {
  low: 0.72,
  medium: 1,
  high: 1.3,
};

export const DEFAULT_HAPTICS: HapticsPrefs = {
  id: "haptics",
  enabled: false,
  intensity: "medium",
  people: [],
  updatedAt: "",
};

const VALID_INTENSITIES = new Set<HapticIntensity>(["low", "medium", "high"]);
const VALID_VIP_PATTERNS = new Set<VipPatternId>(["p1", "p2", "p3", "p4", "p5"]);

function sanitizePeople(raw: unknown): VipPerson[] {
  if (!Array.isArray(raw)) return [];
  const out: VipPerson[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (out.length >= MAX_VIP_PEOPLE) break;
    if (!item || typeof item !== "object") continue;
    const rec = item as Partial<VipPerson>;
    const name = String(rec.name || "").trim().slice(0, 60);
    const key = foldText(name);
    if (!name || !key || seen.has(key)) continue;
    seen.add(key);
    const patternId: VipPatternId = VALID_VIP_PATTERNS.has(rec.patternId as VipPatternId)
      ? (rec.patternId as VipPatternId)
      : VIP_PATTERNS[out.length % VIP_PATTERNS.length]!.id;
    const id = String(rec.id || "").trim() || `vip_${out.length + 1}_${key.slice(0, 12)}`;
    out.push({ id, name, patternId });
  }
  return out;
}

export const hapticsStore = localList<HapticsPrefs>(
  HAPTICS_STORAGE_KEY,
  1,
  (p) => Boolean(p && p.id === "haptics" && typeof p.enabled === "boolean")
);

let lastRaw: HapticsPrefs[] | null = null;
let cached: HapticsPrefs = DEFAULT_HAPTICS;

export function readHaptics(): HapticsPrefs {
  const list = hapticsStore.get();
  if (list !== lastRaw) {
    lastRaw = list;
    const first = list[0];
    cached = first
      ? {
          id: "haptics",
          enabled: Boolean(first.enabled),
          intensity: VALID_INTENSITIES.has(first.intensity) ? first.intensity : "medium",
          people: sanitizePeople(first.people),
          updatedAt: typeof first.updatedAt === "string" ? first.updatedAt : "",
        }
      : DEFAULT_HAPTICS;
  }
  return cached;
}

export const useHaptics = (): HapticsPrefs => useSyncExternalStore(hapticsStore.subscribe, readHaptics);

export function saveHaptics(patch: Partial<Omit<HapticsPrefs, "id">>): HapticsPrefs {
  const cur = readHaptics();
  const next: HapticsPrefs = {
    id: "haptics",
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : cur.enabled,
    intensity: patch.intensity && VALID_INTENSITIES.has(patch.intensity) ? patch.intensity : cur.intensity,
    people: patch.people !== undefined ? sanitizePeople(patch.people) : cur.people,
    updatedAt: new Date().toISOString(),
  };
  hapticsStore.set([next]);
  return readHaptics();
}

export function addVipPerson(name: string, patternId?: VipPatternId): { ok: boolean; error?: string; person?: VipPerson } {
  const clean = String(name || "").trim().slice(0, 60);
  const folded = foldText(clean);
  if (!folded) return { ok: false, error: "Scrie numele persoanei." };
  const cur = readHaptics();
  if (cur.people.length >= MAX_VIP_PEOPLE) {
    return { ok: false, error: `Poți alege cel mult ${MAX_VIP_PEOPLE} persoane.` };
  }
  if (cur.people.some((p) => foldText(p.name) === folded)) {
    return { ok: false, error: `„${clean}” este deja în listă.` };
  }
  const used = new Set(cur.people.map((p) => p.patternId));
  const chosen: VipPatternId =
    patternId && VALID_VIP_PATTERNS.has(patternId)
      ? patternId
      : (VIP_PATTERNS.find((v) => !used.has(v.id)) || VIP_PATTERNS[0]!).id;
  const person: VipPerson = {
    id: `vip_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: clean,
    patternId: chosen,
  };
  saveHaptics({ people: [...cur.people, person] });
  return { ok: true, person };
}

export function updateVipPerson(id: string, patch: { name?: string; patternId?: VipPatternId }): { ok: boolean; error?: string } {
  const cur = readHaptics();
  const idx = cur.people.findIndex((p) => p.id === id);
  if (idx < 0) return { ok: false, error: "Nu găsesc persoana în listă." };
  const target = cur.people[idx]!;
  const nextName = patch.name !== undefined ? String(patch.name).trim().slice(0, 60) : target.name;
  const folded = foldText(nextName);
  if (!folded) return { ok: false, error: "Numele nu poate fi gol." };
  if (cur.people.some((p, i) => i !== idx && foldText(p.name) === folded)) {
    return { ok: false, error: `„${nextName}” este deja în listă.` };
  }
  const nextPattern: VipPatternId =
    patch.patternId && VALID_VIP_PATTERNS.has(patch.patternId) ? patch.patternId : target.patternId;
  const nextPeople = cur.people.map((p, i) => (i === idx ? { ...p, name: nextName, patternId: nextPattern } : p));
  saveHaptics({ people: nextPeople });
  return { ok: true };
}

export function removeVipPerson(id: string): void {
  const cur = readHaptics();
  saveHaptics({ people: cur.people.filter((p) => p.id !== id) });
}

export function getHapticModel(kind: HapticKind): HapticModel {
  return HAPTIC_MODELS.find((m) => m.kind === kind) || HAPTIC_MODELS[0]!;
}

export function getVipPattern(id: VipPatternId): VipPattern {
  return VIP_PATTERNS.find((v) => v.id === id) || VIP_PATTERNS[0]!;
}

/** Găsește persoana aleasă care se potrivește cu expeditorul unei notificări (fără diacritice, tolerant la sufixe precum „(2 mesaje)”). */
export function findVipPerson(sender: string, people = readHaptics().people): VipPerson | null {
  const clean = foldText(String(sender || "").replace(/\s*[(:].*$/, "").trim());
  if (!clean || !people.length) return null;
  const words = clean.split(" ").filter(Boolean);
  for (const person of people) {
    const target = foldText(person.name);
    if (!target) continue;
    if (clean === target) return person;
    const targetWords = target.split(" ").filter(Boolean);
    if (targetWords.length === 1) {
      if (words.includes(target)) return person;
    } else if (clean.startsWith(`${target} `) || clean.endsWith(` ${target}`) || clean.includes(` ${target} `)) {
      return person;
    }
  }
  return null;
}

/** Citește orele de liniște din setările aplicației (ap_bg_listen_v1). */
export function readQuietHours(): { quietFrom: string; quietTo: string } {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem("ap_bg_listen_v1") : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        quietFrom: typeof parsed?.quietFrom === "string" ? parsed.quietFrom : "23:00",
        quietTo: typeof parsed?.quietTo === "string" ? parsed.quietTo : "07:00",
      };
    }
  } catch {
    /* stocare indisponibilă */
  }
  return { quietFrom: "23:00", quietTo: "07:00" };
}

/** Construiește perechile (timings, amplitudes) pentru Android VibrationEffect.createWaveform. */
export function buildAndroidWaveform(timings: readonly number[], intensity: HapticIntensity): { timings: number[]; amplitudes: number[] } {
  const amp = INTENSITY_AMPLITUDE[intensity] ?? INTENSITY_AMPLITUDE.medium;
  const outTimings: number[] = [0];
  const outAmps: number[] = [0];
  timings.forEach((ms, idx) => {
    const d = Math.max(0, Math.min(2000, Math.round(ms)));
    outTimings.push(d);
    outAmps.push(idx % 2 === 0 && d > 0 ? amp : 0);
  });
  return { timings: outTimings, amplitudes: outAmps };
}

/** Scalează duratele bătăilor pentru browser (navigator.vibrate nu are amplitudine). */
export function scaleBrowserTimings(timings: readonly number[], intensity: HapticIntensity): number[] {
  const factor = INTENSITY_DURATION_SCALE[intensity] ?? 1;
  return timings.map((ms, idx) => {
    if (idx % 2 === 1) return Math.max(20, Math.round(ms)); // pauzele păstrează ritmul
    return Math.max(35, Math.min(800, Math.round(ms * factor)));
  });
}

export function hapticsSupported(): boolean {
  if (typeof window !== "undefined" && typeof window.APNative?.vibrate === "function") return true;
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") return true;
  return false;
}

export interface HapticResult {
  ok: boolean;
  channel: "android" | "web" | "none";
  skipped?: "disabled" | "quiet" | "duplicate";
  reason: string;
}

export function playRawTimings(timings: readonly number[], intensity: HapticIntensity = readHaptics().intensity): HapticResult {
  if (!timings.length) return { ok: false, channel: "none", reason: "Modelul de vibrație este gol." };
  if (typeof window !== "undefined" && typeof window.APNative?.vibrate === "function") {
    try {
      const err = window.APNative.vibrate(JSON.stringify(buildAndroidWaveform(timings, intensity)));
      if (err) return { ok: false, channel: "android", reason: err };
      return { ok: true, channel: "android", reason: "" };
    } catch {
      return { ok: false, channel: "android", reason: "Nu am putut porni vibrațiile pe acest telefon." };
    }
  }
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      const ok = navigator.vibrate(scaleBrowserTimings(timings, intensity));
      if (ok === false) {
        return { ok: false, channel: "web", reason: "Browserul nu a permis vibrațiile pe acest dispozitiv." };
      }
      return { ok: true, channel: "web", reason: "" };
    } catch {
      return { ok: false, channel: "web", reason: "Browserul nu a putut porni vibrațiile." };
    }
  }
  return { ok: false, channel: "none", reason: "Browserul sau dispozitivul acesta nu suportă vibrații." };
}

export interface VibrateOptions {
  now?: Date;
  quietFrom?: string;
  quietTo?: string;
  preview?: boolean;
  intensity?: HapticIntensity;
  dedupeKey?: string;
}

let lastFiredKey = "";
let lastFiredAt = 0;

/** Pentru teste, resetează fereastra scurtă de deduplicare. */
export function resetHapticDedupe(): void {
  lastFiredKey = "";
  lastFiredAt = 0;
}

/**
 * Declanșează vibrația pentru un model standard.
 * Respectă comutatorul pornit/oprit și orele de liniște (cu excepția „urgent”).
 */
export function vibrateHaptic(kind: HapticKind, opts: VibrateOptions = {}): HapticResult {
  const prefs = readHaptics();
  const model = getHapticModel(kind);
  const intensity = opts.intensity || prefs.intensity;
  if (!opts.preview) {
    if (!prefs.enabled) {
      return { ok: false, channel: "none", skipped: "disabled", reason: "Vibrațiile sunt oprite." };
    }
    if (kind !== "urgent") {
      const q = readQuietHours();
      const from = opts.quietFrom !== undefined ? opts.quietFrom : q.quietFrom;
      const to = opts.quietTo !== undefined ? opts.quietTo : q.quietTo;
      if (inQuietHours(from, to, opts.now)) {
        return { ok: false, channel: "none", skipped: "quiet", reason: "Sunt orele de liniște; doar semnalul urgent vibrează." };
      }
    }
    const nowMs = opts.now ? opts.now.getTime() : Date.now();
    const key = opts.dedupeKey || kind;
    if (key === lastFiredKey && Math.abs(nowMs - lastFiredAt) < 400) {
      return { ok: false, channel: "none", skipped: "duplicate", reason: "" };
    }
    lastFiredKey = key;
    lastFiredAt = nowMs;
  }
  return playRawTimings(model.timings, intensity);
}

/** Semnal de vibrație pentru un memento care a ajuns la oră (folosește modelul „urgent”, care trece și peste orele de liniște). */
export function vibrateDueReminder(reminderId: string, opts: VibrateOptions = {}): HapticResult {
  return vibrateHaptic("urgent", { ...opts, dedupeKey: opts.dedupeKey || `rem:${reminderId}` });
}

/**
 * Vibrație la un mesaj primit: dacă expeditorul este printre cele cel mult 5 persoane alese,
 * folosește modelul lui personal; altfel folosește modelul „ți-a scris cineva”.
 */
export function vibrateForMessage(
  sender: string,
  opts: VibrateOptions = {}
): HapticResult & { matchedPerson: VipPerson | null } {
  const prefs = readHaptics();
  const matchedPerson = findVipPerson(sender, prefs.people);
  const intensity = opts.intensity || prefs.intensity;
  if (!opts.preview) {
    if (!prefs.enabled) {
      return { ok: false, channel: "none", skipped: "disabled", reason: "Vibrațiile sunt oprite.", matchedPerson };
    }
    const q = readQuietHours();
    const from = opts.quietFrom !== undefined ? opts.quietFrom : q.quietFrom;
    const to = opts.quietTo !== undefined ? opts.quietTo : q.quietTo;
    if (inQuietHours(from, to, opts.now)) {
      return {
        ok: false,
        channel: "none",
        skipped: "quiet",
        reason: "Sunt orele de liniște; doar semnalul urgent vibrează.",
        matchedPerson,
      };
    }
    const nowMs = opts.now ? opts.now.getTime() : Date.now();
    const key = opts.dedupeKey || `msg:${matchedPerson?.id || "generic"}`;
    if (key === lastFiredKey && Math.abs(nowMs - lastFiredAt) < 400) {
      return { ok: false, channel: "none", skipped: "duplicate", reason: "", matchedPerson };
    }
    lastFiredKey = key;
    lastFiredAt = nowMs;
  }
  const timings = matchedPerson ? getVipPattern(matchedPerson.patternId).timings : getHapticModel("message").timings;
  return { ...playRawTimings(timings, intensity), matchedPerson };
}

/** Probează un model standard din Setări → Aspect (butonul „Încearcă”). */
export function previewHaptic(kind: HapticKind, intensity?: HapticIntensity): HapticResult {
  return vibrateHaptic(kind, { preview: true, intensity });
}

/** Probează un model personal de vibrație din Setări → Aspect (butonul „Încearcă”). */
export function previewVipPattern(patternId: VipPatternId, intensity?: HapticIntensity): HapticResult {
  return playRawTimings(getVipPattern(patternId).timings, intensity || readHaptics().intensity);
}
