import React, { useState } from "react";
import {
  AlertCircle,
  Brain,
  CheckCircle2,
  Code2,
  Compass,
  ExternalLink,
  Layers,
  Loader2,
  Play,
  Plus,
  Trash2,
} from "lucide-react";
import { runAlphaCodeVariantInBrowserSandbox } from "../lib/alphacode-browser-sandbox";

type EngineId = "AlphaFold" | "AlphaGo" | "AlphaZero" | "AlphaCode";

interface OptionDraft {
  label: string;
  winProbability: string;
  winPayoff: string;
  lossPayoff: string;
}

interface ExampleDraft {
  input: string;
  expected: string;
}

export function AlphaSystemsPanel() {
  const [selectedEngine, setSelectedEngine] = useState<EngineId>("AlphaFold");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // AlphaFold
  const [uniprotCode, setUniprotCode] = useState("P01308");

  // AlphaGo (Monte Carlo)
  const [iterations, setIterations] = useState("5000");
  const [mcOptions, setMcOptions] = useState<OptionDraft[]>([
    { label: "Opțiunea A (sigură)", winProbability: "80", winPayoff: "120", lossPayoff: "-20" },
    { label: "Opțiunea B (risc ridicat)", winProbability: "35", winPayoff: "350", lossPayoff: "-50" },
  ]);

  // AlphaZero (3 rounds)
  const [azGoal, setAzGoal] = useState("Lansează o revistă digitală accesibilă cu buget lunar redus.");

  // AlphaCode (3 JS variants isolated)
  const [acProblem, setAcProblem] = useState("Primește o listă de numere și returnează suma numerelor pare.");
  const [acExamples, setAcExamples] = useState<ExampleDraft[]>([
    { input: "[1, 2, 3, 4, 6]", expected: "12" },
    { input: "[1, 3, 5]", expected: "0" },
  ]);

  const ENGINES: Array<{ id: EngineId; label: string; desc: string; icon: any }> = [
    { id: "AlphaFold", label: "AlphaFold", desc: "Structuri reale din baza publică AlphaFold DB", icon: Layers },
    { id: "AlphaGo", label: "AlphaGo", desc: "Simulare Monte Carlo reală pe șanse și câștiguri", icon: Compass },
    { id: "AlphaZero", label: "AlphaZero", desc: "Plan, critică și refacere în 3 runde", icon: Brain },
    { id: "AlphaCode", label: "AlphaCode", desc: "3 variante JS testate izolat fără rețea", icon: Code2 },
  ];

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage(null);
    setResult(null);

    try {
      let endpoint = "/api/integrations/alpha/alphafold";
      let body: Record<string, any> = {};

      if (selectedEngine === "AlphaFold") {
        endpoint = "/api/integrations/alpha/alphafold";
        body = { uniprotId: uniprotCode.trim() };
      } else if (selectedEngine === "AlphaGo") {
        endpoint = "/api/integrations/alpha/alphago";
        body = {
          iterations: Number(iterations) || 5000,
          options: mcOptions.map((o) => ({
            label: o.label.trim(),
            winProbability: Number(String(o.winProbability).replace(",", ".")),
            winPayoff: Number(o.winPayoff),
            lossPayoff: Number(o.lossPayoff),
          })),
        };
      } else if (selectedEngine === "AlphaZero") {
        endpoint = "/api/integrations/alpha/alphazero";
        body = { taskDescription: azGoal.trim() };
      } else {
        endpoint = "/api/integrations/alpha/alphacode";
        const parsedExamples = acExamples.map((ex, i) => {
          try {
            return { input: JSON.parse(ex.input), expected: JSON.parse(ex.expected) };
          } catch {
            throw new Error(`Exemplul #${i + 1} trebuie să conțină JSON valid pentru intrare și rezultat.`);
          }
        });
        body = { taskDescription: acProblem.trim(), testCases: parsedExamples };
      }

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Eroare la execuție.");
      }
      if (selectedEngine === "AlphaCode" && data.result?.alphaCode?.variants) {
        const parsedCases = acExamples.map((ex) => ({
          input: JSON.parse(ex.input),
          expected: JSON.parse(ex.expected),
        }));
        const sandboxed = await Promise.all(
          data.result.alphaCode.variants.map(async (v: any) => {
            if (v.blockedReason || v.executionMode === "blocked") return v;
            const outcome = await runAlphaCodeVariantInBrowserSandbox(v.code, parsedCases, 1500);
            return { ...v, ...outcome };
          })
        );
        const winner = sandboxed.find((v: any) => v.passedAll) || null;
        setResult({
          ...data.result,
          analysis: winner
            ? `Varianta #${winner.id} (${winner.approach}) a trecut toate cele ${winner.totalTests} teste în sandbox-ul izolat din browser.`
            : `Nicio variantă din cele ${sandboxed.length} nu a trecut toate testele în sandbox-ul izolat din browser.`,
          alphaCode: {
            ...data.result.alphaCode,
            selectedVariantId: winner ? winner.id : null,
            variants: sandboxed,
          },
        });
      } else {
        setResult(data.result);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "Eroare la rularea modulului.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      aria-label="Sisteme Alpha: structuri proteine, simulare Monte Carlo, planificare și cod izolat"
      className="p-3 sm:p-5 bg-[#0f0b1e] border border-purple-900/50 rounded-2xl flex flex-col gap-4 text-white text-sm overflow-x-hidden"
    >
      <div className="border-b border-purple-900/40 pb-4 flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-600 to-indigo-600 flex items-center justify-center shrink-0">
          <Brain className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h3 className="text-base font-bold text-white">Sisteme Alpha</h3>
          <p className="text-sm text-purple-200/85">
            AlphaFold citește structuri reale din baza publică EBI. AlphaGo, AlphaZero și AlphaCode rulează calcule și teste reale.
          </p>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-sm flex items-start gap-2"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="break-words">{errorMessage}</span>
        </div>
      )}

      <div role="tablist" aria-label="Alege modulul Alpha" className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {ENGINES.map((eng) => {
          const Icon = eng.icon;
          const isSelected = selectedEngine === eng.id;
          return (
            <button
              key={eng.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => {
                setSelectedEngine(eng.id);
                setErrorMessage(null);
                setResult(null);
              }}
              className={`min-h-[68px] p-3 rounded-xl border text-left flex flex-col justify-between gap-1.5 focus-visible:outline-2 focus-visible:outline-cyan-400 ${
                isSelected
                  ? "bg-cyan-950/80 border-cyan-400 text-white"
                  : "bg-[#141029] border-purple-900/40 text-purple-200 hover:bg-[#1b1636]"
              }`}
            >
              <span className="flex items-center gap-2 font-bold text-sm">
                <Icon className={`w-4 h-4 shrink-0 ${isSelected ? "text-cyan-300" : "text-purple-400"}`} aria-hidden="true" />
                <span>{eng.label}</span>
              </span>
              <span className="text-sm text-purple-200/80 leading-snug">{eng.desc}</span>
            </button>
          );
        })}
      </div>

      <form onSubmit={handleRun} className="p-4 bg-[#141029] border border-purple-900/40 rounded-xl flex flex-col gap-3">
        {selectedEngine === "AlphaFold" && (
          <div className="flex flex-col gap-2">
            <label htmlFor="alphafold-uniprot" className="text-sm font-semibold text-purple-100">
              Cod UniProt (fără cheie API)
            </label>
            <input
              id="alphafold-uniprot"
              type="text"
              value={uniprotCode}
              onChange={(e) => setUniprotCode(e.target.value)}
              placeholder="Ex.: P01308, P69905, P04637"
              className="min-h-[44px] bg-[#1b1538] border border-purple-900/60 rounded-xl px-3 text-sm text-white focus-visible:outline-2 focus-visible:outline-cyan-400"
            />
            <p className="text-sm text-purple-200/80">
              Exemple rapide:{" "}
              {[
                ["P01308", "Insulină"],
                ["P69905", "Hemoglobină alfa"],
                ["P04637", "Proteina p53"],
              ].map(([code, name]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setUniprotCode(code)}
                  className="underline text-cyan-300 hover:text-white mr-3 min-h-[32px]"
                >
                  {code} ({name})
                </button>
              ))}
            </p>
          </div>
        )}

        {selectedEngine === "AlphaGo" && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 justify-between">
              <label htmlFor="alphago-iterations" className="text-sm font-semibold text-purple-100">
                Număr simulări Monte Carlo
              </label>
              <input
                id="alphago-iterations"
                type="number"
                min={100}
                max={50000}
                step={100}
                value={iterations}
                onChange={(e) => setIterations(e.target.value)}
                className="min-h-[44px] w-full sm:w-40 bg-[#1b1538] border border-purple-900/60 rounded-xl px-3 text-sm text-white"
              />
            </div>

            {mcOptions.map((opt, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 bg-[#100c24] rounded-xl border border-purple-900/40">
                <div className="sm:col-span-4 flex flex-col gap-1">
                  <label htmlFor={`mc-label-${idx}`} className="text-sm text-purple-200">Opțiune</label>
                  <input
                    id={`mc-label-${idx}`}
                    type="text"
                    value={opt.label}
                    onChange={(e) => setMcOptions((prev) => prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item)))}
                    className="min-h-[44px] bg-[#1b1538] border border-purple-900/60 rounded-lg px-3 text-sm text-white"
                  />
                </div>
                <div className="sm:col-span-2 flex flex-col gap-1">
                  <label htmlFor={`mc-prob-${idx}`} className="text-sm text-purple-200">Șansă %</label>
                  <input
                    id={`mc-prob-${idx}`}
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    value={opt.winProbability}
                    onChange={(e) => setMcOptions((prev) => prev.map((item, i) => (i === idx ? { ...item, winProbability: e.target.value } : item)))}
                    className="min-h-[44px] bg-[#1b1538] border border-purple-900/60 rounded-lg px-3 text-sm text-white"
                  />
                </div>
                <div className="sm:col-span-2 flex flex-col gap-1">
                  <label htmlFor={`mc-win-${idx}`} className="text-sm text-purple-200">Câștig</label>
                  <input
                    id={`mc-win-${idx}`}
                    type="number"
                    value={opt.winPayoff}
                    onChange={(e) => setMcOptions((prev) => prev.map((item, i) => (i === idx ? { ...item, winPayoff: e.target.value } : item)))}
                    className="min-h-[44px] bg-[#1b1538] border border-purple-900/60 rounded-lg px-3 text-sm text-white"
                  />
                </div>
                <div className="sm:col-span-3 flex flex-col gap-1">
                  <label htmlFor={`mc-loss-${idx}`} className="text-sm text-purple-200">Pierdere</label>
                  <input
                    id={`mc-loss-${idx}`}
                    type="number"
                    value={opt.lossPayoff}
                    onChange={(e) => setMcOptions((prev) => prev.map((item, i) => (i === idx ? { ...item, lossPayoff: e.target.value } : item)))}
                    className="min-h-[44px] bg-[#1b1538] border border-purple-900/60 rounded-lg px-3 text-sm text-white"
                  />
                </div>
                <div className="sm:col-span-1 flex items-end">
                  <button
                    type="button"
                    aria-label={`Șterge opțiunea ${opt.label}`}
                    disabled={mcOptions.length <= 2}
                    onClick={() => setMcOptions((prev) => prev.filter((_, i) => i !== idx))}
                    className="min-h-[44px] w-full flex items-center justify-center rounded-lg border border-rose-500/40 text-rose-300 disabled:opacity-40"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={() =>
                setMcOptions((prev) => [
                  ...prev,
                  { label: `Opțiunea ${prev.length + 1}`, winProbability: "50", winPayoff: "100", lossPayoff: "-20" },
                ])
              }
              className="self-start min-h-[44px] px-4 rounded-xl border border-purple-700/60 text-sm text-purple-100 hover:bg-purple-950/60 flex items-center gap-2"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Adaugă opțiune</span>
            </button>
          </div>
        )}

        {selectedEngine === "AlphaZero" && (
          <div className="flex flex-col gap-2">
            <label htmlFor="alphazero-goal" className="text-sm font-semibold text-purple-100">
              Obiectiv pentru planificare, critică și refacere în 3 runde
            </label>
            <textarea
              id="alphazero-goal"
              rows={3}
              value={azGoal}
              onChange={(e) => setAzGoal(e.target.value)}
              className="bg-[#1b1538] border border-purple-900/60 rounded-xl p-3 text-sm text-white"
              required
            />
          </div>
        )}

        {selectedEngine === "AlphaCode" && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="alphacode-problem" className="text-sm font-semibold text-purple-100">
                Cerință funcție JavaScript (<code>solve(input)</code>)
              </label>
              <textarea
                id="alphacode-problem"
                rows={2}
                value={acProblem}
                onChange={(e) => setAcProblem(e.target.value)}
                className="bg-[#1b1538] border border-purple-900/60 rounded-xl p-3 text-sm text-white"
                required
              />
            </div>

            {acExamples.map((ex, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-11 gap-2 p-3 bg-[#100c24] rounded-xl border border-purple-900/40">
                <div className="sm:col-span-5 flex flex-col gap-1">
                  <label htmlFor={`ac-in-${idx}`} className="text-sm text-purple-200">Intrare JSON #{idx + 1}</label>
                  <input
                    id={`ac-in-${idx}`}
                    type="text"
                    value={ex.input}
                    onChange={(e) => setAcExamples((prev) => prev.map((item, i) => (i === idx ? { ...item, input: e.target.value } : item)))}
                    className="min-h-[44px] bg-[#1b1538] border border-purple-900/60 rounded-lg px-3 text-sm font-mono text-white"
                  />
                </div>
                <div className="sm:col-span-5 flex flex-col gap-1">
                  <label htmlFor={`ac-exp-${idx}`} className="text-sm text-purple-200">Rezultat așteptat JSON</label>
                  <input
                    id={`ac-exp-${idx}`}
                    type="text"
                    value={ex.expected}
                    onChange={(e) => setAcExamples((prev) => prev.map((item, i) => (i === idx ? { ...item, expected: e.target.value } : item)))}
                    className="min-h-[44px] bg-[#1b1538] border border-purple-900/60 rounded-lg px-3 text-sm font-mono text-white"
                  />
                </div>
                <div className="sm:col-span-1 flex items-end">
                  <button
                    type="button"
                    aria-label={`Șterge exemplul ${idx + 1}`}
                    disabled={acExamples.length <= 1}
                    onClick={() => setAcExamples((prev) => prev.filter((_, i) => i !== idx))}
                    className="min-h-[44px] w-full flex items-center justify-center rounded-lg border border-rose-500/40 text-rose-300 disabled:opacity-40"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={() => setAcExamples((prev) => [...prev, { input: "[]", expected: "0" }])}
              className="self-start min-h-[44px] px-4 rounded-xl border border-purple-700/60 text-sm text-purple-100 hover:bg-purple-950/60 flex items-center gap-2"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Adaugă exemplu</span>
            </button>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
          {selectedEngine !== "AlphaFold" ? (
            <p className="text-sm text-purple-300/90 italic">motor propriu AP, inspirat de Alpha</p>
          ) : (
            <span className="text-sm text-purple-300/80">Sursă: https://alphafold.ebi.ac.uk</span>
          )}
          <button
            type="submit"
            disabled={loading}
            className="min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Play className="w-4 h-4" aria-hidden="true" />}
            <span>
              {selectedEngine === "AlphaFold"
                ? "Caută structura reală"
                : selectedEngine === "AlphaGo"
                ? "Rulează simularea Monte Carlo"
                : selectedEngine === "AlphaZero"
                ? "Rulează cele 3 runde"
                : "Generează și testează 3 variante"}
            </span>
          </button>
        </div>
      </form>

      {result && (
        <div className="p-4 bg-[#141029] border border-cyan-500/40 rounded-2xl flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-900/40 pb-2">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-cyan-400" aria-hidden="true" />
              <span>Rezultat {result.engine}</span>
            </h4>
            <span className="text-sm text-cyan-200 font-mono">
              {result.metrics?.modelUsed} · {result.metrics?.latencyMs ?? 0} ms
            </span>
          </div>

          <p className="text-sm text-purple-100 whitespace-pre-wrap break-words">{result.analysis}</p>

          {result.alphaFold && (
            <div className="p-3 bg-[#0e0a1d] rounded-xl border border-purple-900/50 flex flex-col gap-2 text-sm">
              <div><strong className="text-cyan-300">Proteină:</strong> {result.alphaFold.proteinName}</div>
              <div><strong className="text-cyan-300">Organism:</strong> {result.alphaFold.organism}</div>
              <div>
                <strong className="text-cyan-300">Încredere (pLDDT):</strong>{" "}
                {result.alphaFold.confidencePlddt !== null ? `${result.alphaFold.confidencePlddt} / 100` : "indisponibilă"}
              </div>
              <div className="flex flex-wrap gap-3 pt-1">
                <a
                  href={result.alphaFold.entryUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-cyan-300 underline hover:text-white min-h-[36px]"
                >
                  <span>Deschide structura în AlphaFold</span>
                  <ExternalLink className="w-4 h-4" aria-hidden="true" />
                </a>
                {result.alphaFold.pdbUrl && (
                  <a
                    href={result.alphaFold.pdbUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-purple-200 underline hover:text-white min-h-[36px]"
                  >
                    <span>Fișier PDB</span>
                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>
          )}

          {result.monteCarlo && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {result.monteCarlo.options.map((o: any, idx: number) => (
                <div
                  key={idx}
                  className={`p-3 rounded-xl border text-sm ${
                    idx === 0 ? "bg-emerald-950/30 border-emerald-500/40" : "bg-[#0e0a1d] border-purple-900/50"
                  }`}
                >
                  <div className="font-bold text-white">{idx === 0 ? "Câștigătoare: " : ""}{o.label}</div>
                  <div className="text-purple-100 mt-1">Medie simulată: <strong>{o.simulatedMean}</strong></div>
                  <div className="text-purple-200/85">EV teoretic: {o.theoreticalExpectedValue}</div>
                  <div className="text-purple-200/85">Rată câștig: {o.simulatedWinRate}% · Dev. std.: {o.stdDev}</div>
                  <div className="text-purple-200/80">P10 / P50 / P90: {o.p10} / {o.p50} / {o.p90}</div>
                </div>
              ))}
            </div>
          )}

          {Array.isArray(result.alphaZeroRounds) && (
            <div className="flex flex-col gap-3">
              {result.alphaZeroRounds.map((r: any) => (
                <div key={r.round} className="p-3 bg-[#0e0a1d] rounded-xl border border-purple-900/50 flex flex-col gap-2 text-sm">
                  <div className="font-bold text-cyan-300">Runda {r.round} / 3</div>
                  <div>
                    <strong className="text-white">Plan:</strong>
                    <p className="text-purple-100 whitespace-pre-wrap mt-1 break-words">{r.plan}</p>
                  </div>
                  <div className="border-t border-purple-900/40 pt-2">
                    <strong className="text-amber-300">Critică:</strong>
                    <p className="text-amber-100/90 whitespace-pre-wrap mt-1 break-words">{r.critique}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {result.alphaCode && (
            <div className="flex flex-col gap-3">
              {result.alphaCode.variants.map((v: any) => (
                <div
                  key={v.id}
                  className={`p-3 rounded-xl border text-sm flex flex-col gap-2 ${
                    v.passedAll ? "bg-emerald-950/30 border-emerald-500/40" : "bg-[#0e0a1d] border-purple-900/50"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-white">
                      Varianta #{v.id}: {v.approach} {v.passedAll ? "(Aleasă)" : ""}
                    </span>
                    <span className={v.passedAll ? "text-emerald-300 font-semibold" : "text-amber-300"}>
                      {v.blockedReason ? `Blocată: ${v.blockedReason}` : `${v.passedCount}/${v.totalTests} teste trecute`}
                    </span>
                  </div>
                  <pre className="p-2.5 bg-slate-950 rounded-lg overflow-x-auto text-sm font-mono text-cyan-200 max-w-full">
                    {v.code}
                  </pre>
                </div>
              ))}
            </div>
          )}

          {result.attribution && (
            <p className="text-sm text-purple-300/90 italic pt-1 border-t border-purple-900/40">
              {result.attribution}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
