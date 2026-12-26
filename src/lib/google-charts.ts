/**
 * Validare strictă pentru graficele Google Charts din conversație.
 * Acceptă exclusiv cifre reale furnizate/calculate — nu inventează valori.
 */

export type ChatChartType = "BarChart" | "ColumnChart" | "LineChart" | "PieChart";

export interface ChatChartData {
  title: string;
  chartType: ChatChartType;
  columns: string[];
  rows: Array<[string, ...number[]]>;
}

const VALID_CHART_TYPES: ReadonlySet<string> = new Set([
  "BarChart",
  "ColumnChart",
  "LineChart",
  "PieChart",
]);

function parseStrictRealNumber(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim().replace(/\s+/g, "").replace(",", ".");
    if (!trimmed) return null;
    if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) return null;
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : null;
  }
  return null;
}

export function validateChartInput(input: {
  title?: unknown;
  chartType?: unknown;
  columns?: unknown;
  rows?: unknown;
}): { ok: true; chart: ChatChartData } | { ok: false; error: string } {
  const cols = Array.isArray(input.columns)
    ? input.columns.map((c) => String(c ?? "").trim()).filter(Boolean)
    : [];
  if (cols.length < 2) {
    return {
      ok: false,
      error: "Pentru grafic îmi trebuie cel puțin 2 coloane reale (categorie și cel puțin o coloană numerică).",
    };
  }

  const rawRows = Array.isArray(input.rows) ? input.rows : [];
  if (rawRows.length === 0) {
    return {
      ok: false,
      error: "Pentru grafic îmi trebuie date numerice reale; nu am nicio linie de afișat.",
    };
  }

  const parsedRows: Array<[string, ...number[]]> = [];
  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    if (!Array.isArray(r) || r.length < cols.length) {
      return {
        ok: false,
        error: `Rândul #${i + 1} din grafic nu are toate valorile pentru coloanele declarate.`,
      };
    }
    const label = String(r[0] ?? "").trim();
    if (!label) {
      return {
        ok: false,
        error: `Rândul #${i + 1} nu are etichetă.`,
      };
    }
    const nums: number[] = [];
    for (let c = 1; c < cols.length; c++) {
      const n = parseStrictRealNumber(r[c]);
      if (n === null) {
        return {
          ok: false,
          error: `Valoarea pentru „${label}” (${cols[c]}) nu este un număr real valid — nu pot inventa cifra.`,
        };
      }
      nums.push(n);
    }
    parsedRows.push([label, ...nums]);
  }

  const rawType = String(input.chartType || "ColumnChart").trim();
  const chartType = VALID_CHART_TYPES.has(rawType) ? (rawType as ChatChartType) : "ColumnChart";
  const title = String(input.title || "Grafic date reale").trim() || "Grafic date reale";

  return {
    ok: true,
    chart: {
      title,
      chartType,
      columns: cols,
      rows: parsedRows,
    },
  };
}
