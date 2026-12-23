/**
 * AP OPEN ECOSYSTEM — Unified Express Router + MCP JSON-RPC 2.0 Bridge
 *
 * Mounted at `/api/integrations/open-ecosystem` (non-invasive to P0 server.ts).
 * Exposes all 6 non-Google integration pillars:
 * 1. /eu-ro/*       — data.gov.ro CKAN, TED EU v3 Tenders, EUR-Lex & Monitorul Oficial
 * 2. /wcag/*        — Live WCAG 2.2 AA + EN 301 549 + AccessPower Standard Auditor
 * 3. /calendar/*    — RFC 5545 .ics, vCard .vcf, optional CalDAV & SMTP/IMAP
 * 4. /llm/*         — Independent & Local LLMs (Ollama, LM Studio, Mistral, OpenRouter, DeepSeek)
 * 5. /business/*    — Stripe, Netopia RO, HubSpot, Pipedrive, DocuSeal OSS
 * 6. /smarthome/*   — Home Assistant REST API, MQTT/IoT Webhook, Voice Scenes
 * +  /mcp           — Model Context Protocol JSON-RPC 2.0 bridge
 */

import { Router } from "express";
import { apConnectorUniversal } from "../../server/ap-connector-universal";
import type { WcagAuditReport } from "./contracts";
import { listEurLexDirectives, searchDataGovRo, searchTedEuTenders } from "./eu-ro-monitor.server";
import { formatWcagReportMarkdown, runLiveWcagAudit } from "./wcag-auditor.server";
import {
  fetchCalDavLiveInfo,
  generateIcsCalendar,
  generateVcard,
  getOpenStandardsStatus,
  parseIcsCalendar,
  parseVcard,
} from "./open-standards-calendar.server";
import {
  getIndependentLlmStatus,
  runIndependentLlmChat,
  saveLlmRoutingPrefs,
} from "./independent-llm.server";
import {
  fetchDocuSealTemplates,
  fetchHubSpotContacts,
  fetchNetopiaStatus,
  fetchPipedriveDeals,
  fetchStripeOverview,
  getBusinessSuiteStatus,
} from "./business-suite.server";
import {
  callHomeAssistantService,
  createSmarthomeScene,
  deleteSmarthomeScene,
  dispatchMqttWebhook,
  fetchHomeAssistantEntities,
  getSmarthomeStatus,
  listSmarthomeScenes,
} from "./smarthome-iot.server";
import { saveNoteToKnowledgeWorkspace } from "./workspace-bridge.server";

export const apOpenEcosystemRouter = Router();

// Keep recent WCAG reports in memory for fast Markdown/CSV export & Workspace save
const recentWcagReports = new Map<string, WcagAuditReport>();

function storeWcagReport(report: WcagAuditReport): void {
  recentWcagReports.set(report.id, report);
  if (recentWcagReports.size > 25) {
    const oldest = recentWcagReports.keys().next().value;
    if (oldest) recentWcagReports.delete(oldest);
  }
}

// ───────────────────── Unified Status ─────────────────────

apOpenEcosystemRouter.get("/status", (_req, res) => {
  return res.json({
    ok: true,
    architecture: "AP Open Ecosystem — 6 Non-Google Integrations",
    costGuard: apConnectorUniversal.getCostGuardSummary(),
    pillars: {
      euRoMonitor: { zeroKeyLive: true, state: "conectat" },
      wcagAuditor: { zeroKeyLive: true, state: "conectat", recentReportsCount: recentWcagReports.size },
      openCalendarMail: getOpenStandardsStatus(),
      independentLlm: getIndependentLlmStatus(),
      businessSuite: getBusinessSuiteStatus(),
      smarthomeIot: getSmarthomeStatus(),
    },
  });
});

// ───────────────────── 1. EU / RO Public Monitor ─────────────────────

apOpenEcosystemRouter.get("/eu-ro/directives", async (req, res) => {
  try {
    const category = typeof req.query.category === "string" ? req.query.category : "all";
    const verifyLive = req.query.verify === "true";
    const directives = await listEurLexDirectives({ category, verifyLive });
    return res.json({ ok: true, directives });
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Nu am putut interoga directivele EUR-Lex." });
  }
});

apOpenEcosystemRouter.get("/eu-ro/datagov", async (req, res) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q : "accesibilitate";
    const rows = Number.parseInt(String(req.query.rows || "8"), 10) || 8;
    const data = await searchDataGovRo(q, rows);
    return res.json({ ok: true, ...data });
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "API-ul data.gov.ro nu a răspuns." });
  }
});

apOpenEcosystemRouter.get("/eu-ro/ted", async (req, res) => {
  try {
    const keyword = typeof req.query.q === "string" ? req.query.q : "accessibility";
    const countryCode = typeof req.query.country === "string" ? req.query.country : "ROU";
    const limit = Number.parseInt(String(req.query.limit || "8"), 10) || 8;
    const data = await searchTedEuTenders({ keyword, countryCode, limit });
    return res.json({ ok: true, ...data });
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "API-ul oficial TED Europa nu a răspuns." });
  }
});

apOpenEcosystemRouter.post("/eu-ro/save-workspace", (req, res) => {
  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const summary = typeof req.body?.summary === "string" ? req.body.summary.trim() : "";
  const details = typeof req.body?.details === "string" ? req.body.details.trim() : "";
  const url = typeof req.body?.url === "string" ? req.body.url.trim() : "";
  if (!title) return res.status(400).json({ error: "Titlul este obligatoriu pentru salvare." });

  const saved = saveNoteToKnowledgeWorkspace({
    title,
    heading: url ? `Sursă oficială: ${url}` : "Monitorizare EU / România",
    summary: summary || title,
    details: details || url || "Salvat din Monitorul EUR-Lex / TED / data.gov.ro.",
    tags: ["eu-ro", "monitorizare", "legislatie"],
    createTaskTitle: `Verifică / analizează: ${title.slice(0, 120)}`,
  });
  return res.status(201).json({ ok: true, saved });
});

// ───────────────────── 2. Live WCAG 2.2 + EN 301 549 Auditor ─────────────────────

apOpenEcosystemRouter.post("/wcag/audit", async (req, res) => {
  const url = typeof req.body?.url === "string" ? req.body.url.trim() : "";
  if (!url) {
    return res.status(400).json({ error: "Introdu o adresă HTTPS publică (ex: https://example.com)." });
  }
  try {
    const report = await runLiveWcagAudit(url);
    storeWcagReport(report);
    return res.json({ ok: true, report });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : "Nu am putut audita adresa furnizată.";
    const isValidation =
      msg.includes("HTTPS") ||
      msg.includes("private") ||
      msg.includes("locale") ||
      msg.includes("URL") ||
      msg.includes("credențiale");
    return res.status(isValidation ? 400 : 502).json({ error: msg });
  }
});

apOpenEcosystemRouter.get("/wcag/reports/:id/markdown", (req, res) => {
  const report = recentWcagReports.get(String(req.params.id || ""));
  if (!report) return res.status(404).json({ error: "Raportul WCAG nu a fost găsit (rulează un audit nou)." });
  const md = formatWcagReportMarkdown(report);
  res.setHeader("Content-Type", "text/markdown; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="audit-wcag-${report.finalHost}.md"`);
  return res.send(md);
});

apOpenEcosystemRouter.post("/wcag/reports/:id/save-workspace", (req, res) => {
  const report = recentWcagReports.get(String(req.params.id || ""));
  if (!report) return res.status(404).json({ error: "Raportul WCAG nu a fost găsit." });

  const failedList = report.checks
    .filter((c) => !c.passed)
    .map((c) => `- [${c.severity.toUpperCase()}] ${c.title} (${c.criterion}): ${c.detail}`)
    .join("\n");

  const saved = saveNoteToKnowledgeWorkspace({
    title: `Audit WCAG 2.2 — ${report.finalHost} (${report.score}/100 · ${report.grade})`,
    heading: `URL: ${report.url} | Scor: ${report.score}/100 (${report.grade})`,
    summary: `Rezumat AccessPower Standard: ${report.summary.passed} criterii trecute, ${report.summary.failed} eșuate (${report.summary.critical} critice, ${report.summary.serious} serioase, ${report.summary.moderate} moderate).`,
    details: failedList || "Toate cele 11 criterii statice WCAG 2.2 AA & EN 301 549 verificate au trecut.",
    tags: ["wcag", "accesibilitate", "en-301-549", report.finalHost],
    createTaskTitle:
      report.summary.failed > 0
        ? `Remediază ${report.summary.failed} probleme WCAG pe ${report.finalHost}`
        : undefined,
    taskPriority: report.summary.critical > 0 ? "ridicată" : "medie",
  });
  return res.status(201).json({ ok: true, saved });
});

// ───────────────────── 3. Open Calendar & Contacts (.ics / .vcf / CalDAV) ─────────────────────

apOpenEcosystemRouter.get("/calendar/status", (_req, res) => {
  return res.json({ ok: true, ...getOpenStandardsStatus() });
});

apOpenEcosystemRouter.post("/calendar/ics/generate", (req, res) => {
  const summary = typeof req.body?.summary === "string" ? req.body.summary.trim().slice(0, 180) : "";
  const dtStart = typeof req.body?.dtStart === "string" ? req.body.dtStart.trim() : "";
  const dtEnd = typeof req.body?.dtEnd === "string" ? req.body.dtEnd.trim() : dtStart;
  if (!summary || !dtStart) {
    return res.status(400).json({ error: "Titlul evenimentului și data de început sunt obligatorii." });
  }
  const ics = generateIcsCalendar(
    [
      {
        uid: `aura-${Date.now().toString(36)}@aura.local`,
        summary,
        description: typeof req.body?.description === "string" ? req.body.description.trim().slice(0, 1000) : "",
        location: typeof req.body?.location === "string" ? req.body.location.trim().slice(0, 200) : "",
        dtStart,
        dtEnd,
        allDay: Boolean(req.body?.allDay),
      },
    ],
    "AURA Open Calendar"
  );
  return res.json({ ok: true, filename: "eveniment-aura.ics", ics });
});

apOpenEcosystemRouter.post("/calendar/ics/parse", (req, res) => {
  const raw = typeof req.body?.ics === "string" ? req.body.ics : "";
  if (!raw.trim()) return res.status(400).json({ error: "Introdu conținutul unui fișier .ics (iCalendar)." });
  if (raw.length > 500_000) return res.status(400).json({ error: "Fișierul .ics depășește limita de 500 KB." });
  const events = parseIcsCalendar(raw);
  return res.json({ ok: true, count: events.length, events });
});

apOpenEcosystemRouter.post("/calendar/vcf/generate", (req, res) => {
  const fullName = typeof req.body?.fullName === "string" ? req.body.fullName.trim().slice(0, 120) : "";
  if (!fullName) return res.status(400).json({ error: "Numele complet al contactului este obligatoriu." });
  const vcf = generateVcard([
    {
      fullName,
      organization: typeof req.body?.organization === "string" ? req.body.organization.trim().slice(0, 120) : "",
      email: typeof req.body?.email === "string" ? req.body.email.trim().slice(0, 120) : "",
      phone: typeof req.body?.phone === "string" ? req.body.phone.trim().slice(0, 40) : "",
      title: typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 120) : "",
      note: typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 500) : "",
    },
  ]);
  return res.json({ ok: true, filename: "contact-aura.vcf", vcf });
});

apOpenEcosystemRouter.post("/calendar/vcf/parse", (req, res) => {
  const raw = typeof req.body?.vcf === "string" ? req.body.vcf : "";
  if (!raw.trim()) return res.status(400).json({ error: "Introdu conținutul unui fișier .vcf (vCard)." });
  if (raw.length > 500_000) return res.status(400).json({ error: "Fișierul .vcf depășește limita de 500 KB." });
  const contacts = parseVcard(raw);
  return res.json({ ok: true, count: contacts.length, contacts });
});

apOpenEcosystemRouter.get("/calendar/caldav/info", async (_req, res) => {
  try {
    const info = await fetchCalDavLiveInfo();
    return res.json({ ok: true, ...info });
  } catch (err: any) {
    return res.status(503).json({ error: err?.message || "CalDAV nu este disponibil." });
  }
});

// ───────────────────── 4. Independent & Local LLMs ─────────────────────

apOpenEcosystemRouter.get("/llm/status", (_req, res) => {
  return res.json({ ok: true, ...getIndependentLlmStatus() });
});

apOpenEcosystemRouter.post("/llm/prefs", (req, res) => {
  const prefs = saveLlmRoutingPrefs(req.body || {});
  return res.json({ ok: true, prefs });
});

apOpenEcosystemRouter.post("/llm/chat", async (req, res) => {
  try {
    const provider = String(req.body?.provider || "auto_local_first") as any;
    const prompt = typeof req.body?.prompt === "string" ? req.body.prompt : "";
    const model = typeof req.body?.model === "string" ? req.body.model : undefined;
    const result = await runIndependentLlmChat({ provider, prompt, model });
    return res.json({ ok: true, ...result });
  } catch (err: any) {
    return res.status(503).json({ error: err?.message || "Apelul LLM independent a eșuat." });
  }
});

// ───────────────────── 5. Business Payments, CRM & DocuSeal ─────────────────────

apOpenEcosystemRouter.get("/business/status", (_req, res) => {
  return res.json({ ok: true, ...getBusinessSuiteStatus() });
});

apOpenEcosystemRouter.get("/business/stripe", async (_req, res) => {
  try {
    return res.json({ ok: true, ...(await fetchStripeOverview()) });
  } catch (err: any) {
    return res.status(503).json({ error: err?.message || "Stripe nu este disponibil." });
  }
});

apOpenEcosystemRouter.get("/business/netopia", async (_req, res) => {
  try {
    return res.json({ ok: true, ...(await fetchNetopiaStatus()) });
  } catch (err: any) {
    return res.status(503).json({ error: err?.message || "Netopia nu este disponibil." });
  }
});

apOpenEcosystemRouter.get("/business/hubspot", async (_req, res) => {
  try {
    return res.json({ ok: true, ...(await fetchHubSpotContacts()) });
  } catch (err: any) {
    return res.status(503).json({ error: err?.message || "HubSpot nu este disponibil." });
  }
});

apOpenEcosystemRouter.get("/business/pipedrive", async (_req, res) => {
  try {
    return res.json({ ok: true, ...(await fetchPipedriveDeals()) });
  } catch (err: any) {
    return res.status(503).json({ error: err?.message || "Pipedrive nu este disponibil." });
  }
});

apOpenEcosystemRouter.get("/business/docuseal", async (_req, res) => {
  try {
    return res.json({ ok: true, ...(await fetchDocuSealTemplates()) });
  } catch (err: any) {
    return res.status(503).json({ error: err?.message || "DocuSeal nu este disponibil." });
  }
});

// ───────────────────── 6. Smarthome & Local IoT ─────────────────────

apOpenEcosystemRouter.get("/smarthome/status", (_req, res) => {
  return res.json({ ok: true, ...getSmarthomeStatus() });
});

apOpenEcosystemRouter.get("/smarthome/entities", async (req, res) => {
  try {
    const domain = typeof req.query.domain === "string" ? req.query.domain : "all";
    return res.json({ ok: true, ...(await fetchHomeAssistantEntities(domain)) });
  } catch (err: any) {
    return res.status(503).json({ error: err?.message || "Home Assistant nu este disponibil." });
  }
});

apOpenEcosystemRouter.post("/smarthome/service", async (req, res) => {
  try {
    const result = await callHomeAssistantService({
      domain: String(req.body?.domain || ""),
      service: String(req.body?.service || ""),
      entityId: typeof req.body?.entityId === "string" ? req.body.entityId : undefined,
      data: req.body?.data && typeof req.body.data === "object" ? req.body.data : undefined,
    });
    return res.json(result);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || "Serviciul Home Assistant nu a putut fi apelat." });
  }
});

apOpenEcosystemRouter.post("/smarthome/mqtt", async (req, res) => {
  try {
    const result = await dispatchMqttWebhook({
      topic: String(req.body?.topic || "aura/iot/command"),
      message: String(req.body?.message || ""),
      extra: req.body?.extra && typeof req.body.extra === "object" ? req.body.extra : undefined,
    });
    return res.json(result);
  } catch (err: any) {
    return res.status(503).json({ error: err?.message || "MQTT Webhook nu este disponibil." });
  }
});

apOpenEcosystemRouter.post("/smarthome/scenes", (req, res) => {
  try {
    const scene = createSmarthomeScene(req.body || {});
    return res.status(201).json({ ok: true, scene, scenes: listSmarthomeScenes() });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || "Nu am putut crea scena vocală." });
  }
});

apOpenEcosystemRouter.delete("/smarthome/scenes/:id", (req, res) => {
  const deleted = deleteSmarthomeScene(String(req.params.id || ""));
  if (!deleted) return res.status(404).json({ error: "Scena nu a fost găsită." });
  return res.json({ ok: true, scenes: listSmarthomeScenes() });
});

apOpenEcosystemRouter.post("/smarthome/scenes/:id/run", async (req, res) => {
  const scene = listSmarthomeScenes().find((s) => s.id === String(req.params.id || ""));
  if (!scene) return res.status(404).json({ error: "Scena nu a fost găsită." });
  try {
    if (scene.target === "home_assistant") {
      const result = await callHomeAssistantService({
        domain: scene.domain || "scene",
        service: scene.service || "turn_on",
        entityId: scene.entityId,
        data: scene.payload,
      });
      return res.json({ ok: true, scene: scene.name, result });
    }
    const result = await dispatchMqttWebhook({
      topic: String(scene.payload?.topic || `aura/scene/${scene.id}`),
      message: String(scene.payload?.message || scene.name),
      extra: scene.payload,
    });
    return res.json({ ok: true, scene: scene.name, result });
  } catch (err: any) {
    return res.status(503).json({ error: err?.message || "Execuția scenei a eșuat." });
  }
});

// ───────────────────── Unified MCP JSON-RPC 2.0 Bridge ─────────────────────

const OPEN_ECOSYSTEM_MCP_TOOLS = [
  {
    name: "ap_eu_ro_search_datagov",
    description: "Caută seturi de date publice oficiale pe data.gov.ro (API CKAN România, 0 EUR).",
    inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
  },
  {
    name: "ap_eu_ro_search_ted",
    description: "Caută licitații europene oficiale în baza TED Europa v3.",
    inputSchema: {
      type: "object",
      properties: { keyword: { type: "string" }, countryCode: { type: "string" } },
      required: ["keyword"],
    },
  },
  {
    name: "ap_wcag_audit_url",
    description: "Rulează audit live WCAG 2.2 AA & EN 301 549 pe un URL public HTTPS.",
    inputSchema: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
  },
  {
    name: "ap_open_calendar_generate_ics",
    description: "Generează un fișier standard iCalendar (.ics RFC 5545) pentru un eveniment.",
    inputSchema: {
      type: "object",
      properties: { summary: { type: "string" }, dtStart: { type: "string" }, dtEnd: { type: "string" } },
      required: ["summary", "dtStart"],
    },
  },
  {
    name: "ap_independent_llm_chat",
    description: "Trimite un prompt către un motor LLM independent (Ollama, LM Studio, Mistral, OpenRouter, DeepSeek).",
    inputSchema: {
      type: "object",
      properties: { provider: { type: "string" }, prompt: { type: "string" } },
      required: ["prompt"],
    },
  },
  {
    name: "ap_smarthome_list_scenes",
    description: "Listează scenele vocale smarthome & IoT configurate în AURA.",
    inputSchema: { type: "object", properties: {} },
  },
];

apOpenEcosystemRouter.post("/mcp", async (req, res) => {
  const { id = 1, method, params } = req.body || {};
  try {
    if (method === "initialize") {
      return res.json({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "ap-open-ecosystem-mcp", version: "1.0.0" },
        },
      });
    }
    if (method === "tools/list") {
      return res.json({ jsonrpc: "2.0", id, result: { tools: OPEN_ECOSYSTEM_MCP_TOOLS } });
    }
    if (method === "tools/call") {
      const name = String(params?.name || "");
      const args = (params?.arguments || {}) as Record<string, any>;
      let output: unknown;

      switch (name) {
        case "ap_eu_ro_search_datagov":
          output = await searchDataGovRo(String(args.query || "accesibilitate"), 5);
          break;
        case "ap_eu_ro_search_ted":
          output = await searchTedEuTenders({
            keyword: String(args.keyword || "accessibility"),
            countryCode: String(args.countryCode || "ROU"),
            limit: 5,
          });
          break;
        case "ap_wcag_audit_url":
          output = await runLiveWcagAudit(String(args.url || ""));
          break;
        case "ap_open_calendar_generate_ics":
          output = {
            ics: generateIcsCalendar([
              {
                uid: `mcp-${Date.now().toString(36)}@aura.local`,
                summary: String(args.summary || "Eveniment AURA"),
                description: String(args.description || ""),
                location: String(args.location || ""),
                dtStart: String(args.dtStart || new Date().toISOString()),
                dtEnd: String(args.dtEnd || args.dtStart || new Date().toISOString()),
              },
            ]),
          };
          break;
        case "ap_independent_llm_chat":
          output = await runIndependentLlmChat({
            provider: (args.provider || "auto_local_first") as any,
            prompt: String(args.prompt || ""),
          });
          break;
        case "ap_smarthome_list_scenes":
          output = { scenes: listSmarthomeScenes() };
          break;
        default:
          return res.status(404).json({
            jsonrpc: "2.0",
            id,
            error: { code: -32601, message: `Unelte MCP necunoscută: ${name}` },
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
