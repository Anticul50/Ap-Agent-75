import { OpenAiCompatibleAdapter } from "./hybrid-router";

/**
 * Modelul Groq pentru conversație. Din GROQ_MODEL sau din lista reală de modele Groq.
 * Preferă modelele mari (mai bune în română) și exclude modelele care nu sunt de chat.
 * Dacă nu se poate determina un model, Groq e sărit (null) — nu se inventează nume.
 */
export async function getGroqModelDynamic(): Promise<string | null> {
  const envModel = typeof process !== "undefined" ? process.env?.GROQ_MODEL : "";
  if (envModel) return envModel;
  const apiKey = typeof process !== "undefined" ? process.env?.GROQ_API_KEY : "";
  if (!apiKey) return null;
  try {
    const res = await fetch("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as any;
    const ids: string[] = (Array.isArray(data?.data) ? data.data : [])
      .map((m: any) => String(m?.id || ""))
      .filter((id: string) => id && !/(whisper|guard|tts|embed|playai|distil|orpheus)/i.test(id));
    const rank = (id: string) =>
      /120b|70b|405b|maverick|kimi|qwen3-32b|deepseek/i.test(id) ? 0 : /32b|27b|20b|scout/i.test(id) ? 1 : 2;
    ids.sort((a, b) => rank(a) - rank(b));
    return ids[0] || null;
  } catch {
    return null;
  }
}

export async function createDefaultProviders() {
  const groqApiKey = typeof process !== "undefined" ? process.env?.GROQ_API_KEY || "" : "";
  const providers: any[] = [];
  const env = (k: string) => (typeof process !== "undefined" ? process.env?.[k] || "" : "").trim();

  // Modelul TĂU ajustat în cloud (Together AI sau Fireworks), primul în ordine când există.
  // Pornește doar cu ambele: cheia și numele exact al modelului ajustat (nu se ghicește niciun nume).
  const tuned: Array<{ id: string; label: string; key: string; model: string; url: string }> = [
    { id: "together", label: "Together AI", key: env("TOGETHER_API_KEY"), model: env("TOGETHER_MODEL"), url: "https://api.together.xyz/v1/chat/completions" },
    { id: "fireworks", label: "Fireworks", key: env("FIREWORKS_API_KEY"), model: env("FIREWORKS_MODEL"), url: "https://api.fireworks.ai/inference/v1/chat/completions" },
  ];
  for (const t of tuned) {
    if (!t.key || !t.model) continue;
    providers.push(
      new OpenAiCompatibleAdapter({
        id: t.id as any,
        label: `${t.label} (${t.model})`,
        isLocal: false,
        costPer1MTokensEur: 0, // costul real se vede în contul furnizorului
        baseUrl: t.url,
        apiKey: t.key,
        model: t.model,
      })
    );
  }

  if (groqApiKey) {
    const model = await getGroqModelDynamic();
    if (model) {
      providers.push(
        new OpenAiCompatibleAdapter({
          id: "groq" as any,
          label: "Groq Cloud (modele open-source)",
          isLocal: false,
          // Pe planul gratuit Groq nu costă nimic: cu GROQ_FREE_PLAN=1 nu mai consumă din plafon.
          costPer1MTokensEur: env("GROQ_FREE_PLAN") === "1" ? 0 : 0.4,
          pricedByModel: env("GROQ_FREE_PLAN") !== "1",
          // Adresa completă: adaptorul adaugă altfel „/v1/chat/completions” peste „/openai/v1”.
          baseUrl: "https://api.groq.com/openai/v1/chat/completions",
          apiKey: groqApiKey,
          model,
        })
      );
    }
  }

  // OpenRouter: modele deschise „cârmuibile” (ex. Hermes), pentru când Gemini refuză. Oprit fără cheie.
  const orKey = typeof process !== "undefined" ? process.env?.OPENROUTER_API_KEY || "" : "";
  if (orKey) {
    const model = await getOpenRouterModel(orKey);
    if (model) {
      providers.push(
        new OpenAiCompatibleAdapter({
          id: "openrouter" as any,
          label: `OpenRouter (${model})`,
          isLocal: false,
          costPer1MTokensEur: 0,
          pricedByModel: true, // fără tarif cunoscut, apelul apare în evidență ca „cost necunoscut”
          extraBody: { provider: { data_collection: "deny", ignore: ["alibaba", "baidu", "streamlake", "deepseek"] } },
          baseUrl: "https://openrouter.ai/api/v1/chat/completions",
          apiKey: orKey,
          model,
        })
      );
    }
  }

  // Ollama pe calculatorul tău (desktop): nimic nu pleacă în afară. Oprit fără OLLAMA_URL.
  const ollamaUrl = typeof process !== "undefined" ? process.env?.OLLAMA_URL || "" : "";
  if (ollamaUrl) {
    const model = await getOllamaModel(ollamaUrl);
    if (model) {
      providers.push(
        new OpenAiCompatibleAdapter({
          id: "ollama" as any,
          label: `Ollama local (${model})`,
          isLocal: true,
          costPer1MTokensEur: 0,
          baseUrl: `${ollamaUrl.replace(/\/+$/, "")}/v1/chat/completions`,
          apiKey: "ollama",
          model,
        })
      );
    }
  }

  return providers;
}

/**
 * Modelul OpenRouter: din OPENROUTER_MODEL sau din lista reală (preferă Hermes, apoi Dolphin, apoi Qwen/Llama mari).
 * Nu se inventează nume: dacă lista nu se poate citi și nu e setat OPENROUTER_MODEL, OpenRouter e sărit.
 */
async function getOpenRouterModel(apiKey: string): Promise<string | null> {
  const env = typeof process !== "undefined" ? process.env?.OPENROUTER_MODEL : "";
  if (env) return env;
  try {
    const res = await fetch("https://openrouter.ai/api/v1/models", { headers: { Authorization: `Bearer ${apiKey}` } });
    if (!res.ok) return null;
    const data = (await res.json()) as any;
    const ids: string[] = (Array.isArray(data?.data) ? data.data : []).map((m: any) => String(m?.id || "")).filter(Boolean);
    const rank = (id: string) =>
      /hermes-4/i.test(id) ? 0 : /hermes/i.test(id) ? 1 : /dolphin/i.test(id) ? 2 : /qwen3.*(?:32b|235b)|llama-3\.3-70b/i.test(id) ? 3 : 9;
    const best = ids.filter((id) => rank(id) < 9).sort((a, b) => rank(a) - rank(b) || (a.includes(":free") ? 1 : -1));
    return best[0] || null;
  } catch {
    return null;
  }
}

/** Modelul Ollama: din OLLAMA_MODEL sau primul model instalat pe calculator. */
async function getOllamaModel(baseUrl: string): Promise<string | null> {
  const env = typeof process !== "undefined" ? process.env?.OLLAMA_MODEL : "";
  if (env) return env;
  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/api/tags`);
    if (!res.ok) return null;
    const data = (await res.json()) as any;
    return String(data?.models?.[0]?.name || "") || null;
  } catch {
    return null;
  }
}
