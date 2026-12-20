/**
 * Company search for the Hunter module (shared types and helpers, browser and server).
 * The engine comes from the Hunter project: free public sources, no keys.
 */
export interface CompanyFinancialYear {
  year: number;
  turnover?: number;
  netProfit?: number;
  netLoss?: number;
  employees?: number;
}

export interface CompanyResult {
  id: string;
  name: string;
  kind: string;
  cui?: string;
  regCom?: string;
  address?: string;
  caen?: string;
  caenLabel?: string;
  phone?: string;
  status?: string;
  vat?: string;
  summary?: string;
  financials?: CompanyFinancialYear[];
  sourceName: string;
  sourceUrl: string;
}

export interface CompanySourceStatus {
  name: string;
  ok: boolean;
  count: number;
  message?: string;
}

export interface CompanySearchResponse {
  query: string;
  results: CompanyResult[];
  sources: CompanySourceStatus[];
  checkedAt: string;
  note?: string;
}

export const OPEN_COMPANY_RESULTS_EVENT = "agent-open-company-results";

/** Extrage CUI-ul numeric dintr-o interogare ("RO 14399840", "CUI 14399840", "14399840") */
export function extractCui(query: string): number | null {
  const match = query.match(/\b(?:RO)?\s*(\d{2,10})\b/i);
  if (!match?.[1]) return null;
  const value = Number.parseInt(match[1], 10);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** Recunoaște comanda: "Caută firma Dedeman" / "găsește compania X" */
export function parseCompanySearchCommand(input: string): string | null {
  const m = input
    .trim()
    .replace(/[.!?]+$/, "")
    .match(/^(?:caută(?:-mi)?|cauta(?:-mi)?|găsește(?:-mi)?|gaseste(?:-mi)?|verifică(?:-mi)?|verifica(?:-mi)?)\s+(?:(?:în|in)\s+hunter\s+)?(?:firma|firmei|compania|companiei|societatea|societății|cui(?:-ul)?|codul fiscal)\s*:?\s+(.{2,120})$/i);
  if (!m?.[1]) return null;
  return m[1].replace(/\s+(?:în|in)\s+hunter$/i, "").replace(/\s+și\s+(?:descarcă|descarca|fă|fa).*$/i, "").trim() || null;
}

/** Verifică dacă utilizatorul a cerut și descărcarea PDF-ului ("… și descarcă-mi dosarul") */
export function wantsDossier(input: string): boolean {
  return /\b(dosar|dosarul|pdf|descarc[ăa])/i.test(input);
}

const money = (n: number) => `${Math.round(n).toLocaleString("ro-RO")} lei`;

/** Rezumat scurt rostit de asistent la microfon sau afișat în chat */
export function describeCompanySearch(r: CompanySearchResponse): string {
  if (!r.results.length) {
    const failed = r.sources.filter((s) => !s.ok).map((s) => s.name);
    return `Nu am găsit nimic pentru „${r.query}”.${failed.length ? ` Nu au răspuns: ${failed.join(", ")}.` : ""}${extractCui(r.query) ? "" : " Cu CUI-ul firmei găsesc mult mai sigur."}`;
  }
  const top = r.results[0]!;
  const parts = [`${top.name}`];
  if (top.cui) parts.push(`CUI ${top.cui}`);
  if (top.status) parts.push(top.status.toLowerCase());
  if (top.vat) parts.push(top.vat.toLowerCase());
  const last = top.financials?.find((f) => f.turnover !== undefined || f.employees !== undefined);
  if (last) {
    const fin: string[] = [];
    if (last.turnover !== undefined) fin.push(`cifră de afaceri ${money(last.turnover)}`);
    if (last.employees !== undefined) fin.push(`${last.employees} angajați`);
    parts.push(`în ${last.year}: ${fin.join(", ")}`);
  }
  const more = r.results.length > 1 ? ` Am mai găsit ${r.results.length - 1} rezultate.` : "";
  return `Am găsit ${parts.join(", ")}.${more}`;
}

export function formatMoney(n: number): string {
  return money(n);
}
