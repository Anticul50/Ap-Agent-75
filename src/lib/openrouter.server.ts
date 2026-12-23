/**
 * Modele deschise din China, găzduite de firme americane prin OpenRouter (o singură cheie: OPENROUTER_API_KEY).
 * Fiecare cerere e limitată la gazdele de mai jos, fără păstrarea datelor și fără antrenare pe ele. Nimic nu ajunge în China.
 * Lista: openrouter.ai/blog/insights/run-deepseek-us-eu-servers (verificat pe 23.12.2026).
 */
import { assertAiBudget, trackAi } from "./ai.server";

export const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
export const SAFE_HOSTS = { only: ["deepinfra", "fireworks", "baseten", "together"], zdr: true, data_collection: "deny" };
export const DEEPSEEK_MODEL = "deepseek/deepseek-v4.1-flash";
/** Licență proprie: liber sub 20 de milioane de dolari venit și 100 de milioane de utilizatori pe lună. */
export const KIMI_MODEL = "moonshotai/kimi-k3.1-pro";
/** Licență MIT. În proba în română (23.12.2026): 27 din 30 găsite din prima, față de 17 la modelul mic de pe server. */
export const BGE_MODEL = "baai/bge-m3";

export const openRouterKey = () => (process.env.OPENROUTER_API_KEY || "").trim();

/** Vectorii BGE-M3 pentru căutarea după sens. Null fără cheie sau când serviciul nu răspunde. */
export async function embedBge(texts: string[], taskId: string): Promise<number[][] | null> {
  const key = openRouterKey();
  if (!key || !texts.length) return null;
  try {
    const tokens = Math.ceil(texts.join("").length / 3);
    assertAiBudget(tokens * 1e-8, taskId);
    const res = await fetch("https://openrouter.ai/api/v1/embeddings", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: BGE_MODEL, input: texts, provider: { order: ["deepinfra"], allow_fallbacks: false, data_collection: "deny" } }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as { data?: Array<{ index: number; embedding: number[] }>; usage?: { prompt_tokens?: number } };
    trackAi(BGE_MODEL, { tokensIn: json.usage?.prompt_tokens ?? tokens }, taskId);
    const rows = [...(json.data || [])].sort((a, b) => a.index - b.index).map((d) => d.embedding);
    return rows.length === texts.length && rows.every((r) => Array.isArray(r) && r.length) ? rows : null;
  } catch (e) {
    console.warn("[căutare după sens] BGE nu răspunde; folosesc varianta de rezervă.", (e as Error).message);
    return null;
  }
}
