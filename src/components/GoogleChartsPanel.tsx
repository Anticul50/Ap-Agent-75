import React, { useCallback, useEffect, useRef, useState } from "react";
import { BarChart3, Loader2, RefreshCw } from "lucide-react";
import {
  GOOGLE_40_CATEGORIES,
  GOOGLE_40_TECHNOLOGIES,
} from "../lib/google-40-technologies";

type ChartKind = "ColumnChart" | "PieChart" | "AreaChart";
type DatasetMode = "budget" | "google_tech" | "custom";

declare global {
  interface Window {
    google?: {
      charts?: {
        load: (version: string, settings: { packages: string[]; language?: string }) => void;
        setOnLoadCallback: (cb: () => void) => void;
      };
      visualization?: {
        arrayToDataTable: (rows: unknown[][]) => unknown;
        ColumnChart: new (el: Element) => { draw: (data: unknown, options: Record<string, unknown>) => void; clearChart?: () => void };
        PieChart: new (el: Element) => { draw: (data: unknown, options: Record<string, unknown>) => void; clearChart?: () => void };
        AreaChart: new (el: Element) => { draw: (data: unknown, options: Record<string, unknown>) => void; clearChart?: () => void };
      };
    };
  }
}

let chartsLoaderPromise: Promise<void> | null = null;

/**
 * Încarcă oficial Google Charts (`https://www.gstatic.com/charts/loader.js`) o singură dată.
 * Zero chei API, zero înlocuitori.
 */
function loadGoogleCharts(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Indisponibil în afara browserului."));
  }
  if (window.google?.visualization?.ColumnChart) {
    return Promise.resolve();
  }
  if (chartsLoaderPromise) return chartsLoaderPromise;

  chartsLoaderPromise = new Promise<void>((resolve, reject) => {
    const finishLoad = () => {
      if (!window.google?.charts) {
        chartsLoaderPromise = null;
        reject(new Error("Biblioteca Google Charts nu s-a inițializat."));
        return;
      }
      window.google.charts.load("current", { packages: ["corechart"], language: "ro" });
      window.google.charts.setOnLoadCallback(() => {
        if (window.google?.visualization?.ColumnChart) {
          resolve();
        } else {
          chartsLoaderPromise = null;
          reject(new Error("Pachetul Google Charts corechart nu a putut fi încărcat."));
        }
      });
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.gstatic.com/charts/loader.js"]'
    );
    if (existing) {
      if (window.google?.charts) {
        finishLoad();
      } else {
        existing.addEventListener("load", finishLoad, { once: true });
        existing.addEventListener(
          "error",
          () => {
            chartsLoaderPromise = null;
            reject(new Error("Nu am putut descărca gstatic.com/charts/loader.js."));
          },
          { once: true }
        );
      }
      return;
    }

    const script = document.createElement("script");
    script.src = "https://www.gstatic.com/charts/loader.js";
    script.async = true;
    script.onload = finishLoad;
    script.onerror = () => {
      chartsLoaderPromise = null;
      reject(new Error("Nu am putut descărca Google Charts (verifică conexiunea la internet)."));
    };
    document.head.appendChild(script);
  });

  return chartsLoaderPromise;
}

interface BudgetApiResponse {
  budget?: {
    monthlySpentEur?: number;
    remainingMonthlyEur?: number;
    monthlyCeilingEur?: number;
    dailySpentEur?: number;
    remainingDailyEur?: number;
    totalCalls?: number;
    totalTokensIn?: number;
    totalTokensOut?: number;
  };
  providers?: Array<{ id: string; label?: string; configured?: boolean }>;
}

function parseCustomRows(text: string): Array<[string, number]> {
  const out: Array<[string, number]> = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(/^([^,;:|]+)[,;:|]\s*(-?\d+(?:[.,]\d+)?)$/);
    if (!match) continue;
    const label = match[1].trim();
    const val = Number(match[2].replace(",", "."));
    if (label && Number.isFinite(val) && val >= 0) {
      out.push([label, val]);
    }
  }
  return out;
}

export function GoogleChartsPanel() {
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const [chartsReady, setChartsReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chartKind, setChartKind] = useState<ChartKind>("ColumnChart");
  const [datasetMode, setDatasetMode] = useState<DatasetMode>("budget");
  const [budgetData, setBudgetData] = useState<BudgetApiResponse | null>(null);
  const [budgetLoading, setBudgetLoading] = useState(false);
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [customText, setCustomText] = useState("");

  const fetchLiveBudget = useCallback(async () => {
    setBudgetLoading(true);
    setBudgetError(null);
    try {
      const r = await fetch("/api/sdk/budget", { cache: "no-store" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const json = (await r.json()) as BudgetApiResponse;
      setBudgetData(json);
    } catch {
      setBudgetError("Nu am putut citi datele reale de buget de pe server.");
    } finally {
      setBudgetLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    loadGoogleCharts()
      .then(() => {
        if (active) setChartsReady(true);
      })
      .catch((err: unknown) => {
        if (active) {
          setLoadError(err instanceof Error ? err.message : "Google Charts nu a putut fi încărcat.");
        }
      });
    void fetchLiveBudget();
    return () => {
      active = false;
    };
  }, [fetchLiveBudget]);

  const buildTable = useCallback((): { title: string; rows: unknown[][] } | null => {
    if (datasetMode === "google_tech") {
      const counts = GOOGLE_40_CATEGORIES.map((cat) => [
        cat.title,
        GOOGLE_40_TECHNOLOGIES.filter((t) => t.category === cat.id).length,
      ]);
      return {
        title: `Tehnologii Google integrate real (${GOOGLE_40_TECHNOLOGIES.length} total)`,
        rows: [["Categorie", "Tehnologii"], ...counts],
      };
    }

    if (datasetMode === "budget") {
      const b = budgetData?.budget;
      if (!b) return null;
      const spent = Number((b.monthlySpentEur ?? 0).toFixed(4));
      const remaining = Number((b.remainingMonthlyEur ?? 0).toFixed(4));
      const dailySpent = Number((b.dailySpentEur ?? 0).toFixed(4));
      const dailyRem = Number((b.remainingDailyEur ?? 0).toFixed(4));
      if (chartKind === "PieChart") {
        return {
          title: `Buget lunar AI (${(b.monthlyCeilingEur ?? 0).toFixed(2)} EUR plafon)`,
          rows: [
            ["Categorie", "EUR"],
            ["Cheltuit luna aceasta", Math.max(spent, 0)],
            ["Rămas din plafonul lunar", Math.max(remaining, 0)],
          ],
        };
      }
      return {
        title: `Buget real AI (EUR) · Apeluri totale: ${b.totalCalls ?? 0}`,
        rows: [
          ["Indicator", "EUR"],
          ["Cheltuit azi", dailySpent],
          ["Rămas azi", dailyRem],
          ["Cheltuit luna", spent],
          ["Rămas luna", remaining],
        ],
      };
    }

    const parsed = parseCustomRows(customText);
    if (parsed.length === 0) return null;
    return {
      title: "Datele tale (Google Charts)",
      rows: [["Element", "Valoare"], ...parsed],
    };
  }, [datasetMode, budgetData, chartKind, customText]);

  const drawChart = useCallback(() => {
    const el = chartContainerRef.current;
    const viz = window.google?.visualization;
    if (!chartsReady || !el || !viz) return;

    const spec = buildTable();
    if (!spec) {
      el.innerHTML = "";
      return;
    }

    const dataTable = viz.arrayToDataTable(spec.rows);
    const options: Record<string, unknown> = {
      title: spec.title,
      backgroundColor: "#120f24",
      titleTextStyle: { color: "#ffffff", fontSize: 13, bold: true },
      legend: { position: chartKind === "PieChart" ? "right" : "none", textStyle: { color: "#e9d5ff", fontSize: 11 } },
      colors: ["#8b5cf6", "#10b981", "#f59e0b", "#38bdf8", "#ec4899"],
      hAxis: {
        textStyle: { color: "#d8b4fe", fontSize: 11 },
        gridlines: { color: "#2e1f5e" },
      },
      vAxis: {
        textStyle: { color: "#d8b4fe", fontSize: 11 },
        gridlines: { color: "#2e1f5e" },
        minValue: 0,
      },
      pieHole: chartKind === "PieChart" ? 0.38 : undefined,
      chartArea: { left: 52, top: 44, width: "82%", height: "70%" },
    };

    const chart =
      chartKind === "PieChart"
        ? new viz.PieChart(el)
        : chartKind === "AreaChart"
          ? new viz.AreaChart(el)
          : new viz.ColumnChart(el);
    chart.draw(dataTable, options);
  }, [chartsReady, buildTable, chartKind]);

  useEffect(() => {
    drawChart();
    const onResize = () => drawChart();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [drawChart]);

  const hasChartData = Boolean(buildTable());

  return (
    <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-white flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <span>Google Charts (oficial, gstatic.com)</span>
          </h4>
          <p className="text-xs text-purple-200/75 mt-0.5">
            Grafice interactive oficiale Google — fără chei API, pe date reale din AP Agent sau datele tale.
          </p>
        </div>
        {datasetMode === "budget" && (
          <button
            type="button"
            onClick={() => void fetchLiveBudget()}
            disabled={budgetLoading}
            className="min-h-[38px] px-3 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${budgetLoading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Actualizează</span>
          </button>
        )}
      </div>

      {/* Dataset & chart type selectors */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Sursă date grafic">
          {(
            [
              ["budget", "Buget real AI"],
              ["google_tech", "Tehnologii Google"],
              ["custom", "Datele tale"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setDatasetMode(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                datasetMode === id
                  ? "bg-purple-600 border-purple-400 text-white"
                  : "bg-[#120f24] border-purple-900/60 text-purple-200 hover:bg-purple-950/60"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tip grafic Google Charts">
          {(
            [
              ["ColumnChart", "Coloane"],
              ["PieChart", "Structură"],
              ["AreaChart", "Evoluție"],
            ] as const
          ).map(([kind, label]) => (
            <button
              key={kind}
              type="button"
              onClick={() => setChartKind(kind)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border ${
                chartKind === kind
                  ? "bg-emerald-700/80 border-emerald-400 text-white"
                  : "bg-[#120f24] border-purple-900/60 text-purple-200 hover:bg-purple-950/60"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {datasetMode === "custom" && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="ap-gcharts-custom" className="text-xs text-purple-200/85">
            Introdu linii în formatul <code>Etichetă, Valoare</code> (una pe rând):
          </label>
          <textarea
            id="ap-gcharts-custom"
            rows={4}
            value={customText}
            onChange={(e) => setCustomText(e.target.value)}
            placeholder={"Chirie, 2400\nUtilități, 550\nTransport, 380\nEconomii, 1200"}
            className="bg-[#120f24] border border-purple-900/60 rounded-xl px-3 py-2 text-xs text-white font-mono resize-y"
          />
        </div>
      )}

      {loadError && (
        <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
          {loadError}
        </p>
      )}
      {datasetMode === "budget" && budgetError && (
        <p className="text-xs text-amber-200 bg-amber-950/40 border border-amber-500/30 rounded-lg px-3 py-2">
          {budgetError}
        </p>
      )}

      <div className="relative w-full min-h-[300px] rounded-xl border border-purple-900/50 bg-[#120f24] overflow-hidden flex items-center justify-center">
        {!chartsReady && !loadError && (
          <div className="flex items-center gap-2 text-xs text-purple-300">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            <span>Se încarcă Google Charts…</span>
          </div>
        )}
        {chartsReady && !hasChartData && (
          <p className="text-xs text-purple-300/80 px-4 text-center">
            {datasetMode === "custom"
              ? "Scrie cel puțin o linie (ex. Cheltuieli, 1200) pentru a genera graficul."
              : "Nu există încă date de afișat."}
          </p>
        )}
        <div
          ref={chartContainerRef}
          className={`w-full h-[300px] ${chartsReady && hasChartData ? "block" : "hidden"}`}
        />
      </div>
    </div>
  );
}
