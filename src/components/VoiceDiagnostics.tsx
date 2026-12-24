import React, { useEffect, useState } from "react";
import { Mic, Volume2, Sparkles, RefreshCw, CheckCircle2, AlertCircle } from "lucide-react";

/**
 * Setări → Voce: Diagnostic infrastructură audio (TTS & STT).
 * Prezentat sub formă de casete interactive cu stare în timp real.
 */
export function VoiceDiagnostics() {
  const [st, setSt] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const load = () => {
    setLoading(true);
    setErr("");
    fetch("/api/voice/status")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`cod ${r.status}`))))
      .then((data) => {
        setSt(data);
        setLoading(false);
      })
      .catch((e) => {
        setErr(`Nu pot citi starea vocii (${e.message}).`);
        setLoading(false);
      });
  };

  useEffect(load, []);

  const piper = st?.piper || {};
  const mihaiOk = piper.status === "ready";
  const groqOk = Boolean(st?.groq?.configured);
  const geminiOk = Boolean(st?.gemini?.configured);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-white">Diagnostic motoare vocale pe server</h3>
          <p className="text-xs text-purple-300/70">Starea actuală a sintetizatoarelor și a recunoașterii vocale</p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-purple-200 bg-[#1a1533] border border-purple-800/60 rounded-xl hover:border-purple-400 hover:text-white transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Verifică din nou</span>
        </button>
      </div>

      {err && (
        <div className="p-3 bg-red-950/40 border border-red-500/40 rounded-xl text-xs text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
          <span>{err}</span>
        </div>
      )}

      {st && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
          {/* Casetă 1: Piper TTS (Mihai) */}
          <div className={`p-3.5 rounded-xl border flex flex-col justify-between transition-colors ${
            mihaiOk ? "bg-[#181330] border-emerald-500/40" : "bg-[#16122a] border-amber-500/40"
          }`}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className={`p-2 rounded-lg ${mihaiOk ? "bg-emerald-500/10 text-emerald-400" : "bg-amber-500/10 text-amber-300"}`}>
                  <Volume2 className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">Vocea Mihai</h4>
                  <p className="text-[11px] text-purple-300/70">Piper TTS (Română local)</p>
                </div>
              </div>
              {mihaiOk ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              )}
            </div>
            <p className="mt-2.5 text-xs text-purple-200/90 leading-relaxed">
              {mihaiOk
                ? "Activă și pregătită. Răspunsurile vocale au accent românesc nativ."
                : `În pregătire (${piper.status || "rezervă"}). Temporar se folosește vocea Gemini Live.`}
            </p>
          </div>

          {/* Casetă 2: Groq Whisper STT */}
          <div className={`p-3.5 rounded-xl border flex flex-col justify-between transition-colors ${
            groqOk ? "bg-[#181330] border-emerald-500/40" : "bg-[#16122a] border-purple-800/40"
          }`}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className={`p-2 rounded-lg ${groqOk ? "bg-emerald-500/10 text-emerald-400" : "bg-purple-900/40 text-purple-300"}`}>
                  <Mic className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">Groq Whisper</h4>
                  <p className="text-[11px] text-purple-300/70">Transcriere ultra-rapidă</p>
                </div>
              </div>
              {groqOk ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <span className="text-[11px] text-purple-400/80">Opțional</span>
              )}
            </div>
            <p className="mt-2.5 text-xs text-purple-200/90 leading-relaxed">
              {groqOk
                ? "Configurat. Transcriere în timp real și ascultare în fundal active."
                : "Neconfigurat. Transcrierea folosește Gemini STT ca fallback de încredere."}
            </p>
          </div>

          {/* Casetă 3: Gemini Live & Cloud Audio */}
          <div className={`p-3.5 rounded-xl border flex flex-col justify-between transition-colors col-span-2 sm:col-span-1 ${
            geminiOk ? "bg-[#181330] border-emerald-500/40" : "bg-[#16122a] border-red-500/40"
          }`}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className={`p-2 rounded-lg ${geminiOk ? "bg-emerald-500/10 text-emerald-400" : "bg-red-500/10 text-red-400"}`}>
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">Gemini Live</h4>
                  <p className="text-[11px] text-purple-300/70">Audio bidirecțional cloud</p>
                </div>
              </div>
              {geminiOk ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              )}
            </div>
            <p className="mt-2.5 text-xs text-purple-200/90 leading-relaxed">
              {geminiOk
                ? "Conectat. Permite dialog direct fără latență prin WebSocket securizat."
                : "Lipsește cheia GEMINI_API_KEY pe server."}
            </p>
          </div>
        </div>
      )}

      {st && (
        <div className="flex items-center gap-2 text-xs text-purple-300/60 px-1">
          <span>Rutare TTS: {(st.ttsOrder || []).join(" → ") || "Standard"}</span>
          <span aria-hidden="true">·</span>
          <span>Rutare STT: {(st.sttOrder || []).join(" → ") || "Standard"}</span>
        </div>
      )}
    </div>
  );
}
