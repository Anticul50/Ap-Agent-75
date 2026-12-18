import { useEffect, useState } from "react";
import {
  connectGoogle,
  disconnectGoogle,
  googleConnected,
  googleEnabled,
  readGoogleCache,
  refreshGoogle,
  type GoogleCache,
} from "../lib/google-workspace";

function when(iso: string, allDay: boolean): string {
  if (!iso) return "";
  const d = new Date(allDay ? `${iso}T00:00:00` : iso);
  const day = d.toLocaleDateString("ro-RO", { weekday: "short", day: "numeric", month: "short" });
  return allDay ? `${day}, toată ziua` : `${day}, ${d.toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" })}`;
}

/** Setări → Google: conectarea Gmail + Calendar și ce vede agentul. */
export function GoogleSettings() {
  const [state, setState] = useState(googleConnected());
  const [cache, setCache] = useState<GoogleCache | null>(readGoogleCache());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const on = () => {
      setState(googleConnected());
      setCache(readGoogleCache());
    };
    window.addEventListener("ap-google-updated", on);
    return () => window.removeEventListener("ap-google-updated", on);
  }, []);

  const connect = async () => {
    setBusy(true);
    setMsg("");
    const r = await connectGoogle();
    setBusy(false);
    setState(googleConnected());
    setMsg(r.ok ? `Conectat${r.email ? ` ca ${r.email}` : ""}. Citesc calendarul și e-mailurile…` : r.error);
  };

  const refresh = async () => {
    setBusy(true);
    const c = await refreshGoogle();
    setBusy(false);
    setCache(c);
    setMsg(c?.error ? c.error : "Actualizat.");
  };

  const disconnect = () => {
    disconnectGoogle();
    setState(googleConnected());
    setCache(null);
    setMsg("Deconectat. Agentul nu mai vede Gmail și Calendar.");
  };

  const enabled = googleEnabled();

  return (
    <section aria-label="Google: Gmail și Calendar" className="bg-[#120f24] border border-purple-900/40 p-5 rounded-2xl flex flex-col gap-4">
      <div>
        <h3 className="text-base font-bold text-white">Gmail, Google Calendar și Drive</h3>
        <p className="text-sm text-purple-200/80 mt-1">
          Agentul vede agenda pe 7 zile, e-mailurile necitite din ultimele 7 zile și pe cele la care aștepți răspuns; caută și citește documente din Drive (doar citire). Poate adăuga întâlniri, poate pregăti
          ciorne și poate <strong>trimite</strong> e-mailuri. <strong>Înainte de orice trimitere îți citește destinatarul și textul și așteaptă „da”-ul tău.</strong>
        </p>
      </div>

      <div className="text-sm text-purple-100" aria-live="polite">
        {state.connected
          ? `Conectat${state.email ? `: ${state.email}` : ""}. Accesul mai ține aproximativ ${state.minutesLeft} min; apoi apeși din nou „Conectează”.`
          : enabled
          ? "Accesul a expirat (ține o oră, din siguranță). Apasă „Conectează” ca să-l reînnoiești."
          : "Neconectat."}
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={connect} className="min-h-[44px] px-4 rounded-xl bg-purple-600 text-white text-sm font-semibold disabled:opacity-50">
          {state.connected ? "Reconectează" : "Conectează Google"}
        </button>
        {state.connected && (
          <button type="button" disabled={busy} onClick={refresh} className="min-h-[44px] px-4 rounded-xl border border-purple-500/60 text-purple-100 text-sm font-semibold disabled:opacity-50">
            Actualizează acum
          </button>
        )}
        {enabled && (
          <button type="button" onClick={disconnect} className="min-h-[44px] px-4 rounded-xl border border-red-400/50 text-red-200 text-sm font-semibold">
            Deconectează
          </button>
        )}
      </div>

      {msg && (
        <p role="status" className="text-sm text-amber-200">
          {msg}
        </p>
      )}

      {enabled && cache && (
        <div className="flex flex-col gap-4">
          <div>
            <h4 className="text-sm font-bold text-white">Următoarele 7 zile</h4>
            {cache.events.length === 0 ? (
              <p className="text-sm text-purple-300/80">Nimic programat.</p>
            ) : (
              <ul className="mt-1 flex flex-col gap-1">
                {cache.events.slice(0, 12).map((e) => (
                  <li key={e.id} className="text-sm text-purple-100">
                    <span className="text-purple-300">{when(e.start, e.allDay)}</span> · {e.title}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h4 className="text-sm font-bold text-white">Necitite ({cache.unreadTotal})</h4>
            {cache.mail.length === 0 ? (
              <p className="text-sm text-purple-300/80">Niciun e-mail necitit în ultimele 7 zile.</p>
            ) : (
              <ul className="mt-1 flex flex-col gap-2">
                {cache.mail.map((m) => (
                  <li key={m.id} className="text-sm text-purple-100">
                    <div className="font-semibold">{m.subject}</div>
                    <div className="text-purple-300/80 text-xs">{m.from}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <details className="text-xs text-purple-300/80">
        <summary className="cursor-pointer min-h-[44px] flex items-center">Dacă Google refuză accesul</summary>
        <p className="mt-1">
          În proiectul Google Cloud al aplicației trebuie pornite „Gmail API”, „Google Calendar API” și „Google Drive API”, iar contul tău adăugat ca
          utilizator de test pe ecranul de consimțământ OAuth. În aplicația Android fereastra Google poate să nu se deschidă;
          conectează-te din browser sau din aplicația de calculator.
        </p>
      </details>
    </section>
  );
}
