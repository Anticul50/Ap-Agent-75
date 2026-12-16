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

  if (groqApiKey) {
    const model = await getGroqModelDynamic();
    if (model) {
      providers.push(
        new OpenAiCompatibleAdapter({
          id: "groq" as any,
          label: "Groq Cloud (modele open-source)",
          isLocal: false,
          costPer1MTokensEur: 0,
          // Adresa completă: adaptorul adaugă altfel „/v1/chat/completions” peste „/openai/v1”.
          baseUrl: "https://api.groq.com/openai/v1/chat/completions",
          apiKey: groqApiKey,
          model,
        })
      );
    }
  }

  return providers;
}
