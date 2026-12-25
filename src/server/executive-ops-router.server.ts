import fs from "node:fs";
import { Router } from "express";
import { durableFile, durableStatus } from "../lib/durable-data.server";
import { askAi, parseJsonReply } from "../lib/ai.server";
import { inspectWorkspaceRepository } from "../lib/repository-knowledge.server";
import { tendersStatus } from "../lib/tenders.server";
import { apsSearch } from "../lib/library.server";
import { apEfacturaVault } from "../modules/ap-efactura-intelligence/efactura-vault.server";
import { runLiveWcagAudit } from "../modules/ap-open-ecosystem/wcag-auditor.server";
import { defaultBudgetGuard } from "../sdk/security-cost-guard";
import { apConnectorUniversal, assertSafePublicHttpsUrl, safeConnectorFetch } from "./ap-connector-universal";
import { globalScaNN } from "./google-ai-stack-router.server";
import { getJulesTasksSnapshot } from "./jules-router.server";
import { getMarketingSnapshot } from "./marketing-router.server";
import { getPomeloSnapshot } from "./pomelo-router.server";

export const executiveOpsRouter = Router();

export interface VoiceCommandLogEntry {
  id: string;
  query: string;
  answer: string;
  intent: string;
  timestamp: string;
}

export interface ExecutiveReportRecord {
  id: string;
  type: "operational" | "financial" | "engineering" | "marketing";
  title: string;
  content: string;
  generatedWithAi: boolean;
  createdAt: string;
  sentTo?: string[];
}

let voiceHistory: VoiceCommandLogEntry[] = [];
let reportsHistory: ExecutiveReportRecord[] = [];

const voiceStore = durableFile("executive-voice-history.json", { reload: loadVoiceHistory });
const reportsStore = durableFile("executive-reports.json", { reload: loadReportsHistory });

function loadVoiceHistory(): void {
  try {
    if (fs.existsSync(voiceStore.path)) {
      const parsed = JSON.parse(fs.readFileSync(voiceStore.path, "utf8"));
      if (Array.isArray(parsed)) voiceHistory = parsed.slice(0, 60);
    }
  } catch {
    // ignore
  }
}

function loadReportsHistory(): void {
  try {
    if (fs.existsSync(reportsStore.path)) {
      const parsed = JSON.parse(fs.readFileSync(reportsStore.path, "utf8"));
      if (Array.isArray(parsed)) reportsHistory = parsed.slice(0, 40);
    }
  } catch {
    // ignore
  }
}

loadVoiceHistory();
loadReportsHistory();

function collectLiveOperationalContext() {
  const pomelo = getPomeloSnapshot();
  const efactura = apEfacturaVault.listRecords();
  const jules = getJulesTasksSnapshot();
  const campaigns = getMarketingSnapshot();
  const budget = defaultBudgetGuard.getSnapshot();
  const storage = durableStatus();
  const tenders = tendersStatus();

  const efacturaTotal = efactura.reduce((acc, r) => acc + Number(r.payableAmount || 0), 0);
  const failedJules = jules.filter((j) => j.executionResult && !j.executionResult.success).length;
  const publishedCampaigns = campaigns.filter((c) => c.status === "PUBLISHED").length;

  const hasExistingData =
    pomelo.transactions.length > 0 ||
    efactura.length > 0 ||
    jules.length > 0 ||
    campaigns.length > 0 ||
    tenders.items.length > 0;

  let healthScore: number | null = null;
  if (hasExistingData) {
    healthScore = 100;
    if (storage.mode === "error") healthScore -= 15;
    if (failedJules > 0) healthScore -= Math.min(15, failedJules * 5);
    if (budget.remainingMonthlyEur <= 0.1) healthScore -= 10;
    if (pomelo.pendingCount > 5) healthScore -= 5;
    healthScore = Math.max(40, healthScore);
  }

  return {
    pomelo,
    efactura,
    efacturaTotal,
    jules,
    failedJules,
    campaigns,
    publishedCampaigns,
    budget,
    storage,
    tenders,
    healthScore,
  };
}

// ============================================================================
// 1. REAL PROACTIVE EXECUTIVE BRIEFING
// ============================================================================

executiveOpsRouter.get("/briefing", async (req, res) => {
  try {
    const ctx = collectLiveOperationalContext();
    const useAi = req.query.ai === "1";

    const items = [
      {
        id: "pomelo",
        category: "Financiar Pomelo",
        title:
          ctx.pomelo.transactions.length > 0
            ? `${ctx.pomelo.transactions.length} tranzacții înregistrate (${ctx.pomelo.confirmedTotalRon.toFixed(2)} RON încasat, ${ctx.pomelo.pendingCount} în așteptare)`
            : "Nicio tranzacție Pomelo emisă încă — registrul persistent este pregătit",
        status: ctx.pomelo.pendingCount > 3 ? "warning" : "success",
        section: "pomelo",
      },
      {
        id: "efactura",
        category: "e-Factura SPV",
        title:
          ctx.efactura.length > 0
            ? `${ctx.efactura.length} documente procesate (Total: ${ctx.efacturaTotal.toFixed(2)})`
            : "Niciun XML/PDF e-Factura încărcat în seiful local",
        status: "success",
        section: "efactura",
      },
      {
        id: "jules",
        category: "Inginerie Jules",
        title:
          ctx.jules.length > 0
            ? `${ctx.jules.length} sarcini planificate (${ctx.failedJules} erori tsc recente)`
            : "Motorul Jules AST & tsc este operațional (0 sarcini recente)",
        status: ctx.failedJules > 0 ? "warning" : "success",
        section: "jules",
      },
      {
        id: "tenders",
        category: "Licitații SEAP/TED",
        title: `${ctx.tenders.items.length} oportunități potrivite pe ${ctx.tenders.keywords.length} cuvinte cheie`,
        status: "success",
        section: "external",
      },
      {
        id: "marketing",
        category: "Marketing Pomelli",
        title: `${ctx.campaigns.length} campanii create (${ctx.publishedCampaigns} publicate)`,
        status: "success",
        section: "marketing",
      },
    ];

    let recommendations: string[] = [];
    if (useAi) {
      try {
        const ai = await askAi({
          messages: [
            {
              role: "user",
              content: `Pe baza datelor reale de pe server:
- Pomelo: ${ctx.pomelo.transactions.length} tranzacții, ${ctx.pomelo.confirmedTotalRon} RON confirmat, ${ctx.pomelo.pendingCount} în așteptare.
- e-Factura: ${ctx.efactura.length} documente, total ${ctx.efacturaTotal}.
- Jules: ${ctx.jules.length} sarcini (${ctx.failedJules} eșuate).
- Licitații SEAP/TED găsite: ${ctx.tenders.items.length}.
- Buget AI rămas luna aceasta: ${ctx.budget.remainingMonthlyEur.toFixed(4)} EUR din ${ctx.budget.monthlyCeilingEur} EUR.
- Stocare server: ${ctx.storage.mode}.

Formulează exact 3 recomandări operaționale concrete și concise în limba română. Răspunde STRICT JSON: {"recommendations":["...","...","..."]}`,
            },
          ],
          responseFormat: "json",
          maxTokens: 500,
          taskId: "executive-briefing",
        });
        const parsed = parseJsonReply<{ recommendations?: unknown[] }>(ai.text);
        if (Array.isArray(parsed?.recommendations)) {
          recommendations = parsed.recommendations.map(String).slice(0, 4);
        }
      } catch {
        // fallback deterministic recommendations below
      }
    }

    if (recommendations.length === 0) {
      if (ctx.pomelo.pendingCount > 0) {
        recommendations.push(`Verificați cele ${ctx.pomelo.pendingCount} ordine de plată Pomelo aflate în așteptare.`);
      }
      if (ctx.tenders.items.length > 0) {
        recommendations.push(`Analizați cele ${ctx.tenders.items.length} licitații SEAP/TED potrivite cuvintelor cheie.`);
      }
      if (ctx.failedJules > 0) {
        recommendations.push(`Revizuiți ultimele ${ctx.failedJules} execuții Jules respinse de compilatorul tsc.`);
      }
      recommendations.push(
        `Buget AI activ: ${ctx.budget.monthlySpentEur.toFixed(4)} EUR consumați / ${ctx.budget.remainingMonthlyEur.toFixed(4)} EUR rămași. Stocare: ${ctx.storage.mode}.`
      );
    }

    return res.json({
      ok: true,
      briefing: {
        greeting: "Sinteză operațională calculată din datele live ale serverului.",
        date: new Date().toLocaleDateString("ro-RO", {
          weekday: "long",
          year: "numeric",
          month: "long",
          day: "numeric",
        }),
        score: ctx.healthScore,
        storageMode: ctx.storage.mode,
        budgetRemainingEur: ctx.budget.remainingMonthlyEur,
        budgetSpentEur: ctx.budget.monthlySpentEur,
        scannIndexedDocs: globalScaNN.size(),
        items,
        recommendations,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la calcularea briefing-ului." });
  }
});

// ============================================================================
// 2. REAL VOICE / TEXT EXECUTIVE COMMAND PROCESSOR
// ============================================================================

executiveOpsRouter.get("/voice-history", (_req, res) => {
  return res.json({ ok: true, history: voiceHistory.slice(0, 30) });
});

executiveOpsRouter.post("/voice-command", async (req, res) => {
  try {
    const query = String(req.body?.query || "").trim().slice(0, 1200);
    if (!query) return res.status(400).json({ error: "Comanda nu poate fi goală." });

    const ctx = collectLiveOperationalContext();
    const lower = query.toLowerCase();
    let intent = "general_executive";

    if (/pomelo|plat|incas|factur|buget|cost|ban/i.test(lower)) intent = "financial_status";
    else if (/jules|cod|build|eroar|ast|tsc/i.test(lower)) intent = "engineering_status";
    else if (/licitat|seap|ted/i.test(lower)) intent = "tenders_status";
    else if (/campan|market|pomelli/i.test(lower)) intent = "marketing_status";

    const liveContextSummary = `Date live din sistem acum:
- Pomelo Pay: ${ctx.pomelo.transactions.length} tranzacții (${ctx.pomelo.confirmedTotalRon.toFixed(2)} RON confirmat, ${ctx.pomelo.pendingCount} în așteptare).
- e-Factura Vault: ${ctx.efactura.length} documente (total ${ctx.efacturaTotal.toFixed(2)}).
- Cost Guard AI: ${ctx.budget.monthlySpentEur.toFixed(4)} EUR cheltuiți luna asta, ${ctx.budget.remainingMonthlyEur.toFixed(4)} EUR rămași.
- Jules AI: ${ctx.jules.length} sarcini (${ctx.failedJules} eșecuri tsc).
- Licitații SEAP/TED: ${ctx.tenders.items.length} anunțuri găsite.
- Campanii Marketing Pomelli: ${ctx.campaigns.length} create, ${ctx.publishedCampaigns} publicate.
- Documente indexate semantic în ScaNN: ${globalScaNN.size()}.
- Mod stocare persistentă: ${ctx.storage.mode}.`;

    const ai = await askAi({
      systemInstruction:
        "Ești AP Agent (Director Operațional Vocal). Răspunde în limba română, clar și concis (2-4 propoziții potrivite și pentru citire vocală), exclusiv pe baza datelor reale furnizate.",
      messages: [{ role: "user", content: `${liveContextSummary}\n\nComandă utilizator: "${query}"` }],
      maxTokens: 500,
      taskId: "executive-voice-command",
    });

    const entry: VoiceCommandLogEntry = {
      id: `voc-${Date.now()}`,
      query,
      answer: ai.text,
      intent,
      timestamp: new Date().toISOString(),
    };

    voiceHistory = [entry, ...voiceHistory].slice(0, 60);
    voiceStore.write(JSON.stringify(voiceHistory, null, 2));

    return res.json({ ok: true, entry });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la procesarea comenzii vocale." });
  }
});

// ============================================================================
// 3. REAL EXECUTIVE REPORT GENERATOR & REAL DISPATCH
// ============================================================================

executiveOpsRouter.get("/reports", (_req, res) => {
  return res.json({ ok: true, reports: reportsHistory.slice(0, 20) });
});

executiveOpsRouter.post("/reports/generate", async (req, res) => {
  try {
    const rawType = String(req.body?.type || "operational");
    const type = (["operational", "financial", "engineering", "marketing"].includes(rawType)
      ? rawType
      : "operational") as ExecutiveReportRecord["type"];

    const ctx = collectLiveOperationalContext();
    const dateStr = new Date().toLocaleDateString("ro-RO", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });

    const snapshotBlock =
      type === "financial"
        ? `Tranzacții Pomelo: ${ctx.pomelo.transactions.length} (Încasat RON: ${ctx.pomelo.confirmedTotalRon.toFixed(2)}, În așteptare: ${ctx.pomelo.pendingCount}). Documente e-Factura: ${ctx.efactura.length} (Total: ${ctx.efacturaTotal.toFixed(2)}). Buget AI cheltuit: ${ctx.budget.monthlySpentEur.toFixed(4)} EUR.`
        : type === "engineering"
        ? `Sarcini Jules: ${ctx.jules.length} (Eșuate tsc: ${ctx.failedJules}). Documente indexate ScaNN: ${globalScaNN.size()}. Mod stocare: ${ctx.storage.mode}.`
        : type === "marketing"
        ? `Campanii Business Disability / Pomelli: ${ctx.campaigns.length} (Publicate: ${ctx.publishedCampaigns}). Titluri recente: ${ctx.campaigns.slice(0, 5).map((c) => c.title).join(", ") || "Niciuna"}.`
        : `Sănătate sistem: ${ctx.healthScore === null ? "date insuficiente" : `${ctx.healthScore}%`}. Pomelo: ${ctx.pomelo.transactions.length} tranzacții (${ctx.pomelo.confirmedTotalRon.toFixed(2)} RON). e-Factura: ${ctx.efactura.length} documente. Jules: ${ctx.jules.length} sarcini. Licitații SEAP/TED: ${ctx.tenders.items.length}. Campanii: ${ctx.campaigns.length}. Buget AI rămas: ${ctx.budget.remainingMonthlyEur.toFixed(4)} EUR.`;

    const ai = await askAi({
      messages: [
        {
          role: "user",
          content: `Generează un Raport Executiv profesional (${type.toUpperCase()}) în limba română pentru data ${dateStr}, exclusiv din cifrele reale de mai jos (fără a inventa cifre noi):
${snapshotBlock}

Structurează cu: 1. Rezumat Executiv, 2. Indicatori Reali, 3. Acțiuni Recomandate.`,
        },
      ],
      maxTokens: 1200,
      taskId: `executive-report-${type}`,
    });

    const record: ExecutiveReportRecord = {
      id: `rep-${Date.now()}`,
      type,
      title: `Raport ${type.toUpperCase()} — ${dateStr}`,
      content: ai.text,
      generatedWithAi: true,
      createdAt: new Date().toISOString(),
    };

    reportsHistory = [record, ...reportsHistory].slice(0, 40);
    reportsStore.write(JSON.stringify(reportsHistory, null, 2));

    return res.json({ ok: true, report: record });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la generarea raportului executiv." });
  }
});

executiveOpsRouter.post("/reports/:id/send", async (req, res) => {
  try {
    const idx = reportsHistory.findIndex((r) => r.id === req.params.id);
    if (idx < 0) return res.status(404).json({ error: "Raportul nu a fost găsit." });
    const report = reportsHistory[idx];
    const channel = String(req.body?.channel || "webhook").trim();

    if (channel === "telegram") {
      const gate = apConnectorUniversal.assertCallable("telegram");
      if (!gate.ok) return res.status(gate.status).json({ error: gate.error });
      const token = process.env.TELEGRAM_BOT_TOKEN!.trim();
      const chatId = process.env.TELEGRAM_CHAT_ID!.trim();
      const resp = await safeConnectorFetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text: `${report.title}\n\n${report.content.slice(0, 3500)}` }),
      });
      if (!resp.ok) return res.status(502).json({ error: `Telegram a răspuns cu HTTP ${resp.status}.` });
    } else if (channel === "slack") {
      const gate = apConnectorUniversal.assertCallable("slack");
      if (!gate.ok) return res.status(gate.status).json({ error: gate.error });
      const webhookUrl = await assertSafePublicHttpsUrl(process.env.SLACK_WEBHOOK_URL!.trim());
      const resp = await safeConnectorFetch(webhookUrl.toString(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: `*${report.title}*\n${report.content.slice(0, 3000)}` }),
      });
      if (!resp.ok) return res.status(502).json({ error: `Slack a răspuns cu HTTP ${resp.status}.` });
    } else {
      const gate = apConnectorUniversal.assertCallable("automation_webhook");
      if (!gate.ok) return res.status(gate.status).json({ error: gate.error });
      const webhookUrl = await assertSafePublicHttpsUrl(process.env.AUTOMATION_WEBHOOK_URL!.trim());
      const resp = await safeConnectorFetch(webhookUrl.toString(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event: "executive.report", report }),
      });
      if (!resp.ok) return res.status(502).json({ error: `Webhook-ul a răspuns cu HTTP ${resp.status}.` });
    }

    const sentTo = [...(report.sentTo || []), `${channel} (${new Date().toISOString()})`];
    reportsHistory[idx] = { ...report, sentTo };
    reportsStore.write(JSON.stringify(reportsHistory, null, 2));

    return res.json({ ok: true, report: reportsHistory[idx] });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Nu am putut trimite raportul." });
  }
});

// ============================================================================
// 4. REAL MCP & MULTI-AGENT EXECUTION ENGINE
// ============================================================================

executiveOpsRouter.get("/mcp/status", (_req, res) => {
  const githubView = apConnectorUniversal.listAll().connectors.find((c) => c.id === "github");
  const mcpServerView = apConnectorUniversal.listAll().connectors.find((c) => c.id === "mcp_server");
  const storage = durableStatus();

  return res.json({
    ok: true,
    servers: [
      {
        id: "open-ecosystem-mcp",
        name: "AP Open Ecosystem MCP (JSON-RPC 2.0)",
        endpoint: "/api/integrations/open-ecosystem/mcp",
        status: "connected",
        desc: "Expune unelte reale MCP: audit WCAG 2.2, TED/EUR-Lex, ANAF/VIES, Calendar .ics",
      },
      {
        id: "nango-mcp",
        name: "AP Nango OAuth MCP Bridge",
        endpoint: "/api/integrations/nango/mcp",
        status: mcpServerView?.configured ? "connected" : "ready",
        desc: "Bridge OAuth & Webhook HMAC securizat către servicii externe",
      },
      {
        id: "workspace-ast-mcp",
        name: "Workspace & Jules AST Inspector",
        endpoint: "/api/integrations/jules/status",
        status: "connected",
        desc: "Inspecție simboluri TypeScript, analiză cod și compilare tsc în sandbox src/",
      },
      {
        id: "firestore-scann-mcp",
        name: `Firestore (${storage.mode}) + ScaNN Vector Index`,
        endpoint: "/api/integrations/ai-stack/scann/search",
        status: storage.mode === "error" ? "error" : "connected",
        desc: `${globalScaNN.size()} documente indexate vectorial + stocare durabilă server_state`,
      },
      {
        id: "github-connector",
        name: "GitHub API Connector",
        endpoint: "/api/integrations/github/repos",
        status: githubView?.configured ? "connected" : "ready_optional_key",
        desc: githubView?.configured
          ? "Token GitHub configurat pentru repo-uri private și dispatch Issues"
          : "Citire repo-uri publice activă; adaugă GITHUB_TOKEN pentru repo-uri private",
      },
    ],
  });
});

executiveOpsRouter.post("/mcp/execute", async (req, res) => {
  try {
    const workflow = String(req.body?.workflow || "").trim();
    const targetInput = String(req.body?.targetInput || "").trim();
    const started = Date.now();

    if (workflow === "audit_code_ast") {
      const [sdkScan, serverScan] = await Promise.all([
        inspectWorkspaceRepository(process.cwd(), "src/sdk", 12),
        inspectWorkspaceRepository(process.cwd(), "src/server", 12),
      ]);
      return res.json({
        ok: true,
        workflow,
        durationMs: Date.now() - started,
        summary: `Scanare AST completă: ${sdkScan.scannedCount} fișiere în src/sdk și ${serverScan.scannedCount} fișiere în src/server.`,
        details: {
          sdkFiles: sdkScan.analyzed.slice(0, 8).map((f) => ({ path: f.path, exports: f.exports.length })),
          serverFiles: serverScan.analyzed.slice(0, 8).map((f) => ({ path: f.path, exports: f.exports.length })),
        },
      });
    }

    if (workflow === "financial_reconcile") {
      const pomelo = getPomeloSnapshot();
      const invoices = apEfacturaVault.listRecords();
      const invoiceNumbers = new Set(invoices.map((i) => i.invoiceNumber.toLowerCase()));
      const matched = pomelo.transactions.filter((t) => invoiceNumbers.has(t.reference.toLowerCase()));
      const unmatched = pomelo.transactions.filter((t) => !invoiceNumbers.has(t.reference.toLowerCase()));
      return res.json({
        ok: true,
        workflow,
        durationMs: Date.now() - started,
        summary: `Reconciliere reală: ${pomelo.transactions.length} tranzacții Pomelo vs ${invoices.length} documente e-Factura (${matched.length} potriviri exacte, ${unmatched.length} fără XML asociat).`,
        details: {
          confirmedRon: pomelo.confirmedTotalRon,
          pendingPomelo: pomelo.pendingCount,
          matchedReferences: matched.map((m) => m.reference),
          unmatchedReferences: unmatched.map((u) => u.reference),
        },
      });
    }

    if (workflow === "wcag_live_audit") {
      const url = targetInput || "https://example.com";
      const report = await runLiveWcagAudit(url);
      return res.json({
        ok: true,
        workflow,
        durationMs: Date.now() - started,
        summary: `Audit WCAG 2.2 AA pe ${report.url}: scor ${report.score}/100 (${report.summary.critical} erori critice, ${report.summary.serious} serioase).`,
        details: report,
      });
    }

    if (workflow === "aps_library_search") {
      const q = targetInput || "accesibilitate";
      const hits = apsSearch(q, { limit: 6 });
      const scannHits = globalScaNN.size() > 0 ? await globalScaNN.searchByText(q, 4).catch(() => []) : [];
      return res.json({
        ok: true,
        workflow,
        durationMs: Date.now() - started,
        summary: `Căutare în Biblioteca APS + ScaNN pentru "${q}": ${hits.length} cerințe APS și ${scannHits.length} rezultate vectoriale.`,
        details: { apsHits: hits, scannHits },
      });
    }

    return res.status(400).json({ error: "Workflow MCP necunoscut." });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la execuția fluxului MCP." });
  }
});
