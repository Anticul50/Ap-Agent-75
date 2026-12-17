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
 * Vocea telefonului ca ultimă rezervă. Oprită: răspunsul rămâne scris pe ecran dacă nici Mihai,
 * nici Gemini nu pot vorbi (evită o a treia voce, care suna ca un alt asistent).
 */
export const BROWSER_VOICE_FALLBACK = false;

/** Pe server, se poate schimba din variabila de mediu VOICE_MODE fără cod. */
export function serverVoiceLiveOnly(): boolean {
  const env = typeof process !== "undefined" ? process.env?.VOICE_MODE : undefined;
  if (env === "hybrid") return false;
  if (env === "live-only") return true;
  return VOICE_LIVE_ONLY;
}
