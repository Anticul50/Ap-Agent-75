/**
 * Recunoaște vocea stăpânului, pe serverul aplicației (sherpa-onnx, model CAM++ antrenat pe VoxCeleb, Apache-2.0).
 * Din frazele de înscriere rămâne doar o „amprentă” (512 numere), nu sunetul. O poți șterge oricând.
 *
 * E un filtru de comoditate, nu o parolă: o înregistrare cu vocea ta poate trece.
 * Măsurat pe voci reale (27.12.2026): de la 2 s de vorbire, 0 respinse greșit și 0 străini acceptați la pragul 0,40;
 * sub 1,5 s vocea spune mai puțin, de aceea pragul e mai jos, iar cam 1 din 7 fraze scurte trebuie repetată.
 */
import type { Express, Request, Response } from "express";
import { createWriteStream, existsSync, mkdirSync, readFileSync } from "node:fs";
import { rename, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { durableFile } from "../../lib/durable-data.server";
import { sha256File } from "./model-download";
import { decodeWav, resampleLinear } from "./sherpa-stt";

const RATE = 16000;
const MODEL = "3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx";
// Numele cu greșeală („recongition”) este cel oficial.
const MODEL_URL = `https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/${MODEL}`;
const MODEL_SHA256 = "98daf9bcf1c8abf3db374fec4c27a5eda7c58705bb3f180d057b085a72a88bb5";
export const MIN_CLIPS = 3;
const MAX_CLIPS = 8;
const RETRY_MS = 5 * 60_000;

export type Embed = (samples: Float32Array) => Promise<Float32Array | null>;
interface OwnerData {
  only: boolean;
  clips: number[][];
  updatedAt: string;
}
const EMPTY: OwnerData = { only: false, clips: [], updatedAt: "" };

let data: OwnerData = EMPTY;
const file = durableFile("voice-owner.json", { reload: load, merge: (remote, local) => (JSON.parse(local).updatedAt >= JSON.parse(remote).updatedAt ? local : remote) });
function load(): void {
  try {
    const d = JSON.parse(readFileSync(file.path, "utf8"));
    data = { only: d.only === true, clips: Array.isArray(d.clips) ? d.clips.filter((c: unknown) => Array.isArray(c) && c.length > 100) : [], updatedAt: String(d.updatedAt || "") };
  } catch {
    data = EMPTY;
  }
}
load();
const save = (next: Partial<OwnerData>) => {
  data = { ...data, ...next, updatedAt: new Date().toISOString() };
  file.write(JSON.stringify(data));
};

let extractor: any = null;
let loading: Promise<boolean> | null = null;
let failedAt = 0;
const modelPath = () => path.join(process.env.AP_MODELS_DIR || path.join(process.cwd(), ".ap-agent-models"), "speaker", MODEL);

/** Descarcă modelul (28 MB) o singură dată, verificat, și îl încarcă. */
export function prepareSpeaker(): Promise<boolean> {
  if (extractor) return Promise.resolve(true);
  if (Date.now() - failedAt < RETRY_MS) return Promise.resolve(false);
  loading ??= (async () => {
    try {
      const target = modelPath();
      if (!existsSync(target)) {
        mkdirSync(path.dirname(target), { recursive: true });
        const res = await fetch(MODEL_URL, { redirect: "follow", signal: AbortSignal.timeout(180_000) });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        await pipeline(Readable.fromWeb(res.body as any), createWriteStream(`${target}.part`));
        if ((await sha256File(`${target}.part`)) !== MODEL_SHA256) {
          await rm(`${target}.part`, { force: true });
          throw new Error("fișierul modelului nu corespunde");
        }
        await rename(`${target}.part`, target);
      }
      const sherpa = createRequire(import.meta.url)("sherpa-onnx-node");
      extractor = new sherpa.SpeakerEmbeddingExtractor({ model: target, numThreads: 1, debug: 0 });
      return true;
    } catch (e: any) {
      failedAt = Date.now();
      console.warn(`[voce] Recunoașterea vocii nu e disponibilă: ${e?.message || e}`);
      return false;
    } finally {
      loading = null;
    }
  })();
  return loading;
}

const realEmbed: Embed = async (samples) => {
  if (!(await prepareSpeaker())) return null;
  const stream = extractor.createStream();
  stream.acceptWaveform({ samples, sampleRate: RATE });
  return Float32Array.from(extractor.compute(stream));
};

/** Păstrează doar bucățile cu voce: pauzele diluează amprenta. */
export function voicedOnly(x: Float32Array): Float32Array {
  const n = RATE * 0.03;
  const level = (i: number) => Math.sqrt(x.subarray(i, i + n).reduce((a, v) => a + v * v, 0) / n);
  let peak = 0;
  for (let i = 0; i + n <= x.length; i += n) peak = Math.max(peak, level(i));
  if (peak < 0.008) return new Float32Array(0);
  const out: number[] = [];
  for (let i = 0; i + n <= x.length; i += n) if (level(i) > peak * 0.06) out.push(...x.subarray(i, i + n));
  return Float32Array.from(out);
}

const unit = (v: ArrayLike<number>) => {
  const a = Array.from(v);
  const len = Math.hypot(...a) || 1;
  return a.map((x) => x / len);
};
/** Cât seamănă o voce cu frazele înscrise: −1..1. */
export function likeness(v: ArrayLike<number>, clips: number[][]): number {
  const mean = unit(clips[0]!.map((_, i) => clips.reduce((s, c) => s + (c[i] || 0), 0)));
  return unit(v).reduce((s, x, i) => s + x * mean[i]!, 0);
}
export const limitFor = (voicedSeconds: number) => (voicedSeconds < 1.5 ? 0.3 : 0.4);

function readClip(audio: unknown): Float32Array | null {
  const text = typeof audio === "string" ? audio.split(",").pop() || "" : "";
  const wav = text.length > 1000 ? decodeWav(Buffer.from(text, "base64")) : null;
  return wav && wav.sampleRate > 0 ? voicedOnly(resampleLinear(wav.samples, wav.sampleRate, RATE)) : null;
}

/** „da” = vocea ta sau filtrul e oprit; „nu” = altcineva; „indisponibil” = nu putem verifica acum. */
export async function ownerSpoke(wav: string, embed: Embed = realEmbed): Promise<"da" | "nu" | "indisponibil"> {
  if (!data.only || data.clips.length < MIN_CLIPS) return "da";
  const x = readClip(wav);
  if (!x || x.length < RATE * 0.3) return "nu";
  const v = await embed(x);
  if (!v) return "indisponibil";
  return likeness(v, data.clips) >= limitFor(x.length / RATE) ? "da" : "nu";
}

const status = () => ({ only: data.only, clips: data.clips.length, enrolled: data.clips.length >= MIN_CLIPS, need: MIN_CLIPS, ready: Boolean(extractor) });

export function registerSpeakerRoutes(app: Express, embed: Embed = realEmbed): void {
  if (data.only) setTimeout(() => void prepareSpeaker(), 15_000).unref?.();
  const NO_MODEL = "Recunoașterea vocii nu e disponibilă acum. Încearcă din nou peste câteva minute.";
  const listen = async (req: Request, res: Response) => {
    const x = readClip(req.body?.audio);
    if (!x) return void res.status(400).json({ error: "Nu am primit înregistrarea." });
    const seconds = x.length / RATE;
    if (seconds < 1.2) return void res.status(422).json({ error: "Nu te-am auzit destul. Vorbește 3–4 secunde, aproape de telefon." });
    const v = await embed(x);
    if (!v) return void res.status(503).json({ error: NO_MODEL });
    return { v, seconds };
  };
  app.get("/api/voice/owner", (_req, res) => void res.json(status()));
  app.post("/api/voice/owner/clip", async (req, res) => {
    const got = await listen(req, res);
    if (!got) return;
    const clips = req.body?.first === true ? [] : data.clips;
    if (clips.length && likeness(got.v, clips) < limitFor(got.seconds)) return void res.status(422).json({ error: "Fraza asta nu seamănă cu cele dinainte. Mai spune-o o dată, singur și într-un loc liniștit." });
    save({ clips: [...clips, unit(got.v).map((n) => Math.round(n * 1e5) / 1e5)].slice(-MAX_CLIPS), ...(req.body?.first === true ? { only: false } : {}) });
    res.json(status());
  });
  app.post("/api/voice/owner/test", async (req, res) => {
    if (data.clips.length < MIN_CLIPS) return void res.status(409).json({ error: "Întâi învață-mă vocea ta." });
    const got = await listen(req, res);
    if (got) res.json({ match: likeness(got.v, data.clips) >= limitFor(got.seconds) });
  });
  app.put("/api/voice/owner", async (req, res) => {
    const only = req.body?.only === true;
    if (only && data.clips.length < MIN_CLIPS) return void res.status(409).json({ error: "Întâi învață-mă vocea ta: Setări → Voce → „Vocea ta”." });
    if (only && embed === realEmbed && !(await prepareSpeaker())) return void res.status(503).json({ error: NO_MODEL });
    save({ only });
    res.json(status());
  });
  app.delete("/api/voice/owner", (_req, res) => {
    save({ only: false, clips: [] });
    res.json(status());
  });
}
