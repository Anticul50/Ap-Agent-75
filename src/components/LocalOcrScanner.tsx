import { useEffect, useRef, useState } from "react";
import { FileText } from "lucide-react";
import { ocrModelsReady, recognizeImageLocally, type LocalOcrResult, type OcrProgress } from "../lib/local-ocr";

/** Meniu → Instrumente: textul dintr-o poză, citit pe telefon. */
export function LocalOcrScanner({ onSendToChat }: { onSendToChat: (text: string) => void }) {
  const [progress, setProgress] = useState<OcrProgress | null>(null);
  const [result, setResult] = useState<LocalOcrResult | null>(null);
  const [message, setMessage] = useState("");
  const [ready, setReady] = useState(true);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => void ocrModelsReady().then(setReady), []);

  const read = async (file: File) => {
    setResult(null);
    setMessage("");
    setProgress({ step: "citesc" });
    try {
      const res = await recognizeImageLocally(file, setProgress);
      if (res.text) setResult(res);
      else setMessage("Nu am găsit text în poză. Încearcă mai aproape și cu lumină bună.");
      setReady(await ocrModelsReady());
    } catch {
      setMessage("Nu am putut citi poza. La prima folosire ai nevoie de internet.");
    } finally {
      setProgress(null);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result!.text);
      setMessage("Text copiat.");
    } catch {
      setMessage("Nu am putut copia. Ține apăsat pe text și alege „Copiază”.");
    }
  };

  const button = "min-h-[44px] px-4 rounded-xl text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400";
  return (
    <section aria-labelledby="ocr-titlu" className="bg-[#120f24] border border-purple-900/40 p-5 rounded-2xl flex flex-col gap-4 text-sm text-purple-100">
      <div>
        <h3 id="ocr-titlu" className="font-semibold text-white text-base">Text din poze</h3>
        <p className="text-purple-300/85">
          Facturi, acte, bonuri, afișe. Poza se citește pe telefon și nu pleacă nicăieri.
          {!ready && " Prima dată se descarcă 31 MB, deci e bine să fii pe Wi-Fi."}
        </p>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void read(file);
        }}
      />
      <button type="button" disabled={Boolean(progress)} onClick={() => input.current?.click()} className={`${button} self-start bg-purple-700 hover:bg-purple-600 text-white disabled:opacity-60 inline-flex items-center gap-2`}>
        <FileText className="w-4 h-4" aria-hidden="true" />
        {result ? "Alege altă poză" : "Alege o poză"}
      </button>
      <p role="status" className="empty:hidden">
        {progress ? (progress.step === "descarc" ? `Descarc modelul de citire: ${progress.percent}%` : "Citesc textul…") : message}
      </p>
      {result && (
        <>
          <textarea
            aria-label="Textul citit"
            value={result.text}
            onChange={(e) => setResult({ ...result, text: e.target.value })}
            rows={Math.min(14, result.text.split("\n").length + 1)}
            className="w-full bg-[#181330] border border-purple-800/60 rounded-xl p-3 text-sm text-white leading-relaxed focus-visible:outline-2 focus-visible:outline-amber-400"
          />
          <p className="text-xs text-purple-300/85">Verifică cifrele înainte să le folosești. Siguranța citirii: {result.confidence}% ({result.engine}).</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => onSendToChat(result.text)} className={`${button} bg-purple-700 hover:bg-purple-600 text-white`}>Pune textul în chat</button>
            <button type="button" onClick={() => void copy()} className={`${button} bg-[#181330] border border-purple-800/60 text-purple-100`}>Copiază</button>
          </div>
        </>
      )}
    </section>
  );
}
