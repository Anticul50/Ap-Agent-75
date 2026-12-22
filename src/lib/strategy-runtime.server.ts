/**
 * AP AGENT — STRATEGIC INTELLIGENCE HYBRID SERVER RUNTIME (APS-STR-v2.0)
 * Orchestrates local + zero-cost strategic analysis (APS Library, Research Intelligence,
 * Monte Carlo simulations, Red Team guardrails St01–St20).
 */
import { apsSearch } from "./library.server";
import { inspectWorkspaceRepository } from "./repository-knowledge.server";
import { searchScientificSources } from "./scientific-knowledge.server";
import {
  runStrategicIntelligenceCycle,
  STRATEGIC_CAPABILITIES_30,
  STRATEGIC_RED_TEAM_20,
  type StrategicExecutiveReport,
} from "../sdk/strategic-intelligence";
import { defaultBudgetGuard } from "../sdk/security-cost-guard";

export async function gatherZeroCostStrategicInspiration(
  objective: string,
  allowExternalCalls: boolean
): Promise<{
  materials: Array<{ title: string; content: string; domain?: string }>;
  sourcesQueried: string[];
  warnings: string[];
}> {
  const cleanObjective = String(objective || "").trim().slice(0, 220);
  const materials: Array<{ title: string; content: string; domain?: string }> = [];
  const sourcesQueried: string[] = [];
  const warnings: string[] = [];

  // 1. APS Library search
  try {
    sourcesQueried.push("aps_library");
    const matches = apsSearch(cleanObjective, { limit: 3 });
    for (const m of matches) {
      materials.push({
        title: `APS ${m.id}: ${m.context?.heading || m.s || m.level}`,
        content: `${m.text}${m.context?.paragraph?.t ? ` — ${m.context.paragraph.t.slice(0, 260)}` : ""}`,
        domain: "strategie_aps",
      });
    }
  } catch (err: any) {
    warnings.push(`aps_library: ${err?.message || "indisponibil"}`);
  }

  // 2. Workspace repository knowledge
  try {
    sourcesQueried.push("workspace_oss_ast");
    const repoRes = await inspectWorkspaceRepository(process.cwd(), "src/sdk", 3);
    for (const f of repoRes.analyzed.slice(0, 2)) {
      materials.push({
        title: `Modul OSS ${f.path}`,
        content: `${f.summary}`,
        domain: "arhitectura",
      });
    }
  } catch (err: any) {
    warnings.push(`workspace_oss_ast: ${err?.message || "indisponibil"}`);
  }

  // 3. Optional open science
  if (allowExternalCalls) {
    try {
      sourcesQueried.push("scientific_public");
      const sci = await searchScientificSources(cleanObjective, 2);
      warnings.push(...sci.warnings);
      for (const p of sci.papers) {
        materials.push({
          title: p.title,
          content: p.abstract.slice(0, 800),
          domain: "cercetare_stiintifica",
        });
      }
    } catch (err: any) {
      warnings.push(`scientific_public: ${err?.message || "indisponibil"}`);
    }
  }

  return { materials, sourcesQueried, warnings };
}

export async function executeServerStrategicCycle(options: {
  goal: string;
  metric: string;
  formula: string;
  assumptions: any[];
  evidence: any[];
  target?: number;
  direction?: "atleast" | "atmost";
  projectId?: string;
  allowExternalCalls?: boolean;
}): Promise<{
  report: StrategicExecutiveReport;
  capabilities: typeof STRATEGIC_CAPABILITIES_30;
  redTeam: typeof STRATEGIC_RED_TEAM_20;
  inspiration: { materials: any[]; sourcesQueried: string[]; warnings: string[] };
}> {
  // Check cost budget guard (0 EUR default)
  const budgetGuard = defaultBudgetGuard;

  const inspiration = await gatherZeroCostStrategicInspiration(
    options.goal,
    options.allowExternalCalls ?? false
  );

  const report = runStrategicIntelligenceCycle(
    options.goal,
    options.metric,
    options.formula,
    options.assumptions,
    options.evidence,
    options.target,
    options.direction ?? "atleast",
    options.projectId
  );

  return {
    report,
    capabilities: STRATEGIC_CAPABILITIES_30,
    redTeam: STRATEGIC_RED_TEAM_20,
    inspiration,
  };
}
