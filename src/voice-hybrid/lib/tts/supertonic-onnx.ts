import {
  SUPERTONIC_CONFIG,
  SUPERTONIC_SUPPORTED_LANGUAGES,
  SUPERTONIC_VOICES,
  type SupertonicVoiceId,
} from "./supertonic-config";

export interface SupertonicTTSConfig {
  tts_version?: string;
  split?: string;
  ae: {
    sample_rate: number;
    base_chunk_size: number;
  };
  ttl: {
    latent_dim: number;
    chunk_compress_factor: number;
  };
}

export interface SupertonicVoiceStyleJson {
  style_ttl: {
    dims: number[];
    data: unknown[];
  };
  style_dp: {
    dims: number[];
    data: unknown[];
  };
}

export interface OrtTensorLike {
  readonly dims: readonly number[];
  readonly data: ArrayLike<number | bigint>;
}

export interface OrtSessionLike {
  run(
    feeds: Record<string, OrtTensorLike>
  ): Promise<Record<string, OrtTensorLike>>;
  release?(): Promise<void>;
}

export interface OrtRuntimeLike {
  Tensor: new (
    type: string,
    data: Float32Array | BigInt64Array,
    dims: readonly number[]
  ) => OrtTensorLike;
  InferenceSession: {
    create(
      source: string | Uint8Array,
      options?: Record<string, unknown>
    ): Promise<OrtSessionLike>;
  };
  env?: {
    wasm?: {
      wasmPaths?: string;
      numThreads?: number;
      proxy?: boolean;
    };
  };
}

export interface SupertonicAssetLoader {
  loadJson<T>(relativePath: string, signal?: AbortSignal): Promise<T>;
  loadBinary(
    relativePath: string,
    signal?: AbortSignal
  ): Promise<string | Uint8Array>;
}

export interface SupertonicSynthesisOutput {
  audio: Float32Array;
  sampleRate: number;
  durationSeconds: number;
  audioDurationMs: number;
  inferenceMs: number;
  realTimeFactor: number;
  voice: string;
  language: string;
  chunks: number;
}

export interface SupertonicSynthesizeParams {
  text: string;
  language?: string;
  voice?: string;
  speed?: number;
  steps?: number;
  silenceDurationSec?: number;
  signal?: AbortSignal;
  shouldStop?: () => boolean;
}

const VALID_LANG_SET = new Set<string>(SUPERTONIC_SUPPORTED_LANGUAGES);

export function normalizeSupertonicLanguage(language?: string): string {
  const short = (language || SUPERTONIC_CONFIG.defaultLanguageCode)
    .toLowerCase()
    .trim()
    .split(/[-_]/)[0];

  if (!VALID_LANG_SET.has(short)) {
    throw new Error(
      `Limbă nesuportată de Supertonic 3: ${language}. Disponibile: ${SUPERTONIC_SUPPORTED_LANGUAGES.join(", ")}`
    );
  }
  return short;
}

export function normalizeSupertonicVoice(voice?: string): SupertonicVoiceId {
  const candidate = (voice || SUPERTONIC_CONFIG.defaultVoice).trim().toUpperCase();
  if ((SUPERTONIC_VOICES as readonly string[]).includes(candidate)) {
    return candidate as SupertonicVoiceId;
  }
  throw new Error(
    `Voce Supertonic 3 necunoscută: ${voice}. Disponibile: ${SUPERTONIC_VOICES.join(", ")}`
  );
}

/**
 * Curăță markup HTML nevalid păstrând tag-urile de expresie suportate nativ de Supertonic 3
 * (<laugh>, <breath>, <sigh>) și normalizează diacriticele românești vechi cu sedilă.
 */
export function sanitizeSupertonicInput(text: string): string {
  const normalizedCedilla = text
    .replace(/\u015F/g, "\u0219") // ş -> ș
    .replace(/\u0163/g, "\u021B") // ţ -> ț
    .replace(/\u015E/g, "\u0218") // Ş -> Ș
    .replace(/\u0162/g, "\u021A"); // Ţ -> Ț

  return normalizedCedilla
    .replace(/<(?!\/?(?:laugh|breath|sigh)\b)[^>]*>/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function preprocessSupertonicText(rawText: string, lang: string): string {
  let text = sanitizeSupertonicInput(rawText).normalize("NFKD");

  const emojiPattern =
    /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}]+/gu;
  text = text.replace(emojiPattern, "");

  const replacements: Record<string, string> = {
    "–": "-",
    "‑": "-",
    "—": "-",
    _: " ",
    "\u201C": '"',
    "\u201D": '"',
    "\u2018": "'",
    "\u2019": "'",
    "´": "'",
    "`": "'",
    "[": " ",
    "]": " ",
    "|": " ",
    "/": " ",
    "#": " ",
    "→": " ",
    "←": " ",
  };
  for (const [k, v] of Object.entries(replacements)) {
    text = text.replaceAll(k, v);
  }

  text = text.replace(/[♥☆♡©\\]/g, "");

  const exprReplacements: Record<string, string> = {
    "@": " at ",
    "e.g.,": "for example, ",
    "i.e.,": "that is, ",
  };
  for (const [k, v] of Object.entries(exprReplacements)) {
    text = text.replaceAll(k, v);
  }

  text = text
    .replace(/ ,/g, ",")
    .replace(/ \./g, ".")
    .replace(/ !/g, "!")
    .replace(/ \?/g, "?")
    .replace(/ ;/g, ";")
    .replace(/ :/g, ":")
    .replace(/ '/g, "'");

  while (text.includes('""')) text = text.replace('""', '"');
  while (text.includes("''")) text = text.replace("''", "'");
  while (text.includes("``")) text = text.replace("``", "`");

  text = text.replace(/\s+/g, " ").trim();
  if (!text) return "";

  if (!/[.!?;:,'"')\]}…。」』】〉》›»]$/.test(text)) {
    text += ".";
  }

  return `<${lang}>${text}</${lang}>`;
}

export function chunkSupertonicText(text: string, maxLen = 300): string[] {
  const paragraphs = text
    .trim()
    .split(/\n\s*\n+/)
    .filter((p) => p.trim());
  const chunks: string[] = [];

  for (const paragraph of paragraphs) {
    const clean = paragraph.trim();
    if (!clean) continue;

    const sentences = clean.split(
      /(?<!Mr\.|Mrs\.|Ms\.|Dr\.|Prof\.|Sr\.|Jr\.|Ph\.D\.|etc\.|e\.g\.|i\.e\.|vs\.|Inc\.|Ltd\.|Co\.|Corp\.|St\.|Ave\.|Blvd\.)(?<!\b[A-Z]\.)(?<=[.!?])\s+/
    );

    let currentChunk = "";
    for (const sentence of sentences) {
      if (sentence.length > maxLen) {
        if (currentChunk) {
          chunks.push(currentChunk.trim());
          currentChunk = "";
        }
        let sub = "";
        for (const word of sentence.split(/\s+/)) {
          if (sub.length + word.length + 1 <= maxLen) {
            sub += (sub ? " " : "") + word;
          } else {
            if (sub) chunks.push(sub.trim());
            sub = word;
          }
        }
        if (sub) chunks.push(sub.trim());
        continue;
      }

      if (currentChunk.length + sentence.length + 1 <= maxLen) {
        currentChunk += (currentChunk ? " " : "") + sentence;
      } else {
        if (currentChunk) chunks.push(currentChunk.trim());
        currentChunk = sentence;
      }
    }
    if (currentChunk) {
      chunks.push(currentChunk.trim());
    }
  }

  return chunks;
}

export function createBrowserAssetLoader(): SupertonicAssetLoader {
  const resolveUrl = (relativePath: string) => {
    const origin =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : "http://localhost";
    const base =
      typeof import.meta !== "undefined" && import.meta.env?.BASE_URL
        ? import.meta.env.BASE_URL
        : "/";
    return new URL(relativePath, new URL(base, origin)).href;
  };

  return {
    async loadJson<T>(relativePath: string, signal?: AbortSignal): Promise<T> {
      const url = resolveUrl(relativePath);
      const response = await fetch(url, {
        credentials: "same-origin",
        signal,
      });
      if (!response.ok) {
        throw new Error(
          `Asset Supertonic 3 lipsă (${response.status}): ${relativePath}`
        );
      }
      const contentType = response.headers.get("content-type") || "";
      if (contentType.includes("text/html")) {
        throw new Error(`Asset Supertonic 3 invalid (HTML): ${relativePath}`);
      }
      return (await response.json()) as T;
    },

    async loadBinary(
      relativePath: string,
      signal?: AbortSignal
    ): Promise<Uint8Array> {
      const url = resolveUrl(relativePath);
      const response = await fetch(url, {
        credentials: "same-origin",
        signal,
      });
      if (!response.ok) {
        throw new Error(
          `Model ONNX Supertonic 3 lipsă (${response.status}): ${relativePath}`
        );
      }
      const contentType = response.headers.get("content-type") || "";
      if (contentType.includes("text/html")) {
        throw new Error(
          `Model ONNX Supertonic 3 invalid (HTML): ${relativePath}`
        );
      }
      const buffer = await response.arrayBuffer();
      if (!buffer.byteLength) {
        throw new Error(`Model ONNX Supertonic 3 gol: ${relativePath}`);
      }
      return new Uint8Array(buffer);
    },
  };
}

export async function loadBrowserOrtRuntime(): Promise<OrtRuntimeLike> {
  const ortModule = (await import("onnxruntime-web")) as unknown as OrtRuntimeLike;
  if (typeof window !== "undefined" && ortModule.env?.wasm) {
    const baseUrl = new URL(
      typeof import.meta !== "undefined" && import.meta.env?.BASE_URL
        ? import.meta.env.BASE_URL
        : "/",
      window.location.origin
    );
    ortModule.env.wasm.wasmPaths = new URL(
      SUPERTONIC_CONFIG.ortWasmBasePath,
      baseUrl
    ).href;
    // Compatibil fără COOP/COEP crossOriginIsolated (mobil Android / iFrame)
    ortModule.env.wasm.numThreads = 1;
  }
  return ortModule;
}

function flattenNumericNested(data: unknown[]): Float32Array {
  const flat: number[] = [];
  const stack: unknown[] = [data];
  while (stack.length) {
    const current = stack.pop();
    if (Array.isArray(current)) {
      for (let i = current.length - 1; i >= 0; i--) {
        stack.push(current[i]);
      }
    } else if (typeof current === "number") {
      flat.push(current);
    }
  }
  return Float32Array.from(flat);
}

interface LoadedStyleTensors {
  ttl: OrtTensorLike;
  dp: OrtTensorLike;
}

export class SupertonicOnnxSynthesizer {
  private ort: OrtRuntimeLike | null = null;
  private cfg: SupertonicTTSConfig | null = null;
  private indexer: number[] | null = null;
  private dpSession: OrtSessionLike | null = null;
  private textEncSession: OrtSessionLike | null = null;
  private vectorEstSession: OrtSessionLike | null = null;
  private vocoderSession: OrtSessionLike | null = null;
  private styles = new Map<SupertonicVoiceId, LoadedStyleTensors>();
  private initialized = false;

  private readonly getOrt: () => Promise<OrtRuntimeLike>;
  private readonly loader: SupertonicAssetLoader;
  private readonly executionProviders: string[];

  constructor(deps?: {
    getOrt?: () => Promise<OrtRuntimeLike>;
    loader?: SupertonicAssetLoader;
    executionProviders?: string[];
  }) {
    this.getOrt = deps?.getOrt ?? loadBrowserOrtRuntime;
    this.loader = deps?.loader ?? createBrowserAssetLoader();
    this.executionProviders = deps?.executionProviders ?? ["wasm"];
  }

  isInitialized(): boolean {
    return this.initialized;
  }

  getSampleRate(): number {
    return this.cfg?.ae.sample_rate ?? SUPERTONIC_CONFIG.sampleRate;
  }

  async initialize(options?: {
    voice?: string;
    signal?: AbortSignal;
    shouldStop?: () => boolean;
  }): Promise<void> {
    const checkStop = () => {
      options?.signal?.throwIfAborted();
      if (options?.shouldStop?.()) {
        throw new DOMException("Global STOP active", "AbortError");
      }
    };

    checkStop();

    if (!this.initialized) {
      const ort = await this.getOrt();
      checkStop();

      const [cfg, indexer] = await Promise.all([
        this.loader.loadJson<SupertonicTTSConfig>(
          SUPERTONIC_CONFIG.modelFiles.ttsConfig,
          options?.signal
        ),
        this.loader.loadJson<number[]>(
          SUPERTONIC_CONFIG.modelFiles.unicodeIndexer,
          options?.signal
        ),
      ]);
      checkStop();

      if (!Array.isArray(indexer) || indexer.length < 1000) {
        throw new Error("unicode_indexer.json invalid pentru Supertonic 3");
      }

      const sessionOpts = {
        executionProviders: this.executionProviders,
        graphOptimizationLevel: "all",
      };

      const loadSession = async (relPath: string): Promise<OrtSessionLike> => {
        checkStop();
        const source = await this.loader.loadBinary(relPath, options?.signal);
        checkStop();
        return ort.InferenceSession.create(source, sessionOpts);
      };

      const dpSession = await loadSession(
        SUPERTONIC_CONFIG.modelFiles.durationPredictor
      );
      const textEncSession = await loadSession(
        SUPERTONIC_CONFIG.modelFiles.textEncoder
      );
      const vectorEstSession = await loadSession(
        SUPERTONIC_CONFIG.modelFiles.vectorEstimator
      );
      const vocoderSession = await loadSession(
        SUPERTONIC_CONFIG.modelFiles.vocoder
      );

      this.ort = ort;
      this.cfg = cfg;
      this.indexer = indexer;
      this.dpSession = dpSession;
      this.textEncSession = textEncSession;
      this.vectorEstSession = vectorEstSession;
      this.vocoderSession = vocoderSession;
      this.initialized = true;
    }

    const voiceId = normalizeSupertonicVoice(options?.voice);
    await this.loadVoiceStyle(voiceId, options?.signal);
  }

  async loadVoiceStyle(
    voice: SupertonicVoiceId,
    signal?: AbortSignal
  ): Promise<LoadedStyleTensors> {
    const cached = this.styles.get(voice);
    if (cached) return cached;
    if (!this.ort) {
      throw new Error("Supertonic ONNX runtime neinițializat");
    }

    const styleJson = await this.loader.loadJson<SupertonicVoiceStyleJson>(
      `${SUPERTONIC_CONFIG.modelFiles.voiceStylesDir}/${voice}.json`,
      signal
    );

    const ttlData = flattenNumericNested(styleJson.style_ttl.data);
    const dpData = flattenNumericNested(styleJson.style_dp.data);
    const loaded: LoadedStyleTensors = {
      ttl: new this.ort.Tensor("float32", ttlData, styleJson.style_ttl.dims),
      dp: new this.ort.Tensor("float32", dpData, styleJson.style_dp.dims),
    };

    this.styles.set(voice, loaded);
    return loaded;
  }

  private encodeText(
    text: string,
    lang: string
  ): {
    textIdsTensor: OrtTensorLike;
    textMaskTensor: OrtTensorLike;
  } {
    if (!this.ort || !this.indexer) {
      throw new Error("Supertonic text processor neinițializat");
    }
    const processed = preprocessSupertonicText(text, lang);
    if (!processed) {
      throw new Error("Text gol după normalizare");
    }

    const ids = new BigInt64Array(processed.length);
    for (let i = 0; i < processed.length; i++) {
      const cp = processed.codePointAt(i) ?? 0;
      const mapped = cp < this.indexer.length ? this.indexer[cp] : -1;
      ids[i] = BigInt(mapped);
    }

    const mask = new Float32Array(processed.length).fill(1);
    return {
      textIdsTensor: new this.ort.Tensor("int64", ids, [1, processed.length]),
      textMaskTensor: new this.ort.Tensor("float32", mask, [
        1,
        1,
        processed.length,
      ]),
    };
  }

  private sampleNoisyLatent(durationSeconds: number): {
    xt: Float32Array;
    latentMaskTensor: OrtTensorLike;
    latentDimVal: number;
    latentLen: number;
    wavLen: number;
  } {
    if (!this.ort || !this.cfg) {
      throw new Error("Supertonic ONNX neinițializat");
    }
    const sampleRate = this.cfg.ae.sample_rate;
    const chunkSize =
      this.cfg.ae.base_chunk_size * this.cfg.ttl.chunk_compress_factor;
    const wavLen = Math.max(1, Math.floor(durationSeconds * sampleRate));
    const latentLen = Math.max(1, Math.floor((wavLen + chunkSize - 1) / chunkSize));
    const latentDimVal =
      this.cfg.ttl.latent_dim * this.cfg.ttl.chunk_compress_factor;

    const xt = new Float32Array(latentDimVal * latentLen);
    for (let i = 0; i < xt.length; i++) {
      const u1 = Math.max(0.0001, Math.random());
      const u2 = Math.random();
      xt[i] = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    }

    const mask = new Float32Array(latentLen).fill(1.0);
    return {
      xt,
      latentMaskTensor: new this.ort.Tensor("float32", mask, [1, 1, latentLen]),
      latentDimVal,
      latentLen,
      wavLen,
    };
  }

  async synthesize(
    params: SupertonicSynthesizeParams
  ): Promise<SupertonicSynthesisOutput> {
    const checkStop = () => {
      params.signal?.throwIfAborted();
      if (params.shouldStop?.()) {
        throw new DOMException("Global STOP active", "AbortError");
      }
    };

    checkStop();

    const voice = normalizeSupertonicVoice(params.voice);
    const language = normalizeSupertonicLanguage(params.language);

    if (!this.initialized) {
      await this.initialize({
        voice,
        signal: params.signal,
        shouldStop: params.shouldStop,
      });
    }

    const style = await this.loadVoiceStyle(voice, params.signal);
    checkStop();

    if (
      !this.ort ||
      !this.cfg ||
      !this.dpSession ||
      !this.textEncSession ||
      !this.vectorEstSession ||
      !this.vocoderSession
    ) {
      throw new Error("Sesiunile ONNX Supertonic 3 nu sunt pregătite");
    }

    const speed = Math.max(0.5, Math.min(2.0, params.speed ?? SUPERTONIC_CONFIG.defaultSpeed));
    const totalStep = Math.max(
      2,
      Math.min(16, Math.round(params.steps ?? SUPERTONIC_CONFIG.defaultDenoisingSteps))
    );
    const silenceDurationSec =
      params.silenceDurationSec ?? SUPERTONIC_CONFIG.defaultSilenceDurationSec;

    const maxLen = language === "ko" || language === "ja" ? 120 : 300;
    const chunks = chunkSupertonicText(sanitizeSupertonicInput(params.text), maxLen);
    if (chunks.length === 0) {
      throw new Error("Text gol pentru sinteza Supertonic 3");
    }

    const startedAt = performance.now();
    const sampleRate = this.cfg.ae.sample_rate;
    const silenceSamples = Math.floor(silenceDurationSec * sampleRate);

    const wavSegments: Float32Array[] = [];
    let totalWavSamples = 0;
    let totalAudioDurationSec = 0;

    for (let c = 0; c < chunks.length; c++) {
      checkStop();

      const { textIdsTensor, textMaskTensor } = this.encodeText(
        chunks[c],
        language
      );

      const dpOut = await this.dpSession.run({
        text_ids: textIdsTensor,
        style_dp: style.dp,
        text_mask: textMaskTensor,
      });
      checkStop();

      const rawDuration = Number(dpOut.duration.data[0] ?? 0.5);
      const chunkDuration = Math.max(0.15, rawDuration / speed);

      const teOut = await this.textEncSession.run({
        text_ids: textIdsTensor,
        style_ttl: style.ttl,
        text_mask: textMaskTensor,
      });
      checkStop();

      const { xt: initialXt, latentMaskTensor, latentDimVal, latentLen, wavLen } =
        this.sampleNoisyLatent(chunkDuration);
      let xt = initialXt;

      const totalStepTensor = new this.ort.Tensor(
        "float32",
        new Float32Array([totalStep]),
        [1]
      );

      for (let step = 0; step < totalStep; step++) {
        checkStop();
        const curStepTensor = new this.ort.Tensor(
          "float32",
          new Float32Array([step]),
          [1]
        );
        const xtTensor = new this.ort.Tensor(
          "float32",
          xt,
          [1, latentDimVal, latentLen]
        );
        const veOut = await this.vectorEstSession.run({
          noisy_latent: xtTensor,
          text_emb: teOut.text_emb,
          style_ttl: style.ttl,
          latent_mask: latentMaskTensor,
          text_mask: textMaskTensor,
          current_step: curStepTensor,
          total_step: totalStepTensor,
        });
        xt = Float32Array.from(veOut.denoised_latent.data as ArrayLike<number>);
      }

      checkStop();
      const vocOut = await this.vocoderSession.run({
        latent: new this.ort.Tensor("float32", xt, [1, latentDimVal, latentLen]),
      });
      checkStop();

      const rawWav = vocOut.wav_tts.data as ArrayLike<number>;
      const sliceLen = Math.min(wavLen, rawWav.length);
      const chunkWav = new Float32Array(sliceLen);
      for (let i = 0; i < sliceLen; i++) {
        const s = rawWav[i];
        chunkWav[i] = Number.isFinite(s) ? Math.max(-1, Math.min(1, s)) : 0;
      }

      if (wavSegments.length > 0 && silenceSamples > 0) {
        const silence = new Float32Array(silenceSamples);
        wavSegments.push(silence);
        totalWavSamples += silence.length;
        totalAudioDurationSec += silenceDurationSec;
      }

      wavSegments.push(chunkWav);
      totalWavSamples += chunkWav.length;
      totalAudioDurationSec += chunkDuration;
    }

    const audio = new Float32Array(totalWavSamples);
    let offset = 0;
    for (const seg of wavSegments) {
      audio.set(seg, offset);
      offset += seg.length;
    }

    const inferenceMs = performance.now() - startedAt;
    const audioDurationMs = totalAudioDurationSec * 1000;

    return {
      audio,
      sampleRate,
      durationSeconds: totalAudioDurationSec,
      audioDurationMs,
      inferenceMs,
      realTimeFactor: audioDurationMs > 0 ? inferenceMs / audioDurationMs : 0,
      voice,
      language,
      chunks: chunks.length,
    };
  }

  async dispose(): Promise<void> {
    this.initialized = false;
    this.styles.clear();
    const sessions = [
      this.dpSession,
      this.textEncSession,
      this.vectorEstSession,
      this.vocoderSession,
    ];
    this.dpSession = null;
    this.textEncSession = null;
    this.vectorEstSession = null;
    this.vocoderSession = null;
    this.cfg = null;
    this.indexer = null;
    this.ort = null;

    await Promise.all(
      sessions.map((session) => session?.release?.().catch(() => undefined))
    );
  }
}

export function encodeWavPcm16(
  audio: Float32Array,
  sampleRate: number
): ArrayBuffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = audio.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  let pos = 44;
  for (let i = 0; i < audio.length; i++) {
    const clamped = Math.max(-1, Math.min(1, audio[i]));
    view.setInt16(pos, Math.round(clamped * 32767), true);
    pos += 2;
  }

  return buffer;
}
