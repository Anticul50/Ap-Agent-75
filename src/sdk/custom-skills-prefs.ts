/** Competențele personale create în Setări → Competențe, păstrate pe dispozitiv. */
const KEY = "ap_custom_skills_v1";

export interface CustomSkill {
  id: string;
  name: string;
  /** Un rând: ce face. */
  l0: string;
  /** Regulile complete, trimise modelului doar când competența e aleasă. */
  body: string;
  /** Cuvinte care o aleg sigur. */
  triggers: string[];
}

export const MAX_CUSTOM_SKILLS = 15;

export function getCustomSkills(): CustomSkill[] {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    const v = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(v)) return [];
    return v
      .filter((s: any) => s && typeof s.id === "string" && s.id.startsWith("custom-"))
      .slice(0, MAX_CUSTOM_SKILLS)
      .map((s: any) => ({
        id: s.id,
        name: String(s.name || ""),
        l0: String(s.l0 || ""),
        body: String(s.body || ""),
        triggers: Array.isArray(s.triggers) ? s.triggers.map(String) : [],
      }));
  } catch {
    return [];
  }
}

export function setCustomSkills(list: CustomSkill[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_CUSTOM_SKILLS)));
  } catch {}
}
