/**
 * Transcriere în cloud prin Groq (modele Whisper open-source).
 * Se folosește doar dacă există GROQ_API_KEY. Modelul vine din GROQ_STT_MODEL sau,
 * dacă lipsește, din lista reală de modele Groq (primul care conține „whisper”).
 * Nu se inventează nume de modele.
 */
import { trackAi } from "../../lib/ai.server";
import { defaultBudgetGuard } from "../../sdk/security-cost-guard";
const GROQ_BASE = "https://api.groq.com/openai/v1";

let cachedModel: string | null | undefined;

export function groqAvailable(): boolean {
  return Boolean(process.env.GROQ_API_KEY);
}

export async function resolveGroqSttModel(fetchImpl: typeof fetch = fetch): Promise<string | null> {
  if (process.env.GROQ_STT_MODEL) return process.env.GROQ_STT_MODEL;
  if (cachedModel !== undefined) return cachedModel;
  const key = process.env.GROQ_API_KEY;
  if (!key) return null;
  try {
    const res = await fetchImpl(`${GROQ_BASE}/models`, { headers: { Authorization: `Bearer ${key}` } });
    if (!res.ok) {
      cachedModel = null;
      return null;
    }
    const data = (await res.json()) as { data?: Array<{ id?: string }> };
    const ids = (data.data || []).map((m) => m.id || "").filter((id) => id.toLowerCase().includes("whisper"));
    // Preferă modelul „large-v3” complet (mai precis în română), apoi orice whisper disponibil.
    cachedModel =
      ids.find((id) => id.includes("large-v3") && !id.includes("turbo")) ||
      ids.find((id) => id.includes("large-v3")) ||
      ids[0] ||
      null;
    return cachedModel;
  } catch {
    cachedModel = null;
    return null;
  }
}

const EXT_BY_MIME: Record<string, string> = {
  "audio/wav": "wav",
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/opus": "ogg",
  "audio/mp4": "m4a",
  "audio/aac": "m4a",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/flac": "flac",
};

/** Întoarce textul transcris sau null (fără cheie, fără model, eroare sau liniște). */
export const groqWithinBudget = () => defaultBudgetGuard.canSpend(0.0005, "voice-stt").allowed;

export async function transcribeGroq(
  audio: Buffer,
  mimeType: string,
  opts: { timeoutMs?: number; fetchImpl?: typeof fetch; seconds?: number; taskId?: string } = {}
): Promise<string | null> {
  const key = process.env.GROQ_API_KEY;
  if (!key) return null;
  if (!groqWithinBudget()) return null; // la plafon: auzul trece la Whisper local
  const fetchImpl = opts.fetchImpl || fetch;
  const model = await resolveGroqSttModel(fetchImpl);
  if (!model) return null;

  const mime = mimeType.split(";")[0].trim().toLowerCase();
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(audio)], { type: mime }), `audio.${EXT_BY_MIME[mime] || "webm"}`);
  form.append("model", model);
  form.append("language", "ro");
  form.append("response_format", "verbose_json") /* aduce și durata, pentru cost */;
  form.append("temperature", "0");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 10_000);
  try {
    const res = await fetchImpl(`${GROQ_BASE}/audio/transcriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: form,
      signal: controller.signal,
    });
    if (!res.ok) {
      console.warn(`[voice-hybrid] Groq STT HTTP ${res.status}`);
      return null;
    }
    const data = (await res.json()) as { text?: string; duration?: number };
    // Groq taxează cel puțin 10 secunde pe cerere. Fără durată în răspuns, o estimăm din mărime (WAV 16 kHz sau comprimat).
    const seconds = Number(data.duration) || opts.seconds || audio.length / (mime.includes("wav") ? 32_000 : 4_000);
    trackAi(model, { audioInSeconds: Math.max(10, seconds) }, opts.taskId || "voice-stt");
    const text = (data.text || "").trim();
    return text || null;
  } catch (err: any) {
    console.warn(`[voice-hybrid] Groq STT eșuat: ${err?.name === "AbortError" ? "timeout" : err?.message}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
