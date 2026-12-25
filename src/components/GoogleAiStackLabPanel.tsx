import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Cpu,
  Layers,
  Loader2,
  Music,
  Play,
  Plus,
  Search,
  Sparkles,
} from "lucide-react";
import {
  computeJaxGrad,
  parseCsvXY,
  trainKerasModel,
  type JaxFunctionType,
  type JaxGradResult,
  type KerasTrainingResult,
} from "../lib/tfjs-jax-keras";
import { runMediaPipeGenAiFromModel } from "../lib/google-web-ai-engines";

interface ScannHit {
  id: string;
  score: number;
  metadata: { title: string; category: string; content: string };
}

interface MelodyComposition {
  title: string;
  bpm: number;
  scale: string;
  notes: Array<{ note: string; freqHz: number; durationSec: number }>;
}

export const GoogleAiStackLabPanel: React.FC = () => {
  const [tab, setTab] = useState<"scann" | "jax_keras" | "litert" | "magenta_explorer">("scann");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // ScaNN
  const [docTitle, setDocTitle] = useState("");
  const [docCategory, setDocCategory] = useState("legal");
  const [docContent, setDocContent] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [scannCount, setScannCount] = useState(0);
  const [scannHits, setScannHits] = useState<ScannHit[]>([]);

  // JAX (tf.grad)
  const [jaxFnType, setJaxFnType] = useState<JaxFunctionType>("quadratic");
  const [jaxX, setJaxX] = useState("6");
  const [jaxA, setJaxA] = useState("2");
  const [jaxB, setJaxB] = useState("-8");
  const [jaxC, setJaxC] = useState("10");
  const [jaxResult, setJaxResult] = useState<JaxGradResult | null>(null);

  // Keras (tf.sequential)
  const [kerasCsv, setKerasCsv] = useState("x,y\n1,3\n2,5\n3,7\n4,9\n5,11\n6,13");
  const [kerasEpochs, setKerasEpochs] = useState("40");
  const [kerasPredictX, setKerasPredictX] = useState("8");
  const [kerasTrainResult, setKerasTrainResult] = useState<KerasTrainingResult | null>(null);

  // LiteRT (on-device @mediapipe/tasks-genai first, server fallback second)
  const [litertPrompt, setLitertPrompt] = useState("Explică în două propoziții cum funcționează AI pe dispozitiv.");
  const [litertModelUrl, setLitertModelUrl] = useState("");
  const [litertModelFile, setLitertModelFile] = useState<File | null>(null);
  const [litertResult, setLitertResult] = useState<{
    output: string;
    ranOn: string;
    reason?: string;
    latencyMs: number;
  } | null>(null);

  // Magenta & Model Explorer
  const [musicPrompt, setMusicPrompt] = useState("Temă ambientală calmă pentru prezentare business");
  const [composition, setComposition] = useState<MelodyComposition | null>(null);
  const [explorerData, setExplorerData] = useState<any>(null);

  const refreshStatus = async () => {
    try {
      const res = await fetch("/api/integrations/ai-stack/status");
      const data = await res.json();
      if (res.ok && data.ok) {
        setScannCount(Number(data.googleAiStack?.scannIndexSize || 0));
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void refreshStatus();
  }, []);

  const handleIndexDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim() || !docContent.trim()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/integrations/ai-stack/scann/index", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: docTitle.trim(),
          category: docCategory,
          content: docContent.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Eroare la indexare ScaNN.");
      setScannCount(data.totalIndexed);
      setNotice(`Document indexat cu vector Gemini (${data.dims} dimensiuni).`);
      setDocTitle("");
      setDocContent("");
    } catch (err: any) {
      setError(err?.message || "Eroare la indexare.");
    } finally {
      setBusy(false);
    }
  };

  const handleScannSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/integrations/ai-stack/scann/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: searchQuery.trim(), topK: 5 }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Eroare căutare.");
      setScannHits(data.results || []);
    } catch (err: any) {
      setError(err?.message || "Eroare căutare ScaNN.");
    } finally {
      setBusy(false);
    }
  };

  const handleRunJax = () => {
    setError(null);
    setNotice(null);
    try {
      const out = computeJaxGrad(jaxFnType, Number(jaxX), {
        a: Number(jaxA),
        b: Number(jaxB),
        c: Number(jaxC),
        lr: 0.05,
        steps: 25,
      });
      setJaxResult(out);
      setNotice("Gradient real calculat în browser cu @tensorflow/tfjs (tf.grad).");
    } catch (err: any) {
      setError(err?.message || "Eroare la calculul tf.grad.");
    }
  };

  const handleTrainKeras = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const pts = parseCsvXY(kerasCsv);
      const out = await trainKerasModel(pts, {
        epochs: Number(kerasEpochs) || 40,
        learningRate: 0.05,
        predictX: Number(kerasPredictX),
      });
      setKerasTrainResult(out);
      setNotice(`Model Keras (tf.sequential) antrenat real pe ${out.samplesCount} puncte (${out.backend}).`);
    } catch (err: any) {
      setError(err?.message || "Eroare la antrenarea modelului Keras.");
    } finally {
      setBusy(false);
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setKerasCsv(text.slice(0, 20_000));
    e.target.value = "";
  };

  const handleRunLiteRt = async () => {
    const prompt = litertPrompt.trim();
    if (!prompt) {
      setError("Introdu un prompt pentru LiteRT.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    setLitertResult(null);
    const started = Date.now();
    let fallbackReason = "";

    // 1. Încearcă ÎNTÂI pe dispozitiv cu @mediapipe/tasks-genai
    if (litertModelFile || litertModelUrl.trim()) {
      try {
        const localOutput = await runMediaPipeGenAiFromModel(
          { file: litertModelFile || undefined, url: litertModelUrl.trim() || undefined },
          prompt,
          256
        );
        setLitertResult({
          output: localOutput,
          ranOn: "Pe dispozitiv (@mediapipe/tasks-genai)",
          latencyMs: Date.now() - started,
        });
        setNotice("Răspuns generat local pe dispozitiv, fără apel la server.");
        setBusy(false);
        return;
      } catch (localErr: any) {
        fallbackReason = localErr?.message || "Modelul local @mediapipe/tasks-genai nu a putut rula.";
      }
    } else {
      fallbackReason = "Nu a fost încărcat un fișier local .task / .litertlm sau un URL HTTPS pentru modelul de pe dispozitiv.";
    }

    // 2. Trecere pe server doar dacă nu se poate pe dispozitiv
    try {
      const res = await fetch("/api/integrations/ai-stack/litert/infer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Eroare la inferența pe server.");
      setLitertResult({
        output: data.result?.output || "",
        ranOn: `Pe server (${data.result?.model || "askAi"})`,
        reason: fallbackReason,
        latencyMs: data.result?.latencyMs ?? Date.now() - started,
      });
    } catch (serverErr: any) {
      setError(`${fallbackReason} Nici rezerva pe server nu a reușit: ${serverErr?.message || "eroare necunoscută"}`);
    } finally {
      setBusy(false);
    }
  };

  const handleComposeMelody = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/integrations/creative/magenta/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: musicPrompt }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Eroare Magenta.");
      setComposition(data.composition);
    } catch (err: any) {
      setError(err?.message || "Eroare compoziție Magenta.");
    } finally {
      setBusy(false);
    }
  };

  const playMelodyWebAudio = () => {
    if (!composition || composition.notes.length === 0) return;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    let offset = ctx.currentTime + 0.05;
    for (const n of composition.notes) {
      const freq = Math.min(2000, Math.max(80, Number(n.freqHz) || 440));
      const dur = Math.min(1.5, Math.max(0.15, Number(n.durationSec) || 0.4));
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, offset);
      gain.gain.setValueAtTime(0.001, offset);
      gain.gain.exponentialRampToValueAtTime(0.18, offset + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, offset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(offset);
      osc.stop(offset + dur);
      offset += dur;
    }
  };

  const handleInspectWorkspace = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/integrations/creative/model-explorer/inspect", { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Eroare Model Explorer.");
      setExplorerData(data.inspection);
    } catch (err: any) {
      setError(err?.message || "Eroare Model Explorer.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-[#0f0b1e] border border-purple-900/50 rounded-2xl p-4 sm:p-5 text-white text-sm flex flex-col gap-5 overflow-x-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-purple-900/40 pb-4">
        <div className="min-w-0">
          <h3 className="text-base font-bold flex items-center gap-2">
            <Cpu className="w-5 h-5 text-indigo-400 shrink-0" aria-hidden="true" />
            <span>Google AI Stack &amp; Creative Lab</span>
          </h3>
          <p className="text-sm text-purple-200/85 mt-0.5">
            ScaNN (vectori), JAX (<code>tf.grad</code>), Keras (<code>tf.sequential</code>), LiteRT pe dispozitiv și Magenta.
          </p>
        </div>
        <div role="tablist" aria-label="Secțiuni Google AI Stack" className="flex gap-2 flex-wrap">
          {[
            { id: "scann", label: `ScaNN (${scannCount})` },
            { id: "jax_keras", label: "JAX & Keras" },
            { id: "litert", label: "LiteRT" },
            { id: "magenta_explorer", label: "Magenta & Explorer" },
          ].map((t) => (
            <button
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`min-h-[44px] px-3 rounded-xl text-sm font-semibold border transition focus-visible:outline-2 focus-visible:outline-indigo-400 ${
                tab === t.id
                  ? "bg-indigo-600 border-indigo-400 text-white"
                  : "bg-slate-900 border-purple-900/50 text-purple-200 hover:bg-purple-950/50"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/30 text-rose-200 text-sm flex items-start gap-2">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="break-words">{error}</span>
        </div>
      )}
      {notice && (
        <div role="status" className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-500/30 text-emerald-200 text-sm flex items-start gap-2">
          <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="break-words">{notice}</span>
        </div>
      )}

      {tab === "scann" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form onSubmit={handleIndexDoc} className="bg-slate-900/60 border border-purple-900/40 rounded-xl p-4 flex flex-col gap-3">
            <h4 className="text-sm font-bold text-indigo-300 flex items-center gap-1.5">
              <Plus className="w-4 h-4" aria-hidden="true" /> Indexează document în ScaNN
            </h4>
            <label htmlFor="scann-title" className="sr-only">Titlu document</label>
            <input
              id="scann-title"
              type="text"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder="Titlu document / clauză / procedură..."
              className="min-h-[44px] bg-slate-950 border border-purple-900/50 rounded-xl px-3 text-sm text-white"
            />
            <label htmlFor="scann-category" className="sr-only">Categorie document</label>
            <select
              id="scann-category"
              value={docCategory}
              onChange={(e) => setDocCategory(e.target.value)}
              className="min-h-[44px] bg-slate-950 border border-purple-900/50 rounded-xl px-3 text-sm text-white"
            >
              <option value="legal">Legislație / Contracte</option>
              <option value="accesibilitate">Accesibilitate WCAG / APS</option>
              <option value="financiar">Financiar / e-Factura</option>
              <option value="tehnic">Arhitectură / Cod</option>
            </select>
            <label htmlFor="scann-content" className="sr-only">Conținut document</label>
            <textarea
              id="scann-content"
              rows={3}
              value={docContent}
              onChange={(e) => setDocContent(e.target.value)}
              placeholder="Conținut real de indexat semantic..."
              className="bg-slate-950 border border-purple-900/50 rounded-xl p-3 text-sm text-white"
            />
            <button
              type="submit"
              disabled={busy || !docTitle.trim() || !docContent.trim()}
              className="min-h-[44px] px-4 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Plus className="w-4 h-4" aria-hidden="true" />}
              Indexează cu gemini-embedding-2
            </button>
          </form>

          <div className="bg-slate-900/60 border border-purple-900/40 rounded-xl p-4 flex flex-col gap-3">
            <h4 className="text-sm font-bold text-indigo-300 flex items-center gap-1.5">
              <Search className="w-4 h-4" aria-hidden="true" /> Căutare semantică ScaNN ({scannCount} doc.)
            </h4>
            <form onSubmit={handleScannSearch} className="flex gap-2">
              <label htmlFor="scann-query" className="sr-only">Căutare semantică</label>
              <input
                id="scann-query"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Întrebare sau cuvinte cheie..."
                className="flex-1 min-w-0 min-h-[44px] bg-slate-950 border border-purple-900/50 rounded-xl px-3 text-sm text-white"
              />
              <button
                type="submit"
                disabled={busy || !searchQuery.trim()}
                className="min-h-[44px] px-4 bg-purple-600 hover:bg-purple-500 rounded-xl text-sm font-semibold disabled:opacity-50"
              >
                Caută
              </button>
            </form>
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {scannHits.map((h) => (
                <div key={h.id} className="p-3 bg-slate-950/80 border border-purple-900/30 rounded-lg text-sm">
                  <div className="flex justify-between items-center gap-2">
                    <span className="font-semibold text-white truncate">{h.metadata.title}</span>
                    <span className="text-emerald-300 font-mono shrink-0">scor: {h.score}</span>
                  </div>
                  <p className="text-purple-200/80 mt-1 break-words">{h.metadata.content}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "jax_keras" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-slate-900/60 border border-purple-900/40 rounded-xl p-4 flex flex-col gap-3">
            <h4 className="text-sm font-bold text-cyan-300 flex items-center gap-1.5">
              <Activity className="w-4 h-4" aria-hidden="true" /> JAX — Gradienți reali cu <code>tf.grad</code>
            </h4>
            <div className="flex flex-col gap-1">
              <label htmlFor="jax-fn" className="text-sm text-purple-200">Tip funcție</label>
              <select
                id="jax-fn"
                value={jaxFnType}
                onChange={(e) => setJaxFnType(e.target.value as JaxFunctionType)}
                className="min-h-[44px] bg-slate-950 border border-purple-900/50 rounded-lg px-3 text-sm text-white"
              >
                <option value="quadratic">Pătratică: a·x² + b·x + c</option>
                <option value="cubic">Cubic: a·x³ + b·x² + c·x</option>
                <option value="sine">Sinus: a·sin(b·x) + c</option>
                <option value="exponential">Exponențială: a·e^(b·x) + c</option>
                <option value="sigmoid">Sigmoid: a·σ(b·x) + c</option>
              </select>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                ["jax-x", "x", jaxX, setJaxX],
                ["jax-a", "a", jaxA, setJaxA],
                ["jax-b", "b", jaxB, setJaxB],
                ["jax-c", "c", jaxC, setJaxC],
              ].map(([id, label, val, setter]: any) => (
                <div key={id} className="flex flex-col gap-1">
                  <label htmlFor={id} className="text-sm text-purple-200">{label}</label>
                  <input
                    id={id}
                    type="number"
                    step="any"
                    value={val}
                    onChange={(e) => setter(e.target.value)}
                    className="min-h-[44px] bg-slate-950 border border-purple-900/50 rounded-lg px-2 text-sm text-white"
                  />
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={handleRunJax}
              className="min-h-[44px] px-4 bg-cyan-600 hover:bg-cyan-500 rounded-xl text-sm font-semibold"
            >
              Calculează derivata și coborârea gradient
            </button>
            {jaxResult && (
              <div className="bg-slate-950 p-3 rounded-lg border border-cyan-500/30 text-sm flex flex-col gap-1.5">
                <div className="font-mono text-cyan-200">{jaxResult.label}</div>
                <div>f({jaxResult.x}) = <strong>{jaxResult.fx}</strong></div>
                <div>tf.grad f'({jaxResult.x}) = <strong>{jaxResult.gradient}</strong> (verificare numerică: {jaxResult.finiteDiffCheck})</div>
                <div>După {jaxResult.descentSteps.length} pași: x = <strong>{jaxResult.optimizedX}</strong>, f(x) = <strong>{jaxResult.optimizedFx}</strong></div>
              </div>
            )}
          </div>

          <div className="bg-slate-900/60 border border-purple-900/40 rounded-xl p-4 flex flex-col gap-3">
            <h4 className="text-sm font-bold text-pink-300 flex items-center gap-1.5">
              <Layers className="w-4 h-4" aria-hidden="true" /> Keras — Antrenare reală <code>tf.sequential</code>
            </h4>
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="keras-csv" className="text-sm text-purple-200">Date CSV (<code>x,y</code>)</label>
                <label className="min-h-[36px] px-3 rounded-lg border border-pink-500/50 text-pink-200 text-sm inline-flex items-center cursor-pointer hover:bg-pink-950/40">
                  Încarcă .csv
                  <input type="file" accept=".csv,text/csv,text/plain" onChange={handleCsvUpload} className="sr-only" />
                </label>
              </div>
              <textarea
                id="keras-csv"
                rows={4}
                value={kerasCsv}
                onChange={(e) => setKerasCsv(e.target.value)}
                className="bg-slate-950 border border-purple-900/50 rounded-lg p-2.5 text-sm font-mono text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1">
                <label htmlFor="keras-epochs" className="text-sm text-purple-200">Epoci</label>
                <input
                  id="keras-epochs"
                  type="number"
                  min={1}
                  max={200}
                  value={kerasEpochs}
                  onChange={(e) => setKerasEpochs(e.target.value)}
                  className="min-h-[44px] bg-slate-950 border border-purple-900/50 rounded-lg px-3 text-sm text-white"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="keras-predict-x" className="text-sm text-purple-200">Prezicere pentru x =</label>
                <input
                  id="keras-predict-x"
                  type="number"
                  step="any"
                  value={kerasPredictX}
                  onChange={(e) => setKerasPredictX(e.target.value)}
                  className="min-h-[44px] bg-slate-950 border border-purple-900/50 rounded-lg px-3 text-sm text-white"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleTrainKeras()}
              disabled={busy}
              className="min-h-[44px] px-4 bg-pink-600 hover:bg-pink-500 rounded-xl text-sm font-semibold disabled:opacity-50"
            >
              {busy ? "Se antrenează..." : "Antrenează modelul pe date"}
            </button>
            {kerasTrainResult && (
              <div className="bg-slate-950 p-3 rounded-lg border border-pink-500/30 text-sm flex flex-col gap-2">
                <div>Eroare inițială: <strong>{kerasTrainResult.initialLoss}</strong> → finală: <strong>{kerasTrainResult.finalLoss}</strong></div>
                <div>Predicție pentru x = {kerasTrainResult.predictX}: <strong className="text-pink-300">{kerasTrainResult.predictedY}</strong></div>
                <div className="max-h-36 overflow-y-auto border-t border-purple-900/40 pt-2 font-mono text-sm">
                  {kerasTrainResult.lossHistory.map((h) => (
                    <div key={h.epoch} className="flex justify-between">
                      <span>Epoca {h.epoch}</span>
                      <span>loss: {h.loss}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "litert" && (
        <div className="bg-slate-900/60 border border-purple-900/40 rounded-xl p-4 flex flex-col gap-3">
          <h4 className="text-sm font-bold text-emerald-300 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4" aria-hidden="true" /> LiteRT — Pe dispozitiv întâi, server doar ca rezervă
          </h4>
          <p className="text-sm text-purple-200/85">
            Alege un fișier local <code>.task</code> / <code>.litertlm</code> sau un URL HTTPS pentru execuție locală cu{" "}
            <code>@mediapipe/tasks-genai</code>. Dacă nu e disponibil, cererea trece automat pe server și îți arăt exact unde a rulat.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="litert-file" className="text-sm text-purple-200">Fișier model local (.task / .litertlm)</label>
              <input
                id="litert-file"
                type="file"
                accept=".task,.litertlm,.bin"
                onChange={(e) => setLitertModelFile(e.target.files?.[0] || null)}
                className="min-h-[44px] bg-slate-950 border border-purple-900/50 rounded-lg px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="litert-url" className="text-sm text-purple-200">Sau URL HTTPS model local</label>
              <input
                id="litert-url"
                type="url"
                value={litertModelUrl}
                onChange={(e) => setLitertModelUrl(e.target.value)}
                placeholder="https://..."
                className="min-h-[44px] bg-slate-950 border border-purple-900/50 rounded-lg px-3 text-sm text-white"
              />
            </div>
          </div>
          <label htmlFor="litert-prompt" className="text-sm text-purple-200">Prompt</label>
          <textarea
            id="litert-prompt"
            rows={3}
            value={litertPrompt}
            onChange={(e) => setLitertPrompt(e.target.value)}
            className="bg-slate-950 border border-purple-900/50 rounded-xl p-3 text-sm text-white"
          />
          <button
            type="button"
            onClick={() => void handleRunLiteRt()}
            disabled={busy}
            className="self-start min-h-[44px] px-5 bg-emerald-600 hover:bg-emerald-500 rounded-xl text-sm font-semibold disabled:opacity-50"
          >
            {busy ? "Rulează..." : "Rulează LiteRT"}
          </button>
          {litertResult && (
            <div className="p-3 rounded-xl bg-slate-950 border border-emerald-500/40 text-sm flex flex-col gap-2">
              <div className="font-bold text-emerald-300">
                Unde a rulat: {litertResult.ranOn} ({litertResult.latencyMs} ms)
              </div>
              {litertResult.reason && (
                <div className="text-amber-200 text-sm">Motiv trecere pe server: {litertResult.reason}</div>
              )}
              <p className="text-purple-100 whitespace-pre-wrap break-words">{litertResult.output}</p>
            </div>
          )}
        </div>
      )}

      {tab === "magenta_explorer" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-slate-900/60 border border-purple-900/40 rounded-xl p-4 flex flex-col gap-3">
            <h4 className="text-sm font-bold text-amber-300 flex items-center gap-1.5">
              <Music className="w-4 h-4" aria-hidden="true" /> Magenta — Compoziție redabilă Web Audio
            </h4>
            <label htmlFor="magenta-prompt" className="sr-only">Descriere melodie</label>
            <input
              id="magenta-prompt"
              type="text"
              value={musicPrompt}
              onChange={(e) => setMusicPrompt(e.target.value)}
              className="min-h-[44px] bg-slate-950 border border-purple-900/50 rounded-xl px-3 text-sm text-white"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleComposeMelody()}
                disabled={busy}
                className="flex-1 min-h-[44px] px-4 bg-amber-600 hover:bg-amber-500 rounded-xl text-sm font-semibold"
              >
                Compune secvență AI
              </button>
              {composition && (
                <button
                  type="button"
                  onClick={playMelodyWebAudio}
                  className="min-h-[44px] px-4 bg-emerald-600 hover:bg-emerald-500 rounded-xl text-sm font-semibold flex items-center gap-1.5"
                >
                  <Play className="w-4 h-4" aria-hidden="true" /> Redă audio
                </button>
              )}
            </div>
            {composition && (
              <div className="text-sm bg-slate-950 p-3 rounded-lg border border-amber-500/20">
                <div className="font-bold text-amber-300">
                  {composition.title} ({composition.scale} · {composition.bpm} BPM)
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {composition.notes.map((n, idx) => (
                    <span key={idx} className="px-2 py-1 bg-slate-900 rounded border border-slate-700 font-mono text-sm">
                      {n.note} ({Math.round(n.freqHz)}Hz)
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="bg-slate-900/60 border border-purple-900/40 rounded-xl p-4 flex flex-col gap-3">
            <h4 className="text-sm font-bold text-indigo-300 flex items-center gap-1.5">
              <Cpu className="w-4 h-4" aria-hidden="true" /> Model Explorer — Inspector arhitectură
            </h4>
            <button
              type="button"
              onClick={() => void handleInspectWorkspace()}
              disabled={busy}
              className="min-h-[44px] px-4 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-sm font-semibold"
            >
              Inspectează modulele reale din server &amp; SDK
            </button>
            {explorerData && (
              <pre className="text-sm font-mono bg-slate-950 p-3 rounded-lg text-indigo-200 overflow-x-auto max-h-60">
                {JSON.stringify(explorerData, null, 2)}
              </pre>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
