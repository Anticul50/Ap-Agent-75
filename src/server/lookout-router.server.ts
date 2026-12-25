import { Router } from "express";
import fs from "node:fs";
import { askAi, parseJsonReply } from "../lib/ai.server";
import { durableFile } from "../lib/durable-data.server";

export const lookoutRouter = Router();

const ALLOWED_IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const MAX_BASE64_CHARS = 11_000_000; // ~8 MB decoded

export interface LookoutScanRecord {
  id: string;
  summary: string;
  objectsDetected: string[];
  accessibilityNotes: string[];
  modelUsed?: string;
  timestamp: string;
}

let lookoutHistory: LookoutScanRecord[] = [];
const lookoutStore = durableFile("lookout-scans.json", {
  reload: loadLookoutHistory,
});

function loadLookoutHistory(): void {
  try {
    if (fs.existsSync(lookoutStore.path)) {
      const parsed = JSON.parse(fs.readFileSync(lookoutStore.path, "utf8"));
      if (Array.isArray(parsed)) lookoutHistory = parsed.slice(0, 30);
    }
  } catch {
    // ignore
  }
}
loadLookoutHistory();

lookoutRouter.get("/history", (_req, res) => {
  return res.json({ ok: true, scans: lookoutHistory.slice(0, 15) });
});

/**
 * Google Lookout Integration Router — routes images through askAi (gpt-6-luna first when configured).
 */
lookoutRouter.post("/analyze", async (req, res) => {
  try {
    const rawBase64 = typeof req.body?.imageBase64 === "string" ? req.body.imageBase64.trim() : "";
    const mimeType = typeof req.body?.mimeType === "string" ? req.body.mimeType.trim().toLowerCase() : "image/jpeg";

    if (!rawBase64) {
      return res.status(400).json({ error: "Lipsește imaginea pentru analiza Lookout." });
    }
    if (!ALLOWED_IMAGE_MIME.has(mimeType)) {
      return res.status(400).json({ error: "Format imagine neacceptat. Folosește JPEG, PNG, WebP sau GIF." });
    }
    if (rawBase64.length > MAX_BASE64_CHARS) {
      return res.status(413).json({ error: "Imaginea depășește limita maximă de 8 MB." });
    }

    const prompt = `Ești motorul de asistență vizuală Google Lookout. Analizează această imagine a mediului înconjurător și descrie clar ce se află în ea, cu accent pe accesibilitate, orientare în spațiu, obiecte, obstacole și eventual text vizibil.
Returnează STRICT JSON valid: {"summary":"...","objectsDetected":["..."],"accessibilityNotes":["..."]}`;

    const aiResp = await askAi({
      messages: [{ role: "user", content: prompt }],
      files: [{ name: "lookout-image", mimeType, data: rawBase64 }],
      responseFormat: "json",
      maxTokens: 1000,
      taskId: "lookout-vision",
    });

    const parsed = parseJsonReply<{
      summary?: string;
      objectsDetected?: string[];
      accessibilityNotes?: string[];
    }>(aiResp.text) || {};

    const scan: LookoutScanRecord = {
      id: `lookout-${Date.now()}`,
      summary: String(parsed.summary || aiResp.text || "Scenă analizată."),
      objectsDetected: Array.isArray(parsed.objectsDetected) ? parsed.objectsDetected.map(String) : [],
      accessibilityNotes: Array.isArray(parsed.accessibilityNotes) ? parsed.accessibilityNotes.map(String) : [],
      modelUsed: aiResp.model,
      timestamp: new Date().toISOString(),
    };

    lookoutHistory = [scan, ...lookoutHistory].slice(0, 30);
    lookoutStore.write(JSON.stringify(lookoutHistory, null, 2));

    return res.json({
      ok: true,
      description: scan,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la procesarea viziunii Lookout." });
  }
});
