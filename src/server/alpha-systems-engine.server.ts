import fs from "node:fs";
import { runGeminiInteraction } from "../lib/gemini-interactions.server";
import { durableFile } from "../lib/durable-data.server";

export type AlphaEngineId = "AlphaFold" | "AlphaGo" | "AlphaZero" | "AlphaCode";

export interface AlphaEngineResult {
  id: string;
  engine: AlphaEngineId;
  query: string;
  analysis: string;
  structuredSteps: string[];
  risksOrConstraints: string[];
  metrics: {
    modelUsed: string;
    latencyMs: number;
    stepsEvaluated: number;
    mode: "gemini_reasoning_emulator";
  };
  timestamp: string;
}

let alphaRuns: AlphaEngineResult[] = [];
const alphaStore = durableFile("alpha-runs.json", {
  reload: loadAlphaRuns,
});

function loadAlphaRuns(): void {
  try {
    if (fs.existsSync(alphaStore.path)) {
      const parsed = JSON.parse(fs.readFileSync(alphaStore.path, "utf8"));
      if (Array.isArray(parsed)) alphaRuns = parsed.slice(0, 40);
    }
  } catch {
    // ignore
  }
}
loadAlphaRuns();

export function getAlphaHistory(): AlphaEngineResult[] {
  return [...alphaRuns];
}

export async function runAlphaEngineSimulation(
  engine: AlphaEngineId,
  taskDescription: string
): Promise<AlphaEngineResult> {
  const rolePrompt: Record<AlphaEngineId, string> = {
    AlphaFold:
      "Analizează structura datelor, dependențele complexe și relațiile ierarhice pentru a produce o predicție structurală riguroasă.",
    AlphaGo:
      "Evaluează arborele decizional, scenariile competitive, opțiunile strategice și riscurile pe termen lung.",
    AlphaZero:
      "Simulează scenarii alternative prin auto-evaluare critică, identificând strategia optimă și punctele de echilibru.",
    AlphaCode:
      "Sintetizează algoritmi optimi, calculează complexitatea Big-O și furnizează cod TypeScript/Python gata de producție.",
  };

  const aiResp = await runGeminiInteraction({
    model: "gemini-4-neon",
    systemInstruction: `Ești un modul de raționament avansat inspirat din arhitectura ${engine}. ${rolePrompt[engine]} Răspunde în limba română, clar și verificabil.`,
    input: taskDescription.slice(0, 3000),
    taskId: `alpha-${engine.toLowerCase()}`,
    estimatedEur: 0.006,
    jsonSchema: {
      type: "object",
      properties: {
        analysis: { type: "string" },
        structuredSteps: { type: "array", items: { type: "string" } },
        risksOrConstraints: { type: "array", items: { type: "string" } },
      },
      required: ["analysis", "structuredSteps", "risksOrConstraints"],
    },
  });

  const parsed = JSON.parse(aiResp.text);
  const structuredSteps = Array.isArray(parsed.structuredSteps) ? parsed.structuredSteps.map(String) : [];
  const risksOrConstraints = Array.isArray(parsed.risksOrConstraints)
    ? parsed.risksOrConstraints.map(String)
    : [];

  const result: AlphaEngineResult = {
    id: `alpha-${Date.now()}`,
    engine,
    query: taskDescription,
    analysis: String(parsed.analysis || ""),
    structuredSteps,
    risksOrConstraints,
    metrics: {
      modelUsed: aiResp.model,
      latencyMs: aiResp.latencyMs,
      stepsEvaluated: structuredSteps.length,
      mode: "gemini_reasoning_emulator",
    },
    timestamp: new Date().toISOString(),
  };

  alphaRuns = [result, ...alphaRuns].slice(0, 40);
  alphaStore.write(JSON.stringify(alphaRuns, null, 2));
  return result;
}
