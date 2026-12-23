import { useEffect, useState } from "react";

type Status = { mode: "firebase" | "disk" | "error"; error: string; blocked?: string; files: Array<{ name: string; savedAt: string; pending: boolean; error: string }> };

/** Setări → Confidențialitate: unde stau datele serverului (WhatsApp, e-Factura, licitații, automatizări, sarcini). */
export function ServerDataStatus() {
  const [status, setStatus] = useState<Status | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/storage/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setStatus)
      .catch(() => setFailed(true));
  }, []);

  const last = status?.files.map((f) => f.savedAt).filter(Boolean).sort().pop();
  return (
    <section aria-label="Datele serverului" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-2 text-sm text-purple-100">
      <h3 className="font-semibold text-white">Datele serverului</h3>
      <p className="text-xs text-purple-300/85">Mesajele WhatsApp, e-Factura, licitațiile, automatizările, sarcinile echipei și spațiul de lucru.</p>
      <p role="status" className="text-xs">
        {failed && "Nu am putut întreba serverul."}
        {!failed && !status && "Verific…"}
        {status?.mode === "firebase" &&
          `Păstrate în Firebase${last ? `; ultima verificare: ${new Date(last).toLocaleString("ro-RO", { dateStyle: "short", timeStyle: "short" })}` : ""}.`}
        {status?.mode === "disk" && (status.blocked || "Doar pe discul serverului: se pot pierde la republicare sau repornire.")}
        {status?.mode === "error" && `Nu ajung în Firebase; stau pe discul serverului și reîncerc. Motiv: ${status.error}`}
      </p>
    </section>
  );
}
