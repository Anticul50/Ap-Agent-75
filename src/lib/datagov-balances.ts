export const DATAGOV_2025_DATASET_URL =
  "https://data.gov.ro/dataset/situa-ii-financiare-2025";
export const DATAGOV_2025_CSV_URL =
  "https://data.gov.ro/dataset/e2266fdc-0a6b-43b8-9c9f-7a6943d85b28/resource/c4c57682-8764-4eb1-8431-0cac3ad6d7e5/download/web_bl_bs_sl_an2025.csv";

export interface DataGovBalanceRecord {
  cui: string;
  name?: string;
  county?: string;
  caen: string;
  fixedAssets: number | null;
  currentAssets: number | null;
  debts: number | null;
  equity: number | null;
  turnover: number | null;
  totalIncome: number | null;
  totalExpenses: number | null;
  netProfit: number | null;
  netLoss: number | null;
  employees: number | null;
}

export interface DataGovParseProgress {
  bytesRead: number;
  totalBytes: number;
  rowsProcessed: number;
  keptCount: number;
}

export interface DataGovParseResult {
  totalRows: number;
  upaEligibleCount: number;
  records: DataGovBalanceRecord[];
  detectedFormat: string;
}

function normalizeHeaderKey(h: string): string {
  return h
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function parseNumeric(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/\s+/g, "").replace(",", ".");
  if (!cleaned || cleaned === "-" || cleaned === "null") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function detectDelimiter(line: string): string {
  const candidates = ["|", ";", "\t", ","];
  let best = ",";
  let bestCount = -1;
  for (const ch of candidates) {
    const count = line.split(ch).length - 1;
    if (count > bestCount) {
      bestCount = count;
      best = ch;
    }
  }
  return best;
}

function splitCsvRow(line: string, delimiter: string): string[] {
  if (delimiter !== ",") {
    return line.split(delimiter).map((v) => v.trim().replace(/^"|"$/g, ""));
  }
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

interface ColumnMap {
  hasHeader: boolean;
  cuiIdx: number;
  nameIdx: number;
  countyIdx: number;
  caenIdx: number;
  i1Idx: number;
  i2Idx: number;
  i7Idx: number;
  i10Idx: number;
  i13Idx: number;
  i14Idx: number;
  i15Idx: number;
  i18Idx: number;
  i19Idx: number;
  i20Idx: number;
}

function inferColumnMap(firstLine: string, delimiter: string): ColumnMap {
  const cols = splitCsvRow(firstLine, delimiter);
  const norm = cols.map(normalizeHeaderKey);
  const looksLikeHeader = norm.some(
    (c) =>
      c === "cui" ||
      c === "codunic" ||
      c === "caen" ||
      c === "i13" ||
      c === "i20" ||
      c.includes("cifraafaceri") ||
      c.includes("salariati")
  );

  if (looksLikeHeader) {
    const findIdx = (patterns: string[]) =>
      norm.findIndex((c) => patterns.some((p) => c === p || c.includes(p)));

    return {
      hasHeader: true,
      cuiIdx: Math.max(0, findIdx(["cui", "codunic", "cif"])),
      nameIdx: findIdx(["denumire", "nume", "companie", "firma", "societate"]),
      countyIdx: findIdx(["judet", "localitate"]),
      caenIdx: findIdx(["caen", "codcaen"]),
      i1Idx: findIdx(["i1", "activeimobilizate"]),
      i2Idx: findIdx(["i2", "activecirculante"]),
      i7Idx: findIdx(["i7", "datorii"]),
      i10Idx: findIdx(["i10", "capitaluri"]),
      i13Idx: findIdx(["i13", "cifradeafaceri", "cifraafaceri"]),
      i14Idx: findIdx(["i14", "venituritotale"]),
      i15Idx: findIdx(["i15", "cheltuielitotale"]),
      i18Idx: findIdx(["i18", "profitnet"]),
      i19Idx: findIdx(["i19", "pierdereneta"]),
      i20Idx: findIdx(["i20", "numarmediudesalariati", "salariati", "angajati"]),
    };
  }

  // Standard Ministry of Finance headerless web_bl_bs_sl dump:
  // [0]=CUI, [1]=CAEN, [2]=I1 ... [14]=I13 ... [19]=I18, [20]=I19, [21]=I20
  const hasPrefixedYear = /^\d{4}$/.test(cols[0] || "") && /^\d{2,10}$/.test(cols[1] || "");
  const shift = hasPrefixedYear ? 1 : 0;

  return {
    hasHeader: false,
    cuiIdx: shift + 0,
    nameIdx: -1,
    countyIdx: -1,
    caenIdx: shift + 1,
    i1Idx: shift + 2,
    i2Idx: shift + 3,
    i7Idx: shift + 8,
    i10Idx: shift + 11,
    i13Idx: shift + 14,
    i14Idx: shift + 15,
    i15Idx: shift + 16,
    i18Idx: shift + 19,
    i19Idx: shift + 20,
    i20Idx: shift + 21,
  };
}

function rowToRecord(
  cols: string[],
  map: ColumnMap,
  knownLookup?: Map<string, { name: string; county?: string }>
): DataGovBalanceRecord | null {
  const rawCui = (cols[map.cuiIdx] || "").replace(/[^0-9]/g, "");
  if (!rawCui || rawCui.length < 2 || rawCui.length > 10) return null;

  const known = knownLookup?.get(rawCui);
  const nameFromCsv = map.nameIdx >= 0 ? cols[map.nameIdx]?.trim() : undefined;
  const countyFromCsv = map.countyIdx >= 0 ? cols[map.countyIdx]?.trim() : undefined;

  return {
    cui: rawCui,
    name: nameFromCsv || known?.name,
    county: countyFromCsv || known?.county,
    caen: map.caenIdx >= 0 ? (cols[map.caenIdx] || "").trim() : "",
    fixedAssets: map.i1Idx >= 0 ? parseNumeric(cols[map.i1Idx]) : null,
    currentAssets: map.i2Idx >= 0 ? parseNumeric(cols[map.i2Idx]) : null,
    debts: map.i7Idx >= 0 ? parseNumeric(cols[map.i7Idx]) : null,
    equity: map.i10Idx >= 0 ? parseNumeric(cols[map.i10Idx]) : null,
    turnover: map.i13Idx >= 0 ? parseNumeric(cols[map.i13Idx]) : null,
    totalIncome: map.i14Idx >= 0 ? parseNumeric(cols[map.i14Idx]) : null,
    totalExpenses: map.i15Idx >= 0 ? parseNumeric(cols[map.i15Idx]) : null,
    netProfit: map.i18Idx >= 0 ? parseNumeric(cols[map.i18Idx]) : null,
    netLoss: map.i19Idx >= 0 ? parseNumeric(cols[map.i19Idx]) : null,
    employees: map.i20Idx >= 0 ? parseNumeric(cols[map.i20Idx]) : null,
  };
}

/**
 * Citește în flux (chunk-by-chunk) un fișier local web_bl_bs_sl_an2025.csv / .txt
 * chiar și de sute de MB, fără a bloca memoria browserului.
 * Păstrează primele `maxKept` înregistrări relevante (prioritar companiile cu ≥50 salariați
 * eligibile Legea 448/UPA, firmele cunoscute și cele mai mari cifre de afaceri).
 */
export async function parseDataGov2025File(
  file: File,
  options?: {
    knownLookup?: Map<string, { name: string; county?: string }>;
    onlyUpaEligible?: boolean;
    maxKept?: number;
    onProgress?: (p: DataGovParseProgress) => void;
  }
): Promise<DataGovParseResult> {
  const maxKept = options?.maxKept ?? 2500;
  const onlyUpaEligible = options?.onlyUpaEligible ?? false;
  const reader = file.stream().getReader();
  const decoder = new TextDecoder("utf-8");

  let leftover = "";
  let bytesRead = 0;
  let totalRows = 0;
  let upaEligibleCount = 0;
  let delimiter = ",";
  let map: ColumnMap | null = null;
  let hasHeader = false;
  let lastReport = 0;

  const kept: DataGovBalanceRecord[] = [];

  const handleLine = (rawLine: string) => {
    const line = rawLine.replace(/\r$/, "").trim();
    if (!line) return;

    if (!map) {
      delimiter = detectDelimiter(line);
      map = inferColumnMap(line, delimiter);
      hasHeader = map.hasHeader;
      if (hasHeader) return;
    }

    const cols = splitCsvRow(line, delimiter);
    const rec = rowToRecord(cols, map, options?.knownLookup);
    if (!rec) return;

    totalRows++;
    const isUpa = (rec.employees ?? 0) >= 50;
    if (isUpa) upaEligibleCount++;

    if (onlyUpaEligible && !isUpa) return;

    if (kept.length < maxKept) {
      kept.push(rec);
    } else if (isUpa || rec.name || (rec.turnover ?? 0) > 10_000_000) {
      // Keep higher-value records when full
      const replaceIdx = kept.findIndex((r) => !r.name && (r.employees ?? 0) < 50);
      if (replaceIdx >= 0) {
        kept[replaceIdx] = rec;
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytesRead += value.byteLength;
    leftover += decoder.decode(value, { stream: true });

    let nl = leftover.indexOf("\n");
    while (nl !== -1) {
      handleLine(leftover.slice(0, nl));
      leftover = leftover.slice(nl + 1);
      nl = leftover.indexOf("\n");
    }

    const now = Date.now();
    if (options?.onProgress && now - lastReport > 150) {
      lastReport = now;
      options.onProgress({
        bytesRead,
        totalBytes: file.size,
        rowsProcessed: totalRows,
        keptCount: kept.length,
      });
    }
  }

  leftover += decoder.decode();
  if (leftover.trim()) {
    handleLine(leftover);
  }

  options?.onProgress?.({
    bytesRead: file.size,
    totalBytes: file.size,
    rowsProcessed: totalRows,
    keptCount: kept.length,
  });

  kept.sort((a, b) => (b.turnover ?? 0) - (a.turnover ?? 0));

  const delimLabel =
    delimiter === "|" ? "pipe (|)" : delimiter === "\t" ? "TAB" : delimiter === ";" ? "punct și virgulă (;)" : "virgulă (,)";

  return {
    totalRows,
    upaEligibleCount,
    records: kept,
    detectedFormat: `${hasHeader ? "Cu antet" : "Format brut MFP"} · separator ${delimLabel}`,
  };
}
