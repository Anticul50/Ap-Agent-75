/**
 * Câte răspunsuri a dat AP Agent GRATUIT (comenzi fără model, modelul de pe telefon) și câte în CLOUD, pe zile.
 * Arată, cu cifre, cât de puțin depinzi de furnizorii AI. Se păstrează local (ultimele 31 de zile).
 */
export type ReflexTier = "gratuit" | "local" | "cloud";
type Day = { gratuit: number; local: number; cloud: number };
const KEY = "ap_reflex_stats_v1";

const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function load(): Record<string, Day> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export function recordAnswer(tier: ReflexTier) {
  try {
    const all = load();
    const k = today();
    const d = all[k] || { gratuit: 0, local: 0, cloud: 0 };
    d[tier] += 1;
    all[k] = d;
    const keys = Object.keys(all).sort();
    for (const old of keys.slice(0, Math.max(0, keys.length - 31))) delete all[old];
    localStorage.setItem(KEY, JSON.stringify(all));
    window.dispatchEvent(new CustomEvent("ap-reflex-stats"));
  } catch {}
}

export function reflexSummary(days = 1): Day & { total: number; freePct: number } {
  const all = load();
  const keys = Object.keys(all).sort().slice(-days);
  const s: Day = { gratuit: 0, local: 0, cloud: 0 };
  for (const k of keys) {
    s.gratuit += all[k]!.gratuit || 0;
    s.local += all[k]!.local || 0;
    s.cloud += all[k]!.cloud || 0;
  }
  const total = s.gratuit + s.local + s.cloud;
  return { ...s, total, freePct: total ? Math.round(((s.gratuit + s.local) / total) * 100) : 0 };
}
