import React, { useEffect, useState } from "react";
import { Mic, Volume2, Sparkles, RefreshCw, CheckCircle2, AlertCircle, Download } from "lucide-react";

/**
 * Setări → Voce: Diagnostic infrastructură audio (TTS & STT).
 * Prezentat sub formă de casete interactive cu stare în timp real.
 */
export function VoiceDiagnostics() {
  const [st, setSt] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [preparing, setPreparing] = useState(false);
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

  const prepareLocal = async () => {
    setPreparing(true);
    setErr("");
    try {
      const r = await fetch("/api/voice/prepare-local", { method: "POST" });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d?.error || `cod ${r.status}`);
      }
      load();
    } catch (e: any) {
      setErr(`Nu pot porni pregătirea modelelor locale (${e.message}).`);
    } finally {
      setPreparing(false);
    }
  };

  useEffect(load, []);

  const piper = st?.piper || {};
  const whisper = st?.whisperLocal || {};
  const mihaiOk = piper.status === "ready";
  const whisperOk = whisper.status === "ready";
  const groqOk = Boolean(st?.groq?.configured);
  const geminiOk = Boolean(st?.gemini?.configured);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">Diagnostic motoare vocale pe server</h3>
          <p className="text-xs text-purple-300/70">Starea actuală a sintetizatoarelor și a recunoașterii vocale</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(!mihaiOk || !whisperOk) && (
            <button
              type="button"
              onClick={() => void prepareLocal()}
              disabled={preparing}
              className="min-h-[44px] flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-100 bg-emerald-950/50 border border-emerald-500/40 rounded-xl hover:border-emerald-400 hover:text-white transition-colors disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{preparing ? "Se pornește..." : "Pregătește modelele locale"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="min-h-[44px] flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-purple-200 bg-[#1a1533] border border-purple-800/60 rounded-xl hover:border-purple-400 hover:text-white transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Verifică din nou</span>
          </button>
        </div>
      </div>

      {err && (
        <div className="p-3 bg-red-950/40 border border-red-500/40 rounded-xl text-xs text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
          <span>{err}</span>
        </div>
      )}

      {st && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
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
                ? "Activă și pregătită. Răspunsurile vocale folosesc vocea locală Mihai."
                : piper.status === "downloading" || piper.status === "loading"
                ? "Se descarcă modelul local Mihai. Până e gata, răspunsul e citit de vocea browserului."
                : `În așteptare (${piper.status || "neîncărcat"}). Se folosește rezerva vocală a browserului până la descărcare.`}
            </p>
          </div>

          {/* Casetă 2: Whisper Local STT */}
          <div className={`p-3.5 rounded-xl border flex flex-col justify-between transition-colors ${
            whisperOk ? "bg-[#181330] border-emerald-500/40" : "bg-[#16122a] border-amber-500/40"
          }`}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className={`p-2 rounded-lg ${whisperOk ? "bg-emerald-500/10 text-emerald-400" : "bg-amber-500/10 text-amber-300"}`}>
                  <Mic className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">Whisper Local</h4>
                  <p className="text-[11px] text-purple-300/70">Sherpa ONNX (gratuit)</p>
                </div>
              </div>
              {whisperOk ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              )}
            </div>
            <p className="mt-2.5 text-xs text-purple-200/90 leading-relaxed">
              {whisperOk
                ? "Activ și pregătit. Recunoașterea vocală rulează local pe server."
                : whisper.status === "downloading" || whisper.status === "loading"
                ? "Se descarcă modelul Whisper (~208 MB) în fundal."
                : `În așteptare (${whisper.status || "neîncărcat"}). Se pregătește la prima comandă sau din butonul de sus.`}
            </p>
          </div>

          {/* Casetă 3: Groq Whisper STT */}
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
                  <p className="text-[11px] text-purple-300/70">Rezervă rapidă în cloud</p>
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
                : "Neconfigurat. Recunoașterea locală folosește Whisper local sau rezerva Gemini STT."}
            </p>
          </div>

          {/* Casetă 4: Gemini Live & Cloud Audio */}
          <div className={`p-3.5 rounded-xl border flex flex-col justify-between transition-colors ${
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
                ? "Disponibil la cerere (limită zilnică 10 min în cloud)."
                : "Lipsește cheia GEMINI_API_KEY pe server."}
            </p>
          </div>
        </div>
      )}

      {st && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-purple-200 px-1">
          <span>Rutare TTS: {(st.ttsOrder || []).join(" → ") || "Standard"}</span>
          <span aria-hidden="true">·</span>
          <span>Rutare STT: {(st.sttOrder || []).join(" → ") || "Standard"}</span>
        </div>
      )}
    </div>
  );
}
