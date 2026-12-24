import React, { useEffect, useState } from "react";
import {
  Brain,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Play,
  Loader2,
  Cpu,
  Layers,
  Code2,
  Compass,
} from "lucide-react";

interface AlphaResult {
  engine: string;
  query: string;
  analysis: string;
  metrics: Record<string, any>;
  timestamp: string;
}

export function AlphaSystemsPanel() {
  const [selectedEngine, setSelectedEngine] = useState<"AlphaFold" | "AlphaGo" | "AlphaZero" | "AlphaCode">("AlphaCode");
  const [taskPrompt, setTaskPrompt] = useState("Implementează un algoritm de optimizare a fluxului de date cu complexitate O(n log n).");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AlphaResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const ENGINES = [
    { id: "AlphaCode", label: "AlphaCode (Programare & Sinteză)", icon: Code2, desc: "Rezolvarea problemelor complexe de programare și generare algoritmică" },
    { id: "AlphaGo", label: "AlphaGo (Inteligență Strategică)", icon: Compass, desc: "Evaluare de arbori decizionali și simulare strategică pe termen lung" },
    { id: "AlphaZero", label: "AlphaZero (Învățare Autonomă)", icon: Brain, desc: "Optimizare prin auto-simulare și încercare-eroare fără date umane" },
    { id: "AlphaFold", label: "AlphaFold (Predicție Structurală)", icon: Layers, desc: "Plierea relațiilor complexe și analiză structurală de date moleculare" },
  ] as const;

  const handleRunSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskPrompt.trim()) {
      setErrorMessage("Introduceți problema de rezolvat pentru sistemul Alpha.");
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    setResult(null);

    try {
      const res = await fetch("/api/integrations/alpha/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ engine: selectedEngine, taskDescription: taskPrompt.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Eroare la simularea motorului Alpha.");
      }
      setResult(data.result);
    } catch (err: any) {
      setErrorMessage(err?.message || "Eroare la execuția sistemului Alpha.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      aria-label="DeepMind Alpha Systems"
      className="p-3 sm:p-5 bg-[#0f0b1e] border border-purple-900/50 rounded-2xl flex flex-col gap-4 text-white"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-purple-900/40 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-600 to-indigo-600 flex items-center justify-center text-white shadow-lg shrink-0">
            <Brain className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <span>DeepMind Alpha Systems</span>
              <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full bg-cyan-950 text-cyan-300 border border-cyan-800/50">
                AlphaFold · AlphaGo · AlphaZero · AlphaCode
              </span>
            </h3>
            <p className="text-xs text-purple-200/80">
              Motoare avansate de predicție, inteligență strategică, învățare autonomă și sinteză de cod.
            </p>
          </div>
        </div>
      </div>

      {errorMessage && (
        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Selectare Motor (2 sau 3 pe rând pe mobil) */}
      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        {ENGINES.map((eng) => {
          const Icon = eng.icon;
          const isSelected = selectedEngine === eng.id;
          return (
            <button
              key={eng.id}
              type="button"
              onClick={() => setSelectedEngine(eng.id as any)}
              className={`p-3 rounded-xl border text-left flex flex-col justify-between gap-2 transition-all ${
                isSelected
                  ? "bg-cyan-950/80 border-cyan-400 text-white shadow-md ring-1 ring-cyan-400/30"
                  : "bg-[#141029] border-purple-900/40 text-purple-300 hover:bg-[#1b1636]"
              }`}
            >
              <div className="flex items-center gap-2">
                <Icon className={`w-4 h-4 ${isSelected ? "text-cyan-300" : "text-purple-400"}`} />
                <span className="text-xs font-bold text-white">{eng.id}</span>
              </div>
              <span className="text-[10px] text-purple-300/80 line-clamp-2">{eng.desc}</span>
            </button>
          );
        })}
      </div>

      {/* Formular Simulare */}
      <form onSubmit={handleRunSimulation} className="p-3.5 bg-[#141029] border border-purple-900/40 rounded-xl flex flex-col gap-3">
        <span className="text-xs font-bold text-purple-300 uppercase tracking-wider">
          Simulare Avansată cu {selectedEngine}
        </span>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-purple-200">Problemă sau Obiectiv de Analizat</label>
          <textarea
            rows={3}
            value={taskPrompt}
            onChange={(e) => setTaskPrompt(e.target.value)}
            className="bg-[#1b1538] border border-purple-900/60 rounded-xl p-3 text-xs sm:text-sm text-white focus:outline-hidden resize-none"
            required
          />
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={loading}
            className="min-h-[44px] px-5 py-2.5 bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white font-semibold rounded-xl text-xs sm:text-sm shadow-md flex items-center gap-2 disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            <span>Rulează Motorul {selectedEngine}</span>
          </button>
        </div>
      </form>

      {/* Rezultat Analiză Alpha */}
      {result && (
        <div className="p-4 bg-[#141029] border border-cyan-500/40 rounded-2xl flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-purple-900/40 pb-2 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-cyan-400" />
              <h4 className="text-sm font-bold text-white">Rezultat Analiză — {result.engine}</h4>
            </div>
            <span className="text-[10px] font-mono text-cyan-300 px-2 py-0.5 rounded-full bg-cyan-950 border border-cyan-800">
              {result.metrics?.modelUsed || "gemini-4-neon"} · {result.metrics?.latencyMs ?? 0} ms
            </span>
          </div>

          <div className="p-3 rounded-lg bg-[#0e0a1d] font-sans text-xs text-purple-100 whitespace-pre-wrap border border-purple-950">
            {result.analysis}
          </div>

          {Array.isArray((result as any).structuredSteps) && (result as any).structuredSteps.length > 0 && (
            <div className="p-3 rounded-lg bg-[#0e0a1d] border border-purple-950">
              <div className="text-[11px] font-bold text-cyan-300 uppercase mb-1.5">Pași &amp; Logică Structurată</div>
              <ul className="list-disc pl-4 space-y-1 text-xs text-purple-100">
                {(result as any).structuredSteps.map((s: string, i: number) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          )}

          {Array.isArray((result as any).risksOrConstraints) && (result as any).risksOrConstraints.length > 0 && (
            <div className="p-3 rounded-lg bg-[#0e0a1d] border border-purple-950">
              <div className="text-[11px] font-bold text-amber-300 uppercase mb-1.5">Riscuri &amp; Constrângeri</div>
              <ul className="list-disc pl-4 space-y-1 text-xs text-amber-100/90">
                {(result as any).risksOrConstraints.map((r: string, i: number) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
