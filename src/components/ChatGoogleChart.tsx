import React, { useEffect, useId, useRef, useState } from "react";
import type { ChatChartData } from "../lib/google-charts";

let chartsLoaderPromise: Promise<void> | null = null;

function loadGoogleCharts(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Browser indisponibil."));
  }
  const g = (window as any).google;
  if (g?.visualization?.arrayToDataTable && g?.visualization?.ColumnChart) {
    return Promise.resolve();
  }
  if (chartsLoaderPromise) return chartsLoaderPromise;

  chartsLoaderPromise = new Promise<void>((resolve, reject) => {
    const startLoad = () => {
      try {
        const google = (window as any).google;
        google.charts.load("current", { packages: ["corechart"], language: "ro" });
        google.charts.setOnLoadCallback(() => resolve());
      } catch (e: any) {
        reject(e instanceof Error ? e : new Error("Nu am putut inițializa Google Charts."));
      }
    };

    if ((window as any).google?.charts?.load) {
      startLoad();
      return;
    }

    const script = document.createElement("script");
    script.src = "https://www.gstatic.com/charts/loader.js";
    script.async = true;
    script.onload = startLoad;
    script.onerror = () => reject(new Error("Nu am putut încărca biblioteca Google Charts."));
    document.head.appendChild(script);
  }).catch((err) => {
    chartsLoaderPromise = null;
    throw err;
  });

  return chartsLoaderPromise;
}

export function ChatGoogleChart({ chart }: { chart: ChatChartData }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const headingId = useId();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showTableVisually, setShowTableVisually] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);

    loadGoogleCharts()
      .then(() => {
        if (cancelled || !containerRef.current) return;
        const vis = (window as any).google?.visualization;
        if (!vis?.arrayToDataTable) {
          throw new Error("Google Charts nu este pregătit.");
        }
        const dataTable = vis.arrayToDataTable([chart.columns, ...chart.rows]);
        const ChartCtor = vis[chart.chartType] || vis.ColumnChart;
        const instance = new ChartCtor(containerRef.current);
        instance.draw(dataTable, {
          backgroundColor: "transparent",
          legend: {
            position: chart.chartType === "PieChart" ? "right" : "top",
            textStyle: { color: "#e9d5ff", fontSize: 12 },
          },
          titleTextStyle: { color: "#ffffff", fontSize: 13 },
          hAxis: {
            textStyle: { color: "#d8b4fe", fontSize: 12 },
            gridlines: { color: "rgba(168,85,247,0.18)" },
          },
          vAxis: {
            textStyle: { color: "#d8b4fe", fontSize: 12 },
            gridlines: { color: "rgba(168,85,247,0.18)" },
          },
          colors: ["#a855f7", "#34d399", "#38bdf8", "#f59e0b", "#f472b6"],
          chartArea: { left: 56, top: 32, width: "78%", height: "68%" },
        });
      })
      .catch((err: any) => {
        if (!cancelled) {
          setLoadError(err?.message || "Graficul vizual nu a putut fi încărcat; datele exacte sunt în tabel.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [chart]);

  return (
    <figure
      aria-labelledby={headingId}
      className="w-full min-w-[260px] bg-[#120f24] border border-purple-700/50 rounded-2xl p-3.5 flex flex-col gap-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <figcaption id={headingId} className="text-sm font-bold text-white">
          {chart.title}
        </figcaption>
        <button
          type="button"
          onClick={() => setShowTableVisually((v) => !v)}
          className="min-h-[36px] px-2.5 rounded-lg border border-purple-700/60 text-xs text-purple-200 hover:text-white hover:bg-purple-900/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
        >
          {showTableVisually ? "Ascunde tabelul" : "Vezi tabelul"}
        </button>
      </div>

      {!loadError ? (
        <div
          ref={containerRef}
          aria-hidden="true"
          className="w-full h-[240px]"
        />
      ) : (
        <p className="text-xs text-amber-200 bg-amber-950/40 border border-amber-500/30 rounded-lg px-3 py-2">
          {loadError}
        </p>
      )}

      {/* Un singur tabel semantic: mereu accesibil cititorului de ecran și afișabil la cerere */}
      <table
        aria-label={`Tabel date: ${chart.title}`}
        className={
          showTableVisually || Boolean(loadError)
            ? "w-full text-left border-collapse text-xs text-purple-100 mt-1"
            : "sr-only"
        }
      >
        <caption className="sr-only">{chart.title}</caption>
        <thead>
          <tr className="border-b border-purple-800/60">
            {chart.columns.map((col, idx) => (
              <th key={idx} scope="col" className="py-1.5 px-2 font-semibold text-purple-200">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {chart.rows.map((row, rIdx) => (
            <tr key={rIdx} className="border-b border-purple-900/40 last:border-b-0">
              {row.map((cell, cIdx) =>
                cIdx === 0 ? (
                  <th key={cIdx} scope="row" className="py-1.5 px-2 font-medium text-white">
                    {cell}
                  </th>
                ) : (
                  <td key={cIdx} className="py-1.5 px-2 tabular-nums">
                    {cell}
                  </td>
                )
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
