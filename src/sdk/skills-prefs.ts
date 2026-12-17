import { touchStamp } from "../lib/sync-tombstones";
/** Competențele oprite de utilizator (Setări → Competențe), păstrate pe dispozitiv. */
const KEY = "ap_disabled_skills_v1";

export function getDisabledSkills(): string[] {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

export function setDisabledSkills(ids: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(Array.from(new Set(ids))));
    touchStamp("skills");
  } catch {}
}

/** Competențele oprite implicit (externe) pe care utilizatorul le-a pornit. */
const ENABLED_KEY = "ap_enabled_skills_v1";

export function getEnabledSkills(): string[] {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(ENABLED_KEY) : null;
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

export function setEnabledSkills(ids: string[]): void {
  try {
    localStorage.setItem(ENABLED_KEY, JSON.stringify(Array.from(new Set(ids))));
    touchStamp("skills");
  } catch {}
}
