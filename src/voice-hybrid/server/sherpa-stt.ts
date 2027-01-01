/**
 * Auz local: Whisper „base” (multilingv, include româna) rulat cu sherpa-onnx-node pe serverul aplicației.
 * Gratuit, fără API, merge fără internet după prima descărcare. Rezerva după Groq (sau primul, din VOICE_STT_ORDER).
 * Modelul (~208 MB arhivă) se descarcă o singură dată, la prima nevoie, se verifică după SHA-256 și rămâne în cache.
 * Sursa oficială: https://k2-fsa.github.io/sherpa/onnx/pretrained_models/whisper/index.html (licență MIT, OpenAI Whisper).
 *
 * Intrare: WAV (PCM16 sau float32, orice frecvență). Clientul trimite deja WAV 16 kHz.
 * Alte formate (webm/ogg/mp4) se convertesc cu ffmpeg dacă există pe server; altfel se trece la furnizorul următor.
 */
import { createWriteStream, existsSync, mkdirSync } from "node:fs";
import { rm, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { spawn } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { freeMemoryMb, hasCommand, runTar, sha256File } from "./model-download";

export const WHISPER_MODEL_NAME = "sherpa-onnx-whisper-base";
export const WHISPER_TARBALL_URL = `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${WHISPER_MODEL_NAME}.tar.bz2`;
/** SHA-256 al arhivei oficiale (măsurat la 20.12.2026, 207,6 MB). O arhivă diferită este respinsă. */
export const WHISPER_TARBALL_SHA256 = "911b2083efd7c0dca2ac3b358b75222660dc09fb716d64fbfc417ba6c99ff3de";

const TARGET_RATE = 16000;
/** Whisper ascultă cel mult 30 s odată; bucățile mai lungi se împart. */
const MAX_CHUNK_SEC = 28;
const RETRY_AFTER_FAILURE_MS = 10 * 60 * 1000;

function modelsRoot(): string {
  return process.env.AP_MODELS_DIR
    ? path.join(process.env.AP_MODELS_DIR, "stt")
    : path.join(process.cwd(), ".ap-agent-models", "stt");
}

function modelPaths() {
  const dir = path.join(modelsRoot(), WHISPER_MODEL_NAME);
  return {
    dir,
    encoder: path.join(dir, "base-encoder.int8.onnx"),
    decoder: path.join(dir, "base-decoder.int8.onnx"),
    tokens: path.join(dir, "base-tokens.txt"),
  };
}

export function whisperFilesPresent(): boolean {
  const p = modelPaths();
  return existsSync(p.encoder) && existsSync(p.decoder) && existsSync(p.tokens);
}

type WhisperState = { status: "idle" | "downloading" | "loading" | "ready" | "failed"; error?: string; failedAt?: number };
const state: WhisperState = { status: "idle" };
let recognizer: any = null;
let readyPromise: Promise<boolean> | null = null;

export function whisperStatus(): WhisperState & { filesPresent: boolean } {
  return { ...state, filesPresent: whisperFilesPresent() };
}

async function downloadModel(): Promise<void> {
  const root = modelsRoot();
  mkdirSync(root, { recursive: true });
  const archive = path.join(root, `${WHISPER_MODEL_NAME}.tar.bz2.part`);
  state.status = "downloading";
  const res = await fetch(WHISPER_TARBALL_URL, { redirect: "follow" });
  if (!res.ok || !res.body) throw new Error(`Descărcare Whisper eșuată: HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body as any), createWriteStream(archive));
  const { size } = await stat(archive);
  const sha = await sha256File(archive);
  if (sha !== WHISPER_TARBALL_SHA256) {
    await rm(archive, { force: true });
    throw new Error(`Arhiva Whisper nu corespunde (sha256 ${sha}, ${size} octeți); respinsă.`);
  }
  await runTar(archive, root);
  await rm(archive, { force: true });
  // Arhiva conține și variantele fără int8 (~290 MB); folosim doar int8, restul se șterge.
  const p = modelPaths();
  await rm(path.join(p.dir, "base-encoder.onnx"), { force: true });
  await rm(path.join(p.dir, "base-decoder.onnx"), { force: true });
  if (!whisperFilesPresent()) throw new Error("După dezarhivare lipsesc fișierele modelului Whisper.");
  console.log(`[voice-hybrid] Whisper local descărcat și verificat: ${(size / 1048576).toFixed(1)} MB`);
}

function loadEngine(): void {
  state.status = "loading";
  const require = createRequire(import.meta.url);
  const sherpa = require("sherpa-onnx-node");
  const p = modelPaths();
  recognizer = new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: TARGET_RATE, featureDim: 80 },
    modelConfig: {
      whisper: { encoder: p.encoder, decoder: p.decoder, language: "ro", task: "transcribe" },
      tokens: p.tokens,
      numThreads: 2,
      provider: "cpu",
      debug: 0,
    },
  });
}

/** Pregătește auzul local (descarcă dacă lipsește, apoi încarcă). Nu aruncă erori: întoarce true/false. */
export function prepareWhisper(): Promise<boolean> {
  if (state.status === "ready") return Promise.resolve(true);
  if (state.status === "failed" && state.failedAt && Date.now() - state.failedAt < RETRY_AFTER_FAILURE_MS) {
    return Promise.resolve(false);
  }
  if (readyPromise) return readyPromise;
  readyPromise = (async () => {
    try {
      const present = whisperFilesPresent();
      const freeMb = freeMemoryMb();
      // Măsurat la 1.01.2027: ~170 MB încărcat. Pe Cloud Run discul e tot memorie, deci și arhiva cu fișierele ei (~700 MB la dezarhivare).
      if (process.env.AP_FORCE_LOCAL_WHISPER !== "1" && freeMb < (present ? 350 : 1100)) {
        throw new Error(`Prea puțină memorie liberă pe server (${freeMb} MB); auzul trece la Groq sau Gemini.`);
      }
      if (!present) await downloadModel();
      loadEngine();
      state.status = "ready";
      state.error = undefined;
      return true;
    } catch (err: any) {
      state.status = "failed";
      state.failedAt = Date.now();
      state.error = String(err?.message || err).slice(0, 300);
      console.warn(`[voice-hybrid] Whisper local indisponibil: ${state.error}`);
      return false;
    } finally {
      readyPromise = null;
    }
  })();
  return readyPromise;
}

/** Citește un WAV (PCM 8/16/24/32 biți sau float32, mono sau stereo) ca eșantioane mono -1..1. */
export function decodeWav(buf: Buffer): { samples: Float32Array; sampleRate: number } | null {
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") return null;
  let off = 12;
  let fmt: { format: number; channels: number; rate: number; bits: number } | null = null;
  while (off + 8 <= buf.length) {
    const id = buf.toString("ascii", off, off + 4);
    let size = buf.readUInt32LE(off + 4);
    const body = off + 8;
    if (id === "fmt ") {
      fmt = {
        format: buf.readUInt16LE(body),
        channels: buf.readUInt16LE(body + 2),
        rate: buf.readUInt32LE(body + 4),
        bits: buf.readUInt16LE(body + 14),
      };
    } else if (id === "data" && fmt) {
      if (body + size > buf.length) size = buf.length - body; // fișiere scrise în flux, cu lungimea necompletată
      const bytes = fmt.bits / 8;
      const frame = bytes * fmt.channels;
      const n = Math.floor(size / frame);
      const isFloat = fmt.format === 3;
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let sum = 0;
        for (let c = 0; c < fmt.channels; c++) {
          const p = body + i * frame + c * bytes;
          let v: number;
          if (isFloat && bytes === 4) v = buf.readFloatLE(p);
          else if (bytes === 2) v = buf.readInt16LE(p) / 32768;
          else if (bytes === 1) v = (buf[p]! - 128) / 128;
          else if (bytes === 3) v = buf.readIntLE(p, 3) / 8388608;
          else if (bytes === 4) v = buf.readInt32LE(p) / 2147483648;
          else return null;
          sum += v;
        }
        out[i] = sum / fmt.channels;
      }
      return { samples: out, sampleRate: fmt.rate };
    }
    off = body + size + (size % 2);
  }
  return null;
}

/** Alte formate decât WAV: ffmpeg, dacă există pe server, le transformă în PCM 16 kHz mono. */
async function decodeWithFfmpeg(audio: Buffer): Promise<Float32Array | null> {
  if (!(await hasCommand("ffmpeg"))) return null;
  return new Promise((resolve) => {
    const child = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-f", "f32le", "-ac", "1", "-ar", String(TARGET_RATE), "pipe:1"], {
      stdio: ["pipe", "pipe", "ignore"],
    });
    const chunks: Buffer[] = [];
    child.stdout.on("data", (d: Buffer) => chunks.push(d));
    child.on("error", () => resolve(null));
    child.on("close", (code) => {
      if (code !== 0) return resolve(null);
      const all = Buffer.concat(chunks);
      resolve(new Float32Array(all.buffer, all.byteOffset, Math.floor(all.length / 4)).slice());
    });
    child.stdin.on("error", () => {});
    child.stdin.end(audio);
  });
}

/** Schimbă frecvența prin interpolare liniară (suficient pentru vorbire). */
export function resampleLinear(samples: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return samples;
  const n = Math.floor((samples.length * to) / from);
  const out = new Float32Array(n);
  const ratio = from / to;
  for (let i = 0; i < n; i++) {
    const x = i * ratio;
    const a = Math.floor(x);
    const b = Math.min(a + 1, samples.length - 1);
    out[i] = samples[a]! + (samples[b]! - samples[a]!) * (x - a);
  }
  return out;
}

/** Transcrie local în română. Întoarce textul sau null dacă motorul nu e disponibil / formatul nu se poate citi. */
export async function transcribeSherpaLocal(audio: Buffer, _mime: string): Promise<string | null> {
  const wav = decodeWav(audio);
  let samples: Float32Array | null = wav ? resampleLinear(wav.samples, wav.sampleRate, TARGET_RATE) : await decodeWithFfmpeg(audio);
  if (!samples || samples.length < TARGET_RATE * 0.3) return null;
  const ok = await prepareWhisper();
  if (!ok || !recognizer) return null;
  const step = TARGET_RATE * MAX_CHUNK_SEC;
  const parts: string[] = [];
  for (let start = 0; start < samples.length; start += step) {
    const stream = recognizer.createStream();
    stream.acceptWaveform({ samples: samples.subarray(start, start + step), sampleRate: TARGET_RATE });
    recognizer.decode(stream);
    const text = String(recognizer.getResult(stream)?.text || "").trim();
    if (text) parts.push(text);
  }
  samples = null;
  const text = parts.join(" ").trim();
  return text || null;
}
