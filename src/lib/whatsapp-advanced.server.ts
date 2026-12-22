/**
 * AP AGENT — WHATSAPP BUSINESS PLATFORM (Cloud API) MODULE
 * Single-user, Red Team Hardened, explicit consent, 24h window enforcement, HMAC verification,
 * deduplication, and [NECESITĂ APROBARE] drafting workflow.
 */
import crypto from "crypto";
import fs from "fs";
import path from "path";

const DATA_DIR = path.join(process.cwd(), ".ap-agent-data");
const DB_FILE = path.join(DATA_DIR, "whatsapp_advanced.json");
const WINDOW_MS = 24 * 3600_000;

export interface WaContact {
  phone: string;
  name?: string;
  optIn: boolean;
  optOut: boolean;
  lastInboundAt: number;
}

export interface WaMessageRecord {
  id: string;
  direction: "in" | "out";
  phone: string;
  text: string;
  timestamp: number;
  status: "sent" | "delivered" | "read" | "failed" | "pending_approval";
  isTemplate?: boolean;
}

export interface WaWebhookEvent {
  eventId: string;
  receivedAt: number;
  payload: any;
}

interface AdvancedStore {
  contacts: Record<string, WaContact>;
  messages: WaMessageRecord[];
  processedEvents: Record<string, boolean>; // deduplication by message_id / status_id
}

let store: AdvancedStore = { contacts: {}, messages: [], processedEvents: {} };
try {
  if (fs.existsSync(DB_FILE)) {
    const raw = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    if (raw) {
      store.contacts = raw.contacts || {};
      store.messages = raw.messages || [];
      store.processedEvents = raw.processedEvents || {};
    }
  }
} catch {
  // fallback
}

function saveStore() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DB_FILE, JSON.stringify(store, null, 2));
  } catch (e) {
    console.warn("WhatsApp Advanced Store save error:", e);
  }
}

/**
 * 1. Verificare semnătură X-Hub-Signature-256 (HMAC)
 */
export function verifyWhatsappSignature(rawBody: Buffer | undefined, signatureHeader: string | undefined): boolean {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !rawBody || !signatureHeader?.startsWith("sha256=")) return false;
  const expected = Buffer.from(crypto.createHmac("sha256", secret).update(rawBody).digest("hex"));
  const received = Buffer.from(signatureHeader.slice(7));
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}

/**
 * 2. Procesare Webhook Inbound cu Deduplicare și Statusuri
 */
export function ingestWebhookPayload(body: any): { processedCount: number; newMessages: WaMessageRecord[] } {
  const newMessages: WaMessageRecord[] = [];
  let processedCount = 0;

  for (const entry of body?.entry || []) {
    for (const change of entry?.changes || []) {
      const val = change?.value || {};
      
      // Salvare contacte & profiluri
      for (const c of val.contacts || []) {
        if (c?.wa_id) {
          const phone = String(c.wa_id);
          if (!store.contacts[phone]) {
            store.contacts[phone] = { phone, name: c?.profile?.name, optIn: true, optOut: false, lastInboundAt: 0 };
          } else if (c?.profile?.name) {
            store.contacts[phone].name = c.profile.name;
          }
        }
      }

      // Mesaje primite (inbound)
      for (const m of val.messages || []) {
        const msgId = String(m?.id || "");
        if (!msgId || store.processedEvents[msgId]) continue; // Deduplicare

        store.processedEvents[msgId] = true;
        processedCount++;

        const phone = String(m?.from || "");
        const timestamp = Number(m?.timestamp) * 1000 || Date.now();
        const text = m?.type === "text" ? String(m?.text?.body || "") : `[media: ${m?.type}]`;

        if (!store.contacts[phone]) {
          store.contacts[phone] = { phone, optIn: true, optOut: false, lastInboundAt: timestamp };
        } else {
          store.contacts[phone].lastInboundAt = Math.max(store.contacts[phone].lastInboundAt, timestamp);
          // Dacă trimite STOP, devine optOut = true
          if (text.trim().toUpperCase() === "STOP") {
            store.contacts[phone].optOut = true;
            store.contacts[phone].optIn = false;
          } else if (text.trim().toUpperCase() === "START") {
            store.contacts[phone].optOut = false;
            store.contacts[phone].optIn = true;
          }
        }

        const record: WaMessageRecord = {
          id: msgId,
          direction: "in",
          phone,
          text,
          timestamp,
          status: "delivered",
        };
        store.messages.push(record);
        newMessages.push(record);
      }

      // Statusuri de livrare (sent, delivered, read, failed)
      for (const st of val.statuses || []) {
        const statusId = String(st?.id || "");
        const statusVal = String(st?.status || "");
        if (statusId && !store.processedEvents[`status-${statusId}-${statusVal}`]) {
          store.processedEvents[`status-${statusId}-${statusVal}`] = true;
          const found = store.messages.find((x) => x.id === statusId);
          if (found) {
            if (statusVal === "delivered") found.status = "delivered";
            else if (statusVal === "read") found.status = "read";
            else if (statusVal === "failed") found.status = "failed";
          }
        }
      }
    }
  }

  if (processedCount > 0) {
    store.messages = store.messages.slice(-500);
    saveStore();
  }

  return { processedCount, newMessages };
}

/**
 * 3. Trimitere Outbound cu Verificare Consimțământ & Fereastră 24h & Draft Aprobare
 */
export async function sendWhatsAppMessage(
  phone: string,
  text: string,
  options?: { forceTemplate?: string; approvedByHuman?: boolean }
): Promise<{ ok: boolean; messageId?: string; error?: string; status?: string }> {
  const contact = store.contacts[phone];
  if (!contact || contact.optOut || !contact.optIn) {
    return { ok: false, error: "Contactul nu are opt-in valid sau a trimis opt-out (STOP)." };
  }

  const now = Date.now();
  const within24h = now - (contact.lastInboundAt || 0) < WINDOW_MS;

  const body = String(text || "").trim();
  if (!body) return { ok: false, error: "Mesajul este gol." };

  // Control uman obligatoriu pentru draft-uri generate de AP Agent
  if (!options?.approvedByHuman) {
    const draftId = `draft-${Date.now()}`;
    const draftRecord: WaMessageRecord = {
      id: draftId,
      direction: "out",
      phone,
      text: `[NECESITĂ APROBARE] ${body}`,
      timestamp: now,
      status: "pending_approval",
    };
    store.messages.push(draftRecord);
    saveStore();
    return { ok: true, messageId: draftId, status: "pending_approval", error: "Draft generat; necesită aprobare manuală." };
  }

  let payload: any = {
    messaging_product: "whatsapp",
    to: phone,
    type: "text",
    text: { body, preview_url: false },
  };

  // Dacă suntem în afara ferestrei de 24h, este permis doar template aprobat
  if (!within24h) {
    if (!options?.forceTemplate) {
      return { ok: false, error: "Fereastra de 24h a expirat. Este obligatoriu un șablon aprobat (template)." };
    }
    payload = {
      messaging_product: "whatsapp",
      to: phone,
      type: "template",
      template: {
        name: options.forceTemplate,
        language: { code: "ro" },
      },
    };
  }

  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const base = process.env.WHATSAPP_API_BASE || "https://graph.facebook.com/v21.0";

  if (!token || !phoneId) {
    // Mod simulare locală dacă lipsesc credențialele de producție Meta
    const mockId = `mock-out-${Date.now()}`;
    const record: WaMessageRecord = {
      id: mockId,
      direction: "out",
      phone,
      text: body,
      timestamp: now,
      status: "sent",
    };
    store.messages.push(record);
    saveStore();
    return { ok: true, messageId: mockId, status: "sent" };
  }

  try {
    const res = await fetch(`${base}/${phoneId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: `Meta Cloud API eroare: ${json?.error?.message || res.status}` };
    }

    const messageId = String(json?.messages?.[0]?.id || `out-${Date.now()}`);
    const record: WaMessageRecord = {
      id: messageId,
      direction: "out",
      phone,
      text: body,
      timestamp: now,
      status: "sent",
      isTemplate: !within24h,
    };
    store.messages.push(record);
    saveStore();
    return { ok: true, messageId, status: "sent" };
  } catch (err: any) {
    return { ok: false, error: `Eroare rețea Meta API: ${err?.message || err}` };
  }
}

export function getAdvancedInbox(limit = 50) {
  return {
    contacts: Object.values(store.contacts),
    messages: store.messages.slice(-limit),
  };
}
