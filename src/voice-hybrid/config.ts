/**
 * Ordinea componentelor vocale hibride. Fiecare pas încearcă furnizorii în ordine
 * și trece automat la următorul dacă unul lipsește, dă eroare sau depășește timpul.
 *
 * - "piper-mihai": voce românească locală, rulată pe serverul aplicației (gratuit, fără API).
 * - "groq-whisper": transcriere în cloud prin Groq (necesită GROQ_API_KEY).
 * - "sherpa-local": Whisper base pe serverul aplicației (gratuit, fără internet după prima descărcare; adus din AP Voice).
 * - "gemini": furnizorul Google existent (transcriere sau TTS).
 * - "browser": vocea telefonului/browserului; doar ultima rezervă, decisă în client.
 *
 * Ordinea se poate schimba fără cod, din variabilele de mediu
 * VOICE_STT_ORDER și VOICE_TTS_ORDER (listă separată prin virgulă).
 */

export type SttProviderId = "groq-whisper" | "sherpa-local" | "gemini";
export type TtsProviderId = "piper-mihai" | "gemini" | "browser";

// Auzul: Groq (rapid), apoi Whisper local (fără internet, gratuit), apoi Gemini ca ultimă rezervă.
const DEFAULT_STT_ORDER: SttProviderId[] = ["groq-whisper", "sherpa-local", "gemini"];
import { serverVoiceLiveOnly } from "./voice-mode";

// În modul „doar Gemini Live”, citirea răspunsurilor scrise se face doar cu Gemini (fără Mihai, fără telefon).
const DEFAULT_TTS_ORDER: TtsProviderId[] = serverVoiceLiveOnly() ? ["gemini"] : ["piper-mihai", "gemini"];

function readOrder<T extends string>(envName: string, allowed: readonly T[], fallback: T[]): T[] {
  const raw = typeof process !== "undefined" ? process.env?.[envName] : undefined;
  if (!raw) return fallback;
  const parsed = raw
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is T => (allowed as readonly string[]).includes(s));
  return parsed.length > 0 ? parsed : fallback;
}

export function sttOrder(): SttProviderId[] {
  return readOrder("VOICE_STT_ORDER", ["groq-whisper", "sherpa-local", "gemini"] as const, DEFAULT_STT_ORDER);
}

export function ttsOrder(): TtsProviderId[] {
  return readOrder("VOICE_TTS_ORDER", ["piper-mihai", "gemini", "browser"] as const, DEFAULT_TTS_ORDER);
}

/** Limite de timp per furnizor (ms). */
export const VOICE_TIMEOUTS = {
  sttMs: 10_000,
  ttsMs: 8_000,
} as const;
