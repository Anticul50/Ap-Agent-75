/**
 * Voce românească locală: Piper „Mihai” (medium) rulat cu ONNX Runtime sau sherpa-onnx-node.
 * Gratuit, fără API. Modelul se descarcă o singură dată din sursa oficială, se verifică
 * și rămâne în cache pe server/VPS.
 *
 * Suportă descărcare directă fără bzip2 (Hugging Face raw ONNX + JSON) sau arhivă sherpa-onnx.
 * Licența vocii: MIT (rhasspy/piper-voices).
 */
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync } from "node:fs";
import { rm, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { spawn } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { encodeWavPcm16, cleanTextForSpeech } from "./wav";

export const PIPER_MODEL_NAME = "vits-piper-ro_RO-mihai-medium";
export const PIPER_TARBALL_URL = `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/${PIPER_MODEL_NAME}.tar.bz2`;
export const PIPER_TARBALL_SHA256 = "cfbee3cdc25cf063339f69e189f4d93cc3be6610d267567537323ced3cf87f4d";

export const PIPER_RAW_ONNX_URL =
  "https://huggingface.co/rhasspy/piper-voices/resolve/main/ro/ro_RO/mihai/medium/ro_RO-mihai-medium.onnx";
export const PIPER_RAW_CONFIG_URL =
  "https://huggingface.co/rhasspy/piper-voices/raw/main/ro/ro_RO/mihai/medium/ro_RO-mihai-medium.onnx.json";

const RETRY_AFTER_FAILURE_MS = 10 * 60 * 1000;

export function modelsRoot(): string {
  return process.env.AP_MODELS_DIR || path.join(process.cwd(), ".ap-agent-models", "tts");
}

function modelPaths() {
  const dir = path.join(modelsRoot(), PIPER_MODEL_NAME);
  return {
    dir,
    model: path.join(dir, "ro_RO-mihai-medium.onnx"),
    config: path.join(dir, "ro_RO-mihai-medium.onnx.json"),
    tokens: path.join(dir, "tokens.txt"),
    dataDir: path.join(dir, "espeak-ng-data"),
  };
}

export function piperFilesPresent(): boolean {
  const p = modelPaths();
  // Este prezent fie formatul sherpa (model + tokens + dataDir), fie formatul direct ONNX (model + config)
  const hasSherpa = existsSync(p.model) && existsSync(p.tokens) && existsSync(p.dataDir);
  const hasDirectOnnx = existsSync(p.model) && existsSync(p.config);
  return hasSherpa || hasDirectOnnx;
}

type PiperState = {
  status: "idle" | "downloading" | "loading" | "ready" | "failed";
  engineType?: "sherpa" | "onnxruntime";
  error?: string;
  failedAt?: number;
  tarballSha256?: string;
  sampleRate?: number;
};

const state: PiperState = { status: "idle" };
let ttsInstance: any = null;
let onnxSession: any = null;
let onnxConfig: any = null;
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

/** Descarcă direct fișierele ONNX și JSON fără a depinde de bzip2/tar */
async function downloadDirectOnnxFiles(): Promise<void> {
  const p = modelPaths();
  mkdirSync(p.dir, { recursive: true });

  state.status = "downloading";
  console.log("[voice-hybrid] Descărcare directă model Piper Mihai (fără dependență bzip2)...");

  // 1. Descărcare config JSON dacă lipsește
  if (!existsSync(p.config)) {
    const resCfg = await fetch(PIPER_RAW_CONFIG_URL, { redirect: "follow" });
    if (!resCfg.ok || !resCfg.body) throw new Error(`Descărcare config Piper eșuată: HTTP ${resCfg.status}`);
    await pipeline(Readable.fromWeb(resCfg.body as any), createWriteStream(p.config));
  }

  // 2. Descărcare model ONNX dacă lipsește
  if (!existsSync(p.model)) {
    const partFile = `${p.model}.part`;
    const resMdl = await fetch(PIPER_RAW_ONNX_URL, { redirect: "follow" });
    if (!resMdl.ok || !resMdl.body) throw new Error(`Descărcare ONNX Piper eșuată: HTTP ${resMdl.status}`);
    await pipeline(Readable.fromWeb(resMdl.body as any), createWriteStream(partFile));
    const { size } = await stat(partFile);
    if (size < 10 * 1024 * 1024) {
      await rm(partFile, { force: true });
      throw new Error(`Modelul Piper ONNX este incomplet (${size} octeți).`);
    }
    const { rename } = await import("node:fs/promises");
    await rename(partFile, p.model);
    console.log(`[voice-hybrid] Model ONNX descărcat cu succes: ${(size / 1048576).toFixed(1)} MB`);
  }
}

async function downloadModel(): Promise<void> {
  const root = modelsRoot();
  mkdirSync(root, { recursive: true });

  const bzipAvailable = await hasBzip2();
  if (!bzipAvailable) {
    // Fallback inteligent: descarcă direct modelul fără bzip2
    await downloadDirectOnnxFiles();
    return;
  }

  const archive = path.join(root, `${PIPER_MODEL_NAME}.tar.bz2.part`);
  state.status = "downloading";
  const res = await fetch(PIPER_TARBALL_URL, { redirect: "follow" });
  if (!res.ok || !res.body) {
    // Dacă eșuează tarball-ul, încearcă descărcarea directă
    await downloadDirectOnnxFiles();
    return;
  }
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
  const p = modelPaths();

  // 1. Încercare cu sherpa-onnx-node dacă fișierele sherpa sunt disponibile
  if (existsSync(p.tokens) && existsSync(p.dataDir)) {
    try {
      const require = createRequire(import.meta.url);
      const version = String(require("sherpa-onnx-node/package.json")?.version || "");
      if (!/^2\./.test(version)) {
        const sherpa = require("sherpa-onnx-node");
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
        if (ttsInstance && ttsInstance.sampleRate) {
          state.engineType = "sherpa";
          state.sampleRate = ttsInstance.sampleRate;
          return;
        }
      }
    } catch (err) {
      console.warn("[voice-hybrid] sherpa-onnx-node indisponibil, trec pe onnxruntime:", err);
    }
  }

  // 2. Fallback pe ONNX Runtime Web/Node cu romanian-phonemizer
  if (existsSync(p.model)) {
    try {
      const ort = await import("onnxruntime-web");
      if (ort.env?.wasm) {
        ort.env.wasm.numThreads = 2;
        ort.env.wasm.simd = true;
      }
      onnxSession = await ort.InferenceSession.create(p.model, {
        executionProviders: ["wasm"],
      });
      // Încarcă config JSON
      let cfgPath = p.config;
      if (!existsSync(cfgPath)) {
        cfgPath = path.join(process.cwd(), "public", "models", "tts", "ro_RO-mihai-medium.onnx.json");
      }
      if (existsSync(cfgPath)) {
        onnxConfig = JSON.parse(readFileSync(cfgPath, "utf8"));
      }
      state.engineType = "onnxruntime";
      state.sampleRate = onnxConfig?.audio?.sample_rate || 22050;
      return;
    } catch (err: any) {
      console.warn("[voice-hybrid] onnxruntime fallback a eșuat:", err);
    }
  }

  throw new Error("Nu s-a putut inițializa niciun runtime local Piper (sherpa sau ONNX).");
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
      const osMod = await import("node:os");
      const freeMb = Math.round(osMod.freemem() / (1024 * 1024));
      if (process.env.AP_FORCE_LOCAL_PIPER !== "1" && freeMb < 750) {
        throw new Error(`Memorie RAM liberă insuficientă pentru Piper local (${freeMb} MB); se folosește Gemini TTS.`);
      }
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
export async function synthesizePiper(rawText: string): Promise<string | null> {
  const text = cleanTextForSpeech(rawText, 600);
  if (!text) return null;
  const ok = await preparePiper();
  if (!ok) return null;

  // 1. Execuție prin sherpa dacă este activ
  if (ttsInstance && state.engineType === "sherpa") {
    try {
      const request = { text, sid: 0, speed: 1.0 };
      const audio =
        typeof ttsInstance.generateAsync === "function"
          ? await ttsInstance.generateAsync(request)
          : ttsInstance.generate(request);
      if (audio?.samples?.length) {
        return encodeWavPcm16(audio.samples, audio.sampleRate || state.sampleRate || 22050).toString("base64");
      }
    } catch (err) {
      console.warn("[voice-hybrid] Eroare sinteză sherpa:", err);
    }
  }

  // 2. Execuție prin ONNX Runtime cu normalizator românesc
  if (onnxSession && onnxConfig) {
    try {
      const { normalizeRomanianTextForTts, textToPiperPhonemeIds } = await import("../../lib/romanian-phonemizer");
      const norm = normalizeRomanianTextForTts(text);
      const phonemeIds = textToPiperPhonemeIds(norm, onnxConfig.phoneme_id_map);
      if (phonemeIds.length > 2) {
        const ort = await import("onnxruntime-web");
        const lengthScale = 1.0;
        const noiseScale = onnxConfig.inference?.noise_scale || 0.5;
        const noiseW = onnxConfig.inference?.noise_w || 0.333;

        const inputTensor = new ort.Tensor("int64", BigInt64Array.from(phonemeIds.map((id) => BigInt(id))), [
          1,
          phonemeIds.length,
        ]);
        const inputLengthsTensor = new ort.Tensor("int64", BigInt64Array.from([BigInt(phonemeIds.length)]), [1]);
        const scalesTensor = new ort.Tensor("float32", new Float32Array([noiseScale, lengthScale, noiseW]), [3]);

        const feeds: Record<string, any> = {
          input: inputTensor,
          input_lengths: inputLengthsTensor,
          scales: scalesTensor,
        };
        if (onnxSession.inputNames?.includes("sid")) {
          feeds["sid"] = new ort.Tensor("int64", BigInt64Array.from([0n]), [1]);
        }

        const out = await onnxSession.run(feeds);
        const outTensor = out["output"] || Object.values(out)[0];
        if (outTensor?.data) {
          const samples = outTensor.data as Float32Array;
          return encodeWavPcm16(samples, state.sampleRate || 22050).toString("base64");
        }
      }
    } catch (err) {
      console.warn("[voice-hybrid] Eroare sinteză ONNX server:", err);
    }
  }

  return null;
}
