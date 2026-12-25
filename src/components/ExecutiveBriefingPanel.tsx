import React, { useEffect, useState } from "react";
import {
  Sparkles,
  Play,
  Pause,
  RefreshCw,
  Cpu,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";

interface BriefingItem {
  id: string;
  category: string;
  title: string;
  status: "success" | "warning";
  section: string;
}

interface BriefingData {
  greeting: string;
  date: string;
  score: number | null;
  storageMode: string;
  budgetRemainingEur: number;
  budgetSpentEur: number;
  scannIndexedDocs: number;
  items: BriefingItem[];
  recommendations: string[];
}

export const ExecutiveBriefingPanel: React.FC<{ onSelectSection?: (sec: string) => void }> = ({
  onSelectSection,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [loading, setLoading] = useState(true);
  const [aiRefreshing, setAiRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [briefing, setBriefing] = useState<BriefingData | null>(null);

  const loadBriefing = async (withAi = false) => {
    if (withAi) setAiRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/integrations/executive/briefing${withAi ? "?ai=1" : ""}`);
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Nu s-a putut încărca briefing-ul operațional.");
      }
      setBriefing(data.briefing);
    } catch (err: any) {
      setError(err?.message || "Eroare la citirea datelor live de pe server.");
    } finally {
      setLoading(false);
      setAiRefreshing(false);
    }
  };

  useEffect(() => {
    void loadBriefing(false);
  }, []);

  const toggleSpeech = () => {
    if (!briefing) return;
    if (!isPlaying) {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const itemsText = briefing.items.map((i) => `${i.category}: ${i.title}`).join(". ");
        const recText = briefing.recommendations.join(". ");
        const scoreText = briefing.score === null ? "date insuficiente" : `${briefing.score} la sută`;
        const text = `${briefing.greeting} Scor operațional: ${scoreText}. ${itemsText}. Recomandări: ${recText}`;
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = "ro-RO";
        utterance.onend = () => setIsPlaying(false);
        utterance.onerror = () => setIsPlaying(false);
        window.speechSynthesis.speak(utterance);
        setIsPlaying(true);
      }
    } else {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      setIsPlaying(false);
    }
  };

  return (
    <div className="bg-slate-900/90 border border-indigo-500/30 rounded-2xl p-6 text-slate-100 shadow-2xl backdrop-blur-md">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-6 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2 text-indigo-400 text-sm font-semibold tracking-wide uppercase">
            <Sparkles className="w-4 h-4" />
            Director Operațional AI — Briefing Live
          </div>
          <h2 className="text-2xl font-bold text-white mt-1 capitalize">
            {briefing?.date || new Date().toLocaleDateString("ro-RO", { weekday: "long", day: "numeric", month: "long" })}
          </h2>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={toggleSpeech}
            disabled={!briefing}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl font-medium transition-all disabled:opacity-50 ${
              isPlaying
                ? "bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-lg shadow-amber-500/20"
                : "bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-600/20"
            }`}
          >
            {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
            {isPlaying ? "Oprește Narare Audio" : "Ascultă Briefing Audio"}
          </button>
          <button
            type="button"
            onClick={() => void loadBriefing(true)}
            disabled={loading || aiRefreshing}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl transition border border-slate-700 text-xs font-medium disabled:opacity-50"
            title="Actualizează și generează recomandări AI"
          >
            <RefreshCw className={`w-4 h-4 ${loading || aiRefreshing ? "animate-spin" : ""}`} />
            {aiRefreshing ? "Analizez..." : "Sinteză AI"}
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-4 p-3 rounded-xl bg-rose-950/50 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {briefing && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 my-6">
            <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-5 flex items-center justify-between">
              <div>
                <div className="text-slate-400 text-xs uppercase font-medium">Sănătate Operațională</div>
                <div className="text-3xl font-extrabold text-emerald-400 mt-1">
                  {briefing.score === null ? "date insuficiente" : `${briefing.score}%`}
                </div>
                <div className="text-xs text-slate-400 mt-1 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Stocare: {briefing.storageMode}
                </div>
              </div>
              <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <CheckCircle2 className="w-6 h-6" />
              </div>
            </div>

            <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-5 flex items-center justify-between">
              <div>
                <div className="text-slate-400 text-xs uppercase font-medium">Module Monitorizate Live</div>
                <div className="text-3xl font-extrabold text-indigo-400 mt-1">{briefing.items.length}</div>
                <div className="text-xs text-slate-400 mt-1">
                  {briefing.scannIndexedDocs} doc. indexate în ScaNN
                </div>
              </div>
              <div className="w-12 h-12 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                <Cpu className="w-6 h-6" />
              </div>
            </div>

            <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-5 flex items-center justify-between">
              <div>
                <div className="text-slate-400 text-xs uppercase font-medium">Buget AI Rămas (Luna Curentă)</div>
                <div className="text-3xl font-extrabold text-cyan-400 mt-1">
                  {briefing.budgetRemainingEur.toFixed(3)} €
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  Consum real: {briefing.budgetSpentEur.toFixed(4)} €
                </div>
              </div>
              <div className="w-12 h-12 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                <Sparkles className="w-6 h-6" />
              </div>
            </div>
          </div>

          <div className="space-y-3 mb-6">
            <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-2">
              Stare Reală Sisteme &amp; Fluxuri
            </h3>
            {briefing.items.map((item) => (
              <div
                key={item.id}
                className="bg-slate-800/40 hover:bg-slate-800/70 border border-slate-700/50 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 transition"
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`mt-1 p-2 rounded-lg ${
                      item.status === "success"
                        ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                        : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                    }`}
                  >
                    {item.status === "success" ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : (
                      <AlertTriangle className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <span className="inline-block px-2 py-0.5 rounded text-xs font-semibold bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 mb-1">
                      {item.category}
                    </span>
                    <p className="text-slate-200 text-sm font-medium">{item.title}</p>
                  </div>
                </div>
                {onSelectSection && (
                  <button
                    type="button"
                    onClick={() => onSelectSection(item.section)}
                    className="flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300 font-medium bg-indigo-500/10 hover:bg-indigo-500/20 px-3 py-1.5 rounded-lg border border-indigo-500/20 transition self-end sm:self-auto"
                  >
                    Deschide <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="bg-indigo-950/40 border border-indigo-500/20 rounded-xl p-4">
            <h4 className="text-xs font-semibold text-indigo-300 uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> Recomandări Operaționale
            </h4>
            <ul className="space-y-1.5 text-sm text-slate-300">
              {briefing.recommendations.map((rec, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-indigo-400 font-bold">•</span>
                  <span>{rec}</span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
};
