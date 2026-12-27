import { useRef, useState } from "react";
import { downloadBlob, safeFileName } from "../lib/doc-export";
import { photosToPdf, shrinkPhoto } from "../lib/photo-tools";
import { qrSvg, wifiText } from "../lib/qr";
import { card, field, ghost, label, primary } from "./ui-kit";

const size = (n: number) => (n > 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

/** Poze în PDF și poze micșorate, pe telefon. */
export function PhotoTools() {
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [name, setName] = useState("Document");
  const [side, setSide] = useState(1600);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    setMsg("Lucrez…");
    try {
      setMsg(await fn());
    } catch (e: any) {
      setMsg(e?.message || "Nu a mers. Încearcă din nou.");
    } finally {
      setBusy(false);
    }
  };
  const move = (i: number, by: number) => setFiles((l) => { const n = [...l]; const [x] = n.splice(i, 1); n.splice(i + by, 0, x!); return n; });
  return (
    <section aria-labelledby="poze-titlu" className={card}>
      <h3 id="poze-titlu" className="font-semibold text-white text-base">Poze în PDF sau mai mici</h3>
      <p className="text-sm text-purple-200/90">Pozele rămân pe telefon.</p>
      <input ref={input} type="file" multiple accept="image/*" aria-label="Poze" className="hidden" onChange={(e) => { const l = [...(e.target.files || [])]; e.target.value = ""; setFiles((p) => [...p, ...l].slice(0, 40)); setMsg(""); }} />
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className={`${files.length ? ghost : primary} self-start`}>{files.length ? "Mai adaugă poze" : "Alege pozele"}</button>
      {files.length > 0 && (
        <>
          <ol className="flex flex-col gap-1 text-sm text-purple-100">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center gap-1">
                <span className="flex-1 min-w-0 break-all">{i + 1}. {f.name} ({size(f.size)})</span>
                {i > 0 && <button type="button" aria-label={`Mută mai sus ${f.name}`} onClick={() => move(i, -1)} className="min-h-[44px] min-w-[44px] text-purple-200"><span aria-hidden="true">↑</span></button>}
                <button type="button" aria-label={`Scoate ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))} className="min-h-[44px] min-w-[44px] text-purple-200"><span aria-hidden="true">✕</span></button>
              </li>
            ))}
          </ol>
          <label className={label}>Numele PDF-ului<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={field} /></label>
          <button type="button" disabled={busy} onClick={() => run(async () => { const n = safeFileName(name); const pdf = await photosToPdf(files, n); await downloadBlob(pdf, `${n}.pdf`); return `${n}.pdf e gata: ${files.length === 1 ? "o pagină" : `${files.length} pagini`}, ${size(pdf.size)}.`; })} className={`${primary} self-start`}>Fă PDF</button>
          <label className={label}>
            Cât de mici
            <select value={side} onChange={(e) => setSide(Number(e.target.value))} className={field}>
              <option value={2400}>Puțin mai mici (bune de tipărit)</option>
              <option value={1600}>Mici (bune de trimis)</option>
              <option value={1000}>Foarte mici</option>
            </select>
          </label>
          <button type="button" disabled={busy} onClick={() => run(async () => { let was = 0; let now = 0; for (const f of files) { const s = await shrinkPhoto(f, side); was += f.size; now += s.size; await downloadBlob(s, s.name); } return now < was ? `Gata: de la ${size(was)} la ${size(now)}.` : "Pozele erau deja mici; le-am lăsat așa."; })} className={`${ghost} self-start`}>Micșorează pozele</button>
        </>
      )}
      <p role="status" className="text-sm text-amber-100 empty:hidden">{msg}</p>
    </section>
  );
}

/** Cod QR pentru un link, un text sau rețeaua Wi-Fi. */
export function QrTool() {
  const [kind, setKind] = useState<"text" | "wifi">("text");
  const [text, setText] = useState("");
  const [net, setNet] = useState("");
  const [pass, setPass] = useState("");
  const [msg, setMsg] = useState("");
  const value = kind === "text" ? text.trim() : net.trim() ? wifiText(net.trim(), pass) : "";
  let svg = "";
  let error = "";
  try {
    if (value) svg = qrSvg(value);
  } catch (e: any) {
    error = e.message;
  }
  const save = async () => {
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace("<svg ", '<svg width="1024" height="1024" '))}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = c.height = 1024;
    const g = c.getContext("2d")!;
    g.imageSmoothingEnabled = false;
    g.drawImage(img, 0, 0, 1024, 1024);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png"));
    if (!blob) throw new Error("Nu am putut salva codul.");
    await downloadBlob(blob, "cod-qr.png");
    setMsg("Codul e salvat.");
  };
  return (
    <section aria-labelledby="qr-titlu" className={card}>
      <h3 id="qr-titlu" className="font-semibold text-white text-base">Cod QR</h3>
      <label className={label}>
        Pentru ce
        <select value={kind} onChange={(e) => { setKind(e.target.value as "text" | "wifi"); setMsg(""); }} className={field}>
          <option value="text">Link sau text</option>
          <option value="wifi">Rețea Wi-Fi</option>
        </select>
      </label>
      {kind === "text" ? (
        <label className={label}>Linkul sau textul<textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} className={field} /></label>
      ) : (
        <>
          <label className={label}>Numele rețelei<input value={net} onChange={(e) => setNet(e.target.value)} className={field} /></label>
          <label className={label}>Parola rețelei<input value={pass} autoComplete="off" onChange={(e) => setPass(e.target.value)} className={field} /></label>
        </>
      )}
      <p role="status" className="text-sm text-amber-100 empty:hidden">{error || msg}</p>
      {svg && (
        <>
          <div role="img" aria-label={kind === "text" ? `Cod QR pentru: ${value.slice(0, 120)}` : `Cod QR pentru rețeaua ${net}`} className="ap-keep-colors w-56 h-56 rounded-xl overflow-hidden bg-white" dangerouslySetInnerHTML={{ __html: svg }} />
          <button type="button" onClick={() => void save().catch((e) => setMsg(e?.message || "Nu am putut salva codul."))} className={`${primary} self-start`}>Salvează codul</button>
        </>
      )}
    </section>
  );
}
