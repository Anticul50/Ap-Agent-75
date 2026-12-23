/**
 * FEATURE #4: Global Unified Search Palette (Ctrl+K / Cmd+K)
 *
 * Mounted globally alongside <App /> in main.tsx (zero changes to P0 App.tsx).
 * Searches simultaneously across:
 * - Unified Voice/Text Quick Commands
 * - Cloud Business Archive (Firestore, user-isolated, loaded once per open session)
 * - Knowledge Workspace docs & tasks
 * - e-Factura Vault invoices
 * - AP Automation Flows & execution history
 * - Tracked TED/SEAP tenders
 * Supports keyboard navigation (ArrowUp/ArrowDown/Enter/Escape), 1-click execution,
 * and 1-click Accessible HTML/PDF report export.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Cloud,
  ExternalLink,
  FileDown,
  Loader2,
  Play,
  Printer,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { auth } from "../lib/firebase-client";
import type { BusinessArchiveRecord } from "../modules/ap-google-expansion/contracts";
import { listBusinessArchiveRecords } from "../modules/ap-google-expansion/business-archive-firestore";
import {
  downloadAccessibleReportHtml,
  printAccessibleReportPdf,
} from "../modules/ap-google-expansion/accessible-report-export";

interface UnifiedResult {
  id: string;
  categoryLabel: string;
  title: string;
  snippet: string;
  meta: string;
  sourceUrl?: string;
  actionType?: "run_command" | "run_flow" | "open_url" | "export_only";
  actionPayload?: string;
}

const API_BASE = "/api/integrations/google-expansion";

export function GlobalSearchPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [serverResults, setServerResults] = useState<UnifiedResult[]>([]);
  const [cloudCache, setCloudCache] = useState<BusinessArchiveRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [execBusy, setExecBusy] = useState(false);
  const [execFeedback, setExecFeedback] = useState<{ title: string; summary: string; details: string; url?: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  const inputRef = useRef<HTMLInputElement>(null);

  // Global keyboard shortcut: Ctrl+K / Cmd+K (plus custom event for hub buttons)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape" && open) {
        e.preventDefault();
        setOpen(false);
      }
    };
    const onCustomOpen = () => setOpen(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("aura:open-global-search", onCustomOpen);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("aura:open-global-search", onCustomOpen);
    };
  }, [open]);

  // Focus input and load Cloud Business Archive once when opening
  useEffect(() => {
    if (!open) return;
    setErrorMsg("");
    setExecFeedback(null);
    window.setTimeout(() => inputRef.current?.focus(), 20);
    if (auth.currentUser) {
      void listBusinessArchiveRecords("all")
        .then((items) => setCloudCache(items))
        .catch(() => setCloudCache([]));
    } else {
      setCloudCache([]);
    }
  }, [open]);

  // Debounced server search
  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const resp = await fetch(
          `${API_BASE}/global-search?q=${encodeURIComponent(query.trim())}`,
          { signal: ctrl.signal }
        );
        const data = await resp.json();
        if (resp.ok && Array.isArray(data?.results)) {
          setServerResults(data.results);
        }
      } catch (e: any) {
        if (e?.name !== "AbortError") setServerResults([]);
      } finally {
        setLoading(false);
      }
    }, 150);

    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [open, query]);

  const combinedResults = useMemo<UnifiedResult[]>(() => {
    const qNorm = query
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();

    const cloudMatches: UnifiedResult[] = cloudCache
      .filter((r) => {
        if (!qNorm) return true;
        const hay = `${r.title} ${r.summary} ${r.category} ${(r.tags || []).join(" ")}`
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase();
        return hay.includes(qNorm);
      })
      .slice(0, 6)
      .map((r) => ({
        id: `cloud-${r.recordId}`,
        categoryLabel: "Arhivă Cloud",
        title: r.title,
        snippet: r.summary.slice(0, 200),
        meta: r.score > 0 ? `Scor: ${r.score}/100` : r.category,
        sourceUrl: r.sourceUrl || undefined,
        actionType: r.sourceUrl ? "open_url" : "export_only",
        actionPayload: r.sourceUrl || undefined,
      }));

    return [...serverResults, ...cloudMatches];
  }, [serverResults, cloudCache, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [combinedResults.length, query]);

  const runItemAction = useCallback(async (item: UnifiedResult) => {
    setErrorMsg("");
    setExecFeedback(null);

    if (item.actionType === "open_url" && item.actionPayload && /^https?:\/\//i.test(item.actionPayload)) {
      const a = document.createElement("a");
      a.href = item.actionPayload;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.click();
      return;
    }

    if (item.actionType === "run_command" && item.actionPayload) {
      setExecBusy(true);
      try {
        const resp = await fetch(`${API_BASE}/command`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ command: item.actionPayload }),
        });
        const data = await resp.json();
        if (!resp.ok || !data?.result) throw new Error(data?.error || "Comanda nu a putut fi executată.");
        setExecFeedback({
          title: data.result.title,
          summary: data.result.summary,
          details: data.result.details,
          url: data.result.sourceUrl,
        });
      } catch (err: any) {
        setErrorMsg(err?.message || "Eroare la execuția comenzii.");
      } finally {
        setExecBusy(false);
      }
      return;
    }

    if (item.actionType === "run_flow" && item.actionPayload) {
      setExecBusy(true);
      try {
        const resp = await fetch(
          `/api/integrations/automation-flows/flows/${encodeURIComponent(item.actionPayload)}/run`,
          { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }
        );
        const data = await resp.json();
        if (!resp.ok) throw new Error(data?.error || "Fluxul nu a putut fi rulat.");
        const steps = Array.isArray(data?.run?.steps)
          ? data.run.steps.map((s: any) => `- ${s.stepName}: ${s.summary}`).join("\n")
          : "";
        setExecFeedback({
          title: `Flux executat: ${item.title}`,
          summary: `Stare: ${data?.run?.status || "finalizat"} (${data?.run?.durationMs || 0} ms).`,
          details: steps || item.snippet,
        });
      } catch (err: any) {
        setErrorMsg(err?.message || "Eroare la rularea fluxului.");
      } finally {
        setExecBusy(false);
      }
      return;
    }

    // Export / preview item directly
    setExecFeedback({
      title: item.title,
      summary: item.snippet,
      details: `${item.categoryLabel} · ${item.meta}`,
      url: item.sourceUrl,
    });
  }, []);

  const handleInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(Math.max(0, combinedResults.length - 1), i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = combinedResults[activeIndex];
      if (target) {
        void runItemAction(target);
      } else if (query.trim().length >= 3) {
        void runItemAction({
          id: "direct-cmd",
          categoryLabel: "Comandă",
          title: query.trim(),
          snippet: "",
          meta: "",
          actionType: "run_command",
          actionPayload: query.trim(),
        });
      }
    }
  };

  return (
    <>
      {/* Pe telefon stă în bara de sus, lângă meniu: jos ar acoperi microfonul. Pe ecran mare, în stânga jos. */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-keyshortcuts="Control+K"
        className="fixed top-2.5 left-[68px] lg:top-auto lg:bottom-4 lg:left-4 z-40 min-h-[44px] px-3.5 rounded-full bg-[#16122d]/95 border border-purple-700/60 text-purple-100 hover:bg-purple-900/70 shadow-lg text-xs font-semibold inline-flex items-center gap-2 backdrop-blur-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
      >
        <Search className="w-4 h-4 text-amber-300" aria-hidden="true" />
        <span className="sr-only sm:not-sr-only">Caută</span>
        <kbd className="hidden md:inline-block px-1.5 py-0.5 rounded bg-purple-950 border border-purple-700/50 text-[10px] text-purple-200 font-mono">
          Ctrl+K
        </kbd>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-start justify-center p-4 pt-[8vh]"
          role="dialog"
          aria-modal="true"
          aria-label="Căutare globală unificată"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="w-full max-w-2xl bg-[#120f24] border border-purple-700/60 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
            {/* Search Input Header */}
            <div className="flex items-center gap-3 px-4 py-3 border-b border-purple-900/50">
              <Search className="w-5 h-5 text-amber-300 shrink-0" aria-hidden="true" />
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleInputKeyDown}
                placeholder="Caută în Workspace, e-Factura, Arhiva Cloud, Licitații, Fluxuri sau scrie o comandă..."
                className="flex-1 bg-transparent text-sm text-white placeholder:text-purple-300/60 focus:outline-hidden min-h-[36px]"
              />
              {(loading || execBusy) && <Loader2 className="w-4 h-4 text-purple-300 animate-spin shrink-0" aria-hidden="true" />}
              <button
                type="button"
                aria-label="Închide căutarea globală"
                onClick={() => setOpen(false)}
                className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-purple-900/50 text-purple-200 flex items-center justify-center"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div aria-live="polite" className="sr-only">
              {combinedResults.length} rezultate găsite.
            </div>

            {/* Body */}
            <div className="overflow-y-auto p-3 flex flex-col gap-2">
              {errorMsg && (
                <div role="alert" className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs">
                  {errorMsg}
                </div>
              )}

              {execFeedback && (
                <article className="p-3.5 rounded-xl bg-[#181330] border border-emerald-500/40 flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-bold text-white">{execFeedback.title}</h4>
                    <button
                      type="button"
                      onClick={() => setExecFeedback(null)}
                      className="text-xs text-purple-300 hover:text-white"
                    >
                      Închide
                    </button>
                  </div>
                  <p className="text-xs text-emerald-200">{execFeedback.summary}</p>
                  {execFeedback.details && (
                    <pre className="text-[11px] text-purple-100/90 whitespace-pre-wrap font-sans max-h-40 overflow-y-auto bg-[#120f24] p-2.5 rounded-lg">
                      {execFeedback.details}
                    </pre>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        downloadAccessibleReportHtml(`rezultat-${execFeedback.title.slice(0, 32)}`, {
                          reportType: "Raport Căutare Globală",
                          title: execFeedback.title,
                          subtitle: execFeedback.summary,
                          sourceUrl: execFeedback.url,
                          sections: [{ heading: "Detalii", paragraphs: [execFeedback.details || execFeedback.summary] }],
                        })
                      }
                      className="min-h-[36px] px-3 rounded-lg border border-amber-500/50 text-xs font-semibold text-amber-200 hover:bg-amber-950/40 inline-flex items-center gap-1.5"
                    >
                      <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Raport HTML</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        printAccessibleReportPdf({
                          reportType: "Raport Căutare Globală",
                          title: execFeedback.title,
                          subtitle: execFeedback.summary,
                          sourceUrl: execFeedback.url,
                          sections: [{ heading: "Detalii", paragraphs: [execFeedback.details || execFeedback.summary] }],
                        })
                      }
                      className="min-h-[36px] px-3 rounded-lg border border-purple-700/60 text-xs font-semibold text-purple-100 hover:bg-purple-950/50 inline-flex items-center gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Tipărește / PDF</span>
                    </button>
                  </div>
                </article>
              )}

              {combinedResults.length === 0 && !loading ? (
                <div className="p-6 text-center flex flex-col items-center gap-2 text-xs text-purple-300/80">
                  <Sparkles className="w-5 h-5 text-amber-300" aria-hidden="true" />
                  <p>Nu am găsit potriviri exacte.</p>
                  {query.trim().length >= 3 && (
                    <button
                      type="button"
                      onClick={() =>
                        void runItemAction({
                          id: "fallback-cmd",
                          categoryLabel: "Comandă",
                          title: query.trim(),
                          snippet: "",
                          meta: "",
                          actionType: "run_command",
                          actionPayload: query.trim(),
                        })
                      }
                      className="min-h-[40px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-semibold"
                    >
                      Execută ca și comandă inteligentă: „{query.trim().slice(0, 48)}”
                    </button>
                  )}
                </div>
              ) : (
                <ul role="listbox" aria-label="Rezultate căutare" className="flex flex-col gap-1.5">
                  {combinedResults.map((item, idx) => {
                    const selected = idx === activeIndex;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => void runItemAction(item)}
                          className={`w-full text-left p-3 rounded-xl border transition-colors flex items-start justify-between gap-3 ${
                            selected
                              ? "bg-purple-900/40 border-purple-400/70"
                              : "bg-[#181330] border-purple-900/40 hover:bg-purple-950/50"
                          }`}
                        >
                          <div className="flex flex-col gap-0.5 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                                {item.categoryLabel}
                              </span>
                              <span className="text-xs font-bold text-white truncate">{item.title}</span>
                            </div>
                            <p className="text-[11px] text-purple-200/80 line-clamp-1">{item.snippet}</p>
                            <span className="text-[10px] text-purple-300/70">{item.meta}</span>
                          </div>
                          <span className="shrink-0 text-purple-200 mt-1">
                            {item.actionType === "run_command" || item.actionType === "run_flow" ? (
                              <Play className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                            ) : item.actionType === "open_url" ? (
                              <ExternalLink className="w-4 h-4 text-amber-300" aria-hidden="true" />
                            ) : (
                              <Cloud className="w-4 h-4 text-purple-300" aria-hidden="true" />
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <footer className="px-4 py-2 border-t border-purple-900/40 flex items-center justify-between text-[10px] text-purple-300/70">
              <span>Navigare: ↑ ↓ · Enter execută · Esc închide</span>
              <span>{auth.currentUser ? "Arhivă Cloud conectată" : "Conectează-te cu Google pentru a include Arhiva Cloud"}</span>
            </footer>
          </div>
        </div>
      )}
    </>
  );
}
