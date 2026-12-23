/**
 * Clienții Gemini ai suitei Google Expansion: YouTube, citire audio și transcriere.
 * Textul, cercetarea și imaginile NU trec pe aici: folosesc routerul comun (askAi).
 * Cheia stă numai pe server; fiecare apel se verifică și se numără în AP Cost Guard.
 */

import { GoogleGenAI } from "@google/genai";

export const EXPANSION_MODELS = {
  /** Singurul loc aprobat pentru Helium: se uită la videoclipurile YouTube. */
  YOUTUBE: "gemini-helium",
  AUDIO_TTS: "gemini-3.8-flash-lite-tts",
  AUDIO_TRANSCRIBE: "gemini-3.5-transcribe",
} as const;

let cachedAi: GoogleGenAI | null = null;
let cachedAudioAi: GoogleGenAI | null = null;
let cachedKeySignature = "";

function readGeminiKey(): string {
  return (process.env.GEMINI_API_KEY || "").trim();
}

export function isGeminiConfigured(): boolean {
  return Boolean(readGeminiKey());
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = readGeminiKey();
  if (!apiKey) {
    throw new Error(
      "Cheia GEMINI_API_KEY nu este configurată pe server. Configurează cheia în Settings → Secrets."
    );
  }
  if (!cachedAi || cachedKeySignature !== apiKey) {
    cachedKeySignature = apiKey;
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
    cachedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return cachedAi;
}

export function getGeminiAudioClient(): GoogleGenAI {
  getGeminiClient();
  return cachedAudioAi!;
}

/** Consumul raportat de Interactions API, cu gândirea la ieșire. */
export function interactionUsage(interaction: any): { tokensIn: number; tokensOut: number } {
  const u = interaction?.usage || {};
  return {
    tokensIn: Number(u.total_input_tokens || 0),
    tokensOut: Number(u.total_output_tokens || 0) + Number(u.total_thought_tokens || 0),
  };
}

/**
 * Safely reads text output from an Interactions API response (`interaction.output_text` or outputs array).
 */
export function extractTextFromInteraction(interaction: any): string {
  if (typeof interaction?.output_text === "string" && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  const outputs = Array.isArray(interaction?.outputs) ? interaction.outputs : [];
  const parts: string[] = [];
  for (const output of outputs) {
    if (output?.type === "text" && typeof output?.text === "string") {
      parts.push(output.text);
    }
  }
  return parts.join("\n").trim();
}
