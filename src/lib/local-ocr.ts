/**
 * Textul din poze, citit pe dispozitiv: PaddleOCR (PP-OCRv6 mic, Apache-2.0), cu Tesseract ca rezervă.
 * Poza nu pleacă nicăieri. Modelele (31 MB) se descarcă o singură dată, de pe GitHub, la o versiune fixă și cu amprenta verificată.
 * Proba în română (facturi, bonuri, lege, afișe; 23.12.2026): 1,7% greșeli, față de 4% la Tesseract.
 */
import type { PaddleOcrService, RecognitionOptions } from "ppu-paddle-ocr/web";

export interface LocalOcrResult {
  text: string;
  /** 0–100 */
  confidence: number;
  engine: "PaddleOCR" | "Tesseract";
}

export interface OcrProgress {
  step: "descarc" | "citesc";
  /** 0–100, doar la descărcare */
  percent?: number;
}

const COMMIT = "60c7c79a407c434c4dee94221703fd3278471f57";
const REPO = "PT-Perkasa-Pilar-Utama/ppu-paddle-ocr-models";
export const OCR_MODEL_FILES = {
  detection: {
    url: `https://media.githubusercontent.com/media/${REPO}/${COMMIT}/detection/PP-OCRv6_small_det.onnx`,
    sha256: "d73e0058b7a8086bbd57f3d10b8bcd4ff95363f67e06e2762b5e814fe9c9410e",
    bytes: 9_880_512,
  },
  recognition: {
    url: `https://media.githubusercontent.com/media/${REPO}/${COMMIT}/recognition/PP-OCRv6_small_rec.onnx`,
    sha256: "5435fd747c9e0efe15a96d0b378d5bd157e9492ed8fd80edf08f30d02fa24634",
    bytes: 21_159_378,
  },
  charactersDictionary: {
    url: `https://raw.githubusercontent.com/${REPO}/${COMMIT}/recognition/ppocrv6_dict.txt`,
    sha256: "41557512862dfe31970cf22407742b629725461dd84c0d8771bde9c87c2202c8",
    bytes: 74_948,
  },
};
const CACHE = "ap-paddleocr-v6-small";
const TOTAL = Object.values(OCR_MODEL_FILES).reduce((s, f) => s + f.bytes, 0);

const openCache = () => (typeof caches === "undefined" ? Promise.resolve(null) : caches.open(CACHE).catch(() => null));

/** Modelele sunt deja pe dispozitiv? */
export async function ocrModelsReady(): Promise<boolean> {
  const cache = await openCache();
  if (!cache) return false;
  const hits = await Promise.all(Object.values(OCR_MODEL_FILES).map((f) => cache.match(f.url)));
  return hits.every(Boolean);
}

async function loadFile(file: (typeof OCR_MODEL_FILES)["detection"], onBytes: (n: number) => void): Promise<ArrayBuffer> {
  const cache = await openCache();
  const hit = await cache?.match(file.url);
  if (hit) {
    onBytes(file.bytes);
    return hit.arrayBuffer();
  }
  const res = await fetch(file.url);
  if (!res.ok || !res.body) throw new Error(`Modelul de citire nu s-a descărcat (${res.status}).`);
  const data = new Uint8Array(file.bytes);
  let at = 0;
  const reader = res.body.getReader();
  for (let r = await reader.read(); !r.done; r = await reader.read()) {
    if (at + r.value.length > data.length) throw new Error("Modelul de citire nu are mărimea așteptată.");
    data.set(r.value, at);
    at += r.value.length;
    onBytes(r.value.length);
  }
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  if (Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("") !== file.sha256) throw new Error("Modelul de citire descărcat nu e cel așteptat.");
  await cache?.put(file.url, new Response(data)).catch(() => {}); // fără loc pe telefon: merge și așa, dar îl cere din nou
  return data.buffer;
}

let service: Promise<PaddleOcrService> | null = null;

function getService(onProgress?: (p: OcrProgress) => void): Promise<PaddleOcrService> {
  service ??= (async () => {
    let done = 0;
    const onBytes = (n: number) => onProgress?.({ step: "descarc", percent: Math.min(100, Math.round(((done += n) / TOTAL) * 100)) });
    const ort = await import("onnxruntime-web");
    const [detection, recognition, charactersDictionary] = await Promise.all([
      loadFile(OCR_MODEL_FILES.detection, onBytes),
      loadFile(OCR_MODEL_FILES.recognition, onBytes),
      loadFile(OCR_MODEL_FILES.charactersDictionary, onBytes),
    ]);
    // La încărcare, biblioteca trimite motorul la un CDN. Fără adresă, el vine din aplicație.
    // Vocea folosește același modul, deci la final punem la loc setarea ei.
    const before = ort.env.wasm.wasmPaths;
    try {
      const { PaddleOcrService } = await import("ppu-paddle-ocr/web");
      ort.env.wasm.wasmPaths = undefined;
      const s = new PaddleOcrService({
        model: { detection, recognition, charactersDictionary },
        recognition: { minimumConfidence: 0.3 } as RecognitionOptions, // dicționarul vine din `model`
        session: { executionProviders: ["wasm"], graphOptimizationLevel: "all" },
      });
      await s.initialize();
      return s;
    } finally {
      ort.env.wasm.wasmPaths = before;
    }
  })();
  service.catch(() => (service = null)); // o descărcare întreruptă se poate relua
  return service;
}

/** Modelul scrie uneori ş/ţ cu sedilă; în română corect e cu virgulă. */
export function romanianLetters(text: string): string {
  return text.replace(/ş/g, "ș").replace(/ţ/g, "ț").replace(/Ş/g, "Ș").replace(/Ţ/g, "Ț");
}

async function withTesseract(image: Blob): Promise<LocalOcrResult> {
  const { recognize } = await import("tesseract.js");
  const { data } = await recognize(image, "ron+eng");
  return { text: romanianLetters(data.text.trim()), confidence: Math.round(data.confidence || 0), engine: "Tesseract" };
}

export async function recognizeImageLocally(image: Blob, onProgress?: (p: OcrProgress) => void): Promise<LocalOcrResult> {
  try {
    const s = await getService(onProgress);
    onProgress?.({ step: "citesc" });
    const { text, confidence } = await s.recognize(await image.arrayBuffer());
    return { text: romanianLetters(text.trim()), confidence: Math.round(confidence * 100), engine: "PaddleOCR" };
  } catch (err) {
    console.warn("[text din poze] PaddleOCR nu a mers; încerc Tesseract.", err);
    onProgress?.({ step: "citesc" });
    return withTesseract(image);
  }
}
