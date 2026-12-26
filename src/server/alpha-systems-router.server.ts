import { Router } from "express";
import {
  fetchAlphaFoldStructure,
  getAlphaHistory,
  runAlphaCodeIsolated,
  runAlphaGoMonteCarlo,
  runAlphaZeroIterative,
  type AlphaCodeTestCase,
  type MonteCarloOptionInput,
} from "./alpha-systems-engine.server";

export const alphaSystemsRouter = Router();

alphaSystemsRouter.get("/status", (_req, res) => {
  const history = getAlphaHistory();
  return res.json({
    ok: true,
    alphaSystems: {
      name: "AlphaFold (API public EBI) + Motoare proprii AP inspirate de Alpha",
      status: "operational",
      recentRunsCount: history.length,
      engines: [
        { id: "AlphaFold", specialty: "Structuri reale din baza publică AlphaFold DB (fără cheie)" },
        { id: "AlphaGo", specialty: "Simulare Monte Carlo reală (motor propriu AP, inspirat de Alpha)" },
        { id: "AlphaZero", specialty: "Plan, critică și refacere în 3 runde (motor propriu AP, inspirat de Alpha)" },
        { id: "AlphaCode", specialty: "3 variante JS validate static și rulate izolat în browser iframe sandbox (motor propriu AP, inspirat de Alpha)" },
      ],
    },
    history: history.slice(0, 10),
  });
});

alphaSystemsRouter.get("/history", (_req, res) => {
  return res.json({ ok: true, history: getAlphaHistory().slice(0, 20) });
});

alphaSystemsRouter.post("/alphafold", async (req, res) => {
  try {
    const uniprotId = String(req.body?.uniprotId || req.body?.taskDescription || "").trim();
    const result = await fetchAlphaFoldStructure(uniprotId);
    return res.json({ ok: true, result });
  } catch (err: any) {
    const msg = err?.message || "Eroare la consultarea AlphaFold DB.";
    const status = /UniProt valid|Introdu un cod/.test(msg) ? 400 : 502;
    return res.status(status).json({ error: msg });
  }
});

alphaSystemsRouter.post("/alphago", (req, res) => {
  try {
    const options = Array.isArray(req.body?.options) ? (req.body.options as MonteCarloOptionInput[]) : [];
    const iterations = Number(req.body?.iterations ?? 5000);
    const result = runAlphaGoMonteCarlo(options, iterations);
    return res.json({ ok: true, result });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || "Eroare la simularea Monte Carlo." });
  }
});

alphaSystemsRouter.post("/alphazero", async (req, res) => {
  try {
    const taskDescription = String(req.body?.taskDescription || "").trim();
    const result = await runAlphaZeroIterative(taskDescription);
    return res.json({ ok: true, result });
  } catch (err: any) {
    const status = err?.budgetBlocked ? 429 : /Descrie obiectivul/.test(String(err?.message || "")) ? 400 : 500;
    return res.status(status).json({ error: err?.message || "Eroare la rularea AlphaZero." });
  }
});

alphaSystemsRouter.post("/alphacode", async (req, res) => {
  try {
    const taskDescription = String(req.body?.taskDescription || "").trim();
    const testCases = Array.isArray(req.body?.testCases) ? (req.body.testCases as AlphaCodeTestCase[]) : [];
    const result = await runAlphaCodeIsolated(taskDescription, testCases);
    return res.json({ ok: true, result });
  } catch (err: any) {
    const msg = err?.message || "Eroare la rularea AlphaCode.";
    const status = /cel puțin un exemplu|Descrie problema/.test(msg) ? 400 : 500;
    return res.status(status).json({ error: msg });
  }
});

alphaSystemsRouter.post("/simulate", async (req, res) => {
  try {
    const { engine, taskDescription, options, iterations, testCases } = req.body || {};
    if (engine === "AlphaFold") {
      const result = await fetchAlphaFoldStructure(String(taskDescription || ""));
      return res.json({ ok: true, result });
    }
    if (engine === "AlphaGo") {
      const result = runAlphaGoMonteCarlo(Array.isArray(options) ? options : [], Number(iterations ?? 5000));
      return res.json({ ok: true, result });
    }
    if (engine === "AlphaZero") {
      const result = await runAlphaZeroIterative(String(taskDescription || ""));
      return res.json({ ok: true, result });
    }
    if (engine === "AlphaCode") {
      const result = await runAlphaCodeIsolated(
        String(taskDescription || ""),
        Array.isArray(testCases) ? testCases : []
      );
      return res.json({ ok: true, result });
    }
    return res.status(400).json({ error: "Motor Alpha invalid specificat." });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || "Eroare la execuția motorului Alpha." });
  }
});
