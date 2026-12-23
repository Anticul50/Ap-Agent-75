/**
 * AP GOOGLE EXPANSION (Items #2 – #6) — Unified Express Router + MCP JSON-RPC 2.0 Bridge
 *
 * Mounted at `/api/integrations/google-expansion` inside `ecosystem-integrations-router.ts`.
 * Nu atinge Gemini Live. Costul fiecărui apel AI intră în AP Cost Guard.
 */

import { Router } from "express";
import { accessKeyConfigured } from "../../lib/access-guard.server";
import { apConnectorUniversal } from "../../server/ap-connector-universal";
import { saveNoteToKnowledgeWorkspace } from "../ap-open-ecosystem/workspace-bridge.server";
import { EXPANSION_MODELS, isGeminiConfigured } from "./gemini-clients.server";
import { analyzeUrlsWithContext, runGroundedWebResearch } from "./google-research.server";
import {
  analyzeYoutubeVideo,
  fetchYoutubeChannelRss,
  fetchYoutubeOEmbedMetadata,
  searchYoutubeDataApi,
} from "./youtube-intelligence.server";
import {
  analyzeImageForAltText,
  generateAccessibleTts,
  generateAccessibleVisualCard,
  transcribeAudioClip,
} from "./accessible-media-studio.server";
import {
  fetchGa4Summary,
  fetchSearchConsoleSummary,
  getWebVitalsSuiteStatus,
  runLivePageSpeedInsights,
} from "./web-vitals-analytics.server";
import { dispatchUnifiedCommand } from "./command-dispatcher.server";
import {
  exportServerBackupSnapshot,
  restoreServerBackupSnapshot,
  runGlobalServerSearch,
} from "./global-search-backup.server";
import { setGlobalSelfContextProvider } from "../../sdk/hybrid-router";
import {
  buildSelfContextForChat,
  buildSelfDiagnosticsSnapshot,
  getSelfDiagnosticsAuth,
  setSelfDiagnosticsAuthorized,
} from "./self-diagnostics.server";

// Authorize AP Agent's written conversations to read live, non-secret self-diagnostics (user-toggleable).
setGlobalSelfContextProvider(buildSelfContextForChat);

export const apGoogleExpansionRouter = Router();

// ───────────────────── Unified Status ─────────────────────

apGoogleExpansionRouter.get("/status", (_req, res) => {
  return res.json({
    ok: true,
    architecture: "AP Google Expansion (Items #2 – #6)",
    geminiConfigured: isGeminiConfigured(),
    models: EXPANSION_MODELS,
    costGuard: apConnectorUniversal.getCostGuardSummary(),
    pillars: {
      groundedResearch: {
        id: 2,
        live: true,
        search: "căutarea serverului (Bing, Google News, Wikipedia)",
        model: "routerul comun (Groq, GPT-6 Luna, Gemini Flash-Lite)",
      },
      youtubeIntelligence: {
        id: 3,
        videoModel: EXPANSION_MODELS.YOUTUBE,
        zeroKeyOembedLive: true,
        zeroKeyRssLive: true,
        youtubeDataApi: apConnectorUniversal.getConnectorView("youtube_data"),
      },
      accessibleMediaStudio: {
        id: 4,
        live: isGeminiConfigured(),
        ttsModel: EXPANSION_MODELS.AUDIO_TTS,
        transcribeModel: EXPANSION_MODELS.AUDIO_TRANSCRIBE,
        visualCardStandard: "WCAG 2.2 AA Accessible SVG (<title>/<desc>)",
      },
      webVitalsAndAnalytics: {
        id: 5,
        ...getWebVitalsSuiteStatus(),
      },
      cloudBusinessArchive: {
        id: 6,
        provider: "Firebase Firestore",
        collectionPath: "/users/{userId}/businessArchive/{recordId}",
        authRequired: true,
      },
    },
  });
});

// ───────────────────── Unified Voice & Text Command Dispatcher ─────────────────────

apGoogleExpansionRouter.post("/command", async (req, res) => {
  try {
    const command = typeof req.body?.command === "string" ? req.body.command : "";
    const result = await dispatchUnifiedCommand(command);
    return res.json({ ok: true, result });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : "Comanda nu a putut fi executată.";
    const isValidation =
      msg.includes("Introdu") ||
      msg.includes("HTTPS") ||
      msg.includes("private") ||
      msg.includes("locale") ||
      msg.includes("URL");
    return res.status(isValidation ? 400 : 502).json({ error: msg });
  }
});

// ───────────────────── Global Unified Search (Ctrl+K) ─────────────────────

apGoogleExpansionRouter.get("/global-search", (req, res) => {
  try {
    const q = typeof req.query?.q === "string" ? req.query.q : "";
    const out = runGlobalServerSearch(q, 6);
    return res.json({ ok: true, ...out });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Căutarea globală a eșuat." });
  }
});

// ───────────────────── Encrypted Backup Export / Safe Merge Restore ─────────────────────

// Copia conține toate datele serverului: fără cheia de acces ar putea-o descărca oricine știe adresa aplicației.
apGoogleExpansionRouter.use("/backup", (_req, res, next) => {
  if (accessKeyConfigured()) return next();
  return res.status(403).json({
    error:
      "Backupul e oprit până pui o cheie de acces. În AI Studio, la Secrets, adaugă AP_ACCESS_KEY cu o parolă lungă, apoi scrie aceeași parolă în Aura, la Setări → Confidențialitate.",
  });
});

apGoogleExpansionRouter.get("/backup/export", (_req, res) => {
  try {
    const snapshot = exportServerBackupSnapshot();
    return res.json({ ok: true, snapshot });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Nu am putut exporta datele serverului." });
  }
});

apGoogleExpansionRouter.post("/backup/restore", (req, res) => {
  try {
    const result = restoreServerBackupSnapshot(req.body?.snapshot);
    return res.json({ ok: true, result });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : "Restaurarea datelor serverului a eșuat.";
    return res.status(400).json({ error: msg });
  }
});

// ───────────────────── Authorized Self-Diagnostics ─────────────────────

apGoogleExpansionRouter.get("/self-diagnostics", (_req, res) => {
  return res.json({
    ok: true,
    auth: getSelfDiagnosticsAuth(),
    snapshot: buildSelfDiagnosticsSnapshot(),
  });
});

apGoogleExpansionRouter.post("/self-diagnostics/authorization", (req, res) => {
  if (typeof req.body?.authorized !== "boolean") {
    return res.status(400).json({ error: "Câmpul „authorized” (true/false) este obligatoriu." });
  }
  const updated = setSelfDiagnosticsAuthorized(req.body.authorized);
  return res.json({
    ok: true,
    auth: updated,
    snapshot: buildSelfDiagnosticsSnapshot(),
  });
});

// ───────────────────── #2 Grounded Research & URL Context ─────────────────────

apGoogleExpansionRouter.post("/research/grounded", async (req, res) => {
  try {
    const query = typeof req.body?.query === "string" ? req.body.query : "";
    const depth =
      req.body?.depth === "concis" || req.body?.depth === "executiv" ? req.body.depth : "detaliat";
    const result = await runGroundedWebResearch({ query, depth });
    return res.json({ ok: true, result });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : "Cercetarea Google nu a putut fi finalizată.";
    const status = msg.includes("Introdu") ? 400 : 502;
    return res.status(status).json({ error: msg });
  }
});

apGoogleExpansionRouter.post("/research/url-context", async (req, res) => {
  try {
    const urls = Array.isArray(req.body?.urls)
      ? req.body.urls
      : typeof req.body?.url === "string"
        ? [req.body.url]
        : [];
    const question = typeof req.body?.question === "string" ? req.body.question : "";
    const result = await analyzeUrlsWithContext({ urls, question });
    return res.json({ ok: true, result });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : "Analiza URL-urilor a eșuat.";
    const isValidation =
      msg.includes("HTTPS") ||
      msg.includes("private") ||
      msg.includes("locale") ||
      msg.includes("URL") ||
      msg.includes("credențiale") ||
      msg.includes("Introdu");
    return res.status(isValidation ? 400 : 502).json({ error: msg });
  }
});

// ───────────────────── #3 YouTube Data & Video Intelligence ─────────────────────

apGoogleExpansionRouter.get("/youtube/oembed", async (req, res) => {
  try {
    const url = typeof req.query.url === "string" ? req.query.url : "";
    const metadata = await fetchYoutubeOEmbedMetadata(url);
    return res.json({ ok: true, metadata });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : "Nu am putut prelua metadatele YouTube.";
    return res.status(msg.includes("invalid") ? 400 : 502).json({ error: msg });
  }
});

apGoogleExpansionRouter.post("/youtube/analyze", async (req, res) => {
  try {
    const url = typeof req.body?.url === "string" ? req.body.url : "";
    const focusQuestion = typeof req.body?.focusQuestion === "string" ? req.body.focusQuestion : "";
    const result = await analyzeYoutubeVideo({ url, focusQuestion });
    return res.json({ ok: true, result });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : "Analiza videoclipului YouTube a eșuat.";
    return res.status(msg.includes("invalid") ? 400 : 502).json({ error: msg });
  }
});

apGoogleExpansionRouter.get("/youtube/channel-rss", async (req, res) => {
  try {
    const channelId = typeof req.query.channelId === "string" ? req.query.channelId : "";
    const items = await fetchYoutubeChannelRss(channelId);
    return res.json({ ok: true, count: items.length, items });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : "Nu am putut citi feed-ul canalului YouTube.";
    return res.status(msg.includes("UC") ? 400 : 502).json({ error: msg });
  }
});

apGoogleExpansionRouter.get("/youtube/search", async (req, res) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    const data = await searchYoutubeDataApi(q, 6);
    return res.json({ ok: true, ...data });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : "Căutarea YouTube API a eșuat.";
    return res.status(msg.includes("Introdu") ? 400 : 502).json({ error: msg });
  }
});

// ───────────────────── #4 Studio Multimodal Accesibil ─────────────────────

apGoogleExpansionRouter.post("/media/tts", async (req, res) => {
  try {
    const result = await generateAccessibleTts({
      text: String(req.body?.text || ""),
      voice: typeof req.body?.voice === "string" ? req.body.voice : "Kore",
      language: typeof req.body?.language === "string" ? req.body.language : "ro-RO",
      style: typeof req.body?.style === "string" ? req.body.style : "",
    });
    return res.json({ ok: true, result });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : "Generarea audio TTS a eșuat.";
    return res.status(msg.includes("Introdu") ? 400 : 502).json({ error: msg });
  }
});

apGoogleExpansionRouter.post("/media/transcribe", async (req, res) => {
  try {
    const result = await transcribeAudioClip({
      base64Audio: String(req.body?.base64Audio || ""),
      mimeType: String(req.body?.mimeType || "audio/wav"),
      languageHint: typeof req.body?.languageHint === "string" ? req.body.languageHint : "ro-RO",
    });
    return res.json({ ok: true, result });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : "Transcrierea audio a eșuat.";
    const isClient = msg.includes("Încarcă") || msg.includes("Format") || msg.includes("depășește");
    return res.status(isClient ? 400 : 502).json({ error: msg });
  }
});

apGoogleExpansionRouter.post("/media/alt-text", async (req, res) => {
  try {
    const result = await analyzeImageForAltText({
      base64Image: String(req.body?.base64Image || ""),
      mimeType: String(req.body?.mimeType || "image/png"),
      contextHint: typeof req.body?.contextHint === "string" ? req.body.contextHint : "",
    });
    return res.json({ ok: true, result });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : "Analiza imaginii a eșuat.";
    const isClient = msg.includes("Încarcă") || msg.includes("Format") || msg.includes("depășește");
    return res.status(isClient ? 400 : 502).json({ error: msg });
  }
});

apGoogleExpansionRouter.post("/media/visual-card", async (req, res) => {
  try {
    const result = await generateAccessibleVisualCard({
      topic: String(req.body?.topic || ""),
      audience: typeof req.body?.audience === "string" ? req.body.audience : undefined,
      theme: req.body?.theme,
    });
    return res.json({ ok: true, result });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : "Generarea cardului vizual a eșuat.";
    return res.status(msg.includes("Introdu") ? 400 : 502).json({ error: msg });
  }
});

// ───────────────────── #5 PageSpeed Core Web Vitals + GSC + GA4 ─────────────────────

apGoogleExpansionRouter.post("/web-vitals/audit", async (req, res) => {
  try {
    const url = typeof req.body?.url === "string" ? req.body.url : "";
    const strategy = req.body?.strategy === "desktop" ? "desktop" : "mobile";
    const includeWcagCorrelation = Boolean(req.body?.includeWcagCorrelation);
    const report = await runLivePageSpeedInsights({ url, strategy, includeWcagCorrelation });
    return res.json({ ok: true, report });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : "Auditul PageSpeed Insights a eșuat.";
    const isValidation =
      msg.includes("HTTPS") ||
      msg.includes("private") ||
      msg.includes("locale") ||
      msg.includes("URL") ||
      msg.includes("credențiale") ||
      msg.includes("Introdu");
    return res.status(isValidation ? 400 : 502).json({ error: msg });
  }
});

apGoogleExpansionRouter.get("/web-vitals/search-console", async (_req, res) => {
  try {
    const data = await fetchSearchConsoleSummary();
    return res.json({ ok: true, ...data });
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Search Console API nu a răspuns." });
  }
});

apGoogleExpansionRouter.get("/web-vitals/ga4", async (_req, res) => {
  try {
    const data = await fetchGa4Summary();
    return res.json({ ok: true, ...data });
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Google Analytics 4 API nu a răspuns." });
  }
});

// ───────────────────── Shared Knowledge Workspace Save Bridge ─────────────────────

apGoogleExpansionRouter.post("/save-workspace", (req, res) => {
  const title = typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 180) : "";
  const summary = typeof req.body?.summary === "string" ? req.body.summary.trim().slice(0, 1200) : "";
  const details = typeof req.body?.details === "string" ? req.body.details.trim().slice(0, 6000) : "";
  const tags = Array.isArray(req.body?.tags)
    ? req.body.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 6)
    : ["google-expansion"];

  if (!title) {
    return res.status(400).json({ error: "Titlul este obligatoriu pentru salvarea în Knowledge Workspace." });
  }

  const saved = saveNoteToKnowledgeWorkspace({
    title,
    heading: typeof req.body?.heading === "string" ? req.body.heading.trim().slice(0, 200) : title,
    summary: summary || title,
    details: details || summary || title,
    tags,
    createTaskTitle:
      typeof req.body?.createTaskTitle === "string" && req.body.createTaskTitle.trim()
        ? req.body.createTaskTitle.trim().slice(0, 140)
        : undefined,
  });

  return res.status(201).json({ ok: true, saved });
});

// ───────────────────── MCP JSON-RPC 2.0 Bridge ─────────────────────

const GOOGLE_EXPANSION_MCP_TOOLS = [
  {
    name: "ap_google_grounded_research",
    description: "Cercetare web live, cu surse verificabile.",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" }, depth: { type: "string" } },
      required: ["query"],
    },
  },
  {
    name: "ap_google_url_context_analyze",
    description: "Analizează conținutul a 1–4 adrese HTTPS publice.",
    inputSchema: {
      type: "object",
      properties: { urls: { type: "array", items: { type: "string" } }, question: { type: "string" } },
      required: ["urls"],
    },
  },
  {
    name: "ap_youtube_analyze_video",
    description: "Urmărește un videoclip YouTube public (primele 20 de minute) și face o fișă structurată.",
    inputSchema: {
      type: "object",
      properties: { url: { type: "string" }, focusQuestion: { type: "string" } },
      required: ["url"],
    },
  },
  {
    name: "ap_studio_accessible_card",
    description: "Generează un card infografic SVG accesibil WCAG 2.2 AA cu <title>, <desc> și contrast AAA.",
    inputSchema: {
      type: "object",
      properties: { topic: { type: "string" }, audience: { type: "string" } },
      required: ["topic"],
    },
  },
  {
    name: "ap_pagespeed_web_vitals",
    description: "Rulează un audit live Google PageSpeed Insights v5 (Core Web Vitals: LCP, CLS, FCP, TBT + SEO/Accessibility).",
    inputSchema: {
      type: "object",
      properties: { url: { type: "string" }, strategy: { type: "string" } },
      required: ["url"],
    },
  },
  {
    name: "ap_unified_voice_command",
    description: "Execută o comandă naturală în română direcționată automat către YouTube, WCAG+Web Vitals, TED, data.gov.ro, Briefing BNR sau Cercetare Google.",
    inputSchema: {
      type: "object",
      properties: { command: { type: "string" } },
      required: ["command"],
    },
  },
];

apGoogleExpansionRouter.post("/mcp", async (req, res) => {
  const { id = 1, method, params } = req.body || {};
  try {
    if (method === "initialize") {
      return res.json({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "ap-google-expansion-mcp", version: "1.0.0" },
        },
      });
    }
    if (method === "tools/list") {
      return res.json({ jsonrpc: "2.0", id, result: { tools: GOOGLE_EXPANSION_MCP_TOOLS } });
    }
    if (method === "tools/call") {
      const name = String(params?.name || "");
      const args = (params?.arguments || {}) as Record<string, any>;
      let output: unknown;
      switch (name) {
        case "ap_google_grounded_research":
          output = await runGroundedWebResearch({ query: String(args.query || ""), depth: args.depth });
          break;
        case "ap_google_url_context_analyze":
          output = await analyzeUrlsWithContext({
            urls: Array.isArray(args.urls) ? args.urls : [],
            question: String(args.question || ""),
          });
          break;
        case "ap_youtube_analyze_video":
          output = await analyzeYoutubeVideo({
            url: String(args.url || ""),
            focusQuestion: String(args.focusQuestion || ""),
          });
          break;
        case "ap_studio_accessible_card":
          output = await generateAccessibleVisualCard({
            topic: String(args.topic || ""),
            audience: typeof args.audience === "string" ? args.audience : undefined,
          });
          break;
        case "ap_pagespeed_web_vitals":
          output = await runLivePageSpeedInsights({
            url: String(args.url || ""),
            strategy: args.strategy === "desktop" ? "desktop" : "mobile",
          });
          break;
        case "ap_unified_voice_command":
          output = await dispatchUnifiedCommand(String(args.command || ""));
          break;
        default:
          return res.status(404).json({
            jsonrpc: "2.0",
            id,
            error: { code: -32601, message: `Unealtă MCP necunoscută: ${name}` },
          });
      }
      return res.json({
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: JSON.stringify(output) }] },
      });
    }
    return res.status(400).json({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Metodă MCP nesuportată: ${String(method)}` },
    });
  } catch (err: any) {
    return res.status(500).json({
      jsonrpc: "2.0",
      id,
      error: { code: -32000, message: err?.message || "Eroare internă MCP." },
    });
  }
});
