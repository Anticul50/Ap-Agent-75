import React, { useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Globe,
  MapPin,
  Mic,
  Navigation,
  RefreshCw,
  Share2,
  Volume2,
  Wifi,
  Loader2,
} from "lucide-react";

/**
 * Native Browser & Device Capabilities Dashboard (Zero API keys, zero external cost).
 * Exposes live status and quick interactive controls for all 14 native browser/PWA features.
 */
export function NativeCapabilitiesPanel() {
  const [online, setOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);
  const [batteryLevel, setBatteryLevel] = useState<number | null>(null);
  const [charging, setCharging] = useState<boolean | null>(null);
  const [connectionType, setConnectionType] = useState<string>("unknown");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState("");
  const [clipboardStatus, setClipboardStatus] = useState<string | null>(null);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [fullscreenActive, setFullscreenActive] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [speakingTest, setSpeakingTest] = useState(false);

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    setSpeechSupported(typeof window !== "undefined" && "speechSynthesis" in window);
    setFullscreenActive(Boolean(document.fullscreenElement));

    const nav = navigator as any;
    if (nav?.getBattery) {
      nav.getBattery().then((bat: any) => {
        setBatteryLevel(Math.round(bat.level * 100));
        setCharging(bat.charging);
        bat.addEventListener("levelchange", () => setBatteryLevel(Math.round(bat.level * 100)));
        bat.addEventListener("chargingchange", () => setCharging(bat.charging));
      }).catch(() => {});
    }

    if (nav?.connection) {
      setConnectionType(nav.connection.effectiveType || nav.connection.type || "unknown");
      nav.connection.addEventListener("change", () => {
        setConnectionType(nav.connection.effectiveType || nav.connection.type || "unknown");
      });
    }

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const handleGetLocation = () => {
    setGeoError(null);
    if (!navigator.geolocation) {
      setGeoError("Geolocația nu este suportată de acest browser.");
      return;
    }
    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGeoLoading(false);
      },
      (err) => {
        setGeoError(err.message || "Nu am putut obține locația.");
        setGeoLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleCopyClipboard = async () => {
    try {
      await navigator.clipboard.writeText(copiedText || "AP Agent — Native Capabilities Active.");
      setClipboardStatus("Copiat în clipboard cu succes!");
      setTimeout(() => setClipboardStatus(null), 3000);
    } catch {
      setClipboardStatus("Nu am putut copia în clipboard.");
    }
  };

  const handleWebShare = async () => {
    if (!navigator.share) {
      setShareStatus("Web Share API nu este suportat pe acest dispozitiv.");
      return;
    }
    try {
      await navigator.share({
        title: "AP Agent",
        text: "Descoperă AP Agent cu 16 tehnologii Google și capabilități native integrate.",
        url: window.location.href,
      });
      setShareStatus("Partajat cu succes!");
      setTimeout(() => setShareStatus(null), 3000);
    } catch {
      // user cancelled share
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setFullscreenActive(true);
      } else {
        await document.exitFullscreen();
        setFullscreenActive(false);
      }
    } catch {}
  };

  const handleTestSpeech = () => {
    if (!speechSupported) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance("AP Agent funcționează nativ și offline în browserul tău.");
    utterance.lang = "ro-RO";
    utterance.onstart = () => setSpeakingTest(true);
    utterance.onend = () => setSpeakingTest(false);
    utterance.onerror = () => setSpeakingTest(false);
    window.speechSynthesis.speak(utterance);
  };

  return (
    <section
      aria-label="Capabilități Native & Browser"
      className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4"
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <span>Capabilități Native &amp; Browser (0 API Keys, 0 Costuri)</span>
          </h3>
          <p className="text-xs text-purple-200/75 mt-0.5">
            14 funcții native ale browserului și dispozitivului integrate direct în AP Agent, funcționale offline și pe mobil.
          </p>
        </div>
        <span className="text-xs font-semibold px-2.5 py-1 rounded-full border bg-emerald-950/60 text-emerald-300 border-emerald-500/30">
          Nativ &amp; Gratuit
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Network & Connection */}
        <div className="p-3.5 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs text-purple-300 font-bold">
            <span className="flex items-center gap-1.5">
              <Wifi className="w-4 h-4 text-emerald-400" />
              Rețea &amp; Conexiune
            </span>
            <span className={online ? "text-emerald-300" : "text-rose-300"}>{online ? "Online" : "Offline"}</span>
          </div>
          <p className="text-xs text-purple-200/80">
            Tip conexiune efectivă: <strong className="text-white uppercase">{connectionType}</strong>
          </p>
          <p className="text-xs text-purple-300/70">
            {online ? "Google Workbox gestionează cache-ul offline PWA." : "Funcționează în modul offline din cache."}
          </p>
        </div>

        {/* Battery & Power */}
        <div className="p-3.5 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs text-purple-300 font-bold">
            <span className="flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-indigo-400" />
              Baterie &amp; Alimentare
            </span>
            <span className="text-white">{batteryLevel !== null ? `${batteryLevel}%` : "Indisponibil"}</span>
          </div>
          <p className="text-xs text-purple-200/80">
            Stare încărcare: <strong className="text-white">{charging ? "Se încarcă (AC)" : "Pe baterie"}</strong>
          </p>
          <p className="text-xs text-purple-300/70">API nativ Battery Status Manager.</p>
        </div>

        {/* Geolocation */}
        <div className="p-3.5 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs text-purple-300 font-bold">
            <span className="flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-emerald-400" />
              Geolocație GPS
            </span>
            <button
              type="button"
              disabled={geoLoading}
              onClick={handleGetLocation}
              className="text-xs text-purple-300 hover:text-white underline inline-flex items-center gap-1"
            >
              {geoLoading && <Loader2 className="w-3 h-3 animate-spin" />}
              <span>Obține</span>
            </button>
          </div>
          {coords ? (
            <p className="text-xs font-mono text-emerald-300">
              Lat: {coords.lat.toFixed(5)}, Lng: {coords.lng.toFixed(5)}
            </p>
          ) : (
            <p className="text-xs text-purple-200/80">Nicio coordonată solicitată încă.</p>
          )}
          {geoError && <p className="text-xs text-rose-300">{geoError}</p>}
        </div>
      </div>

      {/* Interactive Native Controls */}
      <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
        <h4 className="text-sm font-bold text-white">Acțiuni &amp; Teste Native</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
          <div className="flex flex-col gap-1.5 bg-[#120f24] p-3 rounded-xl border border-purple-900/40">
            <span className="text-xs font-bold text-purple-200">Clipboard API</span>
            <input
              type="text"
              value={copiedText}
              onChange={(e) => setCopiedText(e.target.value)}
              placeholder="Text de copiat..."
              aria-label="Text de copiat în clipboard"
              className="bg-[#16122d] border border-purple-900/60 rounded-lg px-2.5 py-1.5 text-xs text-white"
            />
            <button
              type="button"
              onClick={handleCopyClipboard}
              className="min-h-[40px] rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copiază</span>
            </button>
            {clipboardStatus && <span className="text-[11px] text-emerald-300">{clipboardStatus}</span>}
          </div>

          <div className="flex flex-col gap-1.5 bg-[#120f24] p-3 rounded-xl border border-purple-900/40">
            <span className="text-xs font-bold text-purple-200">Web Share API</span>
            <p className="text-[11px] text-purple-300/80">Partajează aplicația sau linkul curent nativ.</p>
            <div className="mt-auto">
              <button
                type="button"
                onClick={handleWebShare}
                className="w-full min-h-[40px] rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Partajează</span>
              </button>
              {shareStatus && <span className="block text-[11px] text-emerald-300 mt-1">{shareStatus}</span>}
            </div>
          </div>

          <div className="flex flex-col gap-1.5 bg-[#120f24] p-3 rounded-xl border border-purple-900/40">
            <span className="text-xs font-bold text-purple-200">Fullscreen &amp; Media</span>
            <p className="text-[11px] text-purple-300/80">Activează mod ecran complet nativ.</p>
            <div className="mt-auto">
              <button
                type="button"
                onClick={toggleFullscreen}
                className="w-full min-h-[40px] rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{fullscreenActive  ? "Ieși din Fullscreen" : "Full Screen"}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 bg-[#120f24] p-3 rounded-xl border border-purple-900/40">
            <span className="text-xs font-bold text-purple-200">SpeechSynthesis (TTS)</span>
            <p className="text-[11px] text-purple-300/80">Sinteză vocală nativă offline.</p>
            <div className="mt-auto">
              <button
                type="button"
                disabled={!speechSupported || speakingTest}
                onClick={handleTestSpeech}
                className="w-full min-h-[40px] rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {speakingTest ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Volume2 className="w-3.5 h-3.5" />}
                <span>Test Vocal</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
