import { useEffect, useState } from "react";
import { auth, signInWithGoogle } from "../lib/firebase-client";
import { syncNow } from "../lib/state-sync";

/**
 * Pe Acasă, doar când nu ești conectat: memoria și permisiunile stau atunci numai în acest browser/telefon
 * (previzualizarea AI Studio, aplicația publicată și aplicația Android au fiecare memoria lor).
 * După conectare, se sincronizează singure, la pornire și la 5 minute.
 */
export function MemoryCloudNotice() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => auth.onAuthStateChanged((u) => setSignedIn(Boolean(u))), []);

  if (signedIn !== false) return null;

  return (
    <section aria-label="Memoria agentului" className="bg-amber-950/40 border border-amber-500/40 p-4 rounded-2xl flex flex-col gap-2">
      <p className="text-sm text-amber-100">
        <strong>Memoria și permisiunile stau acum doar pe acest dispozitiv.</strong> Conectează-te o dată cu Google ca agentul să le
        păstreze între sesiuni și pe telefon, web și calculator.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setMsg("");
          try {
            await signInWithGoogle();
            const r = await syncNow("AP Agent");
            setMsg(r ? "Gata: memoria se păstrează și se sincronizează singură." : "Conectat.");
          } catch (e: any) {
            setMsg(e?.message || "Conectarea nu a reușit.");
          } finally {
            setBusy(false);
          }
        }}
        className="min-h-[44px] px-4 rounded-xl bg-amber-500 text-black text-sm font-semibold self-start disabled:opacity-50"
      >
        {busy ? "Mă conectez…" : "Conectează-te cu Google"}
      </button>
      {msg && (
        <p role="status" className="text-xs text-amber-200">
          {msg}
        </p>
      )}
    </section>
  );
}
