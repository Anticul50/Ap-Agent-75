/** Lucrul în fundal, partea din aplicație: pornire și citirea stării. */
import { preferencesForTurn } from "../sdk/preferences-profile";
import { getAmendments } from "../sdk/constitution-prefs";
import { getDisabledSkills, getEnabledSkills } from "../sdk/skills-prefs";
import { skillsForTurn } from "../lib/own-skills";
import type { WorkJob } from "../sdk/deep-work";

export async function startWork(goal: string, title?: string, mode: "work" | "strategy" = "work"): Promise<{ ok: boolean; job?: WorkJob; error?: string }> {
  try {
    const res = await fetch("/api/work", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        goal,
        title,
        mode,
        preferences: [...preferencesForTurn(), ...skillsForTurn(goal)],
        constitutionAmendments: getAmendments(),
        disabledSkills: getDisabledSkills(),
        enabledSkills: getEnabledSkills(),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data?.error || `cod ${res.status}` };
    window.dispatchEvent(new Event("ap-work-changed"));
    return { ok: true, job: data.job };
  } catch (e: any) {
    return { ok: false, error: String(e?.message || e) };
  }
}

export async function listWork(): Promise<WorkJob[]> {
  const res = await fetch("/api/work");
  if (!res.ok) throw new Error(`cod ${res.status}`);
  const data = await res.json();
  return Array.isArray(data?.jobs) ? data.jobs : [];
}

export async function deleteWork(id: string): Promise<void> {
  await fetch(`/api/work/${encodeURIComponent(id)}`, { method: "DELETE" });
}

const SEEN_KEY = "ap_work_seen_v1";
export function seenWork(): string[] {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) || "[]");
  } catch {
    return [];
  }
}
export function markWorkSeen(id: string): void {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([id, ...seenWork().filter((x) => x !== id)].slice(0, 100)));
  } catch {}
}
