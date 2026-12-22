/**
 * AP AUTOMATION FLOWS — Express Backend Router
 *
 * Mounted at `/api/integrations/automation-flows` (non-invasive to P0 server.ts).
 */

import crypto from "node:crypto";
import { Router } from "express";
import { AP_AUTOMATION_LICENSE_AUDIT, FLOW_ACTION_CATALOG } from "./contracts";
import { apAutomationFlowsEngine } from "./ap-automation-engine.server";

export const apAutomationFlowsRouter = Router();

apAutomationFlowsRouter.get("/status", (_req, res) => {
  return res.json({
    ok: true,
    licenseAudit: AP_AUTOMATION_LICENSE_AUDIT,
    costGuard: apAutomationFlowsEngine.getCostGuardSummary(),
    actionCatalog: FLOW_ACTION_CATALOG,
    flows: apAutomationFlowsEngine.listFlows(),
    runs: apAutomationFlowsEngine.listRuns(20),
  });
});

apAutomationFlowsRouter.post("/flows", (req, res) => {
  const { name, description, enabled, trigger, steps } = req.body || {};
  if (typeof name !== "string" || !name.trim()) {
    return res.status(400).json({ error: "Numele fluxului este obligatoriu." });
  }
  if (!Array.isArray(steps) || steps.length === 0) {
    return res.status(400).json({ error: "Fluxul trebuie să conțină cel puțin un pas de acțiune." });
  }
  const created = apAutomationFlowsEngine.createFlow({
    name,
    description,
    enabled,
    trigger,
    steps,
  });
  return res.status(201).json({ ok: true, flow: created });
});

apAutomationFlowsRouter.patch("/flows/:id", (req, res) => {
  const updated = apAutomationFlowsEngine.updateFlow(String(req.params.id || ""), req.body || {});
  if (!updated) {
    return res.status(404).json({ error: "Fluxul nu a fost găsit." });
  }
  return res.json({ ok: true, flow: updated });
});

apAutomationFlowsRouter.delete("/flows/:id", (req, res) => {
  const deleted = apAutomationFlowsEngine.deleteFlow(String(req.params.id || ""));
  if (!deleted) {
    return res.status(404).json({ error: "Fluxul nu a fost găsit." });
  }
  return res.json({ ok: true });
});

apAutomationFlowsRouter.post("/flows/:id/run", async (req, res) => {
  const id = String(req.params.id || "");
  const triggerText = typeof req.body?.triggerText === "string" ? req.body.triggerText : "";
  const run = await apAutomationFlowsEngine.runFlow(id, {
    triggerSource: "manual",
    triggerText,
  });
  if (!run) {
    return res.status(404).json({ error: "Fluxul nu a fost găsit." });
  }
  return res.json({
    ok: true,
    run,
    costGuard: apAutomationFlowsEngine.getCostGuardSummary(),
  });
});

apAutomationFlowsRouter.post("/voice-trigger", async (req, res) => {
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!text) {
    return res.status(400).json({ error: "Textul comenzii vocale este obligatoriu." });
  }
  const runs = await apAutomationFlowsEngine.runVoiceTrigger(text);
  return res.json({
    ok: true,
    matchedCount: runs.length,
    runs,
  });
});

apAutomationFlowsRouter.post("/webhook/:id", async (req, res) => {
  const id = String(req.params.id || "");
  const flow = apAutomationFlowsEngine.getFlow(id);
  if (!flow) {
    return res.status(404).json({ error: "Flux webhook inexistent." });
  }
  if (!flow.enabled) {
    return res.status(409).json({ error: "Fluxul este dezactivat." });
  }

  // Optional webhook secret check if configured in server environment
  const secret = process.env.AP_AUTOMATION_WEBHOOK_SECRET?.trim();
  if (secret) {
    const providedSig = String(req.header("x-ap-webhook-signature") || "").trim();
    const expectedSig = crypto
      .createHmac("sha256", secret)
      .update(JSON.stringify(req.body || {}))
      .digest("hex");
    const valid =
      providedSig.length === expectedSig.length &&
      crypto.timingSafeEqual(Buffer.from(providedSig), Buffer.from(expectedSig));
    if (!valid) {
      return res.status(401).json({ error: "Semnătură HMAC webhook invalidă." });
    }
  }

  const triggerText =
    typeof req.body?.text === "string"
      ? req.body.text
      : typeof req.body?.message === "string"
      ? req.body.message
      : JSON.stringify(req.body || {}).slice(0, 600);

  const run = await apAutomationFlowsEngine.runFlow(id, {
    triggerSource: "webhook_in",
    triggerText,
  });
  return res.json({ ok: true, run });
});

// ───────────────────────── MCP JSON-RPC 2.0 Bridge ─────────────────────────

const MCP_TOOLS = [
  {
    name: "ap_flows_list",
    description: "Listează toate fluxurile AP Automation Flows, starea lor și ultimele execuții.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "ap_flows_run",
    description: "Rulează live un flux AP Automation Flows după ID și opțional un text trigger.",
    inputSchema: {
      type: "object",
      properties: {
        flowId: { type: "string" },
        triggerText: { type: "string" },
      },
      required: ["flowId"],
    },
  },
  {
    name: "ap_flows_voice_trigger",
    description: "Declanșează fluxurile active configurate pe cuvinte-cheie vocale pentru o frază dictată.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string" } },
      required: ["text"],
    },
  },
];

apAutomationFlowsRouter.post("/mcp", async (req, res) => {
  const { id = null, method, params } = req.body || {};

  if (method === "initialize") {
    return res.json({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        serverInfo: { name: "ap-automation-flows", version: "1.0.0" },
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

    if (toolName === "ap_flows_list") {
      return res.json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                flows: apAutomationFlowsEngine.listFlows(),
                costGuard: apAutomationFlowsEngine.getCostGuardSummary(),
              }),
            },
          ],
        },
      });
    }

    if (toolName === "ap_flows_run") {
      const run = await apAutomationFlowsEngine.runFlow(String(args.flowId || ""), {
        triggerSource: "manual",
        triggerText: String(args.triggerText || ""),
      });
      if (!run) {
        return res.status(404).json({
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: "Fluxul nu a fost găsit." },
        });
      }
      return res.json({
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: JSON.stringify(run) }] },
      });
    }

    if (toolName === "ap_flows_voice_trigger") {
      const runs = await apAutomationFlowsEngine.runVoiceTrigger(String(args.text || ""));
      return res.json({
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: JSON.stringify({ matchedCount: runs.length, runs }) }] },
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
