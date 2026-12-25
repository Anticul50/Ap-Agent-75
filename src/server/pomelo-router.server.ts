import crypto from "node:crypto";
import fs from "node:fs";
import { Router } from "express";
import { durableFile } from "../lib/durable-data.server";

export const pomeloRouter = Router();

export interface PomeloTransactionRecord {
  id: string;
  pomeloPaymentId?: string;
  amount: number;
  currency: string;
  reference: string;
  description: string;
  customerEmail?: string;
  status: "PENDING" | "CONFIRMED" | "EXPIRED";
  mode: "live_pomelo" | "local_ledger";
  recordLabel?: string;
  paymentUrl: string;
  createdAt: string;
  confirmedAt?: string;
}

export const POMELO_INTERNAL_LABEL = "înregistrare internă, nu link de plată";

export function verifyPomeloRawSignature(
  rawBody: Buffer | undefined,
  givenSignature: string | undefined,
  secret: string | undefined
): boolean {
  const cleanSecret = (secret || "").trim();
  if (!cleanSecret || !Buffer.isBuffer(rawBody) || rawBody.length === 0) return false;
  const given = String(givenSignature || "").trim().replace(/^sha256=/i, "");
  if (!given) return false;
  const expected = crypto.createHmac("sha256", cleanSecret).update(rawBody).digest("hex");
  const a = Buffer.from(given, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function addPomeloTransactionForTest(tx: PomeloTransactionRecord): void {
  transactions = [tx, ...transactions].slice(0, 200);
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

export const POMELO_UNCONFIGURED_MSG =
  "neconfigurat: documentația publică Pomelo Pay Connect cere signature și signMethod (sha1/md5) la crearea plății, dar nu confirmă neambiguu formatul exact (ordine câmpuri, HMAC vs hash simplu, hex vs base64). Cererea externă NU este trimisă.";

pomeloRouter.get("/status", (_req, res) => {
  const apiKeyConfigured = Boolean((process.env.POMELO_API_KEY || "").trim());
  const webhookSecretConfigured = Boolean((process.env.POMELO_WEBHOOK_SECRET || "").trim());
  return res.json({
    ok: true,
    pomelo: {
      name: "Pomelo Pay (Embedded Payments & Billing)",
      status: "neconfigurat",
      apiKeyConfigured,
      webhookSecured: webhookSecretConfigured,
      summary: apiKeyConfigured
        ? POMELO_UNCONFIGURED_MSG
        : `neconfigurat · ${POMELO_INTERNAL_LABEL}; în plus, formatul exact pentru signature și signMethod la crearea plății nu este confirmat în documentația publică.`,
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

    if (apiKey) {
      return res.status(503).json({
        ok: false,
        status: "neconfigurat",
        error: POMELO_UNCONFIGURED_MSG,
      });
    }

    const paymentUrl = "";
    const pomeloPaymentId: string | undefined = undefined;
    const mode: "live_pomelo" | "local_ledger" = "local_ledger";
    const recordLabel = POMELO_INTERNAL_LABEL;

    const txRecord: PomeloTransactionRecord = {
      id: txId,
      pomeloPaymentId,
      amount,
      currency,
      reference,
      description: description || `Plată factură ${reference}`,
      customerEmail,
      status: "PENDING",
      mode,
      recordLabel,
      paymentUrl,
      createdAt: new Date().toISOString(),
    };

    transactions = [txRecord, ...transactions].slice(0, 200);
    persistTransactions();

    return res.json({
      ok: true,
      transaction: txRecord,
      message: `${reference} (${amount} ${currency}): ${POMELO_INTERNAL_LABEL} (Pomelo API neconfigurat).`,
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

pomeloRouter.post("/webhook", (req: any, res) => {
  const secret = (process.env.POMELO_WEBHOOK_SECRET || "").trim();
  if (!secret) {
    return res.status(503).json({ error: "POMELO_WEBHOOK_SECRET nu este configurat; webhook-ul este blocat." });
  }
  const sigHeaderName = (process.env.POMELO_WEBHOOK_SIGNATURE_HEADER || "x-pomelo-signature").trim().toLowerCase();
  const givenSig = String(req.get(sigHeaderName) || "").trim();
  if (!Buffer.isBuffer(req.rawBody)) {
    return res.status(400).json({ error: "Corpul brut (rawBody) lipsește; semnătura nu poate fi verificată." });
  }

  if (!verifyPomeloRawSignature(req.rawBody, givenSig, secret)) {
    return res.status(401).json({ error: "Semnătură webhook Pomelo invalidă." });
  }

  const incomingId = String(req.body?.data?.id || req.body?.id || req.body?.transactionId || "").trim();
  const incomingRef = String(req.body?.data?.reference || req.body?.reference || "").trim();
  const newStatus = String(req.body?.status || req.body?.data?.status || "").toUpperCase();

  const idx = transactions.findIndex(
    (t) =>
      (incomingId && t.pomeloPaymentId && t.pomeloPaymentId === incomingId) ||
      (incomingId && t.id === incomingId) ||
      (incomingRef && t.reference === incomingRef)
  );
  if (idx >= 0 && (newStatus === "CONFIRMED" || newStatus === "EXPIRED")) {
    transactions[idx] = {
      ...transactions[idx],
      status: newStatus,
      confirmedAt: newStatus === "CONFIRMED" ? new Date().toISOString() : transactions[idx].confirmedAt,
    };
    persistTransactions();
    return res.json({ received: true, matched: true, transactionId: transactions[idx].id });
  }

  return res.json({ received: true, matched: false });
});
