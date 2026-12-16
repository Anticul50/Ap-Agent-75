/**
 * Transcriere în cloud prin Groq (modele Whisper open-source).
 * Se folosește doar dacă există GROQ_API_KEY. Modelul vine din GROQ_STT_MODEL sau,
 * dacă lipsește, din lista reală de modele Groq (primul care conține „whisper”).
 * Nu se inventează nume de modele.
 */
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
export async function transcribeGroq(
  audio: Buffer,
  mimeType: string,
  opts: { timeoutMs?: number; fetchImpl?: typeof fetch } = {}
): Promise<string | null> {
  const key = process.env.GROQ_API_KEY;
  if (!key) return null;
  const fetchImpl = opts.fetchImpl || fetch;
  const model = await resolveGroqSttModel(fetchImpl);
  if (!model) return null;

  const mime = mimeType.split(";")[0].trim().toLowerCase();
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(audio)], { type: mime }), `audio.${EXT_BY_MIME[mime] || "webm"}`);
  form.append("model", model);
  form.append("language", "ro");
  form.append("response_format", "json");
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
    const data = (await res.json()) as { text?: string };
    const text = (data.text || "").trim();
    return text || null;
  } catch (err: any) {
    console.warn(`[voice-hybrid] Groq STT eșuat: ${err?.name === "AbortError" ? "timeout" : err?.message}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
