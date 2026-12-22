import { Router } from "express";
import { apNangoAdapter } from "./ap-nango-adapter.server";

export const apNangoRouter = Router();

apNangoRouter.get("/status", (_req, res) => {
  return res.json(apNangoAdapter.getStatusSummary());
});

apNangoRouter.post("/health", async (_req, res) => {
  const result = await apNangoAdapter.checkHealth();
  return res.json({
    ...result,
    summary: apNangoAdapter.getStatusSummary(),
  });
});

apNangoRouter.post("/connect-session", async (req, res) => {
  try {
    const endUserId = typeof req.body?.endUserId === "string" ? req.body.endUserId : "aura-primary-user";
    const endUserEmail = typeof req.body?.endUserEmail === "string" ? req.body.endUserEmail : undefined;
    const displayName = typeof req.body?.displayName === "string" ? req.body.displayName : "AURA User";
    const allowedIntegrations = Array.isArray(req.body?.allowedIntegrations)
      ? req.body.allowedIntegrations.map((x: unknown) => String(x))
      : undefined;

    const session = await apNangoAdapter.createConnectSession({
      endUserId,
      endUserEmail,
      displayName,
      allowedIntegrations,
    });
    return res.json(session);
  } catch (err: any) {
    return res.status(400).json({ error: err instanceof Error ? err.message : "Eroare la crearea sesiunii OAuth." });
  }
});

apNangoRouter.post("/connections/test", async (req, res) => {
  try {
    const result = await apNangoAdapter.testIndividualConnection(
      String(req.body?.providerConfigKey || ""),
      String(req.body?.connectionId || "")
    );
    return res.json(result);
  } catch (err: any) {
    return res.status(400).json({ error: err instanceof Error ? err.message : "Test conexiune eșuat." });
  }
});

apNangoRouter.post("/connections/refresh", async (req, res) => {
  try {
    const result = await apNangoAdapter.refreshConnectionToken(
      String(req.body?.providerConfigKey || ""),
      String(req.body?.connectionId || "")
    );
    return res.json(result);
  } catch (err: any) {
    return res.status(400).json({ error: err instanceof Error ? err.message : "Reînnoire token eșuată." });
  }
});

apNangoRouter.post("/proxy", async (req, res) => {
  try {
    const methodRaw = String(req.body?.method || "GET").toUpperCase();
    const method = (["GET", "POST", "PUT", "PATCH", "DELETE"].includes(methodRaw) ? methodRaw : "GET") as
      | "GET"
      | "POST"
      | "PUT"
      | "PATCH"
      | "DELETE";
    const result = await apNangoAdapter.executeProxyRequest({
      providerConfigKey: String(req.body?.providerConfigKey || ""),
      connectionId: String(req.body?.connectionId || ""),
      method,
      endpoint: String(req.body?.endpoint || ""),
      queryParams:
        req.body?.queryParams && typeof req.body.queryParams === "object" ? req.body.queryParams : undefined,
      body: req.body?.body,
    });
    return res.json(result);
  } catch (err: any) {
    return res.status(400).json({ error: err instanceof Error ? err.message : "Apel proxy eșuat." });
  }
});

apNangoRouter.post("/sync/trigger", async (req, res) => {
  try {
    await apNangoAdapter.triggerSync(
      String(req.body?.providerConfigKey || ""),
      String(req.body?.syncName || ""),
      typeof req.body?.connectionId === "string" ? req.body.connectionId : undefined
    );
    return res.json({ ok: true });
  } catch (err: any) {
    return res.status(400).json({ error: err instanceof Error ? err.message : "Declanșarea sincronizării a eșuat." });
  }
});

apNangoRouter.post("/sync/records", async (req, res) => {
  try {
    const result = await apNangoAdapter.listSyncedRecords({
      providerConfigKey: String(req.body?.providerConfigKey || ""),
      connectionId: String(req.body?.connectionId || ""),
      model: String(req.body?.model || ""),
      limit: Number(req.body?.limit || 20),
    });
    return res.json(result);
  } catch (err: any) {
    return res.status(400).json({ error: err instanceof Error ? err.message : "Citirea înregistrărilor a eșuat." });
  }
});

apNangoRouter.post("/permissions/:integrationId", (req, res) => {
  try {
    const updated = apNangoAdapter.updatePermission(String(req.params.integrationId || ""), {
      enabled: typeof req.body?.enabled === "boolean" ? req.body.enabled : undefined,
      allowRead: typeof req.body?.allowRead === "boolean" ? req.body.allowRead : undefined,
      allowWrite: typeof req.body?.allowWrite === "boolean" ? req.body.allowWrite : undefined,
      allowSync: typeof req.body?.allowSync === "boolean" ? req.body.allowSync : undefined,
      allowWebhooks: typeof req.body?.allowWebhooks === "boolean" ? req.body.allowWebhooks : undefined,
      allowTokenRefresh:
        typeof req.body?.allowTokenRefresh === "boolean" ? req.body.allowTokenRefresh : undefined,
    });
    return res.json({ permission: updated });
  } catch (err: any) {
    return res.status(400).json({ error: err instanceof Error ? err.message : "Actualizare permisiuni eșuată." });
  }
});

apNangoRouter.post("/webhook", (req, res) => {
  const sig = req.get("x-nango-hmac-sha256");
  const outcome = apNangoAdapter.verifyAndHandleWebhook(sig, req.body || {});
  return res.status(outcome.status).json(outcome);
});

apNangoRouter.post("/mcp", async (req, res) => {
  const reply = await apNangoAdapter.handleMcpJsonRpc(req.body || {});
  return res.json(reply);
});
