export type ResearchDepth = "quick" | "full" | "deep";

export interface HunterFilters {
  query: string;
  judet: string;
  industrie: string;
  angajatiRange: string;
  angajatiDizabilitati: string;
  contracteUpa: string;
  cifraAfaceriRange: string;
  profitRange: string;
  codCaen: string;
  depth: ResearchDepth;
  onlyCompleteData: boolean;
  onlyValidatedContact: boolean;
}

export const DEFAULT_HUNTER_FILTERS: HunterFilters = {
  query: "",
  judet: "Toate",
  industrie: "Toate",
  angajatiRange: "Toate",
  angajatiDizabilitati: "Toate",
  contracteUpa: "Toate",
  cifraAfaceriRange: "Toate",
  profitRange: "Toate",
  codCaen: "Toate",
  depth: "full",
  onlyCompleteData: false,
  onlyValidatedContact: false,
};

export interface CompanyBalanceYear {
  year: number;
  caen?: number;
  caenName?: string;
  turnover: number | null;
  totalIncome: number | null;
  totalExpenses: number | null;
  netProfit: number | null;
  netLoss: number | null;
  fixedAssets: number | null;
  currentAssets: number | null;
  debts: number | null;
  equity: number | null;
  employees: number | null;
}

export interface GleifEntitySummary {
  lei: string;
  legalName: string;
  country: string;
  city?: string;
  status?: string;
  category?: string;
}

export interface WikiCompanySummary {
  title: string;
  extract: string;
  url: string;
  lang: "ro" | "en";
}

export interface CompanyProfile {
  cui: string | null;
  name: string;
  address: string;
  county: string;
  city: string;
  phone: string;
  postalCode: string;
  regCom: string;
  caenCode: string;
  caenDescription?: string;
  legalForm: string;
  ownershipForm: string;
  registrationStatus: string;
  registrationDate: string;
  fiscalAuthority: string;
  isInactive: boolean;
  inactivationDate?: string;
  isVatPayer: boolean;
  vatSince?: string;
  isVatOnCollection: boolean;
  isSplitVat: boolean;
  isEFactura: boolean;
  balances: CompanyBalanceYear[];
  gleif: GleifEntitySummary[];
  wikipedia: WikiCompanySummary | null;
  sourcesChecked: string[];
  depth: ResearchDepth;
  fetchedAt: string;
  warnings: string[];
}

export interface SavedHunterSearch {
  id: string;
  label: string;
  filters: HunterFilters;
  cui: string | null;
  companyName: string;
  savedAt: string;
}

export interface Law448Calculation {
  employees: number;
  applicable: boolean;
  requiredQuota: number;
  disabledEmployees: number;
  uncoveredPositions: number;
  grossMinWage: number;
  monthlyBudgetContribution: number;
  annualBudgetContribution: number;
  maxUpaMonthlySpend: number;
  maxUpaAnnualSpend: number;
  minimumStatePayIfUpaUsed: number;
}

/**
 * Extrage un CUI românesc valid (2-10 cifre, cu sau fără prefix RO) dintr-un text.
 */
export function extractCui(input: string): string | null {
  const trimmed = input.trim();
  if (/^(?:RO)?\s*\d{2,10}$/i.test(trimmed)) {
    return trimmed.replace(/[^0-9]/g, "");
  }
  const explicitMatch = trimmed.match(/\b(?:cui|cif|ro)\s*[:#-]?\s*(\d{2,10})\b/i);
  if (explicitMatch?.[1]) {
    return explicitMatch[1];
  }
  const standaloneDigits = trimmed.match(/\b(\d{4,10})\b/);
  return standaloneDigits?.[1] ?? null;
}

/**
 * Calculează obligațiile conform art. 78 din Legea 448/2006 (cu modificările Legii 153/2025).
 * Angajatorii cu >= 50 angajați trebuie să angajeze persoane cu handicap într-un procent de cel puțin 4%.
 * Alternativ: pot plăti lunar la bugetul de stat (salariu minim brut × locuri neacoperite)
 * SAU pot opta pentru plata a cel puțin 50% la buget + achiziții de la UPA de cel puțin 50%.
 */
export function calculateLaw448Obligation(
  employees: number,
  disabledEmployees = 0,
  grossMinWage = 4050
): Law448Calculation {
  const safeEmp = Math.max(0, Math.floor(employees));
  const safeDis = Math.max(0, Math.floor(disabledEmployees));
  const safeWage = Math.max(0, grossMinWage);

  if (safeEmp < 50) {
    return {
      employees: safeEmp,
      applicable: false,
      requiredQuota: 0,
      disabledEmployees: safeDis,
      uncoveredPositions: 0,
      grossMinWage: safeWage,
      monthlyBudgetContribution: 0,
      annualBudgetContribution: 0,
      maxUpaMonthlySpend: 0,
      maxUpaAnnualSpend: 0,
      minimumStatePayIfUpaUsed: 0,
    };
  }

  const requiredQuota = Number((safeEmp * 0.04).toFixed(2));
  const uncoveredPositions = Math.max(0, Number((requiredQuota - safeDis).toFixed(2)));
  const monthlyBudgetContribution = Math.round(uncoveredPositions * safeWage);
  const annualBudgetContribution = monthlyBudgetContribution * 12;
  const maxUpaMonthlySpend = Math.round(monthlyBudgetContribution * 0.5);
  const maxUpaAnnualSpend = maxUpaMonthlySpend * 12;
  const minimumStatePayIfUpaUsed = monthlyBudgetContribution - maxUpaMonthlySpend;

  return {
    employees: safeEmp,
    applicable: true,
    requiredQuota,
    disabledEmployees: safeDis,
    uncoveredPositions,
    grossMinWage: safeWage,
    monthlyBudgetContribution,
    annualBudgetContribution,
    maxUpaMonthlySpend,
    maxUpaAnnualSpend,
    minimumStatePayIfUpaUsed,
  };
}

export function formatRon(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "N/A";
  return new Intl.NumberFormat("ro-RO", {
    style: "currency",
    currency: "RON",
    maximumFractionDigits: 0,
  }).format(value);
}

export function parseCompanyCommand(
  input: string
): { query: string; cui: string | null; depth: ResearchDepth } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const cui = extractCui(trimmed);
  const lower = trimmed.toLowerCase();
  const hasCompanyVerb =
    /\b(hunter|cauta\s+firma|verifica\s+firma|analizeaza\s+firma|analiza\s+firma|date\s+anaf|bilant|dosar\s+firma|dosar\s+pdf|compania|firma\s+cu|cui)\b/i.test(
      lower
    );

  if (!hasCompanyVerb && !cui) return null;
  if (!hasCompanyVerb && cui && !/\b(cui|cif|firma|companie|anaf)\b/i.test(lower)) {
    return null;
  }

  const cleaned = trimmed
    .replace(
      /\b(hunter|cauta|verifica|analizeaza|genereaza\s+dosar(?:\s+pdf)?|despre|firma|compania|cu\s+cui|cui|cif|la\s+anaf|date\s+anaf)\b/gi,
      " "
    )
    .replace(/\s+/g, " ")
    .trim();

  return {
    query: cui || cleaned || trimmed,
    cui,
    depth: /\b(deep|complet|detaliat|dosar)\b/i.test(lower) ? "deep" : "full",
  };
}

export const ROMANIA_COUNTIES = [
  "Toate",
  "ALBA",
  "ARAD",
  "ARGES",
  "BACAU",
  "BIHOR",
  "BISTRITA-NASAUD",
  "BOTOSANI",
  "BRAILA",
  "BRASOV",
  "MUNICIPIUL BUCURESTI",
  "BUZAU",
  "CALARASI",
  "CARAS-SEVERIN",
  "CLUJ",
  "CONSTANTA",
  "COVASNA",
  "DAMBOVITA",
  "DOLJ",
  "GALATI",
  "GIURGIU",
  "GORJ",
  "HARGHITA",
  "HUNEDOARA",
  "IALOMITA",
  "IASI",
  "ILFOV",
  "MARAMURES",
  "MEHEDINTI",
  "MURES",
  "NEAMT",
  "OLT",
  "PRAHOVA",
  "SALAJ",
  "SATU MARE",
  "SIBIU",
  "SUCEAVA",
  "TELEORMAN",
  "TIMIS",
  "TULCEA",
  "VALCEA",
  "VASLUI",
  "VRANCEA",
] as const;

function normGeo(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ş/g, "s")
    .replace(/ţ/g, "t")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function matchesIndustry(caenCode: string, industrie: string): boolean {
  if (industrie === "Toate") return true;
  const prefix2 = Number(caenCode.slice(0, 2));
  if (!Number.isFinite(prefix2)) return true;
  if (industrie === "Producție & Auto") return prefix2 >= 10 && prefix2 <= 33;
  if (industrie === "IT & Software") return prefix2 >= 58 && prefix2 <= 63;
  if (industrie === "Retail & Comerț") return prefix2 >= 45 && prefix2 <= 47;
  if (industrie === "Energie") return (prefix2 >= 5 && prefix2 <= 9) || prefix2 === 35;
  if (industrie === "Construcții") return prefix2 >= 41 && prefix2 <= 43;
  if (industrie === "Servicii") return prefix2 >= 49 && prefix2 <= 96;
  return true;
}

export function matchesHunterFilters(
  company: CompanyProfile,
  filters: HunterFilters
): { matches: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const latestBalance = company.balances[0] ?? null;

  if (filters.judet !== "Toate") {
    const target = normGeo(filters.judet).replace("municipiul ", "");
    const hay = normGeo(`${company.county} ${company.city} ${company.address}`);
    if (!hay.includes(target)) {
      reasons.push(`Județul (${company.county || "necunoscut"}) nu corespunde filtrului ${filters.judet}.`);
    }
  }

  if (filters.industrie !== "Toate" && company.caenCode && !matchesIndustry(company.caenCode, filters.industrie)) {
    reasons.push(`Domeniul CAEN (${company.caenCode}) diferă de industria ${filters.industrie}.`);
  }

  if (filters.codCaen !== "Toate") {
    const caenPrefix = filters.codCaen.split(" ")[0]?.trim() || "";
    if (caenPrefix && !company.caenCode.startsWith(caenPrefix)) {
      reasons.push(`Codul CAEN (${company.caenCode || "N/A"}) diferă de ${filters.codCaen}.`);
    }
  }

  if (filters.angajatiRange !== "Toate" && latestBalance?.employees !== null && latestBalance?.employees !== undefined) {
    const emp = latestBalance.employees;
    if (filters.angajatiRange === "Sub 50" && emp >= 50) reasons.push("Are 50+ angajați.");
    if (filters.angajatiRange === "50–249" && (emp < 50 || emp > 249)) reasons.push("Nu se încadrează în 50–249 angajați.");
    if (filters.angajatiRange === "250+" && emp < 250) reasons.push("Are sub 250 angajați.");
  }

  if (filters.contracteUpa !== "Toate" && latestBalance?.employees !== null && latestBalance?.employees !== undefined) {
    const emp = latestBalance.employees;
    if (filters.contracteUpa === "Eligibil achiziții UPA" && emp < 50) {
      reasons.push("Sub pragul legal de 50 salariați pentru achiziții UPA.");
    }
    if (filters.contracteUpa === "Fără obligație" && emp >= 50) {
      reasons.push("Are 50+ salariați și obligație conform Legii 448.");
    }
  }

  if (filters.angajatiDizabilitati !== "Toate" && latestBalance?.employees !== null && latestBalance?.employees !== undefined) {
    const emp = latestBalance.employees;
    if (filters.angajatiDizabilitati === "Sub cota 4%" && emp < 50) {
      reasons.push("Nu intră sub incidența cotei de 4% (< 50 salariați).");
    }
    if (filters.angajatiDizabilitati === "Conform 4%" && emp >= 50) {
      reasons.push("Necesită verificare manuală în registrele interne pentru conformarea 4%.");
    }
  }

  if (filters.cifraAfaceriRange !== "Toate" && latestBalance?.turnover !== null && latestBalance?.turnover !== undefined) {
    const t = latestBalance.turnover;
    if (filters.cifraAfaceriRange === "Sub 1 mil. RON" && t >= 1_000_000) reasons.push("Cifra de afaceri depășește 1 mil. RON.");
    if (filters.cifraAfaceriRange === "1–10 mil. RON" && (t < 1_000_000 || t > 10_000_000)) reasons.push("Cifra de afaceri este în afara intervalului 1–10 mil. RON.");
    if (filters.cifraAfaceriRange === "Peste 10 mil. RON" && t <= 10_000_000) reasons.push("Cifra de afaceri este sub 10 mil. RON.");
  }

  if (filters.profitRange === "Profitabil" && latestBalance && (latestBalance.netProfit ?? 0) <= 0) {
    reasons.push("Firma nu raportează profit net pozitiv în ultimul bilanț.");
  }
  if (filters.profitRange === "Pierdere" && latestBalance && (latestBalance.netLoss ?? 0) <= 0) {
    reasons.push("Firma nu raportează pierdere în ultimul bilanț.");
  }

  if (filters.onlyCompleteData && (!company.cui || company.balances.length === 0)) {
    reasons.push("Lipsesc datele complete de bilanț.");
  }

  if (filters.onlyValidatedContact && !company.phone && !company.address) {
    reasons.push("Nu are date de contact validate.");
  }

  return { matches: reasons.length === 0, reasons };
}
