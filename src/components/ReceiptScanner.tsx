import { useRef, useState } from "react";
import { addFinance, fmtLei } from "../lib/finance";
import { recognizeImageLocally } from "../lib/local-ocr";
import { parseReceipt, sameReceipt, type Receipt } from "../lib/receipt";
import { card, field, ghost, label, primary } from "./ui-kit";

const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

/** Bonul fotografiat devine cheltuială în evidența PFA, după ce verifici suma. */
export function ReceiptScanner({ onBeforeSave }: { onBeforeSave: (what: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [r, setR] = useState<(Omit<Receipt, "amount"> & { amount: string; note: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const read = async (file: File) => {
    setBusy(true);
    setR(null);
    setMsg("Citesc bonul…");
    try {
      const { text } = await recognizeImageLocally(file, (p) => setMsg(p.step === "descarc" ? `Descarc modelul de citire: ${p.percent}%` : "Citesc bonul…"));
      const x = parseReceipt(text);
      setR({ ...x, amount: x.amount ? x.amount.toFixed(2).replace(".", ",") : "", date: x.date || today(), note: "" });
      setMsg(x.amount ? `Am citit ${fmtLei(x.amount)}. Verifică înainte să salvezi.${x.date ? "" : " Data nu s-a văzut, am pus-o pe cea de azi."}` : "Nu am văzut totalul. Scrie-l tu.");
    } catch {
      setMsg("Nu am putut citi poza. La prima folosire ai nevoie de internet.");
    } finally {
      setBusy(false);
    }
  };
  const same = r && sameReceipt({ amount: Number(r.amount.replace(/\./g, "").replace(",", ".")), date: r.date });

  return (
    <section aria-labelledby="bon-titlu" className={card}>
      <h3 id="bon-titlu" className="font-semibold text-white text-base">Bon în cheltuieli</h3>
      <p className="text-sm text-purple-200/90">Fă poza bonului, iar suma, data și firma se trec la evidența PFA după ce le verifici. Poza se citește pe telefon.</p>
      <input ref={input} type="file" accept="image/*" aria-label="Poza bonului" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void read(f); }} />
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className={`${primary} self-start`}>{busy ? "Citesc…" : "Alege poza bonului"}</button>
      <p role="status" className="text-sm text-amber-100 empty:hidden">{msg}</p>
      {r && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            try {
              onBeforeSave(`Bonul de la ${r.party || "magazin"}`);
              const saved = addFinance({ kind: "cheltuiala", amount: r.amount, party: r.party, date: r.date, note: [r.note.trim(), r.cif && `CIF ${r.cif}`, "bon"].filter(Boolean).join(", ") });
              if (!saved) return setMsg("Suma nu e bună. Scrie-o ca 45,50.");
              setR(null);
              setMsg(`Trecut la cheltuieli: ${fmtLei(saved.amount)}, ${saved.party.replace(/\.$/, "")}. Păstrează bonul, contabilitatea îl cere.`);
            } catch (err: any) {
              setMsg(err?.message || "Nu am putut salva.");
            }
          }}
        >
          <label className={label}>Suma, în lei<input required inputMode="decimal" value={r.amount} onChange={(e) => setR({ ...r, amount: e.target.value })} className={field} /></label>
          <label className={label}>Data<input required type="date" value={r.date} onChange={(e) => setR({ ...r, date: e.target.value })} className={field} /></label>
          <label className={label}>Firma<input value={r.party} maxLength={120} onChange={(e) => setR({ ...r, party: e.target.value })} className={field} /></label>
          <label className={label}>Pentru ce (opțional)<input value={r.note} maxLength={160} onChange={(e) => setR({ ...r, note: e.target.value })} className={field} /></label>
          {same && <p className="text-sm text-amber-100">Ai deja o cheltuială cu aceeași sumă și dată: {same.party}. Poate e același bon.</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={primary}>Trece la cheltuieli</button>
            <button type="button" onClick={() => { setR(null); setMsg(""); }} className={ghost}>Renunț</button>
          </div>
        </form>
      )}
    </section>
  );
}
