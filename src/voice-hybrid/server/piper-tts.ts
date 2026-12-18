/**
 * Voce românească locală: Piper „Mihai” (medium) rulat cu sherpa-onnx-node pe serverul aplicației.
 * Gratuit, fără API. Modelul (~64 MB) se descarcă o singură dată, la pornire, din sursa oficială
 * sherpa-onnx, se verifică după SHA-256, apoi rămâne în cache pe server.
 *
 * IMPORTANT: necesită sherpa-onnx-node 1.13.x. Versiunile 2.x nu mai citesc espeak-ng-data
 * (cer un fonemizator extern), iar Piper nu mai produce audio.
 *
 * Sursa și căile sunt cele din documentația oficială sherpa-onnx:
 * https://k2-fsa.github.io/sherpa/onnx/tts/all/Romanian/vits-piper-ro_RO-mihai-medium.html
 * Licența vocii: MIT (rhasspy/piper-voices).
 */
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync } from "node:fs";
import { rm, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { spawn } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { encodeWavPcm16 } from "./wav";

export const PIPER_MODEL_NAME = "vits-piper-ro_RO-mihai-medium";
export const PIPER_TARBALL_URL = `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/${PIPER_MODEL_NAME}.tar.bz2`;
/** SHA-256 al arhivei oficiale (măsurat la 16.12.2026, 64,1 MB). O arhivă diferită este respinsă. */
export const PIPER_TARBALL_SHA256 = "cfbee3cdc25cf063339f69e189f4d93cc3be6610d267567537323ced3cf87f4d";

const RETRY_AFTER_FAILURE_MS = 10 * 60 * 1000;

export function modelsRoot(): string {
  return process.env.AP_MODELS_DIR || path.join(process.cwd(), ".ap-agent-models", "tts");
}

function modelPaths() {
  const dir = path.join(modelsRoot(), PIPER_MODEL_NAME);
  return {
    dir,
    model: path.join(dir, "ro_RO-mihai-medium.onnx"),
    tokens: path.join(dir, "tokens.txt"),
    dataDir: path.join(dir, "espeak-ng-data"),
  };
}

export function piperFilesPresent(): boolean {
  const p = modelPaths();
  return existsSync(p.model) && existsSync(p.tokens) && existsSync(p.dataDir);
}

type PiperState = {
  status: "idle" | "downloading" | "loading" | "ready" | "failed";
  error?: string;
  failedAt?: number;
  tarballSha256?: string;
  sampleRate?: number;
};

const state: PiperState = { status: "idle" };
let ttsInstance: any = null;
let readyPromise: Promise<boolean> | null = null;

export function piperStatus(): PiperState & { filesPresent: boolean } {
  return { ...state, filesPresent: piperFilesPresent() };
}

function runTar(archive: string, dest: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("tar", ["-xjf", archive, "-C", dest], { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (d) => (stderr += String(d)));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve() : reject(new Error(`tar a eșuat (cod ${code}): ${stderr.slice(0, 300)}`))
    );
  });
}

async function sha256File(file: string): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(createReadStream(file), hash);
  return hash.digest("hex");
}

function hasBzip2(): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn("sh", ["-c", "command -v bzip2 >/dev/null 2>&1"], { stdio: "ignore" });
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });
}

async function downloadModel(): Promise<void> {
  if (!(await hasBzip2())) {
    throw new Error("bzip2 lipsește pe server; folosesc direct vocea Gemini.");
  }
  const root = modelsRoot();
  mkdirSync(root, { recursive: true });
  const archive = path.join(root, `${PIPER_MODEL_NAME}.tar.bz2.part`);
  state.status = "downloading";
  const res = await fetch(PIPER_TARBALL_URL, { redirect: "follow" });
  if (!res.ok || !res.body) throw new Error(`Descărcare model Piper eșuată: HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body as any), createWriteStream(archive));
  const { size } = await stat(archive);
  if (size < 10 * 1024 * 1024) throw new Error(`Arhiva Piper e prea mică (${size} octeți); descărcare incompletă.`);
  state.tarballSha256 = await sha256File(archive);
  if (state.tarballSha256 !== PIPER_TARBALL_SHA256) {
    await rm(archive, { force: true });
    throw new Error(`Arhiva Piper nu corespunde (sha256 ${state.tarballSha256}); respinsă.`);
  }
  console.log(`[voice-hybrid] Piper descărcat și verificat: ${(size / 1048576).toFixed(1)} MB`);
  await runTar(archive, root);
  await rm(archive, { force: true });
  if (!piperFilesPresent()) throw new Error("După dezarhivare lipsesc fișierele modelului Piper.");
}

async function loadEngine(): Promise<void> {
  state.status = "loading";
  const require = createRequire(import.meta.url);
  // Versiunile 2.x nu mai produc sunet cu Piper (ignoră espeak-ng-data): oprim clar, nu în tăcere.
  const version = String(require("sherpa-onnx-node/package.json")?.version || "");
  if (/^2\./.test(version)) {
    throw new Error(`sherpa-onnx-node ${version} instalat; Piper are nevoie de 1.13.x (verifică bun.lock).`);
  }
  const sherpa = require("sherpa-onnx-node");
  const p = modelPaths();
  const config = {
    model: {
      vits: { model: p.model, tokens: p.tokens, dataDir: p.dataDir },
      numThreads: 2,
      provider: "cpu",
      debug: false,
    },
    maxNumSentences: 2,
  };
  ttsInstance =
    typeof sherpa.OfflineTts.createAsync === "function"
      ? await sherpa.OfflineTts.createAsync(config)
      : new sherpa.OfflineTts(config);
  state.sampleRate = ttsInstance.sampleRate;
}

/** Pregătește vocea (descarcă dacă lipsește, apoi încarcă). Nu aruncă erori: întoarce true/false. */
export function preparePiper(): Promise<boolean> {
  if (state.status === "ready") return Promise.resolve(true);
  if (state.status === "failed" && state.failedAt && Date.now() - state.failedAt < RETRY_AFTER_FAILURE_MS) {
    return Promise.resolve(false);
  }
  if (readyPromise) return readyPromise;
  readyPromise = (async () => {
    try {
      if (!piperFilesPresent()) await downloadModel();
      await loadEngine();
      state.status = "ready";
      state.error = undefined;
      return true;
    } catch (err: any) {
      state.status = "failed";
      state.failedAt = Date.now();
      state.error = String(err?.message || err).slice(0, 300);
      console.warn(`[voice-hybrid] Piper indisponibil: ${state.error}`);
      return false;
    } finally {
      readyPromise = null;
    }
  })();
  return readyPromise;
}

/** Sintetizează text în română. Întoarce WAV în base64 sau null dacă Piper nu e disponibil. */
export async function synthesizePiper(text: string): Promise<string | null> {
  if (!text.trim()) return null;
  const ok = await preparePiper();
  if (!ok || !ttsInstance) return null;
  const request = { text, sid: 0, speed: 1.0 };
  const audio =
    typeof ttsInstance.generateAsync === "function"
      ? await ttsInstance.generateAsync(request)
      : ttsInstance.generate(request);
  if (!audio?.samples?.length) return null;
  return encodeWavPcm16(audio.samples, audio.sampleRate || state.sampleRate || 22050).toString("base64");
}
