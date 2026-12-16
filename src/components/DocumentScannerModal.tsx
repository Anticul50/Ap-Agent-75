import React, { useEffect, useRef, useState } from "react";
import {
  Camera,
  X,
  Upload,
  Search,
  CheckCircle2,
  AlertCircle,
  RotateCw,
  ScanLine,
  Zap,
  FileText,
} from "lucide-react";

interface ScannedEntity {
  cui?: string;
  companyName?: string;
  iban?: string;
  totalRon?: number;
  issueDate?: string;
  rawText: string;
  confidence?: number;
}

interface DocumentScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectCui: (cui: string) => void;
}

export function DocumentScannerModal({
  isOpen,
  onClose,
  onSelectCui,
}: DocumentScannerModalProps) {
  const [streamActive, setStreamActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [ocrError, setOcrError] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [scannedResult, setScannedResult] = useState<ScannedEntity | null>(null);
  const [showRawText, setShowRawText] = useState(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      void startCamera();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isOpen, facingMode]);

  const startCamera = async () => {
    setCameraError("");
    setOcrError("");
    setScannedResult(null);
    stopCamera();

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera nu este suportată în acest browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
      }
      setStreamActive(true);
    } catch (err: any) {
      console.warn("Eroare acces cameră:", err);
      setCameraError(
        err?.name === "NotAllowedError"
          ? "Accesul la cameră a fost refuzat. Permite camera din setările browserului."
          : "Nu am putut inițializa camera video. Poți încărca o fotografie sau factură."
      );
      setStreamActive(false);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setStreamActive(false);
  };

  const runServerOcr = async (imageBase64: string, mimeType: string) => {
    setAnalyzing(true);
    setOcrError("");
    setScannedResult(null);

    try {
      const res = await fetch("/api/scan-document", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64, mimeType }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Eroare la scanarea OCR a documentului.");
      }

      setScannedResult({
        cui: data.cui,
        companyName: data.companyName,
        iban: data.iban,
        totalRon: data.totalRon,
        issueDate: data.issueDate,
        rawText: data.rawText || "",
        confidence: data.confidence,
      });
    } catch (err: any) {
      setOcrError(err?.message || "Nu am putut analiza imaginea.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCaptureFrame = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setOcrError("Nu s-a putut captura cadrul video.");
      return;
    }

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
    void runServerOcr(dataUrl, "image/jpeg");
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        void runServerOcr(reader.result, file.type || "image/jpeg");
      } else {
        setOcrError("Nu s-a putut citi fișierul imagine.");
      }
    };
    reader.onerror = () => {
      setOcrError("Eroare la citirea fișierului încărcat.");
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="bg-[#120f24] border border-purple-800/60 rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-purple-900/40 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-purple-600/30 border border-purple-500/40 flex items-center justify-center text-purple-300">
              <Camera className="w-4 h-4 text-purple-300" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                Scanner Documente &amp; CUI
              </h3>
              <span className="text-[10px] text-purple-300/70">
                OCR Real Multimodal (Facturi, Certificate ONRC, CUI)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {streamActive && (
              <button
                type="button"
                onClick={() => setFacingMode((f) => (f === "environment" ? "user" : "environment"))}
                className="p-2 rounded-xl bg-[#1a1533] text-purple-300 hover:text-white border border-purple-900/50 transition-colors"
                title="Comută camera"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-[#1a1533] text-purple-400 hover:text-white border border-purple-900/50 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="overflow-y-auto flex-1 flex flex-col">
          {/* Camera Viewport / Frame */}
          <div className="relative bg-black aspect-4/3 flex items-center justify-center overflow-hidden shrink-0">
            {streamActive ? (
              <>
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-8 border-2 border-purple-400/60 rounded-2xl pointer-events-none flex items-center justify-center">
                  <div className="w-full h-0.5 bg-gradient-to-r from-transparent via-purple-400 to-transparent animate-pulse" />
                  <span className="absolute bottom-2 text-[10px] font-mono text-purple-200/80 bg-black/60 px-2 py-0.5 rounded">
                    Încadrează CUI-ul, IBAN-ul sau factura
                  </span>
                </div>
              </>
            ) : (
              <div className="p-6 text-center flex flex-col items-center gap-3">
                <ScanLine className="w-12 h-12 text-purple-400/50" />
                {cameraError ? (
                  <p className="text-xs text-rose-300 max-w-xs">{cameraError}</p>
                ) : (
                  <p className="text-xs text-purple-300/70">Camera video se inițializează...</p>
                )}
              </div>
            )}

            {analyzing && (
              <div className="absolute inset-0 bg-black/70 backdrop-blur-xs flex flex-col items-center justify-center gap-2 text-white">
                <Zap className="w-6 h-6 text-purple-400 animate-bounce" />
                <span className="text-xs font-mono">Extragem CUI-ul și datele fiscale prin OCR...</span>
              </div>
            )}

            <canvas ref={canvasRef} className="hidden" />
          </div>

          {/* Capture Controls */}
          <div className="p-4 bg-[#181433] flex items-center justify-between gap-3 border-t border-purple-900/40">
            <label className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#120f24] border border-purple-800/50 text-purple-300 hover:text-white text-xs font-medium cursor-pointer transition-colors">
              <Upload className="w-3.5 h-3.5" />
              <span>Încarcă Imagine</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileUpload}
              />
            </label>

            {streamActive && (
              <button
                type="button"
                onClick={handleCaptureFrame}
                disabled={analyzing}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 shadow-lg shadow-purple-600/30 transition-all"
              >
                <Camera className="w-4 h-4" />
                <span>Scanează Acum</span>
              </button>
            )}
          </div>

          {/* OCR Error */}
          {ocrError && (
            <div className="mx-4 mt-3 mb-4 p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{ocrError}</span>
            </div>
          )}

          {/* Scanned Result Card */}
          {scannedResult && (
            <div className="p-4 bg-purple-950/40 border-t border-purple-800/40 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Date Identificate prin OCR
                </span>
                {scannedResult.cui && (
                  <span className="text-xs font-mono font-bold text-white bg-purple-900/70 px-2.5 py-1 rounded-lg border border-purple-700/60">
                    CUI: {scannedResult.cui}
                  </span>
                )}
              </div>

              {scannedResult.companyName && (
                <div className="text-xs text-white font-semibold">
                  Companie: {scannedResult.companyName}
                </div>
              )}

              {scannedResult.iban && (
                <div className="text-xs font-mono text-purple-200">
                  IBAN: {scannedResult.iban}
                </div>
              )}

              <div className="flex flex-wrap gap-3 text-xs text-purple-200">
                {typeof scannedResult.totalRon === "number" && (
                  <span>Sumă totală: {scannedResult.totalRon.toLocaleString("ro-RO")} RON</span>
                )}
                {scannedResult.issueDate && (
                  <span>Data: {scannedResult.issueDate}</span>
                )}
              </div>

              {scannedResult.rawText && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowRawText((v) => !v)}
                    className="text-[11px] text-purple-300 hover:text-white flex items-center gap-1"
                  >
                    <FileText className="w-3 h-3" />
                    <span>{showRawText ? "Ascunde textul OCR brut" : "Vezi textul OCR extras"}</span>
                  </button>
                  {showRawText && (
                    <pre className="mt-1.5 p-2.5 rounded-xl bg-[#0e0b1d] border border-purple-900/50 text-[11px] text-purple-200 whitespace-pre-wrap max-h-32 overflow-y-auto font-mono">
                      {scannedResult.rawText}
                    </pre>
                  )}
                </div>
              )}

              {scannedResult.cui ? (
                <button
                  type="button"
                  onClick={() => {
                    onSelectCui(scannedResult.cui!);
                    onClose();
                  }}
                  className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-md mt-1"
                >
                  <Search className="w-4 h-4" />
                  <span>Analizează CUI {scannedResult.cui} în AP Hunter</span>
                </button>
              ) : (
                <p className="text-xs text-amber-300 bg-amber-950/40 p-2 rounded-lg border border-amber-800/40">
                  Nu s-a putut distinge un CUI valid în imagine. Încearcă o fotografie mai clară cu zona CUI/CIF.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
