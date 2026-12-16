import type { CognitiveCritique } from "./types";
import type { MemoryItem } from "../lib/agent-types";

export interface CognitiveEvaluationResult {
  logicalConsistency: number;
  evidenceGrounding: number;
  pragmatismRoi: number;
  riskAwareness: number;
  overallScore: number;
  detectedDepth: "brief" | "balanced" | "deep";
  contradictions: string[];
  unverifiedClaims: string[];
  recommendations: string[];
}

/**
 * Generates permanent executive reasoning directives injected into agent turns
 * so the Operational Director consistently challenges weak assumptions,
 * separates facts from estimates, and evaluates Red Team vs Blue Team options.
 */
export function buildCognitiveDirectives(hasLiveEvidence: boolean): string {
  return [
    "CADRU COGNITIV PERMANENT (Director Operațional — Red Team vs. Blue Team):",
    "1. SEPARARE EPISTEMICĂ: Distinge explicit între FAPTE VERIFICATE (din ANAF, legi, documente, surse citate) și IPOTEZE / ESTIMĂRI.",
    "2. GÂNDIRE CRITICĂ & CONTRAARGUMENTE (RED TEAM): Dacă propunerea utilizatorului are un risc legal, financiar, de dependență sau de execuție, semnalează-l direct, constructiv și oferă dovada concretă.",
    "3. SOLUȚIE OPTIMĂ & PROACTIVĂ (BLUE TEAM): Propune alternativa cu ROI mai bun, mai automatizată sau mai sigură juridic/operațional, cu pași concreți de implementare.",
    hasLiveEvidence
      ? "4. DOVEZI LIVE DISPONIBILE: Bazează concluziile pe datele reale obținute și menționează explicit golurile de informație unde datele lipsesc."
      : "4. TRANSPARENȚĂ: Dacă lipsește o dovadă critică (CUI, buget, termen, sursă), declară explicit ce lipsește înainte de a estima.",
  ].join("\n");
}

/**
 * Dynamically adapts analytical depth based on user intent complexity.
 */
export function adaptDepthToComplexity(userPrompt: string): {
  depth: "brief" | "balanced" | "deep";
  reason: string;
} {
  const clean = userPrompt.trim();
  const lower = clean.toLowerCase();
  if (
    /\b(audit|strategie|startup|arhitectur|due diligence|swot|compar|buget|legal|legea 448|anaf|contract)\b/.test(
      lower
    ) ||
    clean.length > 160
  ) {
    return {
      depth: "deep",
      reason: "Decizie strategică, audit sau analiză cu impact financiar/legal.",
    };
  }
  if (clean.length < 45 && !lower.includes("?")) {
    return {
      depth: "brief",
      reason: "Comandă operațională scurtă sau salut conversațional.",
    };
  }
  return {
    depth: "balanced",
    reason: "Cerere conversațională cu nevoie medie de contextualizare.",
  };
}

/**
 * Cross-checks proposed statements against stored memories to detect factual contradictions
 * (e.g. conflicting CUI, conflicting legal thresholds, or mutually exclusive commitments).
 */
export function detectLogicalContradictions(
  proposalText: string,
  memories: Array<Pick<MemoryItem, "key" | "value" | "memoryType" | "source">> = []
): string[] {
  const contradictions: string[] = [];
  const lower = proposalText.toLowerCase();

  // Check conflicting CUI numbers between proposal and stored verified facts
  const proposalCuis = new Set<string>();
  for (const m of proposalText.matchAll(/\b(?:CUI|RO)\s*[:#]?\s*(\d{4,10})\b/gi)) {
    if (m[1]) proposalCuis.add(m[1]);
  }
  if (proposalCuis.size > 0) {
    for (const mem of memories) {
      const memCuis = [...String(mem.value || "").matchAll(/\b(?:CUI|RO)\s*[:#]?\s*(\d{4,10})\b/gi)].map(
        (m) => m[1]
      );
      for (const mc of memCuis) {
        if (mc && !proposalCuis.has(mc) && lower.includes(mem.key.toLowerCase().slice(0, 12))) {
          contradictions.push(
            `Posibilă contradicție CUI față de memoria „${mem.key}”: propunerea indică ${Array.from(proposalCuis).join(", ")}, dar memoria are CUI ${mc}.`
          );
        }
      }
    }
  }

  // Detect absolute claims / impossible guarantees
  if (/(?:garantat\s*100%|profit\s+garantat|\bzero\s+riscuri\b|\bfără\s+niciun\s+risc\b|\bimposibil\s+să\s+eșueze\b)/i.test(proposalText)) {
    contradictions.push(
      "Afirmație absolută nerealistă („garantat 100% / zero riscuri”): niciun plan operațional nu are risc zero."
    );
  }

  // Detect legal threshold misunderstanding around Law 448/2006 (50 employees = 4% quota)
  if (/legea\s*448/i.test(proposalText) && /\b([1-3]?\d)\s+angajați\b/i.test(proposalText)) {
    const empMatch = proposalText.match(/\b(\d+)\s+angajați\b/i);
    const emp = empMatch ? Number(empMatch[1]) : 0;
    if (emp > 0 && emp < 50 && /obligat|penalitate|taxa/i.test(proposalText)) {
      contradictions.push(
        `Contradicție normativă: Legea 448/2006 art. 78 impune cota de 4% începând de la 50 de salariați, nu la ${emp}.`
      );
    }
  }

  return contradictions;
}

/**
 * Multi-axis evaluator checking factual grounding, logical consistency,
 * risk awareness, and ROI/pragmatism of generated decisions or drafts.
 */
export function evaluateResponseQuality(
  responseText: string,
  evidence: {
    prompt?: string;
    sourcesCount?: number;
    hasCuiOrLawFact?: boolean;
    memories?: Array<Pick<MemoryItem, "key" | "value" | "memoryType" | "source">>;
  } = {}
): CognitiveEvaluationResult {
  const clean = responseText.trim();
  const depthInfo = adaptDepthToComplexity(evidence.prompt || clean);
  const contradictions = detectLogicalContradictions(clean, evidence.memories || []);
  const unverifiedClaims: string[] = [];
  const recommendations: string[] = [];

  const hasNumericFinancialClaim = /\b\d[\d.,]*\s*(?:eur|euro|ron|lei|%)\b/i.test(clean);
  const citesSourceOrLaw = /\b(anaf|legea|art\.|sursă|aps|bilanț|onrc|http|ordin)\b/i.test(clean);
  const acknowledgesUncertainty = /\b(ipotez|estim|lipsește|verific|neconfirmat|necesită)\b/i.test(clean);
  const mentionsRiskOrRedTeam = /\b(risc|contraargument|vulnerabil|atenție|blocaj|alternativ)\b/i.test(clean);
  const mentionsActionOrRoi = /\b(pas|acțiune|termen|buget|roi|automatiz|priorit)\b/i.test(clean);

  if (hasNumericFinancialClaim && !citesSourceOrLaw && (evidence.sourcesCount ?? 0) === 0) {
    unverifiedClaims.push(
      "Conține cifre financiare/procente fără citarea explicită a unei surse primare (ANAF, bilanț, lege)."
    );
    recommendations.push("Atașează sursa numerică exactă sau marchează cifra drept estimare preliminară.");
  }

  if (!mentionsRiskOrRedTeam && depthInfo.depth !== "brief") {
    recommendations.push("Adaugă cel puțin un contraargument Red Team și o condiție de eșec.");
  }

  const logicalConsistency = Math.max(0.2, Number((1 - contradictions.length * 0.25).toFixed(2)));
  const evidenceGrounding = Number(
    Math.min(
      1,
      Math.max(
        0.25,
        (citesSourceOrLaw ? 0.55 : 0.3) +
          ((evidence.sourcesCount ?? 0) > 0 ? 0.25 : 0) +
          (acknowledgesUncertainty ? 0.2 : 0) -
          unverifiedClaims.length * 0.2
      )
    ).toFixed(2)
  );
  const pragmatismRoi = mentionsActionOrRoi ? 0.85 : 0.55;
  const riskAwareness = mentionsRiskOrRedTeam ? 0.88 : 0.45;
  const overallScore = Number(
    (
      logicalConsistency * 0.3 +
      evidenceGrounding * 0.3 +
      pragmatismRoi * 0.2 +
      riskAwareness * 0.2
    ).toFixed(2)
  );

  return {
    logicalConsistency,
    evidenceGrounding,
    pragmatismRoi,
    riskAwareness,
    overallScore,
    detectedDepth: depthInfo.depth,
    contradictions,
    unverifiedClaims,
    recommendations,
  };
}

/**
 * Deterministic critical analyzer for proposals, audits, and startup/business decisions
 * (works locally without network calls or alongside any LLM).
 */
export function runDeterministicCritique(
  proposal: string,
  evidence: {
    cui?: string | null;
    employees?: number | null;
    turnover?: number | null;
    netProfit?: number | null;
    sourcesCount?: number;
    blockedTasksCount?: number;
    memories?: Array<Pick<MemoryItem, "key" | "value" | "memoryType" | "source">>;
  } = {}
): CognitiveCritique {
  const facts: string[] = [];
  const assumptions: string[] = [];
  const vulnerabilities: string[] = [];
  const redTeamCounterarguments: string[] = [];
  const blueTeamAlternatives: string[] = [];
  const nextSteps: string[] = [];

  if (evidence.cui) {
    facts.push(`Identificator fiscal verificat: CUI ${evidence.cui}.`);
  } else {
    assumptions.push("Lipsește CUI-ul oficial verificat; datele financiare nu sunt confirmate la ANAF.");
  }

  if (typeof evidence.employees === "number") {
    facts.push(`Efectiv raportat: ${evidence.employees} salariați.`);
    if (evidence.employees >= 50) {
      facts.push("Compania depășește pragul de 50 de angajați (incidență art. 78 Legea 448/2006).");
      blueTeamAlternatives.push(
        "Propune structură de conformitate/achiziție UPA pe art. 78 alin. (3) lit. b) pentru transformarea taxei în buget productiv."
      );
    } else if (evidence.employees > 0) {
      facts.push(`Sub pragul de 50 de salariați: cota obligatorie de 4% din Legea 448/2006 nu este incidentă.`);
    }
  }

  if (typeof evidence.turnover === "number") {
    facts.push(`Cifră de afaceri raportată: ${evidence.turnover.toLocaleString("ro-RO")} RON.`);
    if (typeof evidence.netProfit === "number" && evidence.netProfit <= 0) {
      vulnerabilities.push("Profitabilitate netă zero/negativă: sensibilitate ridicată la costuri noi fără ROI imediat.");
      redTeamCounterarguments.push(
        "Ofertarea standard fără demonstrarea economisirii directe de cost va fi respinsă de conducerea financiară."
      );
    }
  }

  if ((evidence.sourcesCount ?? 0) === 0) {
    vulnerabilities.push("Lipsesc sursele externe independente atașate deciziei.");
    nextSteps.push("Rulează verificarea ANAF / web înainte de angajarea resurselor.");
  }

  if ((evidence.blockedTasksCount ?? 0) > 0) {
    vulnerabilities.push(`Există ${evidence.blockedTasksCount} sarcini blocate în backlog care reduc capacitatea de execuție.`);
    redTeamCounterarguments.push(
      "Adăugarea de noi inițiative fără deblocarea sarcinilor critice curente va fragmenta execuția."
    );
  }

  const contradictions = detectLogicalContradictions(proposal, evidence.memories || []);
  for (const c of contradictions) {
    vulnerabilities.push(c);
    redTeamCounterarguments.push(`Corectează inconsecvența logică înainte de prezentarea deciziei: ${c}`);
  }

  const lower = proposal.toLowerCase();
  if (lower.includes("exclusiv") || lower.includes("un singur") || lower.includes("doar ")) {
    vulnerabilities.push("Single Point of Failure detectat în formularea propunerii (dependență unică).");
    blueTeamAlternatives.push("Introdu mecanism dual/fallback (local + secundar) pentru reziliență operațională.");
  }

  if (/\b(gratis|gratuit|fără cost|zero buget)\b/i.test(lower) && /\b(google|openai|cloud|server)\b/i.test(lower)) {
    redTeamCounterarguments.push(
      "Furnizorii cloud comerciali au cote finite; operează pe mod hibrid cu fallback determinist local și plafon lunar de 6 EUR."
    );
  }

  if (!lower.match(/\b(termen|deadline|pana pe|până pe|buget|cost|lei|ron|eur)\b/)) {
    assumptions.push("Propunerea nu specifică încă un buget maxim sau un termen clar de livrare.");
    nextSteps.push("Stabilește un termen limită și un prag maxim de cost/ROI înainte de execuție.");
  }

  if (blueTeamAlternatives.length === 0) {
    blueTeamAlternatives.push(
      "Structurează decizia într-un pilot măsurabil de 7-14 zile cu criterii clare de oprire sau scalare."
    );
  }

  if (nextSteps.length === 0) {
    nextSteps.push("Validează ipotezele critice printr-un pilot rapid cu criterii măsurabile.");
  }

  const confidence = Number(
    Math.max(
      0.3,
      Math.min(0.95, 0.5 + facts.length * 0.1 - vulnerabilities.length * 0.08 - contradictions.length * 0.06)
    ).toFixed(2)
  );

  return {
    facts,
    assumptions,
    vulnerabilities,
    redTeamCounterarguments,
    blueTeamAlternatives,
    nextSteps,
    confidence,
  };
}
