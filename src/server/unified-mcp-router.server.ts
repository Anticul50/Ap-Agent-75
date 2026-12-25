/**
 * Server MCP unificat (Streamable HTTP JSON-RPC 2.0) pentru conectarea
 * Claude Desktop / claude.ai Custom Connectors direct la uneltele din AP Agent.
 *
 * Securitate:
 * - Fail-closed: /api/mcp refuză orice cerere externă dacă nu este setat
 *   AP_MCP_TOKEN (preferat) sau AP_ACCESS_KEY în variabilele de mediu server-side.
 * - Verificare token în timp constant (SHA-256 + crypto.timingSafeEqual) din
 *   Authorization: Bearer <token> sau x-ap-key: <token>.
 * - Limitare de rată per IP pentru token-uri greșite distincte.
 * - Agregează exclusiv lista fixă de module interne AP Agent (fără URL-uri externe
 *   furnizate de utilizator și fără dublarea codului uneltelor).
 */
import crypto from "node:crypto";
import { Router, type NextFunction, type Request, type Response } from "express";

export interface McpModuleDef {
  id: string;
  label: string;
  description: string;
  internalPath: string;
}

export interface AggregatedMcpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  moduleId?: string;
  moduleLabel?: string;
}

export interface McpModuleStatus {
  id: string;
  label: string;
  description: string;
  ok: boolean;
  toolCount: number;
  latencyMs: number;
  error?: string;
}

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

const ALLOWED_MCP_ORIGINS = new Set([
  "https://claude.ai",
  "https://api.anthropic.com",
]);

const INTERNAL_MCP_MODULES: readonly McpModuleDef[] = [
  {
    id: "open-ecosystem",
    label: "Open Ecosystem",
    description: "EUR-Lex, TED, data.gov.ro, audit WCAG 2.2, calendar .ics, LLM independent, smarthome",
    internalPath: "/api/integrations/open-ecosystem/mcp",
  },
  {
    id: "efactura",
    label: "e-Factura & VIES",
    description: "Facturi RO_CIUS UBL 2.1, verificare TVA VIES UE și conversie BNR",
    internalPath: "/api/integrations/efactura/mcp",
  },
  {
    id: "knowledge-workspace",
    label: "Knowledge Workspace",
    description: "Notițe, sarcini, comenzi vocale și căutare semantică locală",
    internalPath: "/api/integrations/knowledge-workspace/mcp",
  },
  {
    id: "automation-flows",
    label: "Automation Flows",
    description: "Listare și rulare fluxuri automatizate și declanșatoare vocale",
    internalPath: "/api/integrations/automation-flows/mcp",
  },
  {
    id: "google-expansion",
    label: "Cercetare & Web Vitals",
    description: "Cercetare web cu surse, analiză URL/YouTube, carduri WCAG și PageSpeed Insights",
    internalPath: "/api/integrations/google-expansion/mcp",
  },
  {
    id: "nango",
    label: "Nango OAuth MCP",
    description: "Bridge OAuth & Webhook HMAC securizat către servicii externe",
    internalPath: "/api/integrations/nango/mcp",
  },
];

const SUPPORTED_PROTOCOL_VERSIONS = new Set(["2025-03-26", "2024-11-05"]);
const DEFAULT_PROTOCOL_VERSION = "2024-11-05";
const INTERNAL_TIMEOUT_MS = 8_000;
const TOOL_CALL_TIMEOUT_MS = 45_000;
const CACHE_TTL_MS = 30_000;
const MAX_WRONG_TOKENS = 10;
const WRONG_PAUSE_MS = 5 * 60_000;

const wrongAttempts = new Map<string, { hashes: Set<string>; until: number }>();

let toolCache: {
  expiresAt: number;
  tools: AggregatedMcpTool[];
  modules: McpModuleStatus[];
  ownerMap: Map<string, McpModuleDef>;
} | null = null;

function getMcpSecretInfo(): { secret: string; source: "AP_MCP_TOKEN" | "AP_ACCESS_KEY" | "none" } {
  const dedicated = (process.env.AP_MCP_TOKEN || "").trim();
  if (dedicated) return { secret: dedicated, source: "AP_MCP_TOKEN" };
  const fallback = (process.env.AP_ACCESS_KEY || "").trim();
  if (fallback) return { secret: fallback, source: "AP_ACCESS_KEY" };
  return { secret: "", source: "none" };
}

function constantTimeTokenMatch(given: string, expected: string): boolean {
  if (!given || !expected) return false;
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function extractPresentedToken(req: Request): string {
  const auth = req.get("authorization") || "";
  if (/^bearer\s+/i.test(auth)) {
    return auth.replace(/^bearer\s+/i, "").trim();
  }
  const xKey = req.get("x-ap-key") || "";
  if (xKey) return xKey.trim();
  return "";
}

function verifyMcpAuth(req: Request, res: Response, next: NextFunction) {
  const { secret } = getMcpSecretInfo();
  if (!secret) {
    return res.status(503).json({
      jsonrpc: "2.0",
      id: null,
      error: {
        code: -32001,
        message: "Serverul MCP nu este activat: setează AP_MCP_TOKEN (sau AP_ACCESS_KEY) în Settings -> Secrets.",
      },
    });
  }

  const ip =
    String(req.headers["x-forwarded-for"] || "")
      .split(",")
      .pop()!
      .trim() ||
    req.socket.remoteAddress ||
    "?";

  let entry = wrongAttempts.get(ip);
  if (entry && entry.until < Date.now()) {
    wrongAttempts.delete(ip);
    entry = undefined;
  }
  if (entry && entry.hashes.size >= MAX_WRONG_TOKENS) {
    return res.status(429).json({
      jsonrpc: "2.0",
      id: null,
      error: {
        code: -32002,
        message: "Prea multe încercări eșuate. Așteaptă 5 minute și încearcă din nou.",
      },
    });
  }

  const presented = extractPresentedToken(req);
  if (constantTimeTokenMatch(presented, secret)) {
    return next();
  }

  if (presented) {
    if (!entry) {
      if (wrongAttempts.size >= 5000) wrongAttempts.clear();
      entry = { hashes: new Set(), until: 0 };
      wrongAttempts.set(ip, entry);
    }
    entry.hashes.add(crypto.createHash("sha256").update(presented).digest("base64"));
    entry.until = Date.now() + WRONG_PAUSE_MS;
  }

  res.setHeader("WWW-Authenticate", 'Bearer realm="AP Agent MCP"');
  return res.status(401).json({
    jsonrpc: "2.0",
    id: null,
    error: {
      code: -32001,
      message: "Token MCP lipsă sau invalid. Trimite Authorization: Bearer <AP_MCP_TOKEN>.",
    },
  });
}

function getLocalBaseUrl(): string {
  const port = Number(process.env.PORT) || 3000;
  return `http://127.0.0.1:${port}`;
}

async function postInternalMcp(
  mod: McpModuleDef,
  payload: Record<string, unknown>,
  timeoutMs: number
): Promise<any> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json",
  };
  const accessKey = (process.env.AP_ACCESS_KEY || "").trim();
  if (accessKey) headers["x-ap-key"] = accessKey;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(`${getLocalBaseUrl()}${mod.internalPath}`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const text = await resp.text();
    let parsed: any = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      throw new Error(`Răspuns non-JSON (HTTP ${resp.status})`);
    }
    if (!resp.ok && !parsed?.error) {
      throw new Error(`HTTP ${resp.status}`);
    }
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

async function collectTools(forceRefresh = false): Promise<{
  tools: AggregatedMcpTool[];
  modules: McpModuleStatus[];
  ownerMap: Map<string, McpModuleDef>;
}> {
  if (!forceRefresh && toolCache && toolCache.expiresAt > Date.now()) {
    return toolCache;
  }

  const tools: AggregatedMcpTool[] = [];
  const ownerMap = new Map<string, McpModuleDef>();

  const moduleResults = await Promise.all(
    INTERNAL_MCP_MODULES.map(async (mod): Promise<McpModuleStatus> => {
      const started = Date.now();
      try {
        const reply = await postInternalMcp(
          mod,
          { jsonrpc: "2.0", id: `list-${mod.id}`, method: "tools/list", params: {} },
          INTERNAL_TIMEOUT_MS
        );
        const rawTools = Array.isArray(reply?.result?.tools) ? reply.result.tools : [];
        let added = 0;
        for (const t of rawTools) {
          const name = typeof t?.name === "string" ? t.name.trim() : "";
          if (!name || ownerMap.has(name)) continue;
          ownerMap.set(name, mod);
          const desc = typeof t.description === "string" ? t.description : "";
          tools.push({
            name,
            description: desc ? `[${mod.label}] ${desc}` : `[${mod.label}]`,
            inputSchema:
              t.inputSchema && typeof t.inputSchema === "object"
                ? t.inputSchema
                : { type: "object", properties: {} },
            moduleId: mod.id,
            moduleLabel: mod.label,
          });
          added += 1;
        }
        return {
          id: mod.id,
          label: mod.label,
          description: mod.description,
          ok: true,
          toolCount: added,
          latencyMs: Date.now() - started,
        };
      } catch (err: any) {
        return {
          id: mod.id,
          label: mod.label,
          description: mod.description,
          ok: false,
          toolCount: 0,
          latencyMs: Date.now() - started,
          error: err?.name === "AbortError" ? "Timeout" : String(err?.message || "Indisponibil"),
        };
      }
    })
  );

  const snapshot = {
    expiresAt: Date.now() + CACHE_TTL_MS,
    tools,
    modules: moduleResults,
    ownerMap,
  };
  toolCache = snapshot;
  return snapshot;
}

async function handleSingleRpc(msg: JsonRpcRequest): Promise<{ status: number; body: Record<string, unknown> | null }> {
  const id = msg?.id ?? null;
  const method = typeof msg?.method === "string" ? msg.method : "";
  const params = msg?.params && typeof msg.params === "object" ? msg.params : {};

  if (!method) {
    return {
      status: 400,
      body: { jsonrpc: "2.0", id, error: { code: -32600, message: "Cerere JSON-RPC invalidă (lipsește method)." } },
    };
  }

  // Notificările MCP nu au id și primesc răspuns gol 202.
  if (method.startsWith("notifications/")) {
    return { status: 202, body: null };
  }

  if (method === "ping") {
    return { status: 200, body: { jsonrpc: "2.0", id, result: {} } };
  }

  if (method === "initialize") {
    const requestedVersion = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
    const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.has(requestedVersion)
      ? requestedVersion
      : DEFAULT_PROTOCOL_VERSION;
    return {
      status: 200,
      body: {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: "ap-agent-unified-mcp",
            version: "1.0.0",
          },
          instructions:
            "Acest server MCP expune uneltele interne din AP Agent (e-Factura/VIES, licitații TED/data.gov.ro, audit WCAG, Knowledge Workspace, automatizări, PageSpeed și cercetare web).",
        },
      },
    };
  }

  if (method === "tools/list") {
    const { tools } = await collectTools(false);
    return {
      status: 200,
      body: {
        jsonrpc: "2.0",
        id,
        result: {
          tools: tools.map(({ name, description, inputSchema }) => ({
            name,
            description,
            inputSchema,
          })),
        },
      },
    };
  }

  if (method === "tools/call") {
    const toolName = typeof params.name === "string" ? params.name.trim() : "";
    if (!toolName) {
      return {
        status: 400,
        body: { jsonrpc: "2.0", id, error: { code: -32602, message: "Lipsește params.name." } },
      };
    }

    let snapshot = await collectTools(false);
    let owner = snapshot.ownerMap.get(toolName);
    if (!owner) {
      snapshot = await collectTools(true);
      owner = snapshot.ownerMap.get(toolName);
    }
    if (!owner) {
      return {
        status: 404,
        body: { jsonrpc: "2.0", id, error: { code: -32601, message: `Unealtă MCP necunoscută: ${toolName}` } },
      };
    }

    try {
      const reply = await postInternalMcp(
        owner,
        {
          jsonrpc: "2.0",
          id,
          method: "tools/call",
          params: {
            name: toolName,
            arguments: params.arguments && typeof params.arguments === "object" ? params.arguments : {},
          },
        },
        TOOL_CALL_TIMEOUT_MS
      );
      if (reply && typeof reply === "object") {
        return { status: reply.error ? 400 : 200, body: { ...reply, jsonrpc: "2.0", id } };
      }
      return {
        status: 500,
        body: { jsonrpc: "2.0", id, error: { code: -32603, message: "Răspuns invalid de la modulul MCP." } },
      };
    } catch (err: any) {
      return {
        status: 502,
        body: {
          jsonrpc: "2.0",
          id,
          error: {
            code: -32603,
            message: err?.name === "AbortError" ? "Timeout la execuția uneltei MCP." : String(err?.message || "Eroare MCP."),
          },
        },
      };
    }
  }

  return {
    status: 404,
    body: { jsonrpc: "2.0", id, error: { code: -32601, message: `Metodă MCP nesuportată: ${method}` } },
  };
}

// ============================================================================
// 1. ENDPOINT EXTERN MCP (/api/mcp) — folosit de Claude Desktop / claude.ai
// ============================================================================

export const unifiedMcpRouter = Router();

unifiedMcpRouter.use((req, res, next) => {
  const origin = req.headers.origin;
  if (typeof origin === "string" && ALLOWED_MCP_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Headers", "authorization, content-type, accept, mcp-session-id, x-ap-key");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Max-Age", "600");
    if (req.method === "OPTIONS") return res.sendStatus(204);
  }
  next();
});

unifiedMcpRouter.get("/", verifyMcpAuth, (_req, res) => {
  res.setHeader("Allow", "POST, DELETE, OPTIONS");
  return res.status(405).json({
    jsonrpc: "2.0",
    id: null,
    error: { code: -32000, message: "Folosește HTTP POST JSON-RPC 2.0 pe /api/mcp (mod stateless Streamable HTTP)." },
  });
});

unifiedMcpRouter.delete("/", verifyMcpAuth, (_req, res) => {
  return res.sendStatus(204);
});

unifiedMcpRouter.post("/", verifyMcpAuth, async (req, res) => {
  const payload = req.body;
  if (Array.isArray(payload)) {
    if (payload.length === 0) {
      return res.status(400).json({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32600, message: "Batch JSON-RPC gol." },
      });
    }
    const results = await Promise.all(payload.slice(0, 20).map((item) => handleSingleRpc(item || {})));
    const bodies = results.map((r) => r.body).filter((b): b is Record<string, unknown> => b !== null);
    if (bodies.length === 0) return res.sendStatus(202);
    return res.status(200).json(bodies);
  }

  const outcome = await handleSingleRpc(payload && typeof payload === "object" ? payload : {});
  if (outcome.body === null) return res.sendStatus(outcome.status);
  return res.status(outcome.status).json(outcome.body);
});

// ============================================================================
// 2. RUTE INTERNE STATUS & DIAGNOSTIC (/api/integrations/claude-mcp/*)
//    Protejate de accessGuard; NU expun niciodată valoarea token-ului.
// ============================================================================

export const claudeMcpStatusRouter = Router();

claudeMcpStatusRouter.get("/status", async (_req, res) => {
  const { source } = getMcpSecretInfo();
  const snapshot = await collectTools(false);
  const appUrl = (process.env.APP_URL || "").trim().replace(/\/+$/, "");

  return res.json({
    ok: true,
    configured: source !== "none",
    tokenSource: source,
    mcpPath: "/api/mcp",
    suggestedUrl: appUrl ? `${appUrl}/api/mcp` : "",
    protocolVersion: DEFAULT_PROTOCOL_VERSION,
    totalTools: snapshot.tools.length,
    modules: snapshot.modules,
    tools: snapshot.tools,
  });
});

claudeMcpStatusRouter.post("/refresh", async (_req, res) => {
  const { source } = getMcpSecretInfo();
  const snapshot = await collectTools(true);
  const appUrl = (process.env.APP_URL || "").trim().replace(/\/+$/, "");

  return res.json({
    ok: true,
    configured: source !== "none",
    tokenSource: source,
    mcpPath: "/api/mcp",
    suggestedUrl: appUrl ? `${appUrl}/api/mcp` : "",
    protocolVersion: DEFAULT_PROTOCOL_VERSION,
    totalTools: snapshot.tools.length,
    modules: snapshot.modules,
    tools: snapshot.tools,
  });
});
