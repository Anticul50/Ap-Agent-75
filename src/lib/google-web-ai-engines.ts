/**
 * Real, lazy-loaded browser AI engines for the verified official Google technologies:
 * - MediaPipe Vision (@mediapipe/tasks-vision)
 * - YAMNet Environmental Sound Classifier (@mediapipe/tasks-audio)
 * - TensorFlow.js (@tensorflow/tfjs)
 * - MediaPipe Text (@mediapipe/tasks-text: LanguageDetector, TextClassifier, TextEmbedder)
 * - MediaPipe GenAI (@mediapipe/tasks-genai: LlmInference for Gemma / LiteRT Web models)
 * - Google EmbeddingGemma 300M (onnx-community/embeddinggemma-300m-ONNX via @huggingface/transformers, dtype: q8)
 */

// ============================================================================
// #05 MediaPipe — Real GestureRecognizer, ObjectDetector, Face & Pose
// ============================================================================

let gestureRecognizerPromise: Promise<any> | null = null;

export interface MediaPipeGestureHit {
  name: string;
  score: number;
  handedness: string;
}

export async function getMediaPipeGestureRecognizer(): Promise<any> {
  if (!gestureRecognizerPromise) {
    gestureRecognizerPromise = (async () => {
      const vision = await import("@mediapipe/tasks-vision");
      const filesetResolver = await vision.FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm"
      );
      return vision.GestureRecognizer.createFromOptions(filesetResolver, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task",
          delegate: "GPU",
        },
        runningMode: "VIDEO",
        numHands: 2,
      });
    })().catch((err) => {
      gestureRecognizerPromise = null;
      throw err;
    });
  }
  return gestureRecognizerPromise;
}

export function detectMediaPipeGestureFrame(
  recognizer: any,
  video: HTMLVideoElement,
  timestampMs: number
): MediaPipeGestureHit[] {
  const result = recognizer.recognizeForVideo(video, timestampMs);
  const hits: MediaPipeGestureHit[] = [];
  const gestures = result?.gestures || [];
  const handedness = result?.handednesses || [];
  for (let i = 0; i < gestures.length; i++) {
    const top = gestures[i]?.[0];
    if (top?.categoryName) {
      hits.push({
        name: String(top.categoryName),
        score: Number(top.score || 0),
        handedness: String(handedness[i]?.[0]?.categoryName || ""),
      });
    }
  }
  return hits;
}

export type MediaPipeVisionMode = "gestures" | "objects" | "face" | "pose";

export interface MediaPipeObjectHit {
  label: string;
  score: number;
}

export interface MediaPipeFaceSummary {
  faceCount: number;
  expressions: Array<{ name: string; score: number }>;
}

export interface MediaPipePoseSummary {
  poseCount: number;
  visibleKeypoints: number;
  postureHint: string;
}

let objectDetectorPromise: Promise<any> | null = null;
let faceLandmarkerPromise: Promise<any> | null = null;
let poseLandmarkerPromise: Promise<any> | null = null;

async function getVisionFileset() {
  const vision = await import("@mediapipe/tasks-vision");
  const filesetResolver = await vision.FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm"
  );
  return { vision, filesetResolver };
}

export async function getMediaPipeObjectDetector(): Promise<any> {
  if (!objectDetectorPromise) {
    objectDetectorPromise = (async () => {
      const { vision, filesetResolver } = await getVisionFileset();
      return vision.ObjectDetector.createFromOptions(filesetResolver, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite",
          delegate: "GPU",
        },
        runningMode: "VIDEO",
        scoreThreshold: 0.35,
        maxResults: 5,
      });
    })().catch((err) => {
      objectDetectorPromise = null;
      throw err;
    });
  }
  return objectDetectorPromise;
}

export function detectMediaPipeObjectFrame(
  detector: any,
  video: HTMLVideoElement,
  timestampMs: number
): MediaPipeObjectHit[] {
  const result = detector.detectForVideo(video, timestampMs);
  const detections = result?.detections || [];
  const hits: MediaPipeObjectHit[] = [];
  for (const d of detections) {
    const top = d?.categories?.[0];
    if (top?.categoryName) {
      hits.push({
        label: String(top.categoryName),
        score: Number(top.score || 0),
      });
    }
  }
  return hits;
}

export async function getMediaPipeFaceLandmarker(): Promise<any> {
  if (!faceLandmarkerPromise) {
    faceLandmarkerPromise = (async () => {
      const { vision, filesetResolver } = await getVisionFileset();
      return vision.FaceLandmarker.createFromOptions(filesetResolver, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
          delegate: "GPU",
        },
        runningMode: "VIDEO",
        outputFaceBlendshapes: true,
        numFaces: 2,
      });
    })().catch((err) => {
      faceLandmarkerPromise = null;
      throw err;
    });
  }
  return faceLandmarkerPromise;
}

export function detectMediaPipeFaceFrame(
  landmarker: any,
  video: HTMLVideoElement,
  timestampMs: number
): MediaPipeFaceSummary {
  const result = landmarker.detectForVideo(video, timestampMs);
  const faces = result?.faceLandmarks || [];
  const blendshapes = result?.faceBlendshapes?.[0]?.categories || [];
  const expressions = blendshapes
    .filter((b: any) => b?.categoryName && b.categoryName !== "_neutral" && Number(b.score) >= 0.2)
    .sort((a: any, b: any) => Number(b.score || 0) - Number(a.score || 0))
    .slice(0, 4)
    .map((b: any) => ({
      name: String(b.categoryName),
      score: Number(b.score || 0),
    }));
  return {
    faceCount: faces.length,
    expressions,
  };
}

export async function getMediaPipePoseLandmarker(): Promise<any> {
  if (!poseLandmarkerPromise) {
    poseLandmarkerPromise = (async () => {
      const { vision, filesetResolver } = await getVisionFileset();
      return vision.PoseLandmarker.createFromOptions(filesetResolver, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
          delegate: "GPU",
        },
        runningMode: "VIDEO",
        numPoses: 1,
      });
    })().catch((err) => {
      poseLandmarkerPromise = null;
      throw err;
    });
  }
  return poseLandmarkerPromise;
}

export function detectMediaPipePoseFrame(
  landmarker: any,
  video: HTMLVideoElement,
  timestampMs: number
): MediaPipePoseSummary {
  const result = landmarker.detectForVideo(video, timestampMs);
  const poses = result?.landmarks || [];
  if (!poses.length) {
    return { poseCount: 0, visibleKeypoints: 0, postureHint: "Nicio persoană detectată în cadru." };
  }
  const pts = poses[0] || [];
  const visible = pts.filter((p: any) => Number(p?.visibility ?? 1) >= 0.5).length;
  const leftShoulder = pts[11];
  const rightShoulder = pts[12];
  let postureHint = "Postură detectată";
  if (leftShoulder && rightShoulder) {
    const tilt = Math.abs(Number(leftShoulder.y) - Number(rightShoulder.y));
    postureHint = tilt < 0.05 ? "Umeri aliniați (postură dreaptă)" : "Umeri ușor înclinați";
  }
  return {
    poseCount: poses.length,
    visibleKeypoints: visible,
    postureHint,
  };
}

// ============================================================================
// #13 YAMNet — Real Environmental Sound Classifier (@mediapipe/tasks-audio)
// ============================================================================

let yamnetClassifierPromise: Promise<any> | null = null;

export interface YamnetCategoryHit {
  label: string;
  score: number;
}

export async function getYamnetClassifier(): Promise<any> {
  if (!yamnetClassifierPromise) {
    yamnetClassifierPromise = (async () => {
      const audio = await import("@mediapipe/tasks-audio");
      const filesetResolver = await audio.FilesetResolver.forAudioTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-audio/wasm"
      );
      return audio.AudioClassifier.createFromOptions(filesetResolver, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite",
        },
        maxResults: 5,
        scoreThreshold: 0.08,
      });
    })().catch((err) => {
      yamnetClassifierPromise = null;
      throw err;
    });
  }
  return yamnetClassifierPromise;
}

export function classifyYamnetBuffer(
  classifier: any,
  pcm: Float32Array,
  sampleRate: number
): YamnetCategoryHit[] {
  const results = classifier.classify(pcm, sampleRate);
  const cats = results?.[0]?.classifications?.[0]?.categories || [];
  return cats.slice(0, 5).map((c: any) => ({
    label: String(c.displayName || c.categoryName || "Unknown"),
    score: Number(c.score || 0),
  }));
}

// ============================================================================
// #28 TensorFlow.js — Real Local GPU/CPU Tensor Runtime & Linear Fit
// ============================================================================

export interface TensorFlowRunResult {
  backend: string;
  tfVersion: string;
  matmulMs: number;
  slope: number;
  intercept: number;
  predictedNext: number;
  activeTensors: number;
}

export async function runTensorFlowJsLocal(series: number[]): Promise<TensorFlowRunResult> {
  const clean = series.filter((n) => Number.isFinite(n));
  if (clean.length < 2) {
    throw new Error("Introdu cel puțin 2 valori numerice pentru rularea TensorFlow.js.");
  }

  const tf = await import("@tensorflow/tfjs");
  await tf.ready();

  const t0 = performance.now();
  tf.tidy(() => {
    const a = tf.randomNormal([256, 256]);
    const b = tf.randomNormal([256, 256]);
    const c = tf.matMul(a, b);
    c.dataSync();
  });
  const matmulMs = Number((performance.now() - t0).toFixed(1));

  const xsValues = clean.map((_, i) => i);
  const meanY = clean.reduce((acc, v) => acc + v, 0) / clean.length;
  const scaleY = Math.max(1, Math.max(...clean.map((v) => Math.abs(v - meanY))));
  const normY = clean.map((v) => (v - meanY) / scaleY);

  const initW = tf.scalar(0.0);
  const initB = tf.scalar(0.0);
  const w = tf.variable(initW);
  const b = tf.variable(initB);
  initW.dispose();
  initB.dispose();
  const xs = tf.tensor1d(xsValues);
  const ys = tf.tensor1d(normY);
  const optimizer = tf.train.adam(0.15);

  for (let step = 0; step < 80; step++) {
    optimizer.minimize(() => {
      const pred = xs.mul(w).add(b);
      return pred.sub(ys).square().mean() as any;
    });
  }

  const wVal = w.dataSync()[0] * scaleY;
  const bVal = b.dataSync()[0] * scaleY + meanY;
  const predictedNext = wVal * clean.length + bVal;

  xs.dispose();
  ys.dispose();
  w.dispose();
  b.dispose();
  optimizer.dispose();

  return {
    backend: tf.getBackend() || "cpu",
    tfVersion: tf.version?.tfjs || "4.x",
    matmulMs,
    slope: Number(wVal.toFixed(3)),
    intercept: Number(bVal.toFixed(2)),
    predictedNext: Number(predictedNext.toFixed(2)),
    activeTensors: tf.memory().numTensors,
  };
}

// ============================================================================
// MediaPipe Text (@mediapipe/tasks-text) — Real Google Official WASM Tasks
// ============================================================================

let textFilesetPromise: Promise<any> | null = null;
let langDetectorPromise: Promise<any> | null = null;
let textClassifierPromise: Promise<any> | null = null;
let textEmbedderPromise: Promise<any> | null = null;

async function getTextFileset() {
  if (!textFilesetPromise) {
    textFilesetPromise = (async () => {
      const textMod = await import("@mediapipe/tasks-text");
      const fileset = await textMod.FilesetResolver.forTextTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-text/wasm"
      );
      return { textMod, fileset };
    })().catch((err) => {
      textFilesetPromise = null;
      throw err;
    });
  }
  return textFilesetPromise;
}

export interface MediaPipeLanguageHit {
  languageCode: string;
  probability: number;
}

export async function detectLanguageMediaPipe(input: string): Promise<MediaPipeLanguageHit[]> {
  const clean = input.trim();
  if (!clean) throw new Error("Introdu un text pentru detecția limbii.");
  if (!langDetectorPromise) {
    langDetectorPromise = (async () => {
      const { textMod, fileset } = await getTextFileset();
      return textMod.LanguageDetector.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/language_detector/language_detector/float32/latest/language_detector.tflite",
        },
        maxResults: 5,
      });
    })().catch((err) => {
      langDetectorPromise = null;
      throw err;
    });
  }
  const detector = await langDetectorPromise;
  const result = detector.detect(clean);
  return (result?.languages || []).map((l: any) => ({
    languageCode: String(l.languageCode || "unknown"),
    probability: Number(l.probability || 0),
  }));
}

export interface MediaPipeTextClassHit {
  categoryName: string;
  score: number;
}

export async function classifyTextMediaPipe(input: string): Promise<MediaPipeTextClassHit[]> {
  const clean = input.trim();
  if (!clean) throw new Error("Introdu un text pentru clasificare (modelul BERT oficial este antrenat pentru engleză).");
  if (!textClassifierPromise) {
    textClassifierPromise = (async () => {
      const { textMod, fileset } = await getTextFileset();
      return textMod.TextClassifier.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/text_classifier/bert_classifier/float32/latest/bert_classifier.tflite",
        },
      });
    })().catch((err) => {
      textClassifierPromise = null;
      throw err;
    });
  }
  const classifier = await textClassifierPromise;
  const result = classifier.classify(clean);
  const cats = result?.classifications?.[0]?.categories || [];
  return cats.map((c: any) => ({
    categoryName: String(c.categoryName || c.displayName || "unknown"),
    score: Number(c.score || 0),
  }));
}

export interface MediaPipeTextSimilarityHit {
  index: number;
  text: string;
  score: number;
}

export async function compareTextsMediaPipe(
  query: string,
  documents: string[]
): Promise<MediaPipeTextSimilarityHit[]> {
  const cleanQuery = query.trim();
  const cleanDocs = documents.map((d) => d.trim()).filter(Boolean);
  if (!cleanQuery || cleanDocs.length === 0) {
    throw new Error("Introdu o interogare și cel puțin un document.");
  }
  const { textMod, fileset } = await getTextFileset();
  if (!textEmbedderPromise) {
    textEmbedderPromise = textMod.TextEmbedder.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath:
          "https://storage.googleapis.com/mediapipe-models/text_embedder/universal_sentence_encoder/float32/latest/universal_sentence_encoder.tflite",
      },
    }).catch((err: unknown) => {
      textEmbedderPromise = null;
      throw err;
    });
  }
  const embedder = await textEmbedderPromise;
  const qEmb = embedder.embed(cleanQuery).embeddings?.[0];
  if (!qEmb) return [];
  const hits: MediaPipeTextSimilarityHit[] = cleanDocs.map((text, index) => {
    const dEmb = embedder.embed(text).embeddings?.[0];
    const score = dEmb ? Number(textMod.TextEmbedder.cosineSimilarity(qEmb, dEmb).toFixed(4)) : 0;
    return { index, text, score };
  });
  return hits.sort((a, b) => b.score - a.score);
}

// ============================================================================
// Google EmbeddingGemma 300M (real ONNX weights via @huggingface/transformers)
// ============================================================================

const EMBEDDING_GEMMA_MODEL = "onnx-community/embeddinggemma-300m-ONNX";
let embeddingGemmaPromise: Promise<any> | null = null;

async function getEmbeddingGemmaPipeline(onProgress?: (pct: number) => void): Promise<any> {
  if (!embeddingGemmaPromise) {
    embeddingGemmaPromise = (async () => {
      const { pipeline } = await import("@huggingface/transformers");
      const supportsWebGpu = typeof navigator !== "undefined" && "gpu" in navigator;
      const options: Record<string, unknown> = {
        dtype: "q8", // EmbeddingGemma nu suportă fp16; q8 este recomandat oficial.
        device: supportsWebGpu ? "webgpu" : "wasm",
        progress_callback: (info: any) => {
          if (typeof info?.progress === "number") {
            onProgress?.(Math.round(info.progress));
          }
        },
      };
      try {
        return await pipeline("feature-extraction", EMBEDDING_GEMMA_MODEL, options as any);
      } catch {
        // Dacă WebGPU e indisponibil pe GPU-ul curent, revenim curat pe WASM (același model real EmbeddingGemma).
        return await pipeline("feature-extraction", EMBEDDING_GEMMA_MODEL, {
          ...options,
          device: "wasm",
        } as any);
      }
    })().catch((err) => {
      embeddingGemmaPromise = null;
      throw err;
    });
  }
  return embeddingGemmaPromise;
}

export interface EmbeddingGemmaSearchResult {
  model: string;
  dimensions: number;
  hits: Array<{ index: number; text: string; score: number }>;
}

export async function searchEmbeddingGemmaLocal(
  query: string,
  documents: string[],
  onProgress?: (pct: number) => void
): Promise<EmbeddingGemmaSearchResult> {
  const cleanQuery = query.trim();
  const cleanDocs = documents.map((d) => d.trim()).filter(Boolean);
  if (!cleanQuery || cleanDocs.length === 0) {
    throw new Error("Introdu o întrebare și cel puțin un text pentru căutare.");
  }
  const extractor = await getEmbeddingGemmaPipeline(onProgress);
  // Prefixe oficiale Google EmbeddingGemma pentru retrieval semantic:
  const qOut = await extractor(`task: search result | query: ${cleanQuery}`, {
    pooling: "mean",
    normalize: true,
  });
  const qVec: Float32Array = qOut.data;
  const hits: Array<{ index: number; text: string; score: number }> = [];
  for (let i = 0; i < cleanDocs.length; i++) {
    const dOut = await extractor(`title: none | text: ${cleanDocs[i]}`, {
      pooling: "mean",
      normalize: true,
    });
    const dVec: Float32Array = dOut.data;
    let dot = 0;
    for (let j = 0; j < qVec.length; j++) dot += qVec[j] * dVec[j];
    hits.push({ index: i, text: cleanDocs[i], score: Number(dot.toFixed(4)) });
  }
  return {
    model: EMBEDDING_GEMMA_MODEL,
    dimensions: qVec.length,
    hits: hits.sort((a, b) => b.score - a.score),
  };
}

// ============================================================================
// MediaPipe GenAI (@mediapipe/tasks-genai) — Real Gemma / LiteRT Web Runtime
// ============================================================================

let genAiInstance: any = null;
let genAiLoadedKey: string | null = null;

export async function runMediaPipeGenAiFromModel(
  modelSource: { file?: File; url?: string },
  prompt: string,
  maxTokens = 256
): Promise<string> {
  const cleanPrompt = prompt.trim();
  if (!cleanPrompt) throw new Error("Introdu un prompt pentru modelul local.");

  let modelAssetPath = modelSource.url?.trim() || "";
  let sourceKey = modelAssetPath;
  let objectUrlToRevoke: string | null = null;

  if (modelSource.file) {
    sourceKey = `file:${modelSource.file.name}:${modelSource.file.size}:${modelSource.file.lastModified}`;
    if (genAiLoadedKey !== sourceKey) {
      objectUrlToRevoke = URL.createObjectURL(modelSource.file);
      modelAssetPath = objectUrlToRevoke;
    }
  } else if (modelAssetPath) {
    if (!/^https:\/\//i.test(modelAssetPath) && !modelAssetPath.startsWith("/")) {
      throw new Error("URL-ul modelului trebuie să fie HTTPS sau un fișier local ales de pe dispozitiv.");
    }
  } else {
    throw new Error("Alege un fișier local .task / .litertlm sau introdu un URL HTTPS valid.");
  }

  try {
    if (!genAiInstance || genAiLoadedKey !== sourceKey) {
      if (genAiInstance?.close) {
        try {
          genAiInstance.close();
        } catch {}
      }
      genAiInstance = null;
      genAiLoadedKey = null;

      const genai = await import("@mediapipe/tasks-genai");
      const fileset = await genai.FilesetResolver.forGenAiTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-genai/wasm"
      );
      genAiInstance = await genai.LlmInference.createFromOptions(fileset, {
        baseOptions: { modelAssetPath },
        maxTokens: Math.max(64, Math.min(2048, maxTokens)),
        topK: 40,
        temperature: 0.7,
      });
      genAiLoadedKey = sourceKey;
    }
    const response = await genAiInstance.generateResponse(cleanPrompt);
    return String(response || "");
  } finally {
    if (objectUrlToRevoke) {
      // Lăsăm bufferul modelului încărcat; eliberăm URL-ul temporar doar dacă nu a reușit încărcarea.
      if (genAiLoadedKey !== sourceKey) {
        URL.revokeObjectURL(objectUrlToRevoke);
      }
    }
  }
}

export function disposeMediaPipeGenAi(): void {
  if (genAiInstance?.close) {
    try {
      genAiInstance.close();
    } catch {}
  }
  genAiInstance = null;
  genAiLoadedKey = null;
}
