import React, { useEffect, useState } from "react";
import { CheckCircle2, Copy, Download, Share2, WifiOff, X } from "lucide-react";
import { useOnlineStatus, usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export function PWAInstallButton({ compact = false, className = "" }: PWAInstallButtonProps) {
  const { canInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);

  if (isInstalled) {
    if (compact) return null;
    return (
      <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-950/60 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
        <span>Instalat ca aplicație (PWA)</span>
      </div>
    );
  }

  if (canInstall) {
    return (
      <button
        type="button"
        onClick={() => void promptInstall()}
        className={`min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-lg inline-flex items-center gap-2 transition-colors ${className}`}
      >
        <Download className="w-4 h-4" aria-hidden="true" />
        <span>Instalează AURA (PWA)</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIosGuide(true)}
          className={`min-h-[40px] px-4 py-2 rounded-xl bg-purple-950/80 border border-purple-700/60 hover:bg-purple-900/70 text-purple-100 text-xs font-semibold inline-flex items-center gap-2 transition-colors ${className}`}
        >
          <Share2 className="w-4 h-4" aria-hidden="true" />
          <span>Instalează pe iOS</span>
        </button>

        {showIosGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Instalare AURA pe iOS"
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div className="w-full max-w-sm bg-[#120f24] border border-purple-700/50 rounded-2xl p-5 flex flex-col gap-3 text-slate-100 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">Instalează AURA pe iPhone / iPad</h3>
                <button
                  type="button"
                  onClick={() => setShowIosGuide(false)}
                  aria-label="Închide ghidul"
                  className="p-1.5 rounded-lg text-purple-300 hover:bg-purple-950"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-xs text-purple-200/85 space-y-2 list-decimal list-inside">
                <li>Deschide AURA în <strong>Safari</strong>.</li>
                <li>Apasă butonul <strong>Share</strong> (pătratul cu săgeată în sus) din bara de jos.</li>
                <li>Selectează <strong>Add to Home Screen</strong> (Adaugă la ecranul principal).</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                className="mt-1 min-h-[40px] rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold"
              >
                Am înțeles
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (compact) return null;

  return (
    <p className="text-xs text-purple-300/80">
      Pentru instalare directă pe desktop/Android, folosește pictograma <strong>Instalează</strong> din bara de adrese a
      browserului (Chrome / Edge / Brave).
    </p>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-amber-950/95 border border-amber-500/50 text-amber-100 text-xs font-semibold shadow-2xl flex items-center gap-2"
    >
      <WifiOff className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
      <span>Mod offline — instrumentele locale AI și cache-ul rămân disponibile.</span>
    </div>
  );
}

export function ShareTargetBanner() {
  const [sharedData, setSharedData] = useState<{ title: string; text: string; url: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const title = (params.get("share_title") || "").trim();
      const text = (params.get("share_text") || "").trim();
      const url = (params.get("share_url") || "").trim();
      if (title || text || url) {
        setSharedData({ title, text, url });
        params.delete("share_title");
        params.delete("share_text");
        params.delete("share_url");
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ""}${window.location.hash}`;
        window.history.replaceState({}, "", nextUrl);
      }
    } catch {}
  }, []);

  if (!sharedData) return null;

  const combined = [sharedData.title, sharedData.text, sharedData.url].filter(Boolean).join("\n");

  const copyShared = async () => {
    try {
      await navigator.clipboard.writeText(combined);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  return (
    <div
      role="region"
      aria-label="Conținut partajat către AURA"
      className="fixed top-4 right-4 z-50 w-full max-w-sm bg-[#120f24] border border-purple-500/60 rounded-2xl p-4 shadow-2xl text-slate-100 flex flex-col gap-2"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-purple-200">
          <Share2 className="w-4 h-4 text-purple-400" aria-hidden="true" />
          <span>Conținut primit prin Share Target</span>
        </div>
        <button
          type="button"
          onClick={() => setSharedData(null)}
          aria-label="Închide notificarea"
          className="p-1 rounded-lg text-purple-300 hover:bg-purple-950"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <p className="text-xs text-purple-100/90 whitespace-pre-wrap break-words max-h-28 overflow-y-auto bg-[#0b0914] p-2.5 rounded-xl border border-purple-900/50">
        {combined}
      </p>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={() => void copyShared()}
          className="min-h-[34px] px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{copied ? "Copiat!" : "Copiază în clipboard"}</span>
        </button>
      </div>
    </div>
  );
}
