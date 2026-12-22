/**
 * AP AGENT — AP GROQ INTELLIGENCE PROVIDER SPECIFICATION & BRIDGE (APS-INTEL-011)
 *
 * Implements the TypeScript specification and bridge wrapper for APGroqIntelligenceProvider (module 011).
 * Routes tasks intelligently between:
 * - openai/gpt-oss-20b (fast, everyday conversational tasks)
 * - openai/gpt-oss-120b (advanced reasoning & complex audit tasks)
 * Supports SSE streaming text deltas, token usage accounting, AP Cost Guard authorization,
 * and immediate barge-in cancellation via APIntelligenceCancellation.
 */

export type GroqModelId = "openai/gpt-oss-20b" | "openai/gpt-oss-120b";
export type TaskComplexity = "SIMPLE" | "STANDARD" | "ADVANCED" | "CRITICAL";

export interface IntelligenceMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface IntelligenceResponse {
  requestId: number;
  text: string;
  model: string;
  provider: "Groq";
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  processingTimeMs: number;
  finishReason?: string | null;
  local: boolean;
  estimatedCostEUR?: number | null;
}

export const GROQ_INTELLIGENCE_SPEC = {
  moduleId: "011",
  name: "AP Groq Intelligence Provider",
  packageName: "com.accesspower.aura.voice",
  className: "APGroqIntelligenceProvider",
  gatewayEndpoint: "/api/chat",
  upstreamBaseUrl: "https://api.groq.com/openai/v1",
  models: {
    fast: "openai/gpt-oss-20b",
    advanced: "openai/gpt-oss-120b",
  },
  streaming: true,
  defaultLanguage: "ro",
  costGuardIntegration: true,
  license: "Apache-2.0",
};

export function getGroqIntelligenceSummary(): string {
  return `Modulul 011 (${GROQ_INTELLIGENCE_SPEC.name}) asigură inferența cognitivă ultrarapidă prin Groq (GPT-OSS 20B pentru conversație curentă și GPT-OSS 120B pentru raționament complex) cu streaming SSE, anulare barge-in și monitorizare prin AP Cost Guard.`;
}
