import type {
  LLMMessage,
  WebGPUHardwareReport,
  WebLLMMemorySnapshot,
} from "./llm-contract";
import { webLLMEngine, type WebLLMEngine as WebLLMEngineClass } from "./webllm-engine";

export async function validateLocalGeneration(signal: AbortSignal) {
  const result = await webLLMEngine.generate(
    "Explică în limba română, într-o singură propoziție, ce înseamnă accesibilitatea digitală.",
    [],
    { signal }
  );

  const hasRomanianSignal =
    /[ăâîșțĂÂÎȘȚ]/.test(result.text) ||
    /\b(accesibilitatea|digitală|pentru|este|persoane|utilizatori)\b/i.test(
      result.text
    );

  return {
    model: result.model,
    response: result.text,
    firstTokenMs: result.firstTokenMs,
    durationMs: result.durationMs,
    promptTokens: result.promptTokens ?? null,
    completionTokens: result.completionTokens ?? null,
    prefillTokensPerSec: result.prefillTokensPerSec ?? null,
    decodeTokensPerSec: result.decodeTokensPerSec ?? null,
    memorySnapshot: result.memorySnapshot ?? null,
    inferenceExecuted: true,
    romanianQualityVerified: result.text.trim().length > 10 && hasRomanianSignal,
  };
}

export interface WebLLMStage05ValidationReport {
  hardware: WebGPUHardwareReport;
  initialized: boolean;
  authorizationRequired: boolean;
  turn1Response: string | null;
  turn2Response: string | null;
  contextPreserved: boolean;
  firstTokenMs: number | null;
  durationMs: number | null;
  memorySnapshot: WebLLMMemorySnapshot | null;
  incompatibilities: string[];
}

export async function validateWebLLMConversationStage(
  signal: AbortSignal,
  options: {
    allowDownload?: boolean;
    engine?: WebLLMEngineClass;
  } = {}
): Promise<WebLLMStage05ValidationReport> {
  const engine = options.engine ?? webLLMEngine;
  const hardware = await engine.probeHardware();

  if (!hardware.compatible) {
    return {
      hardware,
      initialized: false,
      authorizationRequired: false,
      turn1Response: null,
      turn2Response: null,
      contextPreserved: false,
      firstTokenMs: null,
      durationMs: null,
      memorySnapshot: null,
      incompatibilities: hardware.incompatibilities,
    };
  }

  try {
    await engine.initialize({
      signal,
      allowDownload: Boolean(options.allowDownload),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const needsAuth = msg.includes("autorizarea descărcării");
    return {
      hardware,
      initialized: false,
      authorizationRequired: needsAuth,
      turn1Response: null,
      turn2Response: null,
      contextPreserved: false,
      firstTokenMs: null,
      durationMs: null,
      memorySnapshot: null,
      incompatibilities: needsAuth ? [] : [msg],
    };
  }

  const turn1Prompt =
    "Reține că proiectul nostru local se numește Orion și rulăm pe Samsung Galaxy A34. Confirmă pe scurt în limba română.";
  const turn1 = await engine.generate(turn1Prompt, [], { signal });

  const history: LLMMessage[] = [
    { role: "user", content: turn1Prompt },
    { role: "assistant", content: turn1.text },
  ];

  const turn2Prompt =
    "Care este numele proiectului și pe ce telefon îl optimizăm?";
  const turn2 = await engine.generate(turn2Prompt, history, { signal });

  const contextPreserved =
    /orion/i.test(turn2.text) && /(a34|galaxy|samsung)/i.test(turn2.text);

  return {
    hardware,
    initialized: true,
    authorizationRequired: false,
    turn1Response: turn1.text,
    turn2Response: turn2.text,
    contextPreserved,
    firstTokenMs: turn2.firstTokenMs,
    durationMs: turn2.durationMs,
    memorySnapshot: turn2.memorySnapshot ?? null,
    incompatibilities: [],
  };
}
