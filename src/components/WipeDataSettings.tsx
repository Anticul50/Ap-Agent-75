import { useState } from "react";

/**
 * Confidențialitate: ștergerea tuturor datelor AP Agent de pe acest dispozitiv (GDPR, dreptul la ștergere).
 * Șterge stocarea locală a aplicației și bazele IndexedDB. Datele din cloud (sincronizare) rămân până le ștergi din cont.
 */
export function WipeDataSettings() {
  const [step, setStep] = useState<0 | 1>(0);
  const [msg, setMsg] = useState("");

  const wipe = async () => {
    try {
      const keys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k) keys.push(k);
      }
      keys.forEach((k) => localStorage.removeItem(k));
      try {
        sessionStorage.clear();
      } catch {}
      const idb: any = indexedDB as any;
      if (idb && typeof idb.databases === "function") {
        const dbs = await idb.databases();
        await Promise.all((dbs || []).map((d: any) => d?.name && new Promise((r) => {
          const req = indexedDB.deleteDatabase(d.name);
          req.onsuccess = req.onerror = req.onblocked = () => r(null);
        })));
      }
      try {
        (window as any).APNative?.clearNotifications?.();
      } catch {}
      setMsg("Gata. Repornesc aplicația…");
      setTimeout(() => location.reload(), 1200);
    } catch (e: any) {
      setMsg(`Nu am putut șterge tot: ${e?.message || e}`);
    }
  };

  return (
    <section aria-label="Ștergerea datelor" className="bg-[#120f24] border border-red-900/50 p-4 rounded-2xl flex flex-col gap-2 text-sm text-purple-100">
      <h3 className="font-semibold text-white">Șterge toate datele de pe acest dispozitiv</h3>
      <p className="text-xs text-purple-300/85">
        Șterge memoria agentului, conversațiile, task-urile, mementourile, financiarul, permisiunile, setările și notificările păstrate.
        Modelul AI descărcat rămâne (îl ștergi din Setări → Asistent). Datele sincronizate în cloud și datele serverului (WhatsApp, e-Factura, licitații) rămân.
      </p>
      {step === 0 ? (
        <button type="button" onClick={() => setStep(1)} className="min-h-[44px] px-4 rounded-xl border border-red-500/60 text-red-200 text-xs font-semibold self-start">
          Șterge toate datele…
        </button>
      ) : (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Confirmă ștergerea">
          <p className="text-xs text-red-200 w-full" role="alert">
            Sigur? Nu se poate anula.
          </p>
          <button type="button" onClick={wipe} className="min-h-[44px] px-4 rounded-xl bg-red-700 text-white text-xs font-semibold">
            Da, șterge tot
          </button>
          <button type="button" onClick={() => setStep(0)} className="min-h-[44px] px-4 rounded-xl border border-purple-600/60 text-xs">
            Nu, renunț
          </button>
        </div>
      )}
      {msg && <p role="status" className="text-xs text-amber-200">{msg}</p>}
    </section>
  );
}
