/**
 * AP AGENT — RESEARCH INTELLIGENCE HYBRID SERVER RUNTIME (APS-RES-v2.0)
 * Orchestrates federated zero-cost source discovery (APS Library, Romanian Laws,
 * Scientific repositories, Workspace AST, and SSRF-guarded public web) and executes
 * controlled research pipelines bounded by Goal Contract, Watchdog, and Cost Guard.
 */
import { findLaw, LAWS } from "./laws";
import { readLaw } from "./laws.server";
import { apsSearch } from "./library.server";
import { inspectWorkspaceRepository } from "./repository-knowledge.server";
import { searchScientificSources } from "./scientific-knowledge.server";
import { isSafePublicHttpUrl } from "./safe-fetch.server";
import { readWebPage, searchWebLive } from "./web-search.server";
import {
  ApResearchRuntime,
  buildResearchGraph,
  computeDeterministicHash,
  evaluateTerminationConditions,
  loadAllResearchObjects,
  RESEARCH_CAPABILITIES_70,
  RESEARCH_RED_TEAM_20,
  transitionResearchState,
  type APResearchGraph,
  type APUniversalResearchObject,
  type ExternalDiscoveryItem,
  type ResearchProfileId,
} from "../sdk/research-intelligence";
import {
  CostBudgetGuard,
  defaultBudgetGuard,
  defaultResearchRateLimiter,
  ResearchRateLimiter,
} from "../sdk/security-cost-guard";
import type { UniversalKnowledgeObject } from "../sdk/knowledge-intelligence";

export interface FederatedDiscoveryOptions {
  objective: string;
  authorizedSources?: string[];
  maxRequests?: number;
  recursionDepth?: number;
  allowExternalCalls?: boolean;
  includeWebPageRead?: boolean;
  workspaceDir?: string;
}

export interface FederatedDiscoveryResult {
  discovered: ExternalDiscoveryItem[];
  sourcesQueried: string[];
  multiHopHopsExecuted: number;
  warnings: string[];
}

function normalizeQueryWords(text: string): string {
  return String(text || "")
    .replace(/[?!.,;:()"]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function deriveMultiHopFollowUpQuery(objective: string, items: ExternalDiscoveryItem[]): string | null {
  const joined = items.map((i) => `${i.title} ${i.excerpt}`).join(" ");
  const lawMatch = /\b(?:legea|law|ord\.?|hg)\s*(?:nr\.?\s*)?(\d{2,4}(?:\/\d{4})?)/i.exec(joined);
  if (lawMatch && !objective.toLowerCase().includes(lawMatch[1]!.toLowerCase())) {
    return `Legea ${lawMatch[1]} obligații și excepții`;
  }
  const doiMatch = /\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/.exec(joined);
  if (doiMatch) {
    return doiMatch[1]!;
  }
  const cuiMatch = /\b(?:CUI|CIF)\s*(?:RO)?\s*(\d{4,10})\b/i.exec(joined);
  if (cuiMatch && !objective.includes(cuiMatch[1]!)) {
    return `CUI ${cuiMatch[1]} date publice`;
  }
  return null;
}

export async function discoverFederatedResearchSources(
  opts: FederatedDiscoveryOptions
): Promise<FederatedDiscoveryResult> {
  const cleanObjective = normalizeQueryWords(opts.objective).slice(0, 260);
  const maxRequests = Math.max(1, Math.min(60, opts.maxRequests ?? 12));
  const maxDepth = Math.max(0, Math.min(3, opts.recursionDepth ?? 1));
  const allowExternal = opts.allowExternalCalls !== false;
  const authorized = new Set(
    opts.authorizedSources?.length
      ? opts.authorizedSources
      : ["aps_library", "legal_ro", "repository_ast", "scientific_public", "web_public", "local_knowledge"]
  );

  const discovered: ExternalDiscoveryItem[] = [];
  const sourcesQueried: string[] = [];
  const warnings: string[] = [];
  const seenKeys = new Set<string>();
  const seenFollowUpHashes = new Set<string>([computeDeterministicHash(cleanObjective.toLowerCase())]);

  const pushCandidate = (item: ExternalDiscoveryItem) => {
    if (discovered.length >= maxRequests) return;
    const key = `${item.sourceType}:${item.url || item.title}`.toLowerCase();
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    discovered.push(item);
  };

  // 1. AccessPower Standard Library (local zero-cost normative source)
  if (authorized.has("aps_library") && discovered.length < maxRequests) {
    try {
      sourcesQueried.push("aps_library");
      const matches = apsSearch(cleanObjective, { limit: 4 });
      for (const req of matches) {
        pushCandidate({
          title: `APS ${req.id}: ${req.context?.heading || req.s || req.level}`,
          url: `https://aps.local/requirements/${encodeURIComponent(req.id)}`,
          excerpt: `${req.text}${req.context?.paragraph?.t ? ` — ${req.context.paragraph.t.slice(0, 320)}` : ""}`,
          sourceType: "aps_library",
          evidenceType: "official_registry",
          originGroup: "aps_standard_local",
          authorityHint: 0.92,
          license: "aps_standard",
        });
      }
    } catch (err: any) {
      warnings.push(`aps_library: ${err?.message || "eroare"}`);
    }
  }

  // 2. Romanian Legislation Catalog & official portal (legislatie.just.ro)
  if (authorized.has("legal_ro") && discovered.length < maxRequests) {
    const matchedLaw =
      findLaw(cleanObjective) ||
      (/\b(handicap|dizabilit|accesibil|448|232|eaa|wcag)\b/i.test(cleanObjective) ? LAWS[0] : null);
    if (matchedLaw) {
      sourcesQueried.push(`legal_ro:${matchedLaw.id}`);
      if (allowExternal) {
        try {
          const lawData = await readLaw(matchedLaw.id, { query: cleanObjective.split(" ").slice(0, 3).join(" ") });
          const textExcerpt =
            lawData.articleText ||
            lawData.matches?.slice(0, 2).map((m) => `Art. ${m.n}: ${m.text}`).join("\n") ||
            lawData.excerpt ||
            `${matchedLaw.title} — ${matchedLaw.about}`;
          pushCandidate({
            title: `${matchedLaw.short}: ${matchedLaw.title}`,
            url: matchedLaw.official,
            excerpt: textExcerpt.slice(0, 1400),
            sourceType: "legal_ro",
            evidenceType: "official_registry",
            originGroup: "legislatie.just.ro",
            authorityHint: 0.95,
            license: "public_official_ro",
            inaccessible: !lawData.ok && !matchedLaw.about,
          });
        } catch (err: any) {
          pushCandidate({
            title: `${matchedLaw.short} (catalog oficial local)`,
            url: matchedLaw.official,
            excerpt: `${matchedLaw.title} — ${matchedLaw.about} (Stare: ${matchedLaw.status})`,
            sourceType: "legal_ro",
            evidenceType: "official_registry",
            originGroup: "legislatie.just.ro",
            authorityHint: 0.85,
            license: "public_official_ro",
          });
          warnings.push(`legal_ro live fallback la catalog: ${err?.message || "indisponibil"}`);
        }
      } else {
        pushCandidate({
          title: `${matchedLaw.short} (catalog oficial offline)`,
          url: matchedLaw.official,
          excerpt: `${matchedLaw.title} — ${matchedLaw.about} (Stare: ${matchedLaw.status})`,
          sourceType: "legal_ro",
          evidenceType: "official_registry",
          originGroup: "legislatie.just.ro",
          authorityHint: 0.84,
          license: "public_official_ro",
        });
      }
    }
  }

  // 3. Repository AST Intelligence (strictly confined inside workspace root)
  if (
    authorized.has("repository_ast") &&
    discovered.length < maxRequests &&
    (/\b(cod|sdk|arhitect|modul|server|repo|typescript|api|functi|sistem|engine|research|security)\b/i.test(cleanObjective) ||
      Boolean(opts.workspaceDir))
  ) {
    try {
      sourcesQueried.push("repository_ast");
      const repoRes = await inspectWorkspaceRepository(process.cwd(), opts.workspaceDir || "src/sdk", 6);
      for (const file of repoRes.analyzed.slice(0, 3)) {
        pushCandidate({
          title: `AST ${file.path}`,
          excerpt: `${file.summary} · Exporturi: ${file.exports.slice(0, 12).join(", ")}`,
          sourceType: "repository_ast",
          evidenceType: "source_code_ast",
          originGroup: "workspace_ast",
          authorityHint: 0.9,
          license: "workspace_internal",
        });
      }
    } catch (err: any) {
      warnings.push(`repository_ast: ${err?.message || "eroare"}`);
    }
  }

  // 4. Scientific Public Repositories (arXiv, OpenAlex, Crossref - 0 EUR)
  if (allowExternal && authorized.has("scientific_public") && discovered.length < maxRequests) {
    try {
      sourcesQueried.push("scientific_public");
      const sci = await searchScientificSources(cleanObjective, 2);
      warnings.push(...sci.warnings);
      for (const paper of sci.papers) {
        pushCandidate({
          title: paper.title,
          url: paper.url,
          excerpt: `${paper.abstract}${paper.doi ? ` (DOI: ${paper.doi})` : ""}`,
          sourceType: "scientific",
          evidenceType: "scientific_paper",
          originGroup: paper.originGroup,
          author: paper.authors.slice(0, 3).join(", "),
          publicationDate: paper.year ? `${paper.year}-01-01` : undefined,
          authorityHint: 0.88,
          license: "open_science",
        });
      }
    } catch (err: any) {
      warnings.push(`scientific_public: ${err?.message || "eroare"}`);
    }
  }

  // 5. Public Web Discovery (SSRF-guarded public HTTP/HTTPS only)
  if (allowExternal && authorized.has("web_public") && discovered.length < maxRequests) {
    try {
      sourcesQueried.push("web_public");
      const webResults = await searchWebLive(cleanObjective, false);
      for (const r of webResults.slice(0, 4)) {
        if (!isSafePublicHttpUrl(r.url)) continue;
        let excerpt = r.snippet || r.title;
        if (opts.includeWebPageRead && discovered.length < 2) {
          const page = await readWebPage(r.url, 2200);
          if (page.ok && page.text) {
            excerpt = `${r.snippet}\n${page.text.slice(0, 1400)}`;
          }
        }
        pushCandidate({
          title: r.title,
          url: r.url,
          excerpt,
          sourceType: "web_public",
          evidenceType: "web_article",
          publicationDate: r.publishedAt,
          authorityHint: 0.62,
          license: "public_web",
        });
      }
    } catch (err: any) {
      warnings.push(`web_public: ${err?.message || "eroare"}`);
    }
  }

  // 6. Controlled Multi-Hop Follow-up (strictly bounded by recursionDepth & deduplicated query hashes)
  let multiHopHopsExecuted = 0;
  if (allowExternal && maxDepth >= 1 && discovered.length > 0 && discovered.length < maxRequests) {
    const hopQuery = deriveMultiHopFollowUpQuery(cleanObjective, discovered);
    if (hopQuery) {
      const hopHash = computeDeterministicHash(hopQuery.toLowerCase());
      if (!seenFollowUpHashes.has(hopHash)) {
        seenFollowUpHashes.add(hopHash);
        multiHopHopsExecuted = 1;
        sourcesQueried.push("multi_hop_followup");
        if (authorized.has("aps_library")) {
          for (const req of apsSearch(hopQuery, { limit: 2 })) {
            pushCandidate({
              title: `[Multi-Hop] APS ${req.id}: ${req.context?.heading || req.s || req.level}`,
              url: `https://aps.local/requirements/${encodeURIComponent(req.id)}`,
              excerpt: req.text,
              sourceType: "aps_library",
              evidenceType: "official_registry",
              originGroup: "aps_standard_local",
              authorityHint: 0.9,
              license: "aps_standard",
            });
          }
        }
        if (authorized.has("scientific_public") && discovered.length < maxRequests) {
          try {
            const hopSci = await searchScientificSources(hopQuery, 1);
            for (const paper of hopSci.papers) {
              pushCandidate({
                title: `[Multi-Hop] ${paper.title}`,
                url: paper.url,
                excerpt: paper.abstract,
                sourceType: "scientific",
                evidenceType: "scientific_paper",
                originGroup: paper.originGroup,
                author: paper.authors.slice(0, 2).join(", "),
                authorityHint: 0.85,
                license: "open_science",
              });
            }
          } catch {}
        }
      }
    }
  }

  return {
    discovered: discovered.slice(0, maxRequests),
    sourcesQueried: Array.from(new Set(sourcesQueried)),
    multiHopHopsExecuted,
    warnings: Array.from(new Set(warnings)),
  };
}

export async function executeHybridResearchRun(input: {
  objective: string;
  profile?: ResearchProfileId;
  authorizedSources?: string[];
  allowExternalCalls?: boolean;
  includeWebPageRead?: boolean;
  maximumCostEur?: number;
  localKnowledge?: UniversalKnowledgeObject[];
  localDocuments?: Array<{ name: string; content: string }>;
  externalItems?: ExternalDiscoveryItem[];
  budgetGuard?: CostBudgetGuard;
  rateLimiter?: ResearchRateLimiter;
}): Promise<{
  ok: boolean;
  research?: APUniversalResearchObject;
  graph?: APResearchGraph;
  sourcesQueried?: string[];
  multiHopHopsExecuted?: number;
  warnings?: string[];
  error?: string;
}> {
  const cleanObjective = String(input.objective || "").trim();
  if (cleanObjective.length < 3) {
    return { ok: false, error: "Obiectivul cercetării trebuie să aibă cel puțin 3 caractere." };
  }

  const budgetGuard = input.budgetGuard ?? defaultBudgetGuard;
  const limiter = input.rateLimiter ?? defaultResearchRateLimiter;
  const maxCost = Math.max(0, input.maximumCostEur ?? 0);

  // Zero-cost policy: reject unapproved external spend upfront
  if (maxCost > 0) {
    const check = budgetGuard.canSpend(0.01, "hybrid_research", maxCost, "research_coordinator");
    if (!check.allowed) {
      return { ok: false, error: check.reason || "Buget depășit în AP Cost Guard." };
    }
  }

  const rate = limiter.checkAndRecord(`research:${input.profile ?? "standard"}:${cleanObjective.toLowerCase()}`);
  if (!rate.allowed) {
    return { ok: false, error: rate.reason || "Prea multe cereri identice consecutive." };
  }

  const t0 = Date.now();
  let obj = ApResearchRuntime.create({
    objective: cleanObjective,
    profile: input.profile ?? "standard",
    authorized_sources: input.authorizedSources,
    allowExternalCalls: input.allowExternalCalls ?? true,
    maximum_cost: maxCost,
  });

  const val = ApResearchRuntime.validate(obj);
  if (!val.ok) {
    return { ok: false, research: val.object, error: val.reasons.join("; ") };
  }
  obj = ApResearchRuntime.start(val.object);

  const stopPre = evaluateTerminationConditions(obj, { elapsedMs: Date.now() - t0 });
  if (stopPre.shouldStop) {
    const stopped = transitionResearchState(obj, stopPre.targetState, {
      triggerEvent: "hybrid_precheck_stop",
      executorId: "termination_controller",
      authorizationNote: stopPre.reason,
    }).object;
    return { ok: true, research: stopped, graph: buildResearchGraph(stopped), warnings: [stopPre.reason || ""] };
  }

  const fed = await discoverFederatedResearchSources({
    objective: cleanObjective,
    authorizedSources: obj.contract.authorized_sources,
    maxRequests: Math.min(obj.contract.maximum_source_requests, 12),
    recursionDepth: obj.contract.maximum_recursion_depth,
    allowExternalCalls: obj.contract.resource_budget.allowExternalCalls,
    includeWebPageRead: input.includeWebPageRead,
  });

  const mergedExternal = [...(input.externalItems || []), ...fed.discovered];
  const disc = ApResearchRuntime.discover(obj, {
    localKnowledge: input.localKnowledge,
    localDocuments: input.localDocuments,
    externalItems: mergedExternal,
  });
  obj = disc.object;
  if (obj.state === "SECURITY_BLOCKED") {
    return { ok: false, research: obj, graph: buildResearchGraph(obj), error: "Cercetarea a fost blocată de politica de securitate." };
  }

  const ret = ApResearchRuntime.retrieve(obj, disc.discovered);
  obj = ApResearchRuntime.extract(ret.object);
  obj = ApResearchRuntime.analyze(obj);
  obj = ApResearchRuntime.verify(obj);
  obj = {
    ...obj,
    resources_consumed: {
      ...obj.resources_consumed,
      recursion_depth_reached: Math.min(obj.contract.maximum_recursion_depth, fed.multiHopHopsExecuted),
      elapsed_ms: Math.max(1, Date.now() - t0),
    },
  };
  obj = ApResearchRuntime.synthesize(obj, budgetGuard);

  return {
    ok: true,
    research: obj,
    graph: buildResearchGraph(obj),
    sourcesQueried: fed.sourcesQueried,
    multiHopHopsExecuted: fed.multiHopHopsExecuted,
    warnings: fed.warnings,
  };
}

export function getResearchEngineServerStatus() {
  return {
    standard: "APS-RES-v2.0",
    capabilitiesCount: RESEARCH_CAPABILITIES_70.length,
    redTeamCount: RESEARCH_RED_TEAM_20.length,
    storedResearchCount: loadAllResearchObjects().length,
    defaultBudgetEur: 0,
  };
}
