import React, { useState } from "react";
import { Download, FileText, Printer } from "lucide-react";
import { downloadBlob, markdownToDocx, printAsPdf, safeFileName } from "../lib/doc-export";

/** „Word”, „Text” și „PDF” pentru un răspuns lung sau un rezultat de lucru. */
export function ExportButtons({ title, text }: { title: string; text: string }) {
  const [msg, setMsg] = useState("");
  const name = safeFileName(title);
  const btn = "min-h-[44px] px-3 rounded-xl border border-purple-800/50 text-xs flex items-center gap-1.5 text-purple-200 hover:text-white";
  return (
    <div className="flex flex-wrap items-center gap-2 mt-1" aria-label="Descarcă">
      <button
        type="button"
        className={btn}
        onClick={async () => {
          try {
            await downloadBlob(await markdownToDocx(title, text), `${name}.docx`);
            if (window.APNative?.saveFile) setMsg("Salvat în Descărcări, dosarul AP Agent.");
          } catch {
            setMsg("Nu am putut face documentul Word.");
          }
        }}
      >
        <FileText className="w-4 h-4" aria-hidden="true" /> Word
      </button>
      <button type="button" className={btn} onClick={() => void downloadBlob(new Blob([`# ${title}\n\n${text}\n`], { type: "text/markdown" }), `${name}.md`).then(() => window.APNative?.saveFile && setMsg("Salvat în Descărcări, dosarul AP Agent."), (e) => setMsg(e.message))}>
        <Download className="w-4 h-4" aria-hidden="true" /> Text
      </button>
      <button type="button" className={btn} onClick={() => !printAsPdf(title, text) && setMsg("Browserul a blocat fereastra; descarcă în Word.")}>
        <Printer className="w-4 h-4" aria-hidden="true" /> PDF
      </button>
      {msg && <span role="status" className="text-xs text-amber-200">{msg}</span>}
    </div>
  );
}
