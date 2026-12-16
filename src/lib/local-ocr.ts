import { createWorker } from "tesseract.js";

export interface LocalOcrResult {
  text: string;
  confidence: number;
  lines: string[];
}

let workerInstance: any = null;

async function getLocalWorker() {
  if (!workerInstance) {
    workerInstance = await createWorker("ron+eng");
  }
  return workerInstance;
}

export async function recognizeImageLocally(imageSource: string | File | Blob): Promise<LocalOcrResult> {
  try {
    const worker = await getLocalWorker();
    const ret = await worker.recognize(imageSource);
    const data = ret.data;
    const lines = (data.lines || []).map((l: any) => l.text.trim()).filter(Boolean);
    return {
      text: data.text || "",
      confidence: data.confidence || 0,
      lines,
    };
  } catch (err: any) {
    console.error("Eroare Tesseract.js OCR local:", err);
    throw new Error(err?.message || "Nu s-a putut efectua OCR-ul local cu Tesseract.");
  }
}
