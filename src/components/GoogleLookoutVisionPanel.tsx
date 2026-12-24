import React, { useEffect, useRef, useState } from "react";
import {
  Eye,
  Camera,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Volume2,
  Loader2,
  RefreshCw,
  Upload,
  Image as ImageIcon,
} from "lucide-react";

interface LookoutDescription {
  summary: string;
  objectsDetected: string[];
  accessibilityNotes: string[];
  readingText?: string;
  timestamp: string;
}

export function GoogleLookoutVisionPanel() {
  const [loading, setLoading] = useState(false);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [description, setDescription] = useState<LookoutDescription | null>(null);
  const [history, setHistory] = useState<LookoutDescription[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const speakSummary = (text: string) => {
    if ("speechSynthesis" in window && text) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "ro-RO";
      window.speechSynthesis.speak(utterance);
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/integrations/lookout/history")
      .then((r) => r.json())
      .then((d) => {
        if (active && d.ok && Array.isArray(d.scans)) {
          setHistory(d.scans);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = reader.result as string;
      setImagePreview(base64);
      await analyzeImageWithLookoutEngine(base64);
    };
    reader.readAsDataURL(file);
  };

  const analyzeImageWithLookoutEngine = async (base64DataUri: string) => {
    setLoading(true);
    setErrorMessage(null);
    setDescription(null);

    try {
      const pureBase64 = base64DataUri.split(",")[1] || base64DataUri;
      const mimeType = base64DataUri.split(";")[0]?.replace("data:", "") || "image/jpeg";

      const res = await fetch("/api/integrations/lookout/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: pureBase64, mimeType }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Eroare la analizarea imaginii pentru descrierea mediului.");
      }
      setDescription(data.description);
      setHistory((prev) => [data.description, ...prev].slice(0, 15));
      if (data.description?.summary) {
        speakSummary(data.description.summary);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "Eroare la procesarea viziunii computerizate.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      aria-label="Google Lookout & Environment Description"
      className="p-3 sm:p-5 bg-[#0f0b1e] border border-purple-900/50 rounded-2xl flex flex-col gap-4 text-white"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-purple-900/40 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-purple-600 flex items-center justify-center text-white shadow-lg shrink-0">
            <Eye className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <span>Google Lookout (Descrierea Mediului &amp; Scanare)</span>
              <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full bg-indigo-950 text-indigo-300 border border-indigo-800/50">
                Assistive Vision AI
              </span>
            </h3>
            <p className="text-xs text-purple-200/80">
              Descriere audio și vizuală a obiectelor, textului și spațiului înconjurător pentru accesibilitate.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="min-h-[44px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-2 self-start sm:self-auto shadow-md"
        >
          <Camera className="w-4 h-4" />
          <span>Încarcă Imagine / Cadru</span>
        </button>
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleImageUpload}
          accept="image/*"
          className="hidden"
        />
      </div>

      {errorMessage && (
        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Zonă Previzualizare & Status */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-3 bg-[#141029] border border-purple-900/40 rounded-xl flex flex-col items-center justify-center min-h-[220px]">
          {imagePreview ? (
            <div className="relative aspect-video w-full rounded-lg overflow-hidden border border-purple-900/60 bg-black flex items-center justify-center">
              <img src={imagePreview} alt="Mediu înconjurător" className="object-contain w-full h-full" />
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 text-purple-300/70 p-6 text-center">
              <ImageIcon className="w-10 h-10 text-purple-500/60" />
              <span className="text-xs">
                Încarcă o fotografie a camerei, a unui document sau a mediului înconjurător pentru ca Google Lookout să descrie scena.
              </span>
            </div>
          )}
        </div>

        <div className="p-4 bg-[#141029] border border-purple-900/40 rounded-xl flex flex-col gap-3 justify-between">
          <div className="flex flex-col gap-2">
            <span className="text-xs font-bold text-purple-300 uppercase tracking-wider">
              Descriere Spațială &amp; Asistență Vizuală
            </span>

            {loading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-purple-300 text-xs">
                <Loader2 className="w-6 h-6 animate-spin text-purple-400" />
                <span>Analizez mediul înconjurător (Lookout Engine)...</span>
              </div>
            ) : description ? (
              <div className="flex flex-col gap-3">
                <div className="p-3 rounded-lg bg-[#1b1538] border border-purple-900/60 text-xs text-white leading-relaxed">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <p className="font-semibold text-purple-200 flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5 text-indigo-400" />
                      <span>Sinopsis Audio:</span>
                    </p>
                    <button
                      type="button"
                      onClick={() => speakSummary(description.summary)}
                      className="text-[11px] px-2 py-0.5 rounded bg-indigo-950 hover:bg-indigo-900 text-indigo-200 border border-indigo-700/50"
                    >
                      Citește din nou
                    </button>
                  </div>
                  {description.summary}
                </div>

                {description.objectsDetected.length > 0 && (
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-bold text-purple-300">Obiecte &amp; Elemente Identificate:</span>
                    <div className="flex flex-wrap gap-1">
                      {description.objectsDetected.map((obj, i) => (
                        <span key={i} className="text-[10px] px-2 py-0.5 rounded-md bg-purple-950 text-purple-200 border border-purple-800/50">
                          {obj}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {description.accessibilityNotes.length > 0 && (
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-bold text-emerald-300">Note de Accesibilitate &amp; Siguranță:</span>
                    <ul className="text-[11px] text-purple-200/85 list-disc list-inside space-y-0.5">
                      {description.accessibilityNotes.map((note, i) => (
                        <li key={i}>{note}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-purple-300/60">
                Așteptare imagine pentru scanare.
              </div>
            )}
          </div>
        </div>
      </div>

      {history.length > 0 && (
        <div className="flex flex-col gap-2 pt-2 border-t border-purple-900/40">
          <span className="text-xs font-bold text-purple-300 uppercase tracking-wider">
            Scanări Lookout Recente ({history.length})
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {history.slice(0, 4).map((scan, idx) => (
              <button
                key={scan.timestamp + idx}
                type="button"
                onClick={() => setDescription(scan)}
                className="p-2.5 rounded-xl bg-[#141029] hover:bg-[#1b1538] border border-purple-900/40 text-left flex flex-col gap-1"
              >
                <span className="text-xs text-white line-clamp-2">{scan.summary}</span>
                <span className="text-[10px] text-purple-300/70 font-mono">
                  {new Date(scan.timestamp).toLocaleString("ro-RO")}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
