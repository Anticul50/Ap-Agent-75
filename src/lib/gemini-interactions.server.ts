import { GoogleGenAI } from "@google/genai";
import { assertAiBudget, trackAi } from "./ai.server";

let sharedClient: GoogleGenAI | null = null;

export function getServerGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error(
      "Lipsește GEMINI_API_KEY pe server. Configurează cheia în Settings > Secrets pentru a rula motorul AI."
    );
  }
  if (!sharedClient) {
    sharedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return sharedClient;
}

export interface InteractionTextOptions {
  model?: "gemini-helium" | "gemini-3.5-flash-lite" | "gemini-4-neon";
  systemInstruction?: string;
  input: string | Array<Record<string, any>>;
  taskId: string;
  estimatedEur?: number;
  jsonSchema?: Record<string, any>;
}

export async function runGeminiInteraction(opts: InteractionTextOptions): Promise<{
  text: string;
  model: string;
  latencyMs: number;
}> {
  const model = opts.model || "gemini-helium";
  const estimatedEur = opts.estimatedEur ?? 0.002;
  assertAiBudget(estimatedEur, opts.taskId);

  const ai = getServerGeminiClient();
  const started = Date.now();

  const payload: Record<string, any> = {
    model,
    input: opts.input,
    store: false,
  };
  if (opts.systemInstruction) {
    payload.system_instruction = opts.systemInstruction;
  }
  if (opts.jsonSchema) {
    payload.response_format = {
      type: "text",
      mime_type: "application/json",
      schema: opts.jsonSchema,
    };
  }

  const interaction = await (ai as any).interactions.create(payload);
  const fallbackOutputs = Array.isArray(interaction?.outputs)
    ? interaction.outputs.map((o: any) => (typeof o?.text === "string" ? o.text : "")).join("")
    : "";
  const text = String(interaction?.output_text ?? fallbackOutputs ?? "").trim();
  const latencyMs = Date.now() - started;

  trackAi(
    model,
    {
      tokensIn: Math.ceil(JSON.stringify(opts.input).length / 4),
      tokensOut: Math.ceil(text.length / 4),
    },
    opts.taskId
  );

  return { text, model, latencyMs };
}

export async function embedWithGemini(text: string, taskId = "scann-embed"): Promise<number[]> {
  assertAiBudget(0.0005, taskId);
  const ai = getServerGeminiClient();
  const resp = await ai.models.embedContent({
    model: "gemini-embedding-2",
    contents: text.slice(0, 4000),
  });
  const values = resp.embeddings?.[0]?.values;
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error("Nu s-a putut genera vectorul de embedding cu gemini-embedding-2.");
  }
  trackAi("gemini-embedding-2", { tokensIn: Math.ceil(text.length / 4), tokensOut: 0 }, taskId);
  return values;
}
