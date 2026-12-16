/**
 * Orchestrarea hibridă: pentru fiecare pas încearcă furnizorii în ordinea din config.ts
 * și trece automat la următorul. Furnizorii sunt injectabili, pentru teste.
 */
import { sttOrder, ttsOrder, VOICE_TIMEOUTS, type SttProviderId, type TtsProviderId } from "../config";
import { cleanTextForSpeech } from "./wav";

export type TtsResult = {
  audioBase64: string | null;
  mimeType: "audio/wav";
  provider: TtsProviderId | "none";
  /** true = clientul trebuie să folosească vocea browserului (ultima rezervă). */
  ttsUnavailable: boolean;
  attempts: Array<{ provider: TtsProviderId; ok: boolean; error?: string }>;
};

export type SttResult = {
  text: string;
  provider: SttProviderId | "none";
  attempts: Array<{ provider: SttProviderId; ok: boolean; error?: string }>;
};

export type TtsProviders = Partial<Record<Exclude<TtsProviderId, "browser">, (text: string) => Promise<string | null>>>;
export type SttProviders = Partial<Record<SttProviderId, (audio: Buffer, mime: string) => Promise<string | null>>>;

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${label}: timeout ${ms} ms`)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      }
    );
  });
}

export async function hybridSpeak(
  rawText: string,
  providers: TtsProviders,
  order: TtsProviderId[] = ttsOrder(),
  timeoutMs: number = VOICE_TIMEOUTS.ttsMs
): Promise<TtsResult> {
  const attempts: TtsResult["attempts"] = [];
  const text = cleanTextForSpeech(rawText);
  if (!text) return { audioBase64: null, mimeType: "audio/wav", provider: "none", ttsUnavailable: false, attempts };

  for (const id of order) {
    if (id === "browser") {
      attempts.push({ provider: id, ok: true });
      return { audioBase64: null, mimeType: "audio/wav", provider: "browser", ttsUnavailable: true, attempts };
    }
    const fn = providers[id];
    if (!fn) {
      attempts.push({ provider: id, ok: false, error: "neconfigurat" });
      continue;
    }
    try {
      const audio = await withTimeout(fn(text), timeoutMs, id);
      if (audio) {
        attempts.push({ provider: id, ok: true });
        return { audioBase64: audio, mimeType: "audio/wav", provider: id, ttsUnavailable: false, attempts };
      }
      attempts.push({ provider: id, ok: false, error: "fără audio" });
    } catch (err: any) {
      attempts.push({ provider: id, ok: false, error: String(err?.message || err).slice(0, 200) });
    }
  }
  return { audioBase64: null, mimeType: "audio/wav", provider: "none", ttsUnavailable: true, attempts };
}

export async function hybridTranscribe(
  audio: Buffer,
  mime: string,
  providers: SttProviders,
  order: SttProviderId[] = sttOrder(),
  timeoutMs: number = VOICE_TIMEOUTS.sttMs
): Promise<SttResult> {
  const attempts: SttResult["attempts"] = [];
  for (const id of order) {
    const fn = providers[id];
    if (!fn) {
      attempts.push({ provider: id, ok: false, error: "neconfigurat" });
      continue;
    }
    try {
      const text = (await withTimeout(fn(audio, mime), timeoutMs, id))?.trim();
      if (text) {
        attempts.push({ provider: id, ok: true });
        return { text, provider: id, attempts };
      }
      attempts.push({ provider: id, ok: false, error: "text gol" });
    } catch (err: any) {
      attempts.push({ provider: id, ok: false, error: String(err?.message || err).slice(0, 200) });
    }
  }
  return { text: "", provider: "none", attempts };
}
