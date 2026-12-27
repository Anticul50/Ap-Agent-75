import { useEffect, useRef, useState, type PointerEvent } from "react";
import { field, ghost, label, primary } from "./ui-kit";

const IDEAS = ["Ce văd aici?", "Explică-mi pe scurt", "Citește textul", "Ce ar trebui să fac?"];
type Box = { x: number; y: number; w: number; h: number };

/** O poză sau ecranul telefonului: încercuiești cu degetul partea care te interesează și întrebi. Cercul nu e obligatoriu. */
export function AskImage({ image, title, onAsk, onClose }: { image: Blob; title: string; onAsk: (question: string, files: File[], circled: boolean) => Promise<string>; onClose: () => void }) {
  const [url] = useState(() => URL.createObjectURL(image));
  const [path, setPath] = useState<Array<[number, number]>>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const drawing = useRef(false);
  const img = useRef<HTMLImageElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => {
      URL.revokeObjectURL(url);
      back?.focus?.();
    };
  }, [url]);

  const at = (e: PointerEvent): [number, number] => {
    const r = img.current!.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };
  const region = (): Box | null => {
    if (path.length < 3) return null;
    const xs = path.map((p) => p[0]);
    const ys = path.map((p) => p[1]);
    const pad = 0.02;
    const x = Math.max(0, Math.min(...xs) - pad);
    const y = Math.max(0, Math.min(...ys) - pad);
    const b = { x, y, w: Math.min(1, Math.max(...xs) + pad) - x, h: Math.min(1, Math.max(...ys) + pad) - y };
    return b.w > 0.05 && b.h > 0.03 ? b : null; // o atingere din greșeală nu e un cerc
  };
  const jpeg = async (b: Box, max: number, name: string): Promise<File> => {
    const i = img.current!;
    const w = i.naturalWidth * b.w;
    const h = i.naturalHeight * b.h;
    const k = Math.min(1, max / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    c.getContext("2d")!.drawImage(i, i.naturalWidth * b.x, i.naturalHeight * b.y, w, h, 0, 0, c.width, c.height);
    const out = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.88));
    if (!out) throw new Error("Nu am putut pregăti poza.");
    return new File([out], name, { type: "image/jpeg" });
  };
  const ask = async (question: string) => {
    if (busy) return;
    setBusy(true);
    setMsg("Pregătesc poza…");
    try {
      const r = region();
      const whole = { x: 0, y: 0, w: 1, h: 1 };
      const files = r ? [await jpeg(r, 1600, "partea-incercuita.jpg"), await jpeg(whole, 1200, "toata-poza.jpg")] : [await jpeg(whole, 2000, "poza.jpg")];
      const why = await onAsk(question, files, Boolean(r));
      if (why) setMsg(why);
    } catch (e: any) {
      setMsg(e?.message || "Nu am putut trimite poza.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      ref={box}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-title"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
        if (e.key !== "Tab") return;
        const all = [...(box.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input") || [])];
        const edge = e.shiftKey ? all[0] : all.at(-1);
        if (document.activeElement === edge || (e.shiftKey && document.activeElement === box.current)) {
          e.preventDefault();
          (e.shiftKey ? all.at(-1) : all[0])?.focus();
        }
      }}
      className="fixed inset-0 z-[90] bg-[#0b0914] overflow-y-auto p-4 flex flex-col gap-3 outline-none"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="ai-title" className="text-lg font-bold text-white">{title}</h2>
        <button type="button" onClick={onClose} className={ghost}>Închide</button>
      </div>
      <p className="text-sm text-purple-100">Încercuiește cu degetul partea care te interesează sau întreabă direct despre toată poza.</p>
      <div
        className="relative self-center touch-none select-none"
        onPointerDown={(e) => {
          drawing.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          setPath([at(e)]);
        }}
        onPointerMove={(e) => drawing.current && setPath((p) => [...p, at(e)])}
        onPointerUp={() => void (drawing.current = false)}
        onPointerCancel={() => void (drawing.current = false)}
      >
        <img ref={img} src={url} alt="Poza despre care întrebi" draggable={false} className="max-h-[52vh] max-w-full rounded-xl block" onError={() => setMsg("Nu pot deschide poza. Folosește JPG, PNG sau WebP.")} />
        <svg aria-hidden="true" viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
          {[["#000", 7], ["#facc15", 4]].map(([c, w]) => <polyline key={c} points={path.map((p) => p.join(",")).join(" ")} fill="none" stroke={c as string} strokeWidth={w as number} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
        </svg>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <p role="status" className="text-sm text-amber-100 empty:hidden">{msg || (region() ? "Ai încercuit o parte din poză." : "")}</p>
        {path.length > 0 && <button type="button" onClick={() => setPath([])} className={ghost}>Șterge cercul</button>}
      </div>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(q.trim() || IDEAS[0]!);
        }}
      >
        <label className={label}>Întrebarea ta<input value={q} maxLength={500} placeholder={IDEAS[0]} onChange={(e) => setQ(e.target.value)} className={field} /></label>
        <button type="submit" disabled={busy} className={primary}>{busy ? "Trimit…" : "Întreabă"}</button>
      </form>
      <div className="flex flex-wrap gap-2">{IDEAS.map((i) => <button key={i} type="button" disabled={busy} onClick={() => void ask(i)} className={ghost}>{i}</button>)}</div>
    </div>
  );
}
