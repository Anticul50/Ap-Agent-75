/**
 * AP PERSONAL KNOWLEDGE WORKSPACE — Express Backend Router
 *
 * Mounted at `/api/integrations/knowledge-workspace` (non-invasive to P0 server.ts).
 * Provides:
 * - GET  /status           (AFFiNE component license audit, AP Cost Guard, optional sync status)
 * - POST /voice-command    (Server-side prompt-injection-screened voice command parsing)
 * - POST /semantic-search  (0-cost LocalVectorIndex + optional AP Cost Guarded Gemini Embeddings)
 * - GET  /sync/snapshot    (Optional self-hosted Yjs CRDT state snapshot)
 * - POST /sync/merge       (Optional conflict-free Yjs CRDT binary state merge)
 * - POST /mcp              (MCP JSON-RPC 2.0 interoperability bridge)
 */

import { trackAi } from "../../lib/ai.server";
import { embedBge, openRouterKey } from "../../lib/openrouter.server";
import fs from "node:fs";
import { Router } from "express";
import * as Y from "yjs";
import { LocalVectorIndex } from "../../lib/vector-index";
import { sanitizeForAi } from "../../lib/privacy-filter";
import { defaultBudgetGuard, guardUntrustedContent } from "../../sdk/security-cost-guard";
import { AP_AFFINE_COMPONENT_AUDIT } from "./contracts";
import { pkwFile } from "./pkw-file.server";
import { parseWorkspaceVoiceCommand } from "./voice-command-engine";

export const apKnowledgeWorkspaceRouter = Router();

const MAX_SYNC_BASE64_LEN = 2 * 1024 * 1024; // 2 MB defensive cap

interface PersistedCrdtSyncFile {
  schemaVersion: "APS-PKW-YJS-v1";
  updatedAt: string;
  revision: number;
  stateBase64: string;
}

function readPersistedCrdt(): PersistedCrdtSyncFile | null {
  try {
    if (!fs.existsSync(pkwFile.path)) return null;
    const raw = fs.readFileSync(pkwFile.path, "utf-8");
    const parsed = JSON.parse(raw) as PersistedCrdtSyncFile;
    if (typeof parsed?.stateBase64 !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

function writePersistedCrdt(record: PersistedCrdtSyncFile): void {
  pkwFile.write(JSON.stringify(record, null, 2));
}

function getCostGuardSummary() {
  const snap = defaultBudgetGuard.getSnapshot();
  return {
    active: true,
    dailySpentEur: Number(snap.dailySpentEur.toFixed(4)),
    monthlySpentEur: Number(snap.monthlySpentEur.toFixed(4)),
    remainingDailyEur: Number(snap.remainingDailyEur.toFixed(4)),
    remainingMonthlyEur: Number(snap.remainingMonthlyEur.toFixed(4)),
    canUsePaidAi: snap.remainingDailyEur >= 0 && snap.remainingMonthlyEur >= 0,
  };
}

async function embedGemini(texts: string[]): Promise<number[][]> {
  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const response = await ai.models.embedContent({ model: "gemini-embedding-001", contents: texts });
  trackAi("gemini-embedding-001", { tokensIn: Math.ceil(texts.join("").length / 4) }, "workspace-search");
  return (response.embeddings || []).map((e) => e.values || []);
}

function cosineSimNumbers(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i]! * b[i]!;
    magA += a[i]! * a[i]!;
    magB += b[i]! * b[i]!;
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom > 0 ? Math.max(0, Math.min(1, dot / denom)) : 0;
}

interface SearchCandidate {
  id: string;
  kind?: "document" | "task" | "memory";
  title?: string;
  text: string;
  space?: string;
}

async function runWorkspaceSemanticSearch(
  query: string,
  items: SearchCandidate[],
  mode: "local" | "hybrid" = "local",
  topK = 8
) {
  const guardedQuery = guardUntrustedContent(query).safeText.trim();
  const cappedItems = items.slice(0, 80);

  // 1. Always compute 0-cost deterministic LocalVectorIndex baseline
  const localIdx = new LocalVectorIndex<SearchCandidate>(64);
  for (const item of cappedItems) {
    if (!item?.id || typeof item.text !== "string") continue;
    localIdx.add(item.id, `${item.title || ""} ${item.text}`, item);
  }
  const { results: localResults, latencyMs: localLatencyMs } = localIdx.search(
    guardedQuery,
    Math.min(topK, 20),
    0.05
  );

  const costGuard = getCostGuardSummary();
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());

  // 2. Căutarea după sens: BGE-M3 dacă există OPENROUTER_API_KEY, altfel Gemini. Textul trece întâi prin filtrul de confidențialitate.
  if (mode === "hybrid" && (hasGeminiKey || openRouterKey()) && costGuard.canUsePaidAi && cappedItems.length > 0) {
    try {
      const sanitizedQuery = sanitizeForAi(guardedQuery).sanitizedText;
      const batchTexts = [
        sanitizedQuery,
        ...cappedItems
          .slice(0, 25)
          .map((it) => sanitizeForAi(`${it.title || ""} ${it.text}`).sanitizedText.slice(0, 800)),
      ];

      const t0 = performance.now();
      const bge = await embedBge(batchTexts, "workspace-search");
      const embeddings = bge || (hasGeminiKey ? await embedGemini(batchTexts) : []);
      const queryVec = embeddings[0];
      const minScore = bge ? 0.3 : 0.15; // BGE dă scoruri mai mari și textelor fără legătură

      if (Array.isArray(queryVec) && queryVec.length > 0) {
        const localScoreById = new Map(localResults.map((r) => [r.id, r.score]));
        const hybridScored = cappedItems
          .slice(0, 25)
          .map((item, idx) => {
            const vec = embeddings[idx + 1];
            const gemScore = Array.isArray(vec) ? cosineSimNumbers(queryVec, vec) : 0;
            const locScore = localScoreById.get(item.id) ?? 0;
            const combined = Number((0.7 * gemScore + 0.3 * locScore).toFixed(4));
            return {
              id: item.id,
              kind: item.kind || "document",
              title: item.title || item.id,
              snippet: item.text.slice(0, 160),
              space: item.space || "profesional",
              score: combined,
              engine: "hybrid" as const,
            };
          })
          .filter((r) => r.score >= minScore)
          .sort((a, b) => b.score - a.score)
          .slice(0, topK);

        return {
          engine: "hybrid" as const,
          latencyMs: Number((performance.now() - t0).toFixed(2)),
          costGuard,
          matches: hybridScored,
        };
      }
    } catch {
      // Fall back transparently to local-vector without crashing
    }
  }

  return {
    engine: "local-vector" as const,
    latencyMs: localLatencyMs,
    costGuard,
    matches: localResults.map((r) => ({
      id: r.id,
      kind: r.metadata.kind || "document",
      title: r.metadata.title || r.id,
      snippet: r.textSnippet,
      space: r.metadata.space || "profesional",
      score: r.score,
      engine: "local-vector" as const,
    })),
  };
}

// ───────────────────────── Routes ─────────────────────────

apKnowledgeWorkspaceRouter.get("/status", (_req, res) => {
  const persisted = readPersistedCrdt();
  const costGuard = getCostGuardSummary();
  return res.json({
    module: "AP Personal Knowledge Workspace",
    schemaVersion: "APS-PKW-v1",
    localFirst: true,
    auraNonBlocking: true,
    crdtEngine: "yjs@13.6.33 + y-indexeddb@9.0.12 (MIT)",
    optionalServerSync: {
      available: true,
      hasSnapshot: Boolean(persisted),
      revision: persisted?.revision ?? 0,
      updatedAt: persisted?.updatedAt ?? null,
      sizeBytes: persisted ? Buffer.byteLength(persisted.stateBase64, "base64") : 0,
    },
    semanticSearch: {
      localVectorReady: true,
      geminiEmbeddingsAvailable: Boolean(process.env.GEMINI_API_KEY?.trim()) && costGuard.canUsePaidAi,
    },
    costGuard,
    affineComponentAudit: AP_AFFINE_COMPONENT_AUDIT,
  });
});

apKnowledgeWorkspaceRouter.post("/voice-command", (req, res) => {
  const text = typeof req.body?.text === "string" ? req.body.text : "";
  if (!text.trim()) {
    return res.status(400).json({ error: "Textul comenzii vocale este obligatoriu." });
  }
  const parsed = parseWorkspaceVoiceCommand(text);
  return res.json({ ok: true, parsed });
});

apKnowledgeWorkspaceRouter.post("/semantic-search", async (req, res) => {
  const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
  const items = Array.isArray(req.body?.items) ? (req.body.items as SearchCandidate[]) : [];
  const mode = req.body?.mode === "hybrid" ? "hybrid" : "local";
  const topK = Math.max(1, Math.min(20, Number(req.body?.topK) || 8));

  if (!query) {
    return res.status(400).json({ error: "Interogarea de căutare este obligatorie." });
  }

  const result = await runWorkspaceSemanticSearch(query, items, mode, topK);
  return res.json({ ok: true, ...result });
});

apKnowledgeWorkspaceRouter.get("/sync/snapshot", (_req, res) => {
  const persisted = readPersistedCrdt();
  if (!persisted) {
    return res.json({
      ok: true,
      hasSnapshot: false,
      revision: 0,
      updatedAt: null,
      stateBase64: null,
    });
  }
  return res.json({
    ok: true,
    hasSnapshot: true,
    revision: persisted.revision,
    updatedAt: persisted.updatedAt,
    stateBase64: persisted.stateBase64,
  });
});

apKnowledgeWorkspaceRouter.post("/sync/merge", (req, res) => {
  const incomingB64 = typeof req.body?.stateBase64 === "string" ? req.body.stateBase64.trim() : "";
  if (!incomingB64 || incomingB64.length > MAX_SYNC_BASE64_LEN) {
    return res.status(400).json({
      error: "Payload CRDT lipsă sau depășește limita maximă de 2 MB.",
    });
  }

  try {
    const incomingBytes = new Uint8Array(Buffer.from(incomingB64, "base64"));
    const mergedDoc = new Y.Doc();
    const existing = readPersistedCrdt();

    if (existing?.stateBase64) {
      const existingBytes = new Uint8Array(Buffer.from(existing.stateBase64, "base64"));
      if (existingBytes.byteLength > 0) {
        Y.applyUpdate(mergedDoc, existingBytes);
      }
    }

    if (incomingBytes.byteLength > 0) {
      Y.applyUpdate(mergedDoc, incomingBytes);
    }

    const mergedBytes = Y.encodeStateAsUpdate(mergedDoc);
    const mergedBase64 = Buffer.from(mergedBytes).toString("base64");
    mergedDoc.destroy();

    const record: PersistedCrdtSyncFile = {
      schemaVersion: "APS-PKW-YJS-v1",
      updatedAt: new Date().toISOString(),
      revision: (existing?.revision ?? 0) + 1,
      stateBase64: mergedBase64,
    };
    writePersistedCrdt(record);

    return res.json({
      ok: true,
      revision: record.revision,
      updatedAt: record.updatedAt,
      sizeBytes: mergedBytes.byteLength,
      stateBase64: mergedBase64,
    });
  } catch (err: any) {
    return res.status(400).json({
      error: `Fuziunea CRDT Yjs a eșuat: ${err?.message || "format binar invalid"}`,
    });
  }
});

// ───────────────────────── MCP JSON-RPC 2.0 Bridge ─────────────────────────

const MCP_TOOLS = [
  {
    name: "ap_pkw_status",
    description: "Returnează starea modulului AP Personal Knowledge Workspace, auditul licențelor AFFiNE/MIT și AP Cost Guard.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "ap_pkw_parse_voice_command",
    description: "Interpretează o comandă vocală în limba română pentru crearea, consultarea, actualizarea sau conectarea documentelor.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string" } },
      required: ["text"],
    },
  },
  {
    name: "ap_pkw_semantic_search",
    description: "Rulează căutare semantică locală (0 cost) sau hibridă asupra documentelor și sarcinilor transmise.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        items: { type: "array" },
        mode: { type: "string", enum: ["local", "hybrid"] },
      },
      required: ["query", "items"],
    },
  },
];

apKnowledgeWorkspaceRouter.post("/mcp", async (req, res) => {
  const { id = null, method, params } = req.body || {};

  if (method === "initialize") {
    return res.json({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        serverInfo: {
          name: "ap-personal-knowledge-workspace",
          version: "1.0.0",
        },
        capabilities: { tools: {} },
      },
    });
  }

  if (method === "tools/list") {
    return res.json({
      jsonrpc: "2.0",
      id,
      result: { tools: MCP_TOOLS },
    });
  }

  if (method === "tools/call") {
    const toolName = String(params?.name || "");
    const args = (params?.arguments || {}) as Record<string, any>;

    if (toolName === "ap_pkw_status") {
      const persisted = readPersistedCrdt();
      return res.json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                module: "AP Personal Knowledge Workspace",
                localFirst: true,
                crdtEngine: "yjs (MIT) + y-indexeddb (MIT)",
                optionalServerSyncRevision: persisted?.revision ?? 0,
                costGuard: getCostGuardSummary(),
                affineComponentAudit: AP_AFFINE_COMPONENT_AUDIT,
              }),
            },
          ],
        },
      });
    }

    if (toolName === "ap_pkw_parse_voice_command") {
      const parsed = parseWorkspaceVoiceCommand(String(args.text || ""));
      return res.json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(parsed) }],
        },
      });
    }

    if (toolName === "ap_pkw_semantic_search") {
      const result = await runWorkspaceSemanticSearch(
        String(args.query || ""),
        Array.isArray(args.items) ? args.items : [],
        args.mode === "hybrid" ? "hybrid" : "local",
        8
      );
      return res.json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(result) }],
        },
      });
    }

    return res.status(404).json({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Unealtă MCP necunoscută: ${toolName}` },
    });
  }

  return res.status(400).json({
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Metodă MCP nesuportată: ${String(method || "")}` },
  });
});
