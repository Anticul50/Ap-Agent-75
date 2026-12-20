/**
 * AP AGENT — CREATIVE INTELLIGENCE HYBRID SERVER RUNTIME (APS-CRE-v2.0)
 * Orchestrates local + zero-cost federated inspiration discovery (APS Library, Workspace OSS AST,
 * Scientific open-science repositories) and runs bounded 16-stage Red-Team hardened creative cycles.
 */
import { apsSearch } from "./library.server";
import { inspectWorkspaceRepository } from "./repository-knowledge.server";
import { searchScientificSources } from "./scientific-knowledge.server";
import {
  authorizeCreativeExecution,
  CREATIVE_CAPABILITIES_35,
  CREATIVE_RED_TEAM_20,
  loadAllCreativeOutcomes,
  runControlledCreativeCycle,
  type CreativeAutonomyLevel,
  type CreativeConcept,
  type CreativeContext,
  type CreativeOutcome,
  type CreativeProvenance,
} from "../sdk/creative-intelligence";
import {
  CostBudgetGuard,
  defaultBudgetGuard,
  defaultResearchRateLimiter,
  ResearchRateLimiter,
} from "../sdk/security-cost-guard";

type CreativeOriginType = CreativeProvenance["origin_type"];

export async function gatherZeroCostCreativeInspiration(
  objective: string,
  allowExternalCalls: boolean
): Promise<{
  materials: Array<{
    title: string;
    content: string;
    domain?: string;
    license?: string;
    originType?: CreativeOriginType;
  }>;
  sourcesQueried: string[];
  warnings: string[];
}> {
  const cleanObjective = String(objective || "").trim().slice(0, 220);
  const materials: Array<{
    title: string;
    content: string;
    domain?: string;
    license?: string;
    originType?: CreativeOriginType;
  }> = [];
  const sourcesQueried: string[] = [];
  const warnings: string[] = [];

  // 1. AccessPower Standard local library (0 EUR, deterministic accessibility-by-design)
  try {
    sourcesQueried.push("aps_library");
    const matches = apsSearch(cleanObjective, { limit: 3 });
    for (const m of matches) {
      materials.push({
        title: `APS ${m.id}: ${m.context?.heading || m.s || m.level}`,
        content: `${m.text}${m.context?.paragraph?.t ? ` — ${m.context.paragraph.t.slice(0, 260)}` : ""}`,
        domain: "accesibilitate_aps",
        license: "APS_INTERNAL",
        originType: "knowledge",
      });
    }
  } catch (err: any) {
    warnings.push(`aps_library: ${err?.message || "indisponibil"}`);
  }

  // 2. Local Open-Source Repository Recombination (strictly sandboxed inside workspace root)
  try {
    sourcesQueried.push("workspace_oss_ast");
    const repoRes = await inspectWorkspaceRepository(process.cwd(), "src/sdk", 4);
    for (const f of repoRes.analyzed.slice(0, 3)) {
      materials.push({
        title: `Modul OSS ${f.path}`,
        content: `${f.summary} · Exporturi disponibile: ${f.exports.slice(0, 8).join(", ")}`,
        domain: "arhitectura_software",
        license: "MIT",
        originType: "document",
      });
    }
  } catch (err: any) {
    warnings.push(`workspace_oss_ast: ${err?.message || "indisponibil"}`);
  }

  // 3. Optional open-science inspiration (arXiv / OpenAlex / Crossref, 0 EUR)
  if (allowExternalCalls) {
    try {
      sourcesQueried.push("scientific_public");
      const sci = await searchScientificSources(cleanObjective, 2);
      warnings.push(...sci.warnings);
      for (const p of sci.papers) {
        materials.push({
          title: p.title,
          content: p.abstract.slice(0, 900),
          domain: "stiinta_deschisa",
          license: "CC-BY-4.0",
          originType: "web_untrusted",
        });
      }
    } catch (err: any) {
      warnings.push(`scientific_public: ${err?.message || "indisponibil"}`);
    }
  }

  return {
    materials,
    sourcesQueried: Array.from(new Set(sourcesQueried)),
    warnings: Array.from(new Set(warnings)),
  };
}

export async function executeHybridCreativeRun(input: {
  objective: string;
  projectId?: string;
  sensitivity?: CreativeContext["sensitivity"];
  isolatedFromProjects?: string[];
  autonomyLevel?: CreativeAutonomyLevel;
  domain?: string;
  conceptKind?: CreativeConcept["kind"];
  allowExternalCalls?: boolean;
  externalBudgetEur?: number;
  externalMaterials?: Array<{
    title: string;
    content: string;
    domain?: string;
    license?: string;
    originType?: CreativeOriginType;
  }>;
  budgetGuard?: CostBudgetGuard;
  rateLimiter?: ResearchRateLimiter;
}): Promise<{
  ok: boolean;
  outcome?: CreativeOutcome;
  sourcesQueried?: string[];
  warnings?: string[];
  error?: string;
}> {
  const cleanObjective = String(input.objective || "").trim();
  if (cleanObjective.length < 3) {
    return { ok: false, error: "Obiectivul creativ trebuie să aibă cel puțin 3 caractere." };
  }

  const budgetGuard = input.budgetGuard ?? defaultBudgetGuard;
  const limiter = input.rateLimiter ?? defaultResearchRateLimiter;
  const maxCost = Math.max(0, input.externalBudgetEur ?? 0);

  if (maxCost > 0) {
    const can = budgetGuard.canSpend(0.01, "hybrid_creative", maxCost, "creative_engine");
    if (!can.allowed) {
      return { ok: false, error: can.reason || "Buget creativ depășit în AP Cost Guard." };
    }
  }

  const rate = limiter.checkAndRecord(`creative:${input.projectId ?? "default"}:${cleanObjective.toLowerCase()}`);
  if (!rate.allowed) {
    return { ok: false, error: rate.reason || "Prea multe cereri creative consecutive identice." };
  }

  const gathered = await gatherZeroCostCreativeInspiration(
    cleanObjective,
    input.allowExternalCalls !== false
  );

  const outcome = runControlledCreativeCycle({
    objective: cleanObjective,
    projectId: input.projectId,
    sensitivity: input.sensitivity,
    isolatedFromProjects: input.isolatedFromProjects,
    autonomyLevel: input.autonomyLevel ?? "L2",
    domain: input.domain,
    conceptKind: input.conceptKind,
    externalMaterials: [...(input.externalMaterials || []), ...gathered.materials],
    limits: { externalBudgetEur: maxCost },
    budgetGuard,
  });

  return {
    ok: outcome.state !== "BLOCKED" && outcome.state !== "REJECTED",
    outcome,
    sourcesQueried: gathered.sourcesQueried,
    warnings: gathered.warnings,
    error:
      outcome.state === "BLOCKED" || outcome.state === "REJECTED"
        ? outcome.acceptance.reasons.join("; ")
        : undefined,
  };
}

export function authorizeHybridCreativeOutcome(input: {
  outcomeId: string;
  requestedLevel: CreativeAutonomyLevel;
  actionDescription: string;
  userApproved: boolean;
  budgetGuard?: CostBudgetGuard;
}): { ok: boolean; allowed: boolean; outcome?: CreativeOutcome; reason?: string } {
  const all = loadAllCreativeOutcomes();
  const target = all.find((o) => o.outcome_id === input.outcomeId);
  if (!target) {
    return { ok: false, allowed: false, reason: "Rezultatul creativ nu a fost găsit pe server." };
  }
  const res = authorizeCreativeExecution(target, {
    requestedLevel: input.requestedLevel,
    actionDescription: input.actionDescription,
    userApproved: input.userApproved,
    budgetGuard: input.budgetGuard,
  });
  return {
    ok: true,
    allowed: res.allowed,
    outcome: res.outcome,
    reason: res.reason,
  };
}

export function getCreativeEngineServerStatus() {
  return {
    standard: "APS-CRE-v2.0",
    capabilitiesCount: CREATIVE_CAPABILITIES_35.length,
    redTeamCount: CREATIVE_RED_TEAM_20.length,
    storedOutcomeCount: loadAllCreativeOutcomes().length,
    defaultAutonomyLevel: "L2",
    defaultBudgetEur: 0,
  };
}
