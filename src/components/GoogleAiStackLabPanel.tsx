import React, { useEffect, useState } from "react";
import {
  Cpu,
  Search,
  Plus,
  Music,
  Play,
  Layers,
  Activity,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";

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
  const [tab, setTab] = useState<"scann" | "jax_keras" | "magenta_explorer">("scann");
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

  // JAX & Keras
  const [jaxA, setJaxA] = useState("2");
  const [jaxB, setJaxB] = useState("-8");
  const [jaxC, setJaxC] = useState("10");
  const [jaxResult, setJaxResult] = useState<any>(null);
  const [kerasDim, setKerasDim] = useState("256");
  const [kerasResult, setKerasResult] = useState<any>(null);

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
      setNotice(`Document indexat cu vector Gemini (${data.dims} dimensiuni) și salvat în Firestore.`);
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

  const handleRunJax = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/integrations/ai-stack/jax/optimize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ a: Number(jaxA), b: Number(jaxB), c: Number(jaxC), initialX: 10, lr: 0.05, steps: 80 }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Eroare JAX.");
      setJaxResult(data.result);
    } catch (err: any) {
      setError(err?.message || "Eroare JAX.");
    } finally {
      setBusy(false);
    }
  };

  const handleAnalyzeKeras = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/integrations/ai-stack/keras/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          modelName: "AP-Intent-Net",
          inputDim: Number(kerasDim) || 256,
          layers: [
            { type: "Dense", units: 128 },
            { type: "Attention" },
            { type: "Dropout" },
            { type: "Dense", units: 16 },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Eroare Keras.");
      setKerasResult(data.analysis);
    } catch (err: any) {
      setError(err?.message || "Eroare Keras.");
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
    <div className="bg-[#0f0b1e] border border-purple-900/50 rounded-2xl p-5 text-white flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-purple-900/40 pb-4">
        <div>
          <h3 className="text-base font-bold flex items-center gap-2">
            <Cpu className="w-5 h-5 text-indigo-400" />
            Google AI Stack &amp; Creative Lab (ScaNN · JAX · Keras · Magenta · Model Explorer)
          </h3>
          <p className="text-xs text-purple-200/80 mt-0.5">
            Indexare vectorială reală (gemini-embedding-2), optimizare gradient, calcul parametri rețea și sinteză audio Web Audio.
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {[
            { id: "scann", label: `ScaNN (${scannCount})` },
            { id: "jax_keras", label: "JAX & Keras" },
            { id: "magenta_explorer", label: "Magenta & Explorer" },
          ].map((t) => (
            <button
              type="button"
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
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
        <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {tab === "scann" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form onSubmit={handleIndexDoc} className="bg-slate-900/60 border border-purple-900/40 rounded-xl p-4 flex flex-col gap-3">
            <h4 className="text-xs font-bold uppercase text-indigo-300 flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Indexează Document în ScaNN + Firestore
            </h4>
            <input
              type="text"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder="Titlu document / clauză / procedură..."
              className="bg-slate-950 border border-purple-900/50 rounded-xl px-3 py-2 text-xs text-white"
            />
            <select
              value={docCategory}
              onChange={(e) => setDocCategory(e.target.value)}
              className="bg-slate-950 border border-purple-900/50 rounded-xl px-3 py-2 text-xs text-white"
            >
              <option value="legal">Legislație / Contracte</option>
              <option value="accesibilitate">Accesibilitate WCAG / APS</option>
              <option value="financiar">Financiar / e-Factura</option>
              <option value="tehnic">Arhitectură / Cod</option>
            </select>
            <textarea
              rows={3}
              value={docContent}
              onChange={(e) => setDocContent(e.target.value)}
              placeholder="Conținut real de indexat semantic..."
              className="bg-slate-950 border border-purple-900/50 rounded-xl px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              disabled={busy || !docTitle.trim() || !docContent.trim()}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              Indexează cu gemini-embedding-2
            </button>
          </form>

          <div className="bg-slate-900/60 border border-purple-900/40 rounded-xl p-4 flex flex-col gap-3">
            <h4 className="text-xs font-bold uppercase text-indigo-300 flex items-center gap-1.5">
              <Search className="w-4 h-4" /> Căutare Semantică ScaNN ({scannCount} doc.)
            </h4>
            <form onSubmit={handleScannSearch} className="flex gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Întrebare sau cuvinte cheie..."
                className="flex-1 bg-slate-950 border border-purple-900/50 rounded-xl px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                disabled={busy || !searchQuery.trim()}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-500 rounded-xl text-xs font-semibold disabled:opacity-50"
              >
                Caută
              </button>
            </form>
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {scannHits.map((h) => (
                <div key={h.id} className="p-3 bg-slate-950/80 border border-purple-900/30 rounded-lg text-xs">
                  <div className="flex justify-between items-center">
                    <span className="font-semibold text-white">{h.metadata.title}</span>
                    <span className="text-emerald-400 font-mono">scor: {h.score}</span>
                  </div>
                  <p className="text-purple-200/75 mt-1">{h.metadata.content}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "jax_keras" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-slate-900/60 border border-purple-900/40 rounded-xl p-4 flex flex-col gap-3">
            <h4 className="text-xs font-bold uppercase text-cyan-300 flex items-center gap-1.5">
              <Activity className="w-4 h-4" /> Optimizare Gradient Numerică (f(x) = ax² + bx + c)
            </h4>
            <div className="grid grid-cols-3 gap-2">
              <input value={jaxA} onChange={(e) => setJaxA(e.target.value)} placeholder="a" className="bg-slate-950 border border-purple-900/50 rounded-lg px-2 py-1.5 text-xs" />
              <input value={jaxB} onChange={(e) => setJaxB(e.target.value)} placeholder="b" className="bg-slate-950 border border-purple-900/50 rounded-lg px-2 py-1.5 text-xs" />
              <input value={jaxC} onChange={(e) => setJaxC(e.target.value)} placeholder="c" className="bg-slate-950 border border-purple-900/50 rounded-lg px-2 py-1.5 text-xs" />
            </div>
            <button type="button" onClick={() => void handleRunJax()} disabled={busy} className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 rounded-xl text-xs font-semibold">
              Calculează Minimul (Gradient Descent)
            </button>
            {jaxResult && (
              <pre className="text-[11px] font-mono bg-slate-950 p-3 rounded-lg text-cyan-200 overflow-x-auto">
                {JSON.stringify(jaxResult, null, 2)}
              </pre>
            )}
          </div>

          <div className="bg-slate-900/60 border border-purple-900/40 rounded-xl p-4 flex flex-col gap-3">
            <h4 className="text-xs font-bold uppercase text-pink-300 flex items-center gap-1.5">
              <Layers className="w-4 h-4" /> Calculator Parametri &amp; Memorie Keras
            </h4>
            <input
              type="number"
              value={kerasDim}
              onChange={(e) => setKerasDim(e.target.value)}
              placeholder="Dimensiune intrare (ex: 256)"
              className="bg-slate-950 border border-purple-900/50 rounded-lg px-3 py-1.5 text-xs"
            />
            <button type="button" onClick={() => void handleAnalyzeKeras()} disabled={busy} className="px-4 py-2 bg-pink-600 hover:bg-pink-500 rounded-xl text-xs font-semibold">
              Analizează Rețea Neurală (Dense → Attention → Dropout → Dense)
            </button>
            {kerasResult && (
              <pre className="text-[11px] font-mono bg-slate-950 p-3 rounded-lg text-pink-200 overflow-x-auto">
                {JSON.stringify(kerasResult, null, 2)}
              </pre>
            )}
          </div>
        </div>
      )}

      {tab === "magenta_explorer" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-slate-900/60 border border-purple-900/40 rounded-xl p-4 flex flex-col gap-3">
            <h4 className="text-xs font-bold uppercase text-amber-300 flex items-center gap-1.5">
              <Music className="w-4 h-4" /> Magenta — Compoziție Redabilă Web Audio
            </h4>
            <input
              type="text"
              value={musicPrompt}
              onChange={(e) => setMusicPrompt(e.target.value)}
              className="bg-slate-950 border border-purple-900/50 rounded-xl px-3 py-2 text-xs text-white"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleComposeMelody()}
                disabled={busy}
                className="flex-1 px-4 py-2 bg-amber-600 hover:bg-amber-500 rounded-xl text-xs font-semibold"
              >
                Compune Secvență AI
              </button>
              {composition && (
                <button
                  type="button"
                  onClick={playMelodyWebAudio}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 rounded-xl text-xs font-semibold flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5" /> Redă Audio
                </button>
              )}
            </div>
            {composition && (
              <div className="text-xs bg-slate-950 p-3 rounded-lg border border-amber-500/20">
                <div className="font-bold text-amber-300">
                  {composition.title} ({composition.scale} · {composition.bpm} BPM)
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {composition.notes.map((n, idx) => (
                    <span key={idx} className="px-2 py-0.5 bg-slate-900 rounded border border-slate-700 font-mono text-[10px]">
                      {n.note} ({Math.round(n.freqHz)}Hz)
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="bg-slate-900/60 border border-purple-900/40 rounded-xl p-4 flex flex-col gap-3">
            <h4 className="text-xs font-bold uppercase text-indigo-300 flex items-center gap-1.5">
              <Cpu className="w-4 h-4" /> Model Explorer — Inspector Arhitectură Proiect
            </h4>
            <button
              type="button"
              onClick={() => void handleInspectWorkspace()}
              disabled={busy}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-xs font-semibold"
            >
              Inspectează Modulele Reale din Server &amp; SDK
            </button>
            {explorerData && (
              <pre className="text-[11px] font-mono bg-slate-950 p-3 rounded-lg text-indigo-200 overflow-x-auto max-h-60">
                {JSON.stringify(explorerData, null, 2)}
              </pre>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
