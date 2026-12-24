import { Router } from "express";
import { JAXEngine, KerasEngine, LiteRTLMEngine, ScaNNIndex } from "./google-ai-stack.server";

export const googleAiStackRouter = Router();
export const globalScaNN = new ScaNNIndex();

googleAiStackRouter.get("/status", (_req, res) => {
  return res.json({
    ok: true,
    googleAiStack: {
      litert: { runtime: LiteRTLMEngine.runtime, status: LiteRTLMEngine.status, models: LiteRTLMEngine.supportedModels },
      jax: { framework: JAXEngine.framework, status: JAXEngine.status },
      keras: { framework: KerasEngine.framework, status: KerasEngine.status, layers: KerasEngine.layers },
      scannIndexSize: globalScaNN.size(),
      scannDocuments: globalScaNN.listMetadata().slice(0, 20),
    },
  });
});

googleAiStackRouter.post("/litert/infer", async (req, res) => {
  try {
    const prompt = String(req.body?.prompt || "").trim();
    if (!prompt) return res.status(400).json({ error: "Introduceți promptul pentru inferență." });
    const result = await LiteRTLMEngine.executeInference(prompt);
    return res.json({ ok: true, result });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la execuția LiteRT fallback." });
  }
});

googleAiStackRouter.post("/scann/index", async (req, res) => {
  try {
    const title = String(req.body?.title || "").trim();
    const category = String(req.body?.category || "general").trim();
    const content = String(req.body?.content || "").trim();
    if (!title || !content) {
      return res.status(400).json({ error: "Titlul și conținutul sunt obligatorii pentru indexare." });
    }
    const id = `doc-${Date.now()}`;
    const entry = await globalScaNN.indexText(id, title, category, content);
    return res.json({ ok: true, id: entry.id, dims: entry.vector.length, totalIndexed: globalScaNN.size() });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la indexarea semantică ScaNN." });
  }
});

googleAiStackRouter.post("/scann/search", async (req, res) => {
  try {
    const { query, vector, topK = 5 } = req.body || {};
    if (typeof query === "string" && query.trim()) {
      const results = await globalScaNN.searchByText(query.trim(), Math.min(20, Number(topK) || 5));
      return res.json({ ok: true, mode: "semantic_text", results });
    }
    if (Array.isArray(vector) && vector.length > 0) {
      const results = globalScaNN.searchByVector(vector.map(Number), Math.min(20, Number(topK) || 5));
      return res.json({ ok: true, mode: "raw_vector", results });
    }
    return res.status(400).json({ error: "Specificați `query` text sau `vector` numeric." });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la căutarea ScaNN." });
  }
});

googleAiStackRouter.post("/jax/optimize", (req, res) => {
  const a = Number(req.body?.a ?? 1);
  const b = Number(req.body?.b ?? -4);
  const c = Number(req.body?.c ?? 7);
  const initialX = Number(req.body?.initialX ?? 10);
  const lr = Number(req.body?.lr ?? 0.05);
  const steps = Number(req.body?.steps ?? 60);
  if (![a, b, c, initialX, lr, steps].every(Number.isFinite) || a <= 0) {
    return res.status(400).json({ error: "Parametri numerici invalizi (a trebuie să fie > 0)." });
  }
  const result = JAXEngine.optimizeQuadratic(a, b, c, initialX, lr, steps);
  return res.json({ ok: true, result });
});

googleAiStackRouter.post("/keras/analyze", (req, res) => {
  const modelName = String(req.body?.modelName || "AP-Custom-Net").trim();
  const inputDim = Number(req.body?.inputDim ?? 128);
  const layers = Array.isArray(req.body?.layers)
    ? req.body.layers
    : [{ type: "Dense", units: 64 }, { type: "Attention" }, { type: "Dense", units: 10 }];
  const analysis = KerasEngine.analyzeModel(modelName, inputDim, layers);
  return res.json({ ok: true, analysis });
});
