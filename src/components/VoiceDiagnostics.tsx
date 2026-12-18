import React, { useEffect, useState } from "react";

/**
 * Setări → Voce: ce voce și ce transcriere sunt disponibile acum pe server.
 * Dacă vocea Mihai (Piper) nu e pregătită, răspunsurile se citesc cu vocea Gemini (alt accent).
 */
export function VoiceDiagnostics() {
  const [st, setSt] = useState<any>(null);
  const [err, setErr] = useState("");
  const load = () => {
    setErr("");
    fetch("/api/voice/status")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`cod ${r.status}`))))
      .then(setSt)
      .catch((e) => setErr(`Nu pot citi starea vocii (${e.message}).`));
  };
  useEffect(load, []);

  const piper = st?.piper || {};
  const mihaiOk = piper.status === "ready";
  const row = (ok: boolean, label: string, detail: string) => (
    <li className="flex items-start gap-2">
      <span aria-hidden="true" className={ok ? "text-emerald-400" : "text-amber-300"}>{ok ? "●" : "○"}</span>
      <span>
        <span className="font-medium">{label}</span>
        <span className="block text-xs text-purple-300/70">{detail}</span>
      </span>
    </li>
  );

  return (
    <section aria-label="Starea vocii" className="flex flex-col gap-2 pt-2 border-t border-purple-900/40 text-sm text-purple-100">
      <div className="flex items-center justify-between">
        <span className="font-medium">Starea vocii pe server</span>
        <button type="button" onClick={load} className="min-h-[44px] px-3 text-xs text-purple-300 hover:text-white">Verifică din nou</button>
      </div>
      {err && <p role="alert" className="text-xs text-red-300">{err}</p>}
      {st && (
        <ul className="flex flex-col gap-2">
          {row(mihaiOk, "Vocea Mihai (română, pe server)", mihaiOk
            ? "Pregătită: răspunsurile vocale folosesc accentul românesc."
            : `Nu e pregătită${piper.status === "downloading" ? " (se descarcă)" : piper.status === "loading" ? " (se încarcă)" : piper.status === "idle" ? " (pornește la primul răspuns vocal)" : ""}${piper.error ? `: ${String(piper.error).slice(0, 160)}` : ""}. Până atunci răspunsurile se citesc cu vocea Gemini, care poate avea alt accent.`)}
          {row(Boolean(st.groq?.configured), "Transcriere rapidă Groq", st.groq?.configured ? "Configurată." : "Lipsește GROQ_API_KEY: transcrierea merge prin Gemini (mai lent), iar ascultarea în fundal nu pornește.")}
          {row(Boolean(st.gemini?.configured), "Gemini (rezervă și Live)", st.gemini?.configured ? "Configurat." : "Lipsește GEMINI_API_KEY.")}
          <li className="text-xs text-purple-300/70">Ordinea vocilor: {(st.ttsOrder || []).join(" → ") || "—"}; transcriere: {(st.sttOrder || []).join(" → ") || "—"}.</li>
        </ul>
      )}
      <p className="text-xs text-purple-300/60">Butonul rotund (Gemini Live) are vocea lui, aleasă în Setări → Voce; vocea Mihai e pentru „Mesaj vocal” și microfoane.</p>
    </section>
  );
}
