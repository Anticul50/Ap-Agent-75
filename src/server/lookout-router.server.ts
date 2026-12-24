import { Router } from "express";
import fs from "node:fs";
import { runGeminiInteraction } from "../lib/gemini-interactions.server";
import { durableFile } from "../lib/durable-data.server";

export const lookoutRouter = Router();

const ALLOWED_IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const MAX_BASE64_CHARS = 11_000_000; // ~8 MB decoded

export interface LookoutScanRecord {
  id: string;
  summary: string;
  objectsDetected: string[];
  accessibilityNotes: string[];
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
 * Google Lookout Integration Router (Environment & Spatial Vision Description via Gemini Interactions API)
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
Returnează o descriere narativă clară în limba română (potrivită pentru citire cu voce tare), lista obiectelor detectate și note de accesibilitate/siguranță.`;

    const aiResp = await runGeminiInteraction({
      model: "gemini-helium",
      input: [
        { type: "image", mime_type: mimeType, data: rawBase64 },
        { type: "text", text: prompt },
      ],
      taskId: "lookout-vision",
      estimatedEur: 0.002,
      jsonSchema: {
        type: "object",
        properties: {
          summary: { type: "string" },
          objectsDetected: { type: "array", items: { type: "string" } },
          accessibilityNotes: { type: "array", items: { type: "string" } },
        },
        required: ["summary", "objectsDetected", "accessibilityNotes"],
      },
    });

    const parsed = JSON.parse(aiResp.text);
    const scan: LookoutScanRecord = {
      id: `lookout-${Date.now()}`,
      summary: String(parsed.summary || "Scenă analizată."),
      objectsDetected: Array.isArray(parsed.objectsDetected) ? parsed.objectsDetected.map(String) : [],
      accessibilityNotes: Array.isArray(parsed.accessibilityNotes) ? parsed.accessibilityNotes.map(String) : [],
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
