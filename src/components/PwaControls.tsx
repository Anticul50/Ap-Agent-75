import React, { useState } from "react";
import { Download, Smartphone, WifiOff, Share, X } from "lucide-react";
import { useOnlineStatus, usePWAInstall } from "../hooks/use-pwa";

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [showInstructions, setShowInstructions] = useState(false);

  if (isInstalled) return null;

  const isIos =
    typeof navigator !== "undefined" &&
    /iphone|ipad|ipod/i.test(navigator.userAgent);

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) return;
    } else {
      setShowInstructions(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`flex items-center gap-1.5 rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 ${
          compact
            ? "px-2.5 py-1 text-xs bg-indigo-950/50 border-indigo-500/40 text-indigo-100 hover:bg-indigo-900/50"
            : "px-3 py-1.5 text-xs bg-indigo-950/60 border-indigo-500/40 text-indigo-100 hover:bg-indigo-900/60 font-semibold"
        }`}
        title="Instalează aplicația nativ pe telefon sau desktop"
      >
        <Download className="w-3.5 h-3.5 text-indigo-200" aria-hidden="true" />
        <span>Instalează Aplicația</span>
      </button>

      {showInstructions && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Instalare AP Agent pe Dispozitiv"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
        >
          <div className="bg-[#120f24] border border-purple-700/60 rounded-2xl max-w-sm w-full p-5 shadow-2xl flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-white font-bold text-sm">
                <Smartphone className="w-4 h-4 text-indigo-300" aria-hidden="true" />
                <span>Instalare AP Agent pe Dispozitiv</span>
              </div>
              <button
                type="button"
                aria-label="Închide instrucțiunile de instalare"
                onClick={() => setShowInstructions(false)}
                className="text-purple-200 hover:text-white p-1 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {isIos ? (
              <div className="text-xs text-purple-100 space-y-2 leading-relaxed">
                <p>Pe iPhone / iPad (Safari):</p>
                <p className="flex items-center gap-1.5 bg-[#1a1533] p-2.5 rounded-xl border border-purple-800/40">
                  <Share className="w-4 h-4 text-indigo-200 shrink-0" aria-hidden="true" />
                  <span>Apasă butonul Share și alege „Add to Home Screen”.</span>
                </p>
              </div>
            ) : (
              <div className="text-xs text-purple-100 space-y-2 leading-relaxed">
                <p>Pe Android (Samsung Galaxy A34 / Chrome) sau Desktop:</p>
                <p className="bg-[#1a1533] p-2.5 rounded-xl border border-purple-800/40">
                  Deschide meniul browserului (⋮) și apasă „Install app” / „Add to Home screen” pentru a instala AP Agent ca aplicație nativă cu acces offline.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowInstructions(false)}
              className="w-full py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
            >
              Am înțeles
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 left-4 z-40 flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-950/90 border border-amber-500/50 text-amber-200 text-xs font-semibold shadow-lg">
      <WifiOff className="w-3.5 h-3.5 text-amber-400" />
      <span>Mod Offline Activ — Datele locale sunt protejate</span>
    </div>
  );
}
