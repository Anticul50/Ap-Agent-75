import fs from "node:fs";
import { Router } from "express";
import { askAi } from "../lib/ai.server";
import { durableFile } from "../lib/durable-data.server";
import { applyPomelliCrossCuttingLayer, calculateWcagContrast } from "./pomelli-engine.server";
import { apConnectorUniversal, assertSafePublicHttpsUrl, safeConnectorFetch } from "./ap-connector-universal";

export const marketingRouter = Router();

export interface MarketingCampaignRecord {
  id: string;
  title: string;
  targetAudience: string;
  platform: string;
  content: string;
  accessibilityChecks: string[];
  contrastReport?: ReturnType<typeof calculateWcagContrast>;
  status: "DRAFT" | "SCHEDULED" | "PUBLISHED";
  createdAt: string;
  publishedAt?: string;
  publishedChannel?: string;
}

let campaigns: MarketingCampaignRecord[] = [];
const marketingStore = durableFile("marketing-campaigns.json", {
  reload: loadCampaigns,
});

function loadCampaigns(): void {
  try {
    if (fs.existsSync(marketingStore.path)) {
      const parsed = JSON.parse(fs.readFileSync(marketingStore.path, "utf8"));
      if (Array.isArray(parsed)) campaigns = parsed.slice(0, 100);
    }
  } catch {
    // ignore
  }
}
loadCampaigns();

function persistCampaigns(): void {
  marketingStore.write(JSON.stringify(campaigns.slice(0, 100), null, 2));
}

export function getMarketingSnapshot(): MarketingCampaignRecord[] {
  return [...campaigns];
}

marketingRouter.get("/status", (_req, res) => {
  return res.json({
    ok: true,
    marketingModule: {
      name: "AP Marketing Automation & Business Disability Magazine Engine",
      summary: "Generare prin askAi + Pomelli (contrast WCAG 2.2 real), salvare persistentă și distribuție multi-canal.",
      activeCampaignsCount: campaigns.length,
    },
  });
});

marketingRouter.post("/contrast", (req, res) => {
  try {
    const foreground = String(req.body?.foreground || "#8b46ff").trim();
    const background = String(req.body?.background || "#ffffff").trim();
    const contrast = calculateWcagContrast(foreground, background);
    return res.json({ ok: true, contrast });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || "Culori hex invalide." });
  }
});

marketingRouter.post("/generate-campaign", async (req, res) => {
  try {
    const title = String(req.body?.title || "").trim().slice(0, 160);
    const targetAudience = String(req.body?.targetAudience || "Public general, companii, comunitate incluzivă")
      .trim()
      .slice(0, 240);
    const platform = String(req.body?.platform || "newsletter").trim().slice(0, 40);
    const keyMessage = String(req.body?.keyMessage || "").trim().slice(0, 1500);
    const primaryColor = String(req.body?.primaryColor || "#8b46ff").trim();
    const backgroundColor = String(req.body?.backgroundColor || "#ffffff").trim();

    if (!title || !keyMessage) {
      return res.status(400).json({ error: "Lipsește titlul sau mesajul cheie al campaniei." });
    }

    const prompt = `Ești Directorul de Marketing și PR pentru Business Disability Magazine.
Generează un material complet și profesional în limba română:
- Titlu Campanie: ${title}
- Public Țintă: ${targetAudience}
- Platformă: ${platform}
- Mesaj Cheie: ${keyMessage}

Include: 1. Titlu captivant, 2. Corp structurat, 3. Call to Action clar.`;

    const aiResp = await askAi({
      messages: [{ role: "user", content: prompt }],
      maxTokens: 1200,
      taskId: "marketing-generate",
    });

    const pomelli = await applyPomelliCrossCuttingLayer("post", aiResp.text, {
      primaryColor,
      backgroundColor,
    });

    const record: MarketingCampaignRecord = {
      id: `camp-${Date.now()}`,
      title,
      targetAudience,
      platform,
      content: pomelli.enhancedContent,
      accessibilityChecks: pomelli.accessibilityChecks,
      contrastReport: pomelli.contrastReport,
      status: "DRAFT",
      createdAt: new Date().toISOString(),
    };

    campaigns = [record, ...campaigns].slice(0, 100);
    persistCampaigns();

    return res.json({
      ok: true,
      campaign: record,
      message: `Campania a fost generată (${aiResp.model}) cu calcul real de contrast WCAG (${pomelli.contrastReport.ratio}:1).`,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la generarea campaniei de marketing." });
  }
});

marketingRouter.post("/campaigns/:id/publish", async (req, res) => {
  try {
    const idx = campaigns.findIndex((c) => c.id === req.params.id);
    if (idx < 0) return res.status(404).json({ error: "Campania nu a fost găsită." });

    const camp = campaigns[idx];
    const channel = String(req.body?.channel || "webhook").trim();

    if (channel === "telegram") {
      const gate = apConnectorUniversal.assertCallable("telegram");
      if (!gate.ok) return res.status(gate.status).json({ error: gate.error });
      const token = process.env.TELEGRAM_BOT_TOKEN!.trim();
      const chatId = process.env.TELEGRAM_CHAT_ID!.trim();
      const resp = await safeConnectorFetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text: `${camp.title}\n\n${camp.content.slice(0, 3500)}` }),
      });
      if (!resp.ok) return res.status(502).json({ error: `Telegram a răspuns cu HTTP ${resp.status}.` });
    } else if (channel === "slack") {
      const gate = apConnectorUniversal.assertCallable("slack");
      if (!gate.ok) return res.status(gate.status).json({ error: gate.error });
      const webhookUrl = await assertSafePublicHttpsUrl(process.env.SLACK_WEBHOOK_URL!.trim());
      const resp = await safeConnectorFetch(webhookUrl.toString(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: `*${camp.title}*\n${camp.content.slice(0, 3000)}` }),
      });
      if (!resp.ok) return res.status(502).json({ error: `Slack a răspuns cu HTTP ${resp.status}.` });
    } else {
      const gate = apConnectorUniversal.assertCallable("automation_webhook");
      if (!gate.ok) return res.status(gate.status).json({ error: gate.error });
      const webhookUrl = await assertSafePublicHttpsUrl(process.env.AUTOMATION_WEBHOOK_URL!.trim());
      const resp = await safeConnectorFetch(webhookUrl.toString(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event: "marketing.publish", campaign: camp }),
      });
      if (!resp.ok) return res.status(502).json({ error: `Webhook-ul a răspuns cu HTTP ${resp.status}.` });
    }

    campaigns[idx] = {
      ...camp,
      status: "PUBLISHED",
      publishedAt: new Date().toISOString(),
      publishedChannel: channel,
    };
    persistCampaigns();
    return res.json({ ok: true, campaign: campaigns[idx] });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la publicarea campaniei." });
  }
});

marketingRouter.get("/campaigns", (_req, res) => {
  return res.json({ ok: true, campaigns });
});
