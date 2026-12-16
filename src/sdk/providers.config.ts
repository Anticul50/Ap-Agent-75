import { OpenAiCompatibleAdapter } from "./hybrid-router";

export async function getGroqModelDynamic(): Promise<string> {
  const envModel = typeof process !== "undefined" ? process.env?.GROQ_MODEL : "";
  if (envModel) return envModel;
  const apiKey = typeof process !== "undefined" ? process.env?.GROQ_API_KEY : "";
  if (!apiKey) return "llama-3.3-70b-versatile";
  try {
    const res = await fetch("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (res.ok) {
      const data = (await res.json()) as any;
      const models = data?.data;
      if (Array.isArray(models) && models.length > 0) {
        const chatModel = models.find((m: any) => m.id && (m.id.includes("llama") || m.id.includes("mixtral") || m.id.includes("gemma")));
        if (chatModel) return chatModel.id;
        return models[0].id;
      }
    }
  } catch {}
  return "llama-3.3-70b-versatile";
}

export async function createDefaultProviders() {
  const groqApiKey = typeof process !== "undefined" ? process.env?.GROQ_API_KEY || "" : "";
  const providers: any[] = [];

  if (groqApiKey) {
    const model = await getGroqModelDynamic();
    providers.push(
      new OpenAiCompatibleAdapter({
        id: "groq" as any,
        label: "Groq Cloud (OpenAI Compatible)",
        isLocal: false,
        costPer1MTokensEur: 0,
        baseUrl: "https://api.groq.com/openai/v1",
        apiKey: groqApiKey,
        model,
      })
    );
  }

  return providers;
}
