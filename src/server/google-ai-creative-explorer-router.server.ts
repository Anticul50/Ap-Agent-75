import { Router } from "express";
import { MagentaCreativeEngine, ModelExplorerEngine, TensorFlowJsEngine } from "./google-ai-creative-explorer.server";

export const creativeExplorerRouter = Router();

creativeExplorerRouter.get("/status", (_req, res) => {
  return res.json({
    ok: true,
    creativeExplorer: {
      magenta: { name: MagentaCreativeEngine.name, status: MagentaCreativeEngine.status, capabilities: MagentaCreativeEngine.capabilities },
      tfjs: TensorFlowJsEngine,
      modelExplorer: { name: ModelExplorerEngine.name, status: ModelExplorerEngine.status },
    },
  });
});

creativeExplorerRouter.post("/magenta/generate", async (req, res) => {
  try {
    const prompt = String(req.body?.prompt || "").trim();
    if (!prompt) return res.status(400).json({ error: "Specificați tema muzicală." });
    const composition = await MagentaCreativeEngine.composePlayableMelody(prompt);
    return res.json({ ok: true, composition });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la compoziția Magenta." });
  }
});

creativeExplorerRouter.post("/model-explorer/inspect", async (_req, res) => {
  try {
    const inspection = await ModelExplorerEngine.inspectWorkspaceArchitecture();
    return res.json({ ok: true, inspection });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la inspectarea arhitecturii." });
  }
});
