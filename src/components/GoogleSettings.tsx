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
import {
  addGmailAccount,
  listConnectedGmailAccounts,
  removeGmailAccount,
  setActiveGmailAccount,
  type GmailAccountInfo,
} from "../lib/google-workspace-suite";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { Calendar, Mail, HardDrive, CheckCircle2, Clock, RefreshCw, AlertCircle, UserPlus, Trash2 } from "lucide-react";

function when(iso: string, allDay: boolean): string {
  if (!iso) return "";
  const d = new Date(allDay ? `${iso}T00:00:00` : iso);
  const day = d.toLocaleDateString("ro-RO", { weekday: "short", day: "numeric", month: "short" });
  return allDay ? `${day}, toată ziua` : `${day}, ${d.toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" })}`;
}

/** Setări → Google: conectarea Gmail (multi-cont), Google Calendar și Drive prezentate sub formă de casete interactive. */
export function GoogleSettings() {
  const [state, setState] = useState(googleConnected());
  const [gmails, setGmails] = useState<GmailAccountInfo[]>(() => listConnectedGmailAccounts());
  const [cache, setCache] = useState<GoogleCache | null>(readGoogleCache());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const on = () => {
      setState(googleConnected());
      setGmails(listConnectedGmailAccounts());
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
    setGmails(listConnectedGmailAccounts());
    setMsg(r.ok ? `Conectat${r.email ? ` ca ${r.email}` : ""}. Citesc calendarul și e-mailurile…` : r.error);
  };

  const addExtraGmail = async () => {
    setBusy(true);
    setMsg("");
    try {
      const added = await addGmailAccount();
      setGmails(listConnectedGmailAccounts());
      setState(googleConnected());
      setMsg(`Contul Gmail ${added.email} a fost adăugat și activat.`);
      const c = await refreshGoogle();
      setCache(c);
    } catch (e: any) {
      setMsg(e?.message || "Nu am putut adăuga contul Gmail.");
    } finally {
      setBusy(false);
    }
  };

  const switchGmail = async (email: string) => {
    setActiveGmailAccount(email);
    setGmails(listConnectedGmailAccounts());
    setMsg(`Cont activ Gmail schimbat la ${email}. Actualizez mesajele…`);
    setBusy(true);
    const c = await refreshGoogle();
    setBusy(false);
    setCache(c);
  };

  const dropGmail = async (email: string) => {
    removeGmailAccount(email);
    setGmails(listConnectedGmailAccounts());
    setState(googleConnected());
    const c = await refreshGoogle();
    setCache(c);
    setMsg(`Contul Gmail ${email} a fost deconectat.`);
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
    setGmails([]);
    setCache(null);
    setMsg("Deconectat. Agentul nu mai vede Gmail și Calendar.");
  };

  const enabled = googleEnabled();

  return (
    <section aria-label="Google: Gmail și Calendar" className="bg-[#120f24] border border-purple-900/40 p-5 rounded-2xl flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-purple-900/30 pb-3">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Mail className="w-5 h-5 text-purple-400" />
            <span>Google Workspace Suite (Gmail, Calendar, Drive)</span>
          </h3>
          <p className="text-xs text-purple-300/70 mt-0.5">
            Sincronizare securizată cu agenda ta de lucru. Niciun e-mail nu este trimis fără aprobarea ta directă.
          </p>
        </div>
        <div>
          {state.connected ? (
            <span className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-xs font-semibold text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{state.email || "Conectat"}</span>
            </span>
          ) : (
            <span className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-purple-950/60 border border-purple-800/40 text-xs font-semibold text-purple-300">
              <Clock className="w-3.5 h-3.5" />
              <span>{enabled ? "Sesiune expirată" : "Neconectat"}</span>
            </span>
          )}
        </div>
      </div>

      <div className="text-xs text-purple-200/90 leading-relaxed bg-[#181330] p-3.5 rounded-xl border border-purple-900/40" aria-live="polite">
        {state.connected
          ? `Sesiune autorizată pentru contul ${state.email || "tău"}. Tokenul de acces rămâne valid încă ~${state.minutesLeft} min (reînnoire cu un singur clic).`
          : enabled
          ? "Sesiunea OAuth a expirat pentru siguranță. Apasă reconectare pentru a reactiva sincronizarea agendei."
          : "Niciun cont Google autorizat în această sesiune."}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <GoogleSignInButton
          disabled={busy}
          onClick={connect}
          label={state.connected ? "Reconectează cu Google" : "Conectează cont Google"}
        />
        {state.connected && (
          <button
            type="button"
            disabled={busy}
            onClick={addExtraGmail}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-emerald-500/40 bg-emerald-950/40 hover:bg-emerald-900/40 text-emerald-200 text-xs font-semibold transition-colors disabled:opacity-50"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Adaugă alt cont Gmail</span>
          </button>
        )}
        {state.connected && (
          <button
            type="button"
            disabled={busy}
            onClick={refresh}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-purple-500/60 bg-[#181330] hover:bg-purple-900/40 text-purple-100 text-xs font-semibold transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
            <span>Actualizează datele acum</span>
          </button>
        )}
        {enabled && (
          <button
            type="button"
            onClick={disconnect}
            className="px-4 py-2 rounded-xl border border-red-500/40 hover:bg-red-950/40 text-red-200 text-xs font-semibold transition-colors"
          >
            Deconectează
          </button>
        )}
      </div>

      {gmails.length > 0 && (
        <div className="p-3.5 rounded-xl bg-[#181330] border border-purple-900/40 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white">Conturi Gmail conectate ({gmails.length})</span>
            <span className="text-[11px] text-purple-300/75">Selectează contul activ pentru citire &amp; trimitere</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {gmails.map((g) => (
              <div
                key={g.email}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs ${
                  g.isActive
                    ? "bg-purple-900/40 border-purple-400/70 text-white"
                    : "bg-[#120f24] border-purple-900/40 text-purple-200"
                }`}
              >
                <button
                  type="button"
                  onClick={() => void switchGmail(g.email)}
                  className="font-medium hover:underline"
                >
                  {g.email} ({g.minutesLeft}m)
                </button>
                {g.isActive && <span className="text-[10px] text-emerald-300 font-semibold">Activ</span>}
                {(!g.isPrimaryWorkspace || gmails.length > 1) && (
                  <button
                    type="button"
                    onClick={() => void dropGmail(g.email)}
                    aria-label={`Deconectează ${g.email}`}
                    className="text-rose-300 hover:text-rose-200"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {msg && (
        <div className="p-3 bg-purple-950/60 border border-purple-500/40 rounded-xl text-xs text-amber-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
          <span>{msg}</span>
        </div>
      )}

      {enabled && cache && (
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4 mt-1">
          {/* Casetă Evenimente Calendar */}
          <div className="p-3 sm:p-4 rounded-xl border bg-[#181330] border-purple-900/40 flex flex-col gap-2.5">
            <div className="flex items-center justify-between border-b border-purple-900/30 pb-2">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-purple-400" />
                <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                  Agendă 7 zile ({cache.events.length})
                </h4>
              </div>
            </div>

            {cache.events.length === 0 ? (
              <p className="text-xs text-purple-300/70 py-4 text-center">Nicio întâlnire programată.</p>
            ) : (
              <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
                {cache.events.slice(0, 8).map((e) => (
                  <div key={e.id} className="p-2.5 rounded-lg bg-[#120f24] border border-purple-900/30 text-xs flex flex-col gap-0.5">
                    <span className="text-[11px] font-mono text-purple-300 font-medium">
                      {when(e.start, e.allDay)}
                    </span>
                    <span className="font-semibold text-white">{e.title}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Casetă E-mailuri necitite */}
          <div className="p-3 sm:p-4 rounded-xl border bg-[#181330] border-purple-900/40 flex flex-col gap-2.5">
            <div className="flex items-center justify-between border-b border-purple-900/30 pb-2">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-purple-400" />
                <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                  E-mailuri recente ({cache.unreadTotal})
                </h4>
              </div>
            </div>

            {cache.mail.length === 0 ? (
              <p className="text-xs text-purple-300/70 py-4 text-center">Toate e-mailurile sunt citite.</p>
            ) : (
              <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
                {cache.mail.slice(0, 8).map((m) => (
                  <div key={m.id} className="p-2.5 rounded-lg bg-[#120f24] border border-purple-900/30 text-xs flex flex-col gap-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white truncate">{m.subject}</span>
                    </div>
                    <span className="text-[11px] text-purple-300/70 truncate">{m.from}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <details className="text-xs text-purple-300/80 mt-1">
        <summary className="cursor-pointer py-1 text-purple-300 hover:text-white flex items-center gap-1">
          <span>Ghid de configurare a accesului Google Cloud & OAuth</span>
        </summary>
        <p className="mt-2 p-3 rounded-xl bg-[#0e0b1c] border border-purple-900/40 text-[11px] text-purple-200/90 leading-relaxed">
          În proiectul tău Google Cloud trebuie activate API-urile: „Gmail API”, „Google Calendar API” și „Google Drive API”. Asigură-te că adresa ta de e-mail este adăugată pe ecranul de consimțământ OAuth ca utilizator autorizat de test.
        </p>
      </details>
    </section>
  );
}
