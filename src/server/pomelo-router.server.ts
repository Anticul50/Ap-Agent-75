import crypto from "node:crypto";
import fs from "node:fs";
import { Router } from "express";
import { durableFile } from "../lib/durable-data.server";
import { safeConnectorFetch } from "./ap-connector-universal";

export const pomeloRouter = Router();

export interface PomeloTransactionRecord {
  id: string;
  amount: number;
  currency: string;
  reference: string;
  description: string;
  customerEmail?: string;
  status: "PENDING" | "CONFIRMED" | "EXPIRED";
  mode: "live_pomelo" | "local_ledger";
  paymentUrl: string;
  createdAt: string;
  confirmedAt?: string;
}

let transactions: PomeloTransactionRecord[] = [];
const pomeloStore = durableFile("pomelo-transactions.json", {
  reload: loadTransactions,
});

function loadTransactions(): void {
  try {
    if (fs.existsSync(pomeloStore.path)) {
      const parsed = JSON.parse(fs.readFileSync(pomeloStore.path, "utf8"));
      if (Array.isArray(parsed)) transactions = parsed.slice(0, 200);
    }
  } catch {
    // ignore
  }
}
loadTransactions();

function persistTransactions(): void {
  pomeloStore.write(JSON.stringify(transactions.slice(0, 200), null, 2));
}

export function getPomeloSnapshot(): {
  configured: boolean;
  transactions: PomeloTransactionRecord[];
  confirmedTotalRon: number;
  pendingCount: number;
} {
  const configured = Boolean((process.env.POMELO_API_KEY || "").trim());
  const confirmedTotalRon = transactions
    .filter((t) => t.status === "CONFIRMED" && t.currency === "RON")
    .reduce((acc, t) => acc + Number(t.amount || 0), 0);
  const pendingCount = transactions.filter((t) => t.status === "PENDING").length;
  return {
    configured,
    transactions: [...transactions],
    confirmedTotalRon,
    pendingCount,
  };
}

pomeloRouter.get("/status", (_req, res) => {
  const apiKeyConfigured = Boolean((process.env.POMELO_API_KEY || "").trim());
  const webhookSecretConfigured = Boolean((process.env.POMELO_WEBHOOK_SECRET || "").trim());
  return res.json({
    ok: true,
    pomelo: {
      name: "Pomelo Pay (Embedded Payments & Billing)",
      status: apiKeyConfigured ? "configured" : "local_ledger",
      webhookSecured: webhookSecretConfigured,
      summary: apiKeyConfigured
        ? "Conectat la API-ul Pomelo Pay cu persistență Firestore și verificare HMAC."
        : "Mod registru intern persistent (Firestore) pregătit; adaugă POMELO_API_KEY pentru checkout live Pomelo.",
      supportedCurrencies: ["RON", "EUR", "GBP", "USD"],
    },
  });
});

pomeloRouter.post("/create-payment-link", async (req, res) => {
  try {
    const amount = Number(req.body?.amount);
    const currency = String(req.body?.currency || "RON").trim().toUpperCase();
    const reference = String(req.body?.reference || "").trim().slice(0, 80);
    const description = String(req.body?.description || "").trim().slice(0, 240);
    const customerEmail =
      typeof req.body?.customerEmail === "string" ? req.body.customerEmail.trim().slice(0, 120) : undefined;

    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
      return res.status(400).json({ error: "Suma tranzacției este invalidă." });
    }
    if (!["RON", "EUR", "GBP", "USD"].includes(currency)) {
      return res.status(400).json({ error: "Monedă nesuportată." });
    }
    if (!reference) {
      return res.status(400).json({ error: "Lipsește referința (numărul facturii sau comanda)." });
    }

    const txId = `pomelo-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    const apiKey = (process.env.POMELO_API_KEY || "").trim();
    const apiBase = (process.env.POMELO_API_BASE_URL || "https://api.pomelopay.com").replace(/\/+$/, "");

    let paymentUrl = "";
    let mode: "live_pomelo" | "local_ledger" = "local_ledger";

    if (apiKey) {
      const pRes = await safeConnectorFetch(`${apiBase}/v1/payment-links`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: Math.round(amount * 100),
          currency,
          reference,
          description: description || `Plată factură ${reference}`,
          customerEmail,
        }),
      });
      if (!pRes.ok) {
        const errBody = await pRes.text().catch(() => "");
        return res.status(502).json({
          error: `Pomelo Pay API a răspuns cu HTTP ${pRes.status}: ${errBody.slice(0, 200)}`,
        });
      }
      const pData = (await pRes.json()) as { id?: string; paymentUrl?: string; url?: string };
      paymentUrl = pData.paymentUrl || pData.url || "";
      mode = "live_pomelo";
    } else {
      paymentUrl = `/api/integrations/pomelo/transactions/${txId}`;
    }

    const txRecord: PomeloTransactionRecord = {
      id: txId,
      amount,
      currency,
      reference,
      description: description || `Plată factură ${reference}`,
      customerEmail,
      status: "PENDING",
      mode,
      paymentUrl,
      createdAt: new Date().toISOString(),
    };

    transactions = [txRecord, ...transactions].slice(0, 200);
    persistTransactions();

    return res.json({
      ok: true,
      transaction: txRecord,
      message:
        mode === "live_pomelo"
          ? `Link-ul live Pomelo Pay a fost emis pentru ${reference} (${amount} ${currency}).`
          : `Ordinul de plată ${reference} (${amount} ${currency}) a fost salvat în registrul persistent.`,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la generarea plății Pomelo Pay." });
  }
});

pomeloRouter.get("/transactions", (_req, res) => {
  return res.json({ ok: true, ...getPomeloSnapshot() });
});

pomeloRouter.get("/transactions/:id", (req, res) => {
  const rec = transactions.find((t) => t.id === req.params.id);
  if (!rec) return res.status(404).json({ error: "Tranzacție inexistentă." });
  return res.json({ ok: true, transaction: rec });
});

pomeloRouter.post("/transactions/:id/confirm", (req, res) => {
  const idx = transactions.findIndex((t) => t.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: "Tranzacție inexistentă." });
  transactions[idx] = {
    ...transactions[idx],
    status: "CONFIRMED",
    confirmedAt: new Date().toISOString(),
  };
  persistTransactions();
  return res.json({ ok: true, transaction: transactions[idx] });
});

pomeloRouter.post("/webhook", (req, res) => {
  const secret = (process.env.POMELO_WEBHOOK_SECRET || "").trim();
  if (!secret) {
    return res.status(503).json({ error: "POMELO_WEBHOOK_SECRET nu este configurat; webhook-ul este blocat." });
  }
  const givenSig = String(req.get("x-pomelo-signature") || "").trim();
  const payloadStr = JSON.stringify(req.body || {});
  const expectedSig = crypto.createHmac("sha256", secret).update(payloadStr).digest("hex");

  const sigOk =
    givenSig.length === expectedSig.length &&
    crypto.timingSafeEqual(Buffer.from(givenSig), Buffer.from(expectedSig));

  if (!sigOk) {
    return res.status(401).json({ error: "Semnătură webhook Pomelo invalidă." });
  }

  const txId = String(req.body?.data?.id || req.body?.id || "");
  const newStatus = String(req.body?.status || req.body?.data?.status || "").toUpperCase();
  const idx = transactions.findIndex((t) => t.id === txId);
  if (idx >= 0 && (newStatus === "CONFIRMED" || newStatus === "EXPIRED")) {
    transactions[idx] = {
      ...transactions[idx],
      status: newStatus,
      confirmedAt: newStatus === "CONFIRMED" ? new Date().toISOString() : transactions[idx].confirmedAt,
    };
    persistTransactions();
  }

  return res.json({ received: true });
});
