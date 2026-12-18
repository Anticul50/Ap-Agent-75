import { useEffect, useState } from "react";
import { getLocalMode, localAvailable, localGenerate, localStatus, setLocalMode, type LocalMode, type LocalStatus } from "../lib/local-llm";
import { notificationsGranted, notificationsSupported, openNotificationAccess, recentPhoneNotifications } from "../lib/phone-notifications";

const gb = (n: number) => `${(n / 1e9).toFixed(n > 1e9 ? 2 : 1)} GB`;

/** Setări → Asistent: modelul AI de pe telefon (Gemma 4 / Qwen3) și accesul la notificări. */
export function LocalModelSettings() {
  const [st, setSt] = useState<LocalStatus | null>(localStatus());
  const [mode, setMode] = useState<LocalMode>(getLocalMode());
  const [msg, setMsg] = useState("");
  const [test, setTest] = useState("");
  const [testing, setTesting] = useState(false);
  const [notifOk, setNotifOk] = useState(notificationsGranted());

  useEffect(() => {
    if (!localAvailable()) return;
    const t = window.setInterval(() => {
      setSt(localStatus());
      setNotifOk(notificationsGranted());
    }, 2000);
    return () => window.clearInterval(t);
  }, []);

  if (!localAvailable()) {
    return (
      <section aria-label="Modelul de pe telefon" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl text-sm text-purple-100">
        <h3 className="font-semibold text-white">Modelul AI de pe telefon</h3>
        <p className="mt-1 text-purple-300/80">
          Gemma 4 rulează direct pe telefon, fără internet și fără chei, dar doar în aplicația AP Agent pentru Android (versiunea 0.2 sau mai nouă).
        </p>
      </section>
    );
  }

  return (
    <section aria-label="Modelul de pe telefon" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3 text-sm text-purple-100">
      <h3 className="font-semibold text-white">Modelul AI de pe telefon</h3>
      <p className="text-xs text-purple-300/80">
        Merge fără internet și fără chei. Îl folosesc când nu ai internet sau când în cloud nu răspunde niciun model; îți scriu mereu „Răspuns de: … pe telefon”.
        Descarcă-l o dată, pe Wi-Fi.
      </p>

      {st?.models.map((m) => {
        const d = m.download;
        const pct = d && d.total > 0 ? Math.floor((d.done / d.total) * 100) : 0;
        const downloading = d && /descarcă|așteaptă|pauză/.test(d.status) && !m.ready;
        return (
          <div key={m.id} className="border border-purple-900/50 rounded-xl p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-white">{m.label}</span>
              <span className="text-xs text-purple-300">
                {m.ready ? (st.active === m.id ? "pe telefon · folosit" : "pe telefon") : `~${gb(m.approxBytes)}`}
              </span>
            </div>
            {downloading && (
              <div aria-live="polite">
                <div className="h-2 rounded bg-purple-950 overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Descărcare ${m.label}`}>
                  <div className="h-2 bg-purple-500" style={{ width: `${pct}%` }} />
                </div>
                <p className="text-xs mt-1">
                  {d!.status} · {pct}% ({gb(d!.done)} din {d!.total > 0 ? gb(d!.total) : "?"})
                </p>
              </div>
            )}
            {d && /eșuat/.test(d.status) && <p className="text-xs text-amber-200">Descărcarea a eșuat ({d.status}). Încearcă din nou.</p>}
            <div className="flex flex-wrap gap-2">
              {!m.ready && !downloading && (
                <>
                  <button type="button" onClick={() => setMsg(window.APNative?.localModelDownload?.(m.id, false) || "")} className="min-h-[44px] px-3 rounded-xl bg-purple-600 text-white text-xs font-semibold">
                    Descarcă pe Wi-Fi
                  </button>
                  <button type="button" onClick={() => setMsg(window.APNative?.localModelDownload?.(m.id, true) || "")} className="min-h-[44px] px-3 rounded-xl border border-purple-600/60 text-xs">
                    Descarcă acum (și pe date mobile)
                  </button>
                </>
              )}
              {downloading && (
                <button type="button" onClick={() => window.APNative?.localModelCancel?.(m.id)} className="min-h-[44px] px-3 rounded-xl border border-purple-600/60 text-xs">
                  Oprește descărcarea
                </button>
              )}
              {m.ready && st.active !== m.id && (
                <button type="button" onClick={() => window.APNative?.localModelSetActive?.(m.id)} className="min-h-[44px] px-3 rounded-xl bg-purple-600 text-white text-xs font-semibold">
                  Folosește-l
                </button>
              )}
              {m.ready && (
                <button
                  type="button"
                  onClick={() => {
                    if (confirm(`Șterg ${m.label} de pe telefon? Eliberezi ~${gb(m.bytes)}.`)) window.APNative?.localModelDelete?.(m.id);
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-red-500/50 text-xs"
                >
                  Șterge de pe telefon
                </button>
              )}
            </div>
          </div>
        );
      })}

      {msg && (
        <p role="status" className="text-xs text-purple-200">
          {msg}
        </p>
      )}

      <fieldset className="flex flex-col gap-1">
        <legend className="text-xs text-purple-200 mb-1">Când îl folosesc</legend>
        {(
          [
            ["auto", "Automat: doar fără internet sau când cloudul nu răspunde"],
            ["always", "Mereu pe telefon (privat, fără cloud; mai simplu)"],
            ["off", "Niciodată"],
          ] as Array<[LocalMode, string]>
        ).map(([v, label]) => (
          <label key={v} className="flex items-center gap-2 min-h-[44px]">
            <input
              type="radio"
              name="local-mode"
              checked={mode === v}
              onChange={() => {
                setLocalMode(v);
                setMode(v);
              }}
              className="w-5 h-5"
            />
            {label}
          </label>
        ))}
      </fieldset>

      {st?.active && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={testing}
            onClick={async () => {
              setTesting(true);
              setTest("Se încarcă modelul (prima dată durează câteva secunde)…");
              try {
                const r = await localGenerate("Ești AP Agent. Răspunzi în română, într-o propoziție.", "Salut! Spune-mi pe scurt ce poți face fără internet.");
                setTest(`${r.text}\n\n(${r.model}, ${r.backend || "?"}, ${(r.ms / 1000).toFixed(1)} s)`);
              } catch (e: any) {
                setTest(`Eroare: ${e?.message || e}`);
              } finally {
                setTesting(false);
              }
            }}
            className="min-h-[44px] px-3 rounded-xl border border-purple-600/60 text-xs self-start disabled:opacity-50"
          >
            {testing ? "Lucrează…" : "Încearcă modelul"}
          </button>
          {test && <p className="text-xs whitespace-pre-wrap">{test}</p>}
          {st.error && <p className="text-xs text-amber-200">Ultima eroare: {st.error}</p>}
        </div>
      )}

      {notificationsSupported() && (
        <div className="border-t border-purple-900/50 pt-3 flex flex-col gap-2">
          <h4 className="font-semibold text-white">Cine ți-a scris (notificările telefonului)</h4>
          <p className="text-xs text-purple-300/80">
            Cu „Acces la notificări”, agentul vede notificările noi (WhatsApp, SMS, e-mail) și îți spune cine ți-a scris. Rămân doar pe telefon, 48 de ore. Nu răspunde și nu șterge nimic.
          </p>
          <p className="text-xs" aria-live="polite">
            {notifOk ? `Acces dat · ${recentPhoneNotifications(24 * 3600_000).length} notificări în ultimele 24 h` : "Accesul nu e dat încă."}
          </p>
          <button type="button" onClick={openNotificationAccess} className="min-h-[44px] px-3 rounded-xl border border-purple-600/60 text-xs self-start">
            {notifOk ? "Setările de acces la notificări" : "Permite accesul la notificări"}
          </button>
        </div>
      )}
    </section>
  );
}
