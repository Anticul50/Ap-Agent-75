import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  FileDown,
  Gauge,
  Globe,
  Loader2,
  Search,
  Share2,
  WifiOff,
  X,
  Youtube,
} from "lucide-react";
import { useOnlineStatus, usePWAInstall } from "../hooks/usePWAInstall";
import { auth } from "../lib/firebase-client";
import { saveBusinessArchiveRecord } from "../modules/ap-google-expansion/business-archive-firestore";
import { downloadAccessibleReportHtml } from "../modules/ap-google-expansion/accessible-report-export";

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
        className={`min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-lg inline-flex items-center gap-2 transition-colors ${className}`}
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
          className={`min-h-[44px] px-4 py-2 rounded-xl bg-purple-950/80 border border-purple-700/60 hover:bg-purple-900/70 text-purple-100 text-xs font-semibold inline-flex items-center gap-2 transition-colors ${className}`}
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
                  className="p-1.5 rounded-lg text-purple-200 hover:bg-purple-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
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
                className="mt-1 min-h-[44px] rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold"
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
      <span>Mod offline — linkurile partajate se salvează automat în coada locală.</span>
    </div>
  );
}

// ============================================================================
// ENHANCEMENT #5: Smart PWA Share Target Auto-Router & Offline Queue
// ============================================================================

interface SharedPayload {
  id: string;
  title: string;
  text: string;
  url: string;
  detectedType: "youtube" | "website" | "text";
  detectedUrl: string;
  receivedAt: string;
}

const OFFLINE_QUEUE_KEY = "aura_pwa_share_queue_v1";

function extractUrlFromShared(url: string, text: string): string {
  const direct = url.trim();
  if (/^https?:\/\//i.test(direct)) return direct;
  const match = text.match(/\bhttps?:\/\/[^\s<>"')]+/i);
  return match ? match[0].replace(/[.,;!?]+$/, "") : "";
}

function isYoutubeLink(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
    return host === "youtube.com" || host === "youtu.be" || host === "music.youtube.com";
  } catch {
    return false;
  }
}

function classifySharedPayload(title: string, text: string, url: string): SharedPayload {
  const detectedUrl = extractUrlFromShared(url, text);
  const detectedType: SharedPayload["detectedType"] = detectedUrl
    ? isYoutubeLink(detectedUrl)
      ? "youtube"
      : "website"
    : "text";
  return {
    id: `sh-${Date.now().toString(36)}`,
    title,
    text,
    url,
    detectedType,
    detectedUrl,
    receivedAt: new Date().toISOString(),
  };
}

function readOfflineQueue(): SharedPayload[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
  } catch {
    return [];
  }
}

function writeOfflineQueue(items: SharedPayload[]): void {
  try {
    if (items.length === 0) localStorage.removeItem(OFFLINE_QUEUE_KEY);
    else localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items.slice(0, 12)));
  } catch {}
}

export function ShareTargetBanner() {
  const isOnline = useOnlineStatus();
  const [sharedData, setSharedData] = useState<SharedPayload | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<SharedPayload[]>(() => readOfflineQueue());
  const [copied, setCopied] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<{
    title: string;
    summary: string;
    details: string;
    intentLabel: string;
    sourceUrl: string;
    archiveCategory: "youtube" | "audit_wcag" | "cercetare" | "general";
  } | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const title = (params.get("share_title") || "").trim();
      const text = (params.get("share_text") || "").trim();
      const url = (params.get("share_url") || "").trim();
      if (title || text || url) {
        const classified = classifySharedPayload(title, text, url);
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          const next = [classified, ...readOfflineQueue()];
          writeOfflineQueue(next);
          setOfflineQueue(next);
        }
        setSharedData(classified);
        params.delete("share_title");
        params.delete("share_text");
        params.delete("share_url");
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ""}${window.location.hash}`;
        window.history.replaceState({}, "", nextUrl);
      }
    } catch {}
  }, []);

  // Automatically surface queued offline items when connectivity returns
  useEffect(() => {
    if (isOnline && !sharedData && offlineQueue.length > 0) {
      setSharedData(offlineQueue[0]!);
    }
  }, [isOnline, sharedData, offlineQueue]);

  const dismissCurrent = useCallback(() => {
    if (sharedData) {
      const next = offlineQueue.filter((item) => item.id !== sharedData.id);
      writeOfflineQueue(next);
      setOfflineQueue(next);
    }
    setSharedData(null);
    setAnalysisResult(null);
    setStatusMessage("");
    setErrorMessage("");
  }, [sharedData, offlineQueue]);

  const runSmartAction = async (mode: "youtube" | "audit" | "page" | "research") => {
    if (!sharedData) return;
    setErrorMessage("");
    setStatusMessage("");

    if (!isOnline) {
      const exists = offlineQueue.some((i) => i.id === sharedData.id);
      if (!exists) {
        const next = [sharedData, ...offlineQueue];
        writeOfflineQueue(next);
        setOfflineQueue(next);
      }
      setStatusMessage("Ești offline — elementul a fost păstrat în coadă și va fi procesat când revine internetul.");
      return;
    }

    setAnalyzing(true);
    try {
      const command =
        mode === "youtube"
          ? `Analizează acest videoclip YouTube: ${sharedData.detectedUrl}`
          : mode === "audit"
            ? `Auditează accesibilitate WCAG și viteză ${sharedData.detectedUrl}`
            : mode === "page"
              ? `Analizează pagina ${sharedData.detectedUrl} ${sharedData.title}`.trim()
              : [sharedData.title, sharedData.text, sharedData.url].filter(Boolean).join(" ").trim();

      const resp = await fetch("/api/integrations/google-expansion/command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data?.error || "Analiza automată nu a reușit.");
      }

      setAnalysisResult({
        title: data.result.title,
        summary: data.result.summary,
        details: data.result.details,
        intentLabel: data.result.intentLabel,
        sourceUrl: data.result.sourceUrl || sharedData.detectedUrl,
        archiveCategory: data.result.archiveCategory || "general",
      });

      // Remove from offline queue once processed
      const remaining = offlineQueue.filter((item) => item.id !== sharedData.id);
      writeOfflineQueue(remaining);
      setOfflineQueue(remaining);
    } catch (err: any) {
      setErrorMessage(err?.message || "Eroare la procesarea conținutului partajat.");
    } finally {
      setAnalyzing(false);
    }
  };

  if (!sharedData) return null;

  const combined = [sharedData.title, sharedData.text, sharedData.url].filter(Boolean).join("\n");

  const copyShared = async () => {
    try {
      await navigator.clipboard.writeText(combined);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const detectedLabel =
    sharedData.detectedType === "youtube"
      ? "Link YouTube detectat"
      : sharedData.detectedType === "website"
        ? "Pagină web HTTPS detectată"
        : "Text / notă partajată";

  return (
    <div
      role="region"
      aria-label="Conținut partajat către AURA"
      className="fixed top-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-md bg-[#120f24] border border-purple-500/60 rounded-2xl p-4 shadow-2xl text-slate-100 flex flex-col gap-3 max-h-[85vh] overflow-y-auto"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-purple-100">
          <Share2 className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
          <span>AURA Share Router · {detectedLabel}</span>
        </div>
        <button
          type="button"
          onClick={dismissCurrent}
          aria-label="Închide panoul Share Target"
          className="min-h-[44px] min-w-[36px] rounded-lg text-purple-200 hover:bg-purple-950 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <p className="text-xs text-purple-100/90 whitespace-pre-wrap break-words max-h-24 overflow-y-auto bg-[#0b0914] p-2.5 rounded-xl border border-purple-900/50">
        {combined}
      </p>

      {/* Auto-routed 1-click actions based on shared content type */}
      <div className="flex flex-wrap gap-2">
        {sharedData.detectedType === "youtube" && (
          <button
            type="button"
            disabled={analyzing}
            onClick={() => void runSmartAction("youtube")}
            className="min-h-[44px] px-3.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Youtube className="w-3.5 h-3.5" aria-hidden="true" />}
            <span>Analizează YouTube</span>
          </button>
        )}

        {sharedData.detectedType === "website" && (
          <>
            <button
              type="button"
              disabled={analyzing}
              onClick={() => void runSmartAction("audit")}
              className="min-h-[44px] px-3.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Gauge className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>Audit WCAG + Viteză</span>
            </button>
            <button
              type="button"
              disabled={analyzing}
              onClick={() => void runSmartAction("page")}
              className="min-h-[44px] px-3.5 rounded-xl border border-purple-700/70 text-purple-100 hover:bg-purple-950/60 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Rezumă pagina</span>
            </button>
          </>
        )}

        {sharedData.detectedType === "text" && (
          <button
            type="button"
            disabled={analyzing}
            onClick={() => void runSmartAction("research")}
            className="min-h-[44px] px-3.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Search className="w-3.5 h-3.5" aria-hidden="true" />}
            <span>Cercetează cu Google</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => void copyShared()}
          className="min-h-[44px] px-3 rounded-xl border border-purple-800/60 hover:bg-purple-950/60 text-purple-200 text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{copied ? "Copiat" : "Copiază"}</span>
        </button>
      </div>

      {statusMessage && (
        <p role="status" className="text-xs text-emerald-200 bg-emerald-950/50 border border-emerald-500/40 rounded-xl p-2.5">
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p role="alert" className="text-xs text-rose-200 bg-rose-950/50 border border-rose-500/40 rounded-xl p-2.5">
          {errorMessage}
        </p>
      )}

      {analysisResult && (
        <div className="bg-[#181330] border border-purple-800/60 rounded-xl p-3 flex flex-col gap-2">
          <p className="text-xs font-semibold text-amber-300">{analysisResult.intentLabel}</p>
          <h4 className="text-xs font-bold text-white">{analysisResult.title}</h4>
          <p className="text-xs text-purple-100 whitespace-pre-wrap max-h-48 overflow-y-auto">
            {analysisResult.details}
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() =>
                downloadAccessibleReportHtml(analysisResult.title, {
                  reportType: analysisResult.intentLabel,
                  title: analysisResult.title,
                  sourceUrl: analysisResult.sourceUrl,
                  sections: [{ heading: "Rezultat analiză Share Target", paragraphs: [analysisResult.details] }],
                })
              }
              className="min-h-[44px] px-3 rounded-lg border border-purple-700/70 text-xs text-purple-100 hover:bg-purple-950/60 inline-flex items-center gap-1.5"
            >
              <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Raport HTML</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!auth.currentUser) {
                  setErrorMessage("Conectează-te cu Google în Arhiva Cloud pentru a salva.");
                  return;
                }
                try {
                  await saveBusinessArchiveRecord({
                    category: analysisResult.archiveCategory,
                    title: analysisResult.title,
                    summary: analysisResult.details.slice(0, 3500),
                    sourceUrl: analysisResult.sourceUrl,
                    tags: ["pwa-share"],
                  });
                  setStatusMessage("Salvat în Arhiva Business Cloud.");
                } catch (err: any) {
                  setErrorMessage(err?.message || "Salvarea în Cloud a eșuat.");
                }
              }}
              className="min-h-[44px] px-3 rounded-lg border border-emerald-600/60 text-xs text-emerald-200 hover:bg-emerald-950/40 inline-flex items-center gap-1.5"
            >
              <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Arhiva Cloud</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
