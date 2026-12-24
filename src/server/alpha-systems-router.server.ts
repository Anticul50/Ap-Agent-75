import { Router } from "express";
import { getAlphaHistory, runAlphaEngineSimulation } from "./alpha-systems-engine.server";

export const alphaSystemsRouter = Router();

alphaSystemsRouter.get("/status", (_req, res) => {
  const history = getAlphaHistory();
  return res.json({
    ok: true,
    alphaSystems: {
      name: "DeepMind Alpha Reasoning Suite (via Gemini 4 Neon)",
      status: Boolean((process.env.GEMINI_API_KEY || "").trim()) ? "operational" : "missing_gemini_key",
      recentRunsCount: history.length,
      engines: [
        { id: "AlphaFold", specialty: "Predicția structurilor și relațiilor complexe" },
        { id: "AlphaGo", specialty: "Inteligență strategică și arbori decizionali" },
        { id: "AlphaZero", specialty: "Optimizare critică prin evaluare multi-scenariu" },
        { id: "AlphaCode", specialty: "Sinteză algoritmică și analiză Big-O" },
      ],
    },
    history: history.slice(0, 10),
  });
});

alphaSystemsRouter.post("/simulate", async (req, res) => {
  try {
    const { engine, taskDescription } = req.body || {};
    if (!["AlphaFold", "AlphaGo", "AlphaZero", "AlphaCode"].includes(engine)) {
      return res.status(400).json({ error: "Motor Alpha invalid specificat." });
    }
    if (!taskDescription || typeof taskDescription !== "string") {
      return res.status(400).json({ error: "Lipsește descrierea sarcinii." });
    }

    const result = await runAlphaEngineSimulation(engine, taskDescription.trim());
    return res.json({ ok: true, result });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la execuția motorului Alpha." });
  }
});
