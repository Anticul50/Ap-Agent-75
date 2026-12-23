/**
 * PILLAR 6: Smarthome & Local IoT Automation (Home Assistant REST API + MQTT/IoT Webhooks + Voice Scenes)
 *
 * Security:
 * - Self-hosted URLs (`HOME_ASSISTANT_URL`, `MQTT_WEBHOOK_URL`) are read strictly from server-side `process.env`
 *   and validated against cloud metadata IPs via `assertSafeServerConfiguredUrl`.
 * - Home Assistant service calls are restricted to a strict allowlist of safe domains & validated identifiers.
 */

import fs from "node:fs";
import path from "node:path";
import {
  apConnectorUniversal,
  assertSafeServerConfiguredUrl,
  safeConnectorFetch,
} from "../../server/ap-connector-universal";
import type { SmarthomeVoiceScene } from "./contracts";

const DATA_DIR = path.resolve(process.cwd(), ".ap-agent-data");
const SCENES_FILE = path.join(DATA_DIR, "smarthome-scenes.json");

const ALLOWED_HA_DOMAINS = new Set([
  "light",
  "switch",
  "scene",
  "script",
  "notify",
  "climate",
  "media_player",
  "cover",
  "input_boolean",
  "fan",
]);

const DEFAULT_VOICE_SCENES: SmarthomeVoiceScene[] = [
  {
    id: "scene-birou-focus",
    name: "Mod Birou & Focus",
    voicePhrase: "Aura, activează modul birou",
    target: "home_assistant",
    domain: "scene",
    service: "turn_on",
    entityId: "scene.birou_focus",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "scene-accesibilitate-lumina",
    name: "Iluminare Contrast Ridicat",
    voicePhrase: "Aura, pornește lumina de lucru la maxim",
    target: "home_assistant",
    domain: "light",
    service: "turn_on",
    entityId: "light.birou",
    payload: { brightness_pct: 100 },
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "scene-mqtt-alert",
    name: "Notificare Vizuală / Tactilă IoT",
    voicePhrase: "Aura, trimite semnal de atenționare IoT",
    target: "mqtt_webhook",
    payload: { topic: "aura/accessibility/alert", message: "Apel sau notificare prioritară AURA" },
    createdAt: "2026-01-01T00:00:00.000Z",
  },
];

export function listSmarthomeScenes(): SmarthomeVoiceScene[] {
  try {
    if (fs.existsSync(SCENES_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SCENES_FILE, "utf8"));
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // fallback
  }
  return [...DEFAULT_VOICE_SCENES];
}

function persistSmarthomeScenes(scenes: SmarthomeVoiceScene[]): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SCENES_FILE, JSON.stringify(scenes.slice(0, 40), null, 2), "utf8");
  } catch {
    // Non-fatal
  }
}

export function createSmarthomeScene(input: {
  name: string;
  voicePhrase: string;
  target: "home_assistant" | "mqtt_webhook";
  domain?: string;
  service?: string;
  entityId?: string;
  payload?: Record<string, unknown>;
}): SmarthomeVoiceScene {
  const name = String(input.name || "").trim().slice(0, 80);
  const voicePhrase = String(input.voicePhrase || "").trim().slice(0, 140);
  if (!name || !voicePhrase) {
    throw new Error("Numele scenei și comanda vocală sunt obligatorii.");
  }

  const target = input.target === "mqtt_webhook" ? "mqtt_webhook" : "home_assistant";
  if (target === "home_assistant") {
    const domain = String(input.domain || "scene").trim().toLowerCase();
    const service = String(input.service || "turn_on").trim().toLowerCase();
    if (!ALLOWED_HA_DOMAINS.has(domain)) {
      throw new Error(`Domeniu Home Assistant nepermis (${domain}).`);
    }
    if (!/^[a-z0-9_]{2,40}$/.test(service)) {
      throw new Error("Serviciu Home Assistant invalid.");
    }
  }

  const scene: SmarthomeVoiceScene = {
    id: `scene-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    name,
    voicePhrase,
    target,
    domain: target === "home_assistant" ? (input.domain || "scene").trim().toLowerCase() : undefined,
    service: target === "home_assistant" ? (input.service || "turn_on").trim().toLowerCase() : undefined,
    entityId: target === "home_assistant" ? String(input.entityId || "").trim().slice(0, 100) : undefined,
    payload: input.payload && typeof input.payload === "object" ? input.payload : undefined,
    createdAt: new Date().toISOString(),
  };

  const next = [scene, ...listSmarthomeScenes()];
  persistSmarthomeScenes(next);
  return scene;
}

export function deleteSmarthomeScene(id: string): boolean {
  const current = listSmarthomeScenes();
  const filtered = current.filter((s) => s.id !== id);
  if (filtered.length === current.length) return false;
  persistSmarthomeScenes(filtered);
  return true;
}

export function getSmarthomeStatus() {
  return {
    homeAssistant: apConnectorUniversal.getConnectorView("home_assistant"),
    mqttWebhook: apConnectorUniversal.getConnectorView("mqtt_webhook"),
    allowedDomains: Array.from(ALLOWED_HA_DOMAINS),
    scenes: listSmarthomeScenes(),
  };
}

export async function fetchHomeAssistantEntities(domainFilter?: string) {
  const gate = apConnectorUniversal.assertCallable("home_assistant");
  if (!gate.ok) throw new Error(gate.error);

  const base = assertSafeServerConfiguredUrl(process.env.HOME_ASSISTANT_URL!.trim(), true)
    .toString()
    .replace(/\/+$/, "");

  const resp = await safeConnectorFetch(`${base}/api/states`, {
    headers: {
      Authorization: `Bearer ${process.env.HOME_ASSISTANT_TOKEN!.trim()}`,
      Accept: "application/json",
    },
  });
  if (!resp.ok) throw new Error(`Home Assistant /api/states HTTP ${resp.status}.`);

  const raw = (await resp.json()) as Array<{
    entity_id: string;
    state: string;
    attributes?: { friendly_name?: string; unit_of_measurement?: string };
    last_changed?: string;
  }>;

  const cleanDomain = (domainFilter || "").trim().toLowerCase();
  const filtered = raw
    .filter((e) => {
      const dom = e.entity_id.split(".")[0] || "";
      if (cleanDomain && cleanDomain !== "all") return dom === cleanDomain;
      return ALLOWED_HA_DOMAINS.has(dom) || dom === "sensor" || dom === "binary_sensor";
    })
    .slice(0, 40)
    .map((e) => ({
      entityId: e.entity_id,
      domain: e.entity_id.split(".")[0] || "",
      name: e.attributes?.friendly_name || e.entity_id,
      state: e.state,
      unit: e.attributes?.unit_of_measurement || "",
      lastChanged: e.last_changed || "",
    }));

  return { count: filtered.length, entities: filtered };
}

export async function callHomeAssistantService(input: {
  domain: string;
  service: string;
  entityId?: string;
  data?: Record<string, unknown>;
}) {
  const gate = apConnectorUniversal.assertCallable("home_assistant");
  if (!gate.ok) throw new Error(gate.error);

  const domain = String(input.domain || "").trim().toLowerCase();
  const service = String(input.service || "").trim().toLowerCase();
  if (!ALLOWED_HA_DOMAINS.has(domain)) {
    throw new Error(`Domeniul „${domain}” nu este în lista permisă de control sigur (${Array.from(ALLOWED_HA_DOMAINS).join(", ")}).`);
  }
  if (!/^[a-z0-9_]{2,40}$/.test(service)) {
    throw new Error("Numele serviciului Home Assistant este invalid.");
  }
  if (input.entityId && !/^[a-z0-9_]+\.[a-z0-9_]+$/i.test(input.entityId.trim())) {
    throw new Error("Format entity_id invalid (ex: light.birou).");
  }

  const base = assertSafeServerConfiguredUrl(process.env.HOME_ASSISTANT_URL!.trim(), true)
    .toString()
    .replace(/\/+$/, "");

  const body: Record<string, unknown> = { ...(input.data || {}) };
  if (input.entityId?.trim()) body.entity_id = input.entityId.trim();

  const resp = await safeConnectorFetch(`${base}/api/services/${domain}/${service}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.HOME_ASSISTANT_TOKEN!.trim()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!resp.ok) throw new Error(`Home Assistant service ${domain}.${service} a răspuns cu HTTP ${resp.status}.`);
  return { ok: true, domain, service, entityId: input.entityId || null };
}

export async function dispatchMqttWebhook(input: { topic: string; message: string; extra?: Record<string, unknown> }) {
  const gate = apConnectorUniversal.assertCallable("mqtt_webhook");
  if (!gate.ok) throw new Error(gate.error);

  const parsed = assertSafeServerConfiguredUrl(process.env.MQTT_WEBHOOK_URL!.trim(), true);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.MQTT_WEBHOOK_TOKEN?.trim()) {
    headers.Authorization = `Bearer ${process.env.MQTT_WEBHOOK_TOKEN.trim()}`;
  }

  const resp = await safeConnectorFetch(parsed.toString(), {
    method: "POST",
    headers,
    body: JSON.stringify({
      source: "AURA-Smarthome-Bridge",
      topic: String(input.topic || "aura/iot/command").slice(0, 120),
      message: String(input.message || "").slice(0, 1000),
      extra: input.extra || {},
      timestamp: new Date().toISOString(),
    }),
  });
  if (!resp.ok) throw new Error(`MQTT Webhook a răspuns cu HTTP ${resp.status}.`);
  return { ok: true, status: resp.status, host: parsed.hostname };
}
