/**
 * Shared server-side Google GenAI SDK clients for AP Google Expansion.
 *
 * Strictly enforces:
 * - Free-tier / 0-EUR compliant models only (gemini-helium, gemini-3.8-flash-lite-tts, gemini-3.5-transcribe)
 * - Dedicated `audioAi` client on `apiVersion: "v1beta"` for TTS & Transcription
 *   (required on @google/genai 3.x where default client uses `v1`).
 * - Server-side `process.env.GEMINI_API_KEY` only (never exposed to browser).
 */

import { GoogleGenAI } from "@google/genai";

export const FREE_TIER_MODELS = {
  TEXT_AND_GROUNDING: "gemini-helium",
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

/**
 * Extracts clickable grounded `url_citation` sources from an Interactions API response.
 */
export function extractCitationsFromInteraction(interaction: any): Array<{
  title: string;
  url: string;
  domain: string;
}> {
  const seen = new Set<string>();
  const citations: Array<{ title: string; url: string; domain: string }> = [];

  const pushUrl = (rawUrl?: string, rawTitle?: string) => {
    if (!rawUrl || typeof rawUrl !== "string") return;
    const trimmed = rawUrl.trim();
    if (!/^https?:\/\//i.test(trimmed) || seen.has(trimmed)) return;
    seen.add(trimmed);
    let domain = trimmed;
    try {
      domain = new URL(trimmed).hostname.replace(/^www\./, "");
    } catch {
      // keep raw
    }
    citations.push({
      title: (rawTitle && String(rawTitle).trim()) || domain,
      url: trimmed,
      domain,
    });
  };

  const outputs = Array.isArray(interaction?.outputs) ? interaction.outputs : [];
  for (const output of outputs) {
    // Grounded search result blocks
    if (output?.type === "google_search_result" && Array.isArray(output?.result)) {
      for (const item of output.result) {
        pushUrl(item?.url || item?.uri, item?.title);
      }
    }
    // Text block annotations (url_citation)
    const annotations = Array.isArray(output?.annotations) ? output.annotations : [];
    for (const ann of annotations) {
      if (ann?.type === "url_citation") {
        pushUrl(ann?.url, ann?.title);
      }
    }
  }

  return citations.slice(0, 12);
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
