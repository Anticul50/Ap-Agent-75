import { useEffect, useState } from "react";
import { bigFiles, readPhoneStatus, size, statusText, type BigFile } from "../lib/phone-controls";
import { onNativeEvent } from "../platform/native-bridge";
import { card, ghost, primary } from "./ui-kit";

/** Instrumente: cum stă telefonul și ce ocupă loc. Ștergerea o confirmi în fereastra Android. */
export function PhoneHealth() {
  const n = window.APNative;
  const [s, setS] = useState(readPhoneStatus);
  const [files, setFiles] = useState<BigFile[] | null>(null);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState("");
  const load = () => {
    const l = bigFiles();
    setFiles(l);
    setPick(new Set());
    if (!l.length) setMsg("Nu am găsit poze, videouri sau sunete mari.");
  };
  useEffect(() => onNativeEvent((ev) => {
    if (ev.type === "deleted") {
      setMsg(ev.ok ? "Le-am șters." : "Nu am șters nimic.");
      setS(readPhoneStatus());
      if (ev.ok) load();
    } else if (ev.type === "media_access" && window.APNative?.mediaAccess?.("files")) load();
  }), []);
  if (!n) return null;
  const chosen = (files || []).filter((f) => pick.has(f.uri));
  return (
    <section aria-labelledby="st-titlu" className={card}>
      <h3 id="st-titlu" className="font-semibold text-white text-base">Starea telefonului</h3>
      {!s ? (
        <p className="text-sm text-amber-100">Instalează versiunea nouă a aplicației Android.</p>
      ) : (
        <>
          <p className="text-base text-white">{statusText(s)}.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => (n.mediaAccess?.("files") ? load() : setMsg(n.askMediaAccess?.("files") || ""))} className={primary}>Arată fișierele mari</button>
            <button type="button" onClick={() => setMsg(n.openStorageManager?.() || "")} className={ghost}>Deschide curățarea telefonului</button>
          </div>
        </>
      )}
      <p role="status" className="text-sm text-amber-100 empty:hidden">{msg}</p>
      {files && files.length > 0 && (
        <fieldset className="flex flex-col gap-1">
          <legend className="text-sm text-purple-100 mb-1">Alege ce nu mai vrei</legend>
          {files.map((f) => (
            <label key={f.uri} className="min-h-[44px] flex items-center gap-3 text-base text-white">
              <input type="checkbox" checked={pick.has(f.uri)} onChange={(e) => setPick((p) => { const x = new Set(p); e.target.checked ? x.add(f.uri) : x.delete(f.uri); return x; })} className="w-6 h-6 shrink-0" />
              <span className="min-w-0"><span className="block break-words">{f.name}</span><span className="text-sm text-purple-100">{f.kind}, {size(f.size)}, {new Date(f.at).toLocaleDateString("ro-RO")}</span></span>
            </label>
          ))}
          {chosen.length > 0 && <button type="button" onClick={() => setMsg(n.deleteFiles?.(JSON.stringify(chosen.map((f) => f.uri))) || "Confirmă în fereastra telefonului.")} className="min-h-[44px] px-4 rounded-xl text-sm font-semibold bg-red-700 text-white self-start mt-2">Șterge {chosen.length === 1 ? "fișierul ales" : `cele ${chosen.length} alese`} ({size(chosen.reduce((a, f) => a + f.size, 0))})</button>}
        </fieldset>
      )}
    </section>
  );
}
