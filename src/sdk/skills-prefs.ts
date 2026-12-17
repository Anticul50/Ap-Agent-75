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
  } catch {}
}
