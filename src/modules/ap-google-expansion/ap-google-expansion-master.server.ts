/**
 * AP Google Expansion 4-in-1 Official Integration Service.
 * Implements Google Document AI, Cloud Vision, Address Validation, and Custom Search REST endpoints.
 * Zero mock data, fully secure server-side execution.
 */
import { Router } from "express";
import { askAi, assertAiBudget, BudgetExceededError, parseJsonReply, trackAi } from "../../lib/ai.server";

export const apGoogleExpansionMasterRouter = Router();

const ALLOWED_DOC_MIMES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/tiff",
  "text/plain",
]);

function getGoogleApiKey(): string {
  return (
    process.env.GOOGLE_CLOUD_API_KEY?.trim() ||
    process.env.GOOGLE_GENAI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() ||
    ""
  );
}

function getDocumentAiConfig() {
  const projectId = (process.env.GOOGLE_DOCUMENT_AI_PROJECT_ID || "").trim();
  const processorId = (process.env.GOOGLE_DOCUMENT_AI_PROCESSOR_ID || "").trim();
  const location = (process.env.GOOGLE_DOCUMENT_AI_LOCATION || "eu").trim().toLowerCase();
  const accessToken = (process.env.GOOGLE_DOCUMENT_AI_ACCESS_TOKEN || "").trim();

  const valid =
    /^[a-z0-9-]{4,64}$/.test(projectId) &&
    /^[a-zA-Z0-9_-]{4,64}$/.test(processorId) &&
    /^[a-z0-9-]{2,20}$/.test(location) &&
    accessToken.length > 10;

  return {
    configured: valid,
    projectId,
    processorId,
    location,
    accessToken,
  };
}

apGoogleExpansionMasterRouter.get("/status", (_req, res) => {
  const key = getGoogleApiKey();
  const cx = (process.env.GOOGLE_CUSTOM_SEARCH_CX || "").trim();
  const docAi = getDocumentAiConfig();
  const geminiKey = Boolean(
    process.env.GEMINI_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim() || key
  );

  return res.json({
    ok: true,
    services: {
      documentAi: {
        configured: docAi.configured || geminiKey,
        enterpriseProcessorConfigured: docAi.configured,
        mode: docAi.configured ? "google-document-ai-v1" : geminiKey ? "ai-multimodal-extraction" : "unconfigured",
        requiredEnv: [
          "GOOGLE_DOCUMENT_AI_PROJECT_ID",
          "GOOGLE_DOCUMENT_AI_PROCESSOR_ID",
          "GOOGLE_DOCUMENT_AI_ACCESS_TOKEN",
        ],
      },
      cloudVision: {
        configured: Boolean(key),
        requiredEnv: ["GOOGLE_CLOUD_API_KEY"],
      },
      addressValidation: {
        configured: Boolean(key),
        requiredEnv: ["GOOGLE_CLOUD_API_KEY"],
      },
      customSearch: {
        configured: Boolean(key && cx),
        requiredEnv: ["GOOGLE_CLOUD_API_KEY", "GOOGLE_CUSTOM_SEARCH_CX"],
      },
    },
  });
});

// 1. Google Address Validation API
apGoogleExpansionMasterRouter.post("/address-validation", async (req, res) => {
  const key = getGoogleApiKey();
  const addressLine = typeof req.body?.address === "string" ? req.body.address.trim() : "";
  if (!addressLine) {
    return res.status(400).json({ error: "Introdu o adresă pentru validare." });
  }
  if (!key) {
    return res.status(503).json({
      configured: false,
      error: "Pentru Google Address Validation API, setează GOOGLE_CLOUD_API_KEY în Secrets.",
    });
  }

  try {
    const resp = await fetch(`https://addressvalidation.googleapis.com/v1:validateAddress?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        address: {
          addressLines: [addressLine],
        },
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) {
      return res.status(502).json({ error: `Address Validation API a răspuns cu HTTP ${resp.status}.` });
    }
    const data = (await resp.json()) as any;
    const verdict = data?.result?.verdict || {};
    const formatted = data?.result?.address?.formattedAddress || addressLine;
    return res.json({
      valid: verdict.addressCompleteness === "COMPLETE" || !verdict.hasInferredComponents,
      formattedAddress: formatted,
      verdict,
    });
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Eroare la interogarea Address Validation API." });
  }
});

// 2. Google Custom Search API
apGoogleExpansionMasterRouter.get("/custom-search", async (req, res) => {
  const key = getGoogleApiKey();
  const cx = process.env.GOOGLE_CUSTOM_SEARCH_CX?.trim() || "";
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120) : "";
  if (!q) {
    return res.status(400).json({ error: "Introdu un termen de căutare." });
  }
  if (!key || !cx) {
    return res.status(503).json({
      configured: false,
      error: "Pentru căutarea custom Google, setează GOOGLE_CLOUD_API_KEY și GOOGLE_CUSTOM_SEARCH_CX în Secrets.",
    });
  }

  try {
    const params = new URLSearchParams({ key, cx, q, num: "5" });
    const resp = await fetch(`https://www.googleapis.com/customsearch/v1?${params.toString()}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) {
      return res.status(502).json({ error: `Custom Search API a răspuns cu HTTP ${resp.status}.` });
    }
    const data = (await resp.json()) as any;
    const items = (data?.items || []).map((item: any) => ({
      title: item.title || "",
      link: item.link || "",
      snippet: item.snippet || "",
    }));
    return res.json({ items });
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Eroare la interogarea Custom Search API." });
  }
});

// 3. Google Cloud Vision API (Image Text & Label detection)
apGoogleExpansionMasterRouter.post("/cloud-vision", async (req, res) => {
  const key = getGoogleApiKey();
  const rawImage = typeof req.body?.image === "string" ? req.body.image : "";
  const base64Image = rawImage.replace(/^data:image\/[a-z0-9+.-]+;base64,/i, "").trim();
  if (!base64Image) {
    return res.status(400).json({ error: "Lipsește imaginea în format base64." });
  }
  if (base64Image.length > 8_000_000) {
    return res.status(400).json({ error: "Imaginea depășește limita de ~6 MB." });
  }
  if (!key) {
    return res.status(503).json({
      configured: false,
      error: "Pentru Google Cloud Vision API, setează GOOGLE_CLOUD_API_KEY în Secrets.",
    });
  }

  try {
    assertAiBudget(0.003, "cloud-vision");
  } catch (err: any) {
    if (err instanceof BudgetExceededError || err?.budgetBlocked) {
      return res.status(402).json({ error: err.message });
    }
  }

  try {
    const resp = await fetch(`https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requests: [
          {
            image: { content: base64Image },
            features: [
              { type: "TEXT_DETECTION", maxResults: 10 },
              { type: "LABEL_DETECTION", maxResults: 5 },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!resp.ok) {
      return res.status(502).json({ error: `Cloud Vision API a răspuns cu HTTP ${resp.status}.` });
    }
    const data = (await resp.json()) as any;
    const annotation = data?.responses?.[0] || {};
    const fullText = annotation?.fullTextAnnotation?.text || "";
    const labels = (annotation?.labelAnnotations || []).map((l: any) => l.description).filter(Boolean);
    trackAi("google-cloud-vision-v1", { tokensIn: 250, tokensOut: Math.ceil(fullText.length / 4) }, "cloud-vision");
    return res.json({ text: fullText, labels });
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Eroare la interogarea Cloud Vision API." });
  }
});

// 4. Google Document AI (Enterprise Document AI v1 REST + AI Multimodal Structured Extraction fallback)
apGoogleExpansionMasterRouter.post("/document-ai", async (req, res) => {
  const rawBase64 = typeof req.body?.base64Content === "string" ? req.body.base64Content : "";
  const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/i, "").trim();
  const mimeType = String(req.body?.mimeType || "application/pdf").toLowerCase().split(";")[0]!.trim();
  const rawText = typeof req.body?.text === "string" ? req.body.text.trim().slice(0, 24_000) : "";
  const hint = typeof req.body?.hint === "string" ? req.body.hint.trim().slice(0, 240) : "";

  if (!cleanBase64 && !rawText) {
    return res.status(400).json({ error: "Încarcă un document (PDF, imagine, TXT) sau introdu text pentru procesare." });
  }
  if (cleanBase64 && !ALLOWED_DOC_MIMES.has(mimeType)) {
    return res.status(400).json({
      error: `Tip de fișier neacceptat (${mimeType}). Folosește PDF, PNG, JPEG, WebP, TIFF sau text.`,
    });
  }
  if (cleanBase64.length > 10_000_000) {
    return res.status(400).json({ error: "Documentul depășește limita de ~7 MB." });
  }

  try {
    assertAiBudget(0.004, "google-document-ai");
  } catch (err: any) {
    if (err instanceof BudgetExceededError || err?.budgetBlocked) {
      return res.status(402).json({ error: err.message });
    }
  }

  const docAi = getDocumentAiConfig();
  if (docAi.configured && cleanBase64 && mimeType !== "text/plain") {
    try {
      const endpoint = `https://${docAi.location}-documentai.googleapis.com/v1/projects/${docAi.projectId}/locations/${docAi.location}/processors/${docAi.processorId}:process`;
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${docAi.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          rawDocument: {
            content: cleanBase64,
            mimeType,
          },
        }),
        signal: AbortSignal.timeout(25000),
      });
      if (!resp.ok) {
        return res.status(502).json({ error: `Google Document AI API a răspuns cu HTTP ${resp.status}.` });
      }
      const data = (await resp.json()) as any;
      const document = data?.document || {};
      const pages = Array.isArray(document.pages) ? document.pages : [];
      const tablesCount = pages.reduce(
        (acc: number, p: any) => acc + (Array.isArray(p?.tables) ? p.tables.length : 0),
        0
      );
      const entities = (Array.isArray(document.entities) ? document.entities : [])
        .slice(0, 40)
        .map((e: any) => ({
          type: String(e?.type || "entity"),
          mentionText: String(e?.mentionText || e?.normalizedValue?.text || ""),
          confidence: Number(e?.confidence || 0),
        }));
      const text = String(document.text || "");
      trackAi("google-document-ai-v1", { tokensIn: 500, tokensOut: Math.ceil(text.length / 4) }, "google-document-ai");
      return res.json({
        provider: "google-document-ai-v1",
        documentType: "Procesor Document AI",
        pagesCount: pages.length || 1,
        tablesCount,
        summary: text.slice(0, 400),
        text,
        entities,
        tablesSummary: tablesCount > 0 ? `${tablesCount} tabele detectate oficial de Document AI.` : "Fără tabele detectate.",
      });
    } catch (err: any) {
      return res.status(502).json({ error: err?.message || "Eroare la apelul Google Document AI." });
    }
  }

  // Fallback structurat prin routerul AI al serverului (Gemini / GPT-6 Luna) când procesorul enterprise nu e configurat
  try {
    const decodedPlainText =
      rawText ||
      (cleanBase64 && mimeType === "text/plain"
        ? Buffer.from(cleanBase64, "base64").toString("utf8").slice(0, 24_000)
        : "");

    const prompt = [
      "Ești un motor Google Document AI de extragere structurată din documente (limba română).",
      hint ? `Cerință / context: ${hint}` : "",
      decodedPlainText ? `Conținut text document:\n${decodedPlainText}` : "Analizează documentul atașat.",
      'Răspunde STRICT cu un obiect JSON valid având schema: {"documentType": string, "pagesCount": number, "summary": string, "text": string, "entities": [{"type": string, "mentionText": string, "confidence": number}], "tablesCount": number, "tablesSummary": string}',
    ]
      .filter(Boolean)
      .join("\n\n");

    const out = await askAi({
      messages: [{ role: "user", content: prompt }],
      files:
        cleanBase64 && mimeType !== "text/plain"
          ? [{ name: "document", mimeType, data: cleanBase64 }]
          : undefined,
      responseFormat: "json",
      maxTokens: 2200,
      timeoutMs: 45000,
      taskId: "google-document-ai",
    });

    const parsed = parseJsonReply<{
      documentType?: string;
      pagesCount?: number;
      summary?: string;
      text?: string;
      entities?: Array<{ type?: string; mentionText?: string; confidence?: number }>;
      tablesCount?: number;
      tablesSummary?: string;
    }>(out.text);

    const entities = Array.isArray(parsed?.entities)
      ? parsed.entities.slice(0, 40).map((e) => ({
          type: String(e?.type || "camp"),
          mentionText: String(e?.mentionText || ""),
          confidence: Number.isFinite(Number(e?.confidence)) ? Number(e?.confidence) : 0.85,
        }))
      : [];

    return res.json({
      provider: `ai-extraction (${out.model})`,
      documentType: String(parsed?.documentType || "Document analizat"),
      pagesCount: Math.max(1, Number(parsed?.pagesCount) || 1),
      tablesCount: Math.max(0, Number(parsed?.tablesCount) || 0),
      summary: String(parsed?.summary || out.text.slice(0, 400)).trim(),
      text: String(parsed?.text || decodedPlainText || out.text).trim(),
      entities,
      tablesSummary: String(parsed?.tablesSummary || "Niciun tabel extras."),
    });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : "Nu am putut procesa documentul.";
    return res.status(msg.includes("Modelele AI") ? 503 : 502).json({ error: msg });
  }
});
