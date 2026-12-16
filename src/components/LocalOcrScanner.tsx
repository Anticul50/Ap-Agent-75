import React, { useState } from "react";
import { FileText, Cpu, Check, AlertCircle, RefreshCw, Sparkles } from "lucide-react";
import { recognizeImageLocally, type LocalOcrResult } from "../lib/local-ocr";

interface LocalOcrScannerProps {
  onExtractedText: (text: string) => void;
  onClose: () => void;
}

export function LocalOcrScanner({ onExtractedText, onClose }: LocalOcrScannerProps) {
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<LocalOcrResult | null>(null);
  const [error, setError] = useState("");

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setScanning(true);
    setProgress(15);
    setError("");
    setResult(null);

    try {
      setProgress(40);
      const res = await recognizeImageLocally(file);
      setProgress(100);
      setResult(res);
      if (res.text) {
        onExtractedText(res.text);
      }
    } catch (err: any) {
      setError(err?.message || "Eroare la scanarea documentului.");
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="w-full max-w-lg bg-[#120f24] border border-purple-900/50 rounded-3xl p-6 flex flex-col gap-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-purple-900/30 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-600 flex items-center justify-center text-white shadow-md">
              <Cpu className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-white text-base">Scanner OCR Local (Tesseract.js)</h3>
              <p className="text-xs text-purple-300/70">Procesare 100% offline în browser · Română &amp; Engleză</p>
            </div>
          </div>
          <button onClick={onClose} className="text-purple-400 hover:text-white p-1">
            ✕
          </button>
        </div>

        {!result && !scanning && (
          <div className="flex flex-col items-center justify-center border-2 border-dashed border-purple-800/50 rounded-2xl p-8 text-center bg-[#181333]">
            <FileText className="w-12 h-12 text-purple-400 mb-3" />
            <h4 className="text-sm font-semibold text-white mb-1">Încarcă o poză sau un document scanat</h4>
            <p className="text-xs text-purple-300/70 mb-4">Facturi, contracte, acte — extragere instantanee fără internet</p>
            <label className="px-5 py-2.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-semibold cursor-pointer shadow-lg shadow-purple-600/20">
              Selectează fișier
              <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
            </label>
          </div>
        )}

        {scanning && (
          <div className="flex flex-col items-center justify-center py-10 gap-3">
            <RefreshCw className="w-8 h-8 text-purple-400 animate-spin" />
            <p className="text-sm font-medium text-white">Se analizează documentul local...</p>
            <div className="w-full bg-purple-950 rounded-full h-2 overflow-hidden border border-purple-800/40">
              <div className="bg-purple-500 h-full transition-all duration-300" style={{ width: `${progress}%` }} />
            </div>
          </div>
        )}

        {result && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-500/30 px-3 py-2 rounded-xl">
              <span className="flex items-center gap-1.5 font-semibold">
                <Check className="w-4 h-4" />
                Scanare reușită ({Math.round(result.confidence)}% încredere)
              </span>
              <span>{result.lines.length} rânduri extrase</span>
            </div>

            <div className="max-h-60 overflow-y-auto bg-[#181333] border border-purple-900/50 rounded-2xl p-4 text-xs text-purple-100 whitespace-pre-wrap font-mono leading-relaxed">
              {result.text}
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setResult(null)}
                className="px-4 py-2 bg-[#181333] hover:bg-purple-900/40 border border-purple-800/40 text-purple-200 rounded-xl text-xs font-medium"
              >
                Scanează altul
              </button>
              <button
                onClick={() => {
                  onExtractedText(result.text);
                  onClose();
                }}
                className="px-5 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-purple-600/20 flex items-center gap-1.5"
              >
                <Sparkles className="w-4 h-4" />
                <span>Trimite textul în chat</span>
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </div>
  );
}
