/**
 * Modul vocal al aplicației.
 *
 * "live-only" (acum): vorbirea merge DOAR prin Gemini Live. Vocea locală e suspendată:
 *   Piper/Mihai, ascultarea prin Groq, vocea telefonului, trezirea fără mâini, conversația continuă
 *   și ascultarea în fundal. Codul lor rămâne în proiect, doar nu mai e folosit.
 * "hybrid": lanțul local + cloud (Piper -> Gemini -> telefon), ca înainte.
 *
 * Ca să revii la hibrid: schimbă VOICE_MODE în "hybrid" (client) și setează VOICE_MODE=hybrid pe server.
 */
export type VoiceMode = "live-only" | "hybrid";

export const VOICE_MODE: VoiceMode = "hybrid";
export const VOICE_LIVE_ONLY: boolean = (VOICE_MODE as VoiceMode) === "live-only";

/**
 * Vocea telefonului/browserului ca ultimă rezervă când Piper Mihai e încă în descărcare
 * sau TTS-ul de pe server nu e disponibil.
 */
export const BROWSER_VOICE_FALLBACK = true;

export type VoiceEngineMode = "local" | "live";

export const VOICE_ENGINE_STORAGE_KEY = "ap_voice_engine_v1";

/** Preferința salvată pentru motorul vocal principal: implicit "local" (vocea locală). */
export function getVoiceEnginePref(): VoiceEngineMode {
  if (VOICE_LIVE_ONLY) return "live";
  try {
    if (typeof localStorage !== "undefined") {
      const saved = localStorage.getItem(VOICE_ENGINE_STORAGE_KEY);
      if (saved === "live" || saved === "local") return saved;
    }
  } catch {}
  return "local";
}

export function setVoiceEnginePref(mode: VoiceEngineMode): VoiceEngineMode {
  const next: VoiceEngineMode = VOICE_LIVE_ONLY ? "live" : mode;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(VOICE_ENGINE_STORAGE_KEY, next);
    }
  } catch {}
  return next;
}

/** Pe server, se poate schimba din variabila de mediu VOICE_MODE fără cod. */
export function serverVoiceLiveOnly(): boolean {
  const env = typeof process !== "undefined" ? process.env?.VOICE_MODE : undefined;
  if (env === "hybrid") return false;
  if (env === "live-only") return true;
  return VOICE_LIVE_ONLY;
}
