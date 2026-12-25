import { Router } from "express";
import { searchCompanies } from "../lib/company-search.server";
import { extractBearerToken, fetchGooglePhotoViaServer } from "../lib/google-photos-proxy.server";
import { publicInstantApisRouter } from "./public-instant-apis-router";
import { apNangoRouter } from "../modules/ap-nango-adapter/ap-nango-router.server";
import { apKnowledgeWorkspaceRouter } from "../modules/ap-knowledge-workspace/ap-knowledge-workspace-router.server";
import { apAutomationFlowsRouter } from "../modules/ap-automation-flows/ap-automation-router.server";
import { apEfacturaRouter } from "../modules/ap-efactura-intelligence/ap-efactura-router.server";
import { apOpenEcosystemRouter } from "../modules/ap-open-ecosystem/ap-open-ecosystem-router.server";
import { apGoogleExpansionRouter } from "../modules/ap-google-expansion/ap-google-expansion-router.server";
import { apGoogleOfficialRouter } from "../modules/ap-google-official/google-official-router.server";
import { apGoogleExpansionMasterRouter } from "../modules/ap-google-expansion/ap-google-expansion-master.server";
import { julesRouter } from "./jules-router.server";
import { pomeloRouter } from "./pomelo-router.server";
import { marketingRouter } from "./marketing-router.server";
import { alphaSystemsRouter } from "./alpha-systems-router.server";
import { googleAiStackRouter } from "./google-ai-stack-router.server";
import { creativeExplorerRouter } from "./google-ai-creative-explorer-router.server";
import { lookoutRouter } from "./lookout-router.server";
import { executiveOpsRouter } from "./executive-ops-router.server";
import { claudeMcpStatusRouter } from "./unified-mcp-router.server";
import {
  apConnectorUniversal,
  assertSafePublicHttpsUrl,
  safeConnectorFetch,
  type ConnectorId,
} from "./ap-connector-universal";

export const ecosystemIntegrationsRouter = Router();
ecosystemIntegrationsRouter.use("/executive", executiveOpsRouter);
ecosystemIntegrationsRouter.use("/claude-mcp", claudeMcpStatusRouter);
ecosystemIntegrationsRouter.use("/jules", julesRouter);
ecosystemIntegrationsRouter.use("/pomelo", pomeloRouter);
ecosystemIntegrationsRouter.use("/marketing", marketingRouter);
ecosystemIntegrationsRouter.use("/alpha", alphaSystemsRouter);
ecosystemIntegrationsRouter.use("/ai-stack", googleAiStackRouter);
ecosystemIntegrationsRouter.use("/creative", creativeExplorerRouter);
ecosystemIntegrationsRouter.use("/lookout", lookoutRouter);
ecosystemIntegrationsRouter.use("/public", publicInstantApisRouter);
ecosystemIntegrationsRouter.use("/nango", apNangoRouter);
ecosystemIntegrationsRouter.use("/knowledge-workspace", apKnowledgeWorkspaceRouter);
ecosystemIntegrationsRouter.use("/automation-flows", apAutomationFlowsRouter);
ecosystemIntegrationsRouter.use("/efactura", apEfacturaRouter);
ecosystemIntegrationsRouter.use("/open-ecosystem", apOpenEcosystemRouter);
ecosystemIntegrationsRouter.use("/google-expansion", apGoogleExpansionRouter);
ecosystemIntegrationsRouter.use("/google-official", apGoogleOfficialRouter);
ecosystemIntegrationsRouter.use("/google-master", apGoogleExpansionMasterRouter);

// ============================================================================
// AP CONNECTOR UNIVERSAL — CONNECTION MANAGER ENDPOINTS
// ============================================================================

ecosystemIntegrationsRouter.get("/connectors", (_req, res) => {
  return res.json(apConnectorUniversal.listAll());
});

ecosystemIntegrationsRouter.post("/connectors/:id/toggle", (req, res) => {
  const id = String(req.params.id || "") as ConnectorId;
  if (!apConnectorUniversal.getDefinition(id)) {
    return res.status(404).json({ error: "Conector necunoscut." });
  }
  const enabled = Boolean(req.body?.enabled);
  const updated = apConnectorUniversal.setEnabled(id, enabled);
  return res.json({ connector: updated, costGuard: apConnectorUniversal.getCostGuardSummary() });
});

ecosystemIntegrationsRouter.post("/connectors/:id/test", async (req, res) => {
  const id = String(req.params.id || "") as ConnectorId;
  if (!apConnectorUniversal.getDefinition(id)) {
    return res.status(404).json({ error: "Conector necunoscut." });
  }
  const result = await apConnectorUniversal.testConnector(id);
  return res.json({ connector: result, costGuard: apConnectorUniversal.getCostGuardSummary() });
});

// ============================================================================
// BNR Official Exchange Rates Cache (https://curs.bnr.ro/nbrfxrates.xml)
// ============================================================================

interface BnrRateItem {
  currency: string;
  multiplier: number;
  value: number;
  perUnitRon: number;
}

interface BnrCachePayload {
  date: string;
  fetchedAt: string;
  sourceUrl: string;
  rates: BnrRateItem[];
}

let bnrCache: { expiresAt: number; payload: BnrCachePayload } | null = null;

function parseBnrXml(xml: string): BnrCachePayload {
  const dateMatch = xml.match(/<Cube\s+date="([^"]+)"/i);
  const date = dateMatch?.[1] || new Date().toISOString().slice(0, 10);
  const rateRegex = /<Rate\s+currency="([A-Z]{3})"(?:\s+multiplier="(\d+)")?>([0-9.]+)<\/Rate>/g;
  const rates: BnrRateItem[] = [];
  let match: RegExpExecArray | null;
  while ((match = rateRegex.exec(xml)) !== null) {
    const currency = match[1];
    const multiplier = match[2] ? Number.parseInt(match[2], 10) : 1;
    const value = Number.parseFloat(match[3]);
    if (Number.isFinite(value) && multiplier > 0) {
      rates.push({
        currency,
        multiplier,
        value,
        perUnitRon: Number((value / multiplier).toFixed(6)),
      });
    }
  }
  return {
    date,
    fetchedAt: new Date().toISOString(),
    sourceUrl: "https://curs.bnr.ro/nbrfxrates.xml",
    rates,
  };
}

// ============================================================================
// GET /api/integrations/status — Never leaks secret values, booleans + states
// ============================================================================

ecosystemIntegrationsRouter.get("/status", (_req, res) => {
  const v = (id: ConnectorId) => apConnectorUniversal.getConnectorView(id)!;
  res.json({
    costGuard: apConnectorUniversal.getCostGuardSummary(),
    romaniaBusiness: {
      bnr: { configured: true, publicApi: true, state: "conectat" },
      anaf: { configured: true, publicApi: true, state: "conectat" },
      smartbill: v("smartbill"),
      oblio: v("oblio"),
    },
    communication: {
      telegram: v("telegram"),
      slack: v("slack"),
      discord: v("discord"),
      microsoft365: v("microsoft365"),
    },
    productivity: {
      github: { ...v("github"), publicReadAvailable: true },
      notion: v("notion"),
      trello: v("trello"),
      jira: v("jira"),
    },
    automation: {
      webhookDefaultConfigured: v("automation_webhook").configured,
      customPublicHttpsSupported: true,
      automationWebhook: v("automation_webhook"),
      mcpServer: v("mcp_server"),
    },
  });
});

// ============================================================================
// ROMANIA BUSINESS — BNR, ANAF, SmartBill, Oblio
// ============================================================================

ecosystemIntegrationsRouter.get("/bnr", async (_req, res) => {
  try {
    if (bnrCache && Date.now() < bnrCache.expiresAt) {
      return res.json(bnrCache.payload);
    }
    const resp = await safeConnectorFetch("https://curs.bnr.ro/nbrfxrates.xml", {
      headers: { Accept: "application/xml, text/xml" },
    });
    if (!resp.ok) {
      return res.status(502).json({ error: `BNR a răspuns cu HTTP ${resp.status}.` });
    }
    const xml = await resp.text();
    const payload = parseBnrXml(xml);
    if (payload.rates.length === 0) {
      return res.status(502).json({ error: "Nu am putut interpreta cursurile BNR." });
    }
    bnrCache = { expiresAt: Date.now() + 15 * 60 * 1000, payload };
    return res.json(payload);
  } catch {
    return res.status(502).json({ error: "Serviciul oficial BNR nu a răspuns la timp." });
  }
});

ecosystemIntegrationsRouter.get("/anaf/:cui", async (req, res) => {
  const raw = String(req.params.cui || "").trim().replace(/^RO/i, "").replace(/\s+/g, "");
  if (!/^\d{2,10}$/.test(raw)) {
    return res.status(400).json({ error: "CUI invalid. Introdu între 2 și 10 cifre (ex: 14399840)." });
  }
  try {
    const data = await searchCompanies(raw);
    return res.json(data);
  } catch {
    return res.status(502).json({ error: "Nu am putut interoga serviciul public ANAF." });
  }
});

ecosystemIntegrationsRouter.get("/smartbill/series", async (_req, res) => {
  const gate = apConnectorUniversal.assertCallable("smartbill");
  if (!gate.ok) return res.status(gate.status).json({ error: gate.error });
  try {
    const user = process.env.SMARTBILL_USERNAME!.trim();
    const token = process.env.SMARTBILL_TOKEN!.trim();
    const cif = process.env.SMARTBILL_CIF!.trim();
    const auth = Buffer.from(`${user}:${token}`).toString("base64");
    const url = `https://ws.smartbill.ro/SBORO/api/series?cif=${encodeURIComponent(cif)}`;
    const resp = await safeConnectorFetch(url, {
      headers: { Authorization: `Basic ${auth}`, Accept: "application/json" },
    });
    if (!resp.ok) {
      return res.status(502).json({ error: `SmartBill API a răspuns cu HTTP ${resp.status}.` });
    }
    const data = await resp.json();
    return res.json({ cif, series: data });
  } catch {
    return res.status(502).json({ error: "Nu am putut contacta API-ul SmartBill." });
  }
});

ecosystemIntegrationsRouter.get("/oblio/companies", async (_req, res) => {
  const gate = apConnectorUniversal.assertCallable("oblio");
  if (!gate.ok) return res.status(gate.status).json({ error: gate.error });
  try {
    const email = process.env.OBLIO_EMAIL!.trim();
    const secret = process.env.OBLIO_SECRET!.trim();
    const tokenResp = await safeConnectorFetch("https://www.oblio.eu/api/authorize/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: email, client_secret: secret }).toString(),
    });
    if (!tokenResp.ok) {
      return res.status(502).json({ error: `Autentificarea Oblio a eșuat (HTTP ${tokenResp.status}).` });
    }
    const tokenJson = (await tokenResp.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      return res.status(502).json({ error: "Oblio nu a returnat un token valid." });
    }
    const compResp = await safeConnectorFetch("https://www.oblio.eu/api/nomenclature/companies", {
      headers: { Authorization: `Bearer ${tokenJson.access_token}`, Accept: "application/json" },
    });
    if (!compResp.ok) {
      return res.status(502).json({ error: `Oblio API a răspuns cu HTTP ${compResp.status}.` });
    }
    const data = await compResp.json();
    return res.json(data);
  } catch {
    return res.status(502).json({ error: "Nu am putut contacta API-ul Oblio." });
  }
});

// ============================================================================
// COMMUNICATION — Telegram, Slack, Discord, Microsoft 365 (gated individually)
// ============================================================================

ecosystemIntegrationsRouter.post("/telegram/send", async (req, res) => {
  const gate = apConnectorUniversal.assertCallable("telegram");
  if (!gate.ok) return res.status(gate.status).json({ error: gate.error });

  const text = typeof req.body?.text === "string" ? req.body.text.trim().slice(0, 2000) : "";
  if (!text) return res.status(400).json({ error: "Mesajul nu poate fi gol." });

  try {
    const token = process.env.TELEGRAM_BOT_TOKEN!.trim();
    const chatId = process.env.TELEGRAM_CHAT_ID!.trim();
    const resp = await safeConnectorFetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
    if (!resp.ok) {
      return res.status(502).json({ error: `Telegram API a răspuns cu HTTP ${resp.status}.` });
    }
    const data = (await resp.json()) as { ok?: boolean; result?: { message_id?: number } };
    return res.json({ ok: Boolean(data.ok), messageId: data.result?.message_id ?? null });
  } catch {
    return res.status(502).json({ error: "Eroare la trimiterea mesajului pe Telegram." });
  }
});

ecosystemIntegrationsRouter.post("/slack/send", async (req, res) => {
  const gate = apConnectorUniversal.assertCallable("slack");
  if (!gate.ok) return res.status(gate.status).json({ error: gate.error });

  const webhookUrl = process.env.SLACK_WEBHOOK_URL?.trim();
  if (!webhookUrl) {
    return res.status(503).json({ error: "Configurează SLACK_WEBHOOK_URL în Secrets pentru trimitere prin webhook." });
  }
  const text = typeof req.body?.text === "string" ? req.body.text.trim().slice(0, 2000) : "";
  if (!text) return res.status(400).json({ error: "Mesajul nu poate fi gol." });

  try {
    const parsed = await assertSafePublicHttpsUrl(webhookUrl);
    if (!parsed.hostname.endsWith(".slack.com") && parsed.hostname !== "hooks.slack.com") {
      return res.status(400).json({ error: "SLACK_WEBHOOK_URL trebuie să fie un endpoint oficial Slack." });
    }
    const resp = await safeConnectorFetch(parsed.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (!resp.ok) {
      return res.status(502).json({ error: `Slack a răspuns cu HTTP ${resp.status}.` });
    }
    return res.json({ ok: true });
  } catch {
    return res.status(502).json({ error: "Eroare la trimiterea mesajului în Slack." });
  }
});

ecosystemIntegrationsRouter.post("/discord/send", async (req, res) => {
  const gate = apConnectorUniversal.assertCallable("discord");
  if (!gate.ok) return res.status(gate.status).json({ error: gate.error });

  const text = typeof req.body?.text === "string" ? req.body.text.trim().slice(0, 1800) : "";
  if (!text) return res.status(400).json({ error: "Mesajul nu poate fi gol." });

  try {
    const parsed = await assertSafePublicHttpsUrl(process.env.DISCORD_WEBHOOK_URL!.trim());
    if (parsed.hostname !== "discord.com" && parsed.hostname !== "discordapp.com") {
      return res.status(400).json({ error: "DISCORD_WEBHOOK_URL trebuie să fie un endpoint oficial Discord." });
    }
    const resp = await safeConnectorFetch(parsed.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: text }),
    });
    if (!resp.ok) {
      return res.status(502).json({ error: `Discord a răspuns cu HTTP ${resp.status}.` });
    }
    return res.json({ ok: true });
  } catch {
    return res.status(502).json({ error: "Eroare la trimiterea mesajului în Discord." });
  }
});

ecosystemIntegrationsRouter.get("/microsoft/profile", async (_req, res) => {
  const gate = apConnectorUniversal.assertCallable("microsoft365");
  if (!gate.ok) return res.status(gate.status).json({ error: gate.error });

  try {
    const token = process.env.MICROSOFT_ACCESS_TOKEN!.trim();
    const resp = await safeConnectorFetch("https://graph.microsoft.com/v1.0/me", {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
    if (!resp.ok) {
      return res.status(502).json({ error: `Microsoft Graph a răspuns cu HTTP ${resp.status}.` });
    }
    const data = (await resp.json()) as {
      displayName?: string;
      mail?: string;
      userPrincipalName?: string;
      jobTitle?: string;
    };
    return res.json({
      displayName: data.displayName || "",
      email: data.mail || data.userPrincipalName || "",
      jobTitle: data.jobTitle || "",
    });
  } catch {
    return res.status(502).json({ error: "Nu am putut accesa Microsoft Graph API." });
  }
});

// ============================================================================
// PRODUCTIVITY & DEV — GitHub, Notion, Trello, Jira
// ============================================================================

ecosystemIntegrationsRouter.get("/github/repos", async (req, res) => {
  const username = typeof req.query.username === "string" ? req.query.username.trim() : "";
  const githubEnabled = apConnectorUniversal.isEnabled("github");
  const token = githubEnabled ? process.env.GITHUB_TOKEN?.trim() : "";

  if (username && !/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(username)) {
    return res.status(400).json({ error: "Nume de utilizator GitHub invalid." });
  }
  if (!username) {
    const gate = apConnectorUniversal.assertCallable("github");
    if (!gate.ok) return res.status(gate.status).json({ error: gate.error });
  }

  try {
    const url = username
      ? `https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=updated&per_page=8`
      : "https://api.github.com/user/repos?sort=updated&per_page=8";
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    const resp = await safeConnectorFetch(url, { headers });
    if (!resp.ok) {
      return res.status(resp.status === 404 ? 404 : 502).json({
        error: resp.status === 404 ? "Utilizatorul GitHub nu a fost găsit." : `GitHub API HTTP ${resp.status}.`,
      });
    }
    const raw = (await resp.json()) as Array<{
      id: number;
      full_name: string;
      description?: string | null;
      html_url: string;
      language?: string | null;
      stargazers_count?: number;
      updated_at?: string;
    }>;
    return res.json({
      repos: raw.map((r) => ({
        id: r.id,
        fullName: r.full_name,
        description: r.description || "",
        url: r.html_url,
        language: r.language || "N/A",
        stars: r.stargazers_count || 0,
        updatedAt: r.updated_at || "",
      })),
    });
  } catch {
    return res.status(502).json({ error: "Nu am putut interoga GitHub API." });
  }
});

ecosystemIntegrationsRouter.get("/notion/search", async (req, res) => {
  const gate = apConnectorUniversal.assertCallable("notion");
  if (!gate.ok) return res.status(gate.status).json({ error: gate.error });

  const query = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120) : "";
  try {
    const resp = await safeConnectorFetch("https://api.notion.com/v1/search", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.NOTION_API_KEY!.trim()}`,
        "Notion-Version": "2022-06-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query, page_size: 8 }),
    });
    if (!resp.ok) {
      return res.status(502).json({ error: `Notion API a răspuns cu HTTP ${resp.status}.` });
    }
    const data = (await resp.json()) as {
      results?: Array<{ id: string; object: string; url?: string; last_edited_time?: string; properties?: any; title?: any[] }>;
    };
    const items = (data.results || []).map((item) => {
      let title = item.object === "database" ? "Bază de date Notion" : "Pagină Notion";
      if (Array.isArray(item.title) && item.title[0]?.plain_text) {
        title = String(item.title[0].plain_text);
      } else if (item.properties && typeof item.properties === "object") {
        for (const prop of Object.values(item.properties) as any[]) {
          if (prop?.type === "title" && Array.isArray(prop.title) && prop.title[0]?.plain_text) {
            title = String(prop.title[0].plain_text);
            break;
          }
        }
      }
      return {
        id: item.id,
        type: item.object,
        title,
        url: item.url || "",
        updatedAt: item.last_edited_time || "",
      };
    });
    return res.json({ items });
  } catch {
    return res.status(502).json({ error: "Nu am putut interoga Notion API." });
  }
});

ecosystemIntegrationsRouter.get("/trello/boards", async (_req, res) => {
  const gate = apConnectorUniversal.assertCallable("trello");
  if (!gate.ok) return res.status(gate.status).json({ error: gate.error });

  try {
    const params = new URLSearchParams({
      key: process.env.TRELLO_API_KEY!.trim(),
      token: process.env.TRELLO_TOKEN!.trim(),
      fields: "name,url,closed",
    });
    const resp = await safeConnectorFetch(`https://api.trello.com/1/members/me/boards?${params.toString()}`);
    if (!resp.ok) {
      return res.status(502).json({ error: `Trello API a răspuns cu HTTP ${resp.status}.` });
    }
    const raw = (await resp.json()) as Array<{ id: string; name: string; url: string; closed?: boolean }>;
    return res.json({
      boards: raw.filter((b) => !b.closed).slice(0, 12).map((b) => ({ id: b.id, name: b.name, url: b.url })),
    });
  } catch {
    return res.status(502).json({ error: "Nu am putut interoga Trello API." });
  }
});

ecosystemIntegrationsRouter.get("/jira/projects", async (_req, res) => {
  const gate = apConnectorUniversal.assertCallable("jira");
  if (!gate.ok) return res.status(gate.status).json({ error: gate.error });

  try {
    const parsed = await assertSafePublicHttpsUrl(process.env.JIRA_BASE_URL!.trim());
    const auth = Buffer.from(
      `${process.env.JIRA_EMAIL!.trim()}:${process.env.JIRA_API_TOKEN!.trim()}`
    ).toString("base64");
    const target = `${parsed.origin}/rest/api/3/project/search?maxResults=10`;
    const resp = await safeConnectorFetch(target, {
      headers: { Authorization: `Basic ${auth}`, Accept: "application/json" },
    });
    if (!resp.ok) {
      return res.status(502).json({ error: `Jira API a răspuns cu HTTP ${resp.status}.` });
    }
    const data = (await resp.json()) as { values?: Array<{ id: string; key: string; name: string }> };
    return res.json({
      projects: (data.values || []).map((p) => ({ id: p.id, key: p.key, name: p.name })),
    });
  } catch {
    return res.status(502).json({ error: "Nu am putut interoga Jira API." });
  }
});

// ============================================================================
// UNIVERSAL AUTOMATION WEBHOOKS (n8n / Make / Zapier) — SSRF + Cost Guard
// ============================================================================

ecosystemIntegrationsRouter.post("/webhook", async (req, res) => {
  const customUrl = typeof req.body?.url === "string" ? req.body.url.trim() : "";
  if (!customUrl) {
    const gate = apConnectorUniversal.assertCallable("automation_webhook");
    if (!gate.ok) return res.status(gate.status).json({ error: gate.error });
  }

  const targetRaw = customUrl || process.env.AUTOMATION_WEBHOOK_URL?.trim() || "";
  if (!targetRaw) {
    return res.status(400).json({
      error: "Introdu un URL HTTPS public de webhook (n8n / Make / Zapier) sau configurează AUTOMATION_WEBHOOK_URL.",
    });
  }

  const eventName =
    typeof req.body?.event === "string" && req.body.event.trim()
      ? req.body.event.trim().slice(0, 80)
      : "aura.manual_trigger";
  const message =
    typeof req.body?.message === "string" ? req.body.message.trim().slice(0, 2000) : "";

  try {
    const safeUrl = await assertSafePublicHttpsUrl(targetRaw);
    const resp = await safeConnectorFetch(safeUrl.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source: "AURA-AP-Connector-Universal",
        event: eventName,
        message,
        timestamp: new Date().toISOString(),
      }),
    });
    return res.json({
      ok: resp.ok,
      status: resp.status,
      host: safeUrl.hostname,
    });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : "Nu am putut apela webhook-ul.";
    return res.status(400).json({ error: msg });
  }
});

// ============================================================================
// GOOGLE PHOTOS PICKER PROXY (only https://*.googleusercontent.com, max 1600px)
// ============================================================================

ecosystemIntegrationsRouter.post("/google-photos/fetch", async (req, res) => {
  try {
    const token = extractBearerToken(req.get("authorization"));
    if (!token) {
      return res.status(401).json({ error: "Lipsește tokenul OAuth în antetul Authorization." });
    }
    const rawUrl = typeof req.body?.url === "string" ? req.body.url.trim() : "";
    if (!rawUrl) {
      return res.status(400).json({ error: "Lipsește adresa fotografiei Google Foto." });
    }
    const { buffer, mimeType } = await fetchGooglePhotoViaServer(rawUrl, token);
    res.setHeader("Content-Type", mimeType);
    res.setHeader("Cache-Control", "no-store");
    return res.send(buffer);
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : "Descărcarea imaginii Google Foto a eșuat.";
    const isValidation = /https|googleusercontent|invalidă|credențiale|anti-SSRF|Redirecționare|lipsește/i.test(msg);
    return res.status(isValidation ? 400 : 502).json({ error: msg });
  }
});
