/**
 * Real, lazy-loaded browser AI & local engines for AURA's Google Ecosystem:
 * - #05 MediaPipe Gesture Recognizer (@mediapipe/tasks-vision)
 * - #13 YAMNet Environmental Sound Classifier (@mediapipe/tasks-audio)
 * - #28 TensorFlow.js (@tensorflow/tfjs)
 * - #03 Gemini Nano (Chrome Built-in AI LanguageModel API)
 * - #20 Offline Browser Translator (Chrome Built-in Translator API)
 * - #17 Local Document OCR Scanner (tesseract.js)
 * - #02 Local Neural Embeddings (@huggingface/transformers / ONNX Runtime Web)
 * - #15 / #21 / #22 Persistent Local IndexedDB Knowledge Store
 */

// ============================================================================
// #05 MediaPipe — Real GestureRecognizer (@mediapipe/tasks-vision)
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

  // Real 256x256 tensor matrix multiplication timing
  const t0 = performance.now();
  tf.tidy(() => {
    const a = tf.randomNormal([256, 256]);
    const b = tf.randomNormal([256, 256]);
    const c = tf.matMul(a, b);
    c.dataSync();
  });
  const matmulMs = Number((performance.now() - t0).toFixed(1));

  // Real gradient-descent linear fit via tf.train.adam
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
// #03 Gemini Nano — Real Chrome Built-in AI (LanguageModel API)
// ============================================================================

export async function runChromeGeminiNanoPrompt(
  prompt: string,
  onDownloadProgress?: (pct: number) => void
): Promise<string> {
  const cleanPrompt = prompt.trim();
  if (!cleanPrompt) throw new Error("Introdu un mesaj pentru Gemini Nano.");

  const w = window as any;
  const lm = w.LanguageModel || w.ai?.languageModel;
  if (!lm?.create) {
    throw new Error(
      "Chrome Built-in AI (Gemini Nano) nu este activat în acest browser. În Chrome desktop: chrome://flags → activează #prompt-api-for-gemini-nano și #optimization-guide-on-device-model."
    );
  }

  const session = await lm.create({
    monitor(m: any) {
      m?.addEventListener?.("downloadprogress", (e: any) => {
        if (typeof e?.loaded === "number") {
          onDownloadProgress?.(Math.round(e.loaded * 100));
        }
      });
    },
  });

  try {
    const out = await session.prompt(cleanPrompt);
    return String(out || "");
  } finally {
    session.destroy?.();
  }
}

// ============================================================================
// #20 Chrome Built-in Offline Translator API
// ============================================================================

export async function runChromeOfflineTranslation(
  text: string,
  sourceLanguage: string,
  targetLanguage: string
): Promise<string> {
  const clean = text.trim();
  if (!clean) throw new Error("Introdu textul de tradus.");
  const w = window as any;
  const TranslatorCtor = w.Translator || w.translation;
  if (!TranslatorCtor?.create) {
    throw new Error(
      "API-ul nativ offline Translator nu este disponibil în acest browser (necesită Chrome desktop recent cu Translator API activat sau ML Kit pe Android)."
    );
  }
  const translator = await TranslatorCtor.create({ sourceLanguage, targetLanguage });
  try {
    const result = await translator.translate(clean);
    return String(result || "");
  } finally {
    translator.destroy?.();
  }
}

// ============================================================================
// #17 Local Offline Document OCR Scanner (tesseract.js)
// ============================================================================

export interface LocalOcrResult {
  text: string;
  confidence: number;
}

export async function scanDocumentOcrLocal(
  file: File,
  lang = "ron+eng",
  onProgress?: (pct: number) => void
): Promise<LocalOcrResult> {
  const Tesseract = await import("tesseract.js");
  const result = await Tesseract.recognize(file, lang, {
    logger: (m: any) => {
      if (m?.status === "recognizing text" && typeof m?.progress === "number") {
        onProgress?.(Math.round(m.progress * 100));
      }
    },
  });
  return {
    text: String(result?.data?.text || "").trim(),
    confidence: Math.round(Number(result?.data?.confidence || 0)),
  };
}

// ============================================================================
// #02 Neural Embeddings ONNX (@huggingface/transformers)
// ============================================================================

let embedderPromise: Promise<any> | null = null;

async function getLocalNeuralEmbedder(onProgress?: (pct: number) => void): Promise<any> {
  if (!embedderPromise) {
    embedderPromise = (async () => {
      const { pipeline } = await import("@huggingface/transformers");
      return pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", {
        progress_callback: (info: any) => {
          if (typeof info?.progress === "number") {
            onProgress?.(Math.round(info.progress));
          }
        },
      });
    })().catch((err) => {
      embedderPromise = null;
      throw err;
    });
  }
  return embedderPromise;
}

export interface NeuralSearchHit {
  index: number;
  text: string;
  score: number;
}

export async function semanticNeuralSearchLocal(
  query: string,
  documents: string[],
  onProgress?: (pct: number) => void
): Promise<NeuralSearchHit[]> {
  const cleanQuery = query.trim();
  const cleanDocs = documents.map((d) => d.trim()).filter(Boolean);
  if (!cleanQuery || cleanDocs.length === 0) return [];

  const extractor = await getLocalNeuralEmbedder(onProgress);
  const qOut = await extractor(cleanQuery, { pooling: "mean", normalize: true });
  const qVec: Float32Array = qOut.data;

  const hits: NeuralSearchHit[] = [];
  for (let i = 0; i < cleanDocs.length; i++) {
    const dOut = await extractor(cleanDocs[i], { pooling: "mean", normalize: true });
    const dVec: Float32Array = dOut.data;
    let dot = 0;
    for (let j = 0; j < qVec.length; j++) dot += qVec[j] * dVec[j];
    hits.push({
      index: i,
      text: cleanDocs[i],
      score: Number(dot.toFixed(3)),
    });
  }
  return hits.sort((a, b) => b.score - a.score);
}

// ============================================================================
// #15 / #21 / #22 Real Local Persistent IndexedDB Knowledge Store
// ============================================================================

const DB_NAME = "aura_google_local_db_v1";
const STORE_NAME = "notes";

export interface LocalDbNote {
  id: string;
  title: string;
  content: string;
  createdAt: number;
}

function openLocalDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB indisponibil."));
  });
}

export async function listLocalDbNotes(): Promise<LocalDbNote[]> {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const rows = (req.result as LocalDbNote[]) || [];
      resolve(rows.sort((a, b) => b.createdAt - a.createdAt));
    };
    req.onerror = () => reject(req.error);
  });
}

export async function addLocalDbNote(title: string, content: string): Promise<LocalDbNote> {
  const db = await openLocalDb();
  const note: LocalDbNote = {
    id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: title.trim() || "Notiță fără titlu",
    content: content.trim(),
    createdAt: Date.now(),
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(note);
    tx.oncomplete = () => resolve(note);
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteLocalDbNote(id: string): Promise<void> {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
