/**
 * ENHANCEMENT #1: Unified Voice & Text Command Dispatcher (0 EUR Free-Tier)
 *
 * Routes natural Romanian voice or text commands straight into AURA's live modules:
 * - YouTube URL / "rezumă youtube" -> analyzeYoutubeVideo (#3)
 * - "wcag" / "accesibilitate" / "viteză" / "pagespeed" + URL -> combined WCAG 2.2 + Web Vitals audit
 * - "analizează pagina" / "rezumă link" + HTTPS URL -> analyzeUrlsWithContext (#2)
 * - "licitații" / "ted" -> searchTedEuTenders (EU/RO)
 * - "data.gov" / "date publice" -> searchDataGovRo (RO/EU)
 * - "briefing" / "curs bnr" / "flux" -> AP Automation Flows daily briefing
 * - Any other question -> runGroundedWebResearch (#2)
 */

import { searchDataGovRo, searchTedEuTenders } from "../ap-open-ecosystem/eu-ro-monitor.server";
import { runLiveWcagAudit } from "../ap-open-ecosystem/wcag-auditor.server";
import { apAutomationFlowsEngine } from "../ap-automation-flows/ap-automation-engine.server";
import { analyzeUrlsWithContext, runGroundedWebResearch } from "./google-research.server";
import { analyzeYoutubeVideo, extractYoutubeVideoId } from "./youtube-intelligence.server";
import { runLivePageSpeedInsights } from "./web-vitals-analytics.server";
import type { BusinessArchiveCategory, GroundedSourceCitation } from "./contracts";
import {
  buildSelfDiagnosticsSnapshot,
  formatSelfDiagnosticsText,
  isSelfStatusQuestion,
} from "./self-diagnostics.server";

export interface UnifiedCommandResponse {
  id: string;
  command: string;
  intent:
    | "self_status"
    | "youtube_analyze"
    | "site_audit_combined"
    | "url_context"
    | "eu_ro_tenders"
    | "data_gov_ro"
    | "automation_briefing"
    | "grounded_research";
  intentLabel: string;
  title: string;
  summary: string;
  details: string;
  spokenReply: string;
  sourceUrl: string;
  score: number;
  archiveCategory: BusinessArchiveCategory;
  citations: GroundedSourceCitation[];
  executedAt: string;
  latencyMs: number;
}

const URL_EXTRACT_REGEX = /\bhttps?:\/\/[^\s<>"')]+/gi;

function extractFirstUrl(text: string): string | null {
  const m = text.match(URL_EXTRACT_REGEX);
  if (m && m[0]) return m[0].replace(/[.,;!?]+$/, "");
  // Also match bare domains like "auditeaza example.com"
  const bare = text.match(/\b([a-zA-Z0-9-]+\.(?:ro|com|eu|org|net|gov\.ro|edu\.ro)(?:\/[^\s<>"')]*)?)\b/i);
  if (bare && bare[1]) return `https://${bare[1].replace(/[.,;!?]+$/, "")}`;
  return null;
}

export async function dispatchUnifiedCommand(rawCommand: string): Promise<UnifiedCommandResponse> {
  const command = String(rawCommand || "").trim().slice(0, 1200);
  if (!command) {
    throw new Error("Introdu sau dictează o comandă (ex: „Auditează https://example.com” sau „Caută licitații accesibilitate”).");
  }

  const started = Date.now();
  const lower = command.toLowerCase();
  const url = extractFirstUrl(command);

  // 0. Authorized Self-Diagnostics (active AI models, storage, budget, flows)
  if (!url && isSelfStatusQuestion(command)) {
    const snap = buildSelfDiagnosticsSnapshot();
    const formatted = formatSelfDiagnosticsText(snap);
    return {
      id: `cmd-${Date.now().toString(36)}`,
      command,
      intent: "self_status",
      intentLabel: "Auto-diagnostic AP Agent",
      title: formatted.title,
      summary: formatted.summary,
      details: formatted.details,
      spokenReply: formatted.spokenReply,
      sourceUrl: "",
      score: snap.authorized ? 100 : 0,
      archiveCategory: "general",
      citations: [],
      executedAt: new Date().toISOString(),
      latencyMs: Date.now() - started,
    };
  }

  // 1. YouTube URL detected
  if (url && extractYoutubeVideoId(url)) {
    const yt = await analyzeYoutubeVideo({
      url,
      focusQuestion: command.replace(url, "").trim() || undefined,
    });
    const details = [
      yt.summary,
      yt.keyTakeaways.length > 0 ? `\nIdei principale:\n${yt.keyTakeaways.map((k) => `- ${k}`).join("\n")}` : "",
      yt.actionItems.length > 0 ? `\nAcțiuni recomandate:\n${yt.actionItems.map((a) => `- ${a}`).join("\n")}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    return {
      id: `cmd-${Date.now().toString(36)}`,
      command,
      intent: "youtube_analyze",
      intentLabel: "Analiză YouTube",
      title: `YouTube: ${yt.metadata.title}`,
      summary: yt.summary,
      details,
      spokenReply: `Am analizat videoclipul ${yt.metadata.title} de pe canalul ${yt.metadata.authorName}. ${yt.summary.slice(0, 320)}`,
      sourceUrl: yt.metadata.url,
      score: 0,
      archiveCategory: "youtube",
      citations: [
        { title: yt.metadata.title, url: yt.metadata.url, domain: "youtube.com" },
        ...yt.citations,
      ],
      executedAt: new Date().toISOString(),
      latencyMs: Date.now() - started,
    };
  }

  // 2. Site Audit (WCAG + Core Web Vitals)
  if (
    url &&
    /(audit|wcag|accesibil|vitez|pagespeed|vitals|performan|seo|verific[aă]\s+site)/i.test(lower)
  ) {
    const [wcag, psi] = await Promise.all([
      runLiveWcagAudit(url).catch(() => null),
      runLivePageSpeedInsights({ url, strategy: "mobile", includeWcagCorrelation: false }).catch(() => null),
    ]);

    if (!wcag && !psi) {
      throw new Error("Nu am putut audita adresa furnizată. Verifică dacă este un site public HTTPS.");
    }

    const wcagPart = wcag
      ? `WCAG 2.2 AA: ${wcag.score}/100 (${wcag.grade}) — ${wcag.summary.passed} trecute, ${wcag.summary.failed} probleme (${wcag.summary.critical} critice).`
      : "WCAG 2.2 AA: indisponibil.";
    const psiPart = psi
      ? `Performanță: ${psi.scores.performance ?? "N/A"}/100 · Accesibilitate: ${psi.scores.accessibility ?? "N/A"}/100 · SEO: ${psi.scores.seo ?? "N/A"}/100.`
      : "Core Web Vitals: indisponibil.";

    const failedLines = wcag
      ? wcag.checks
          .filter((c) => !c.passed)
          .slice(0, 5)
          .map((c) => `- [${c.severity.toUpperCase()}] ${c.title}: ${c.recommendation}`)
      : [];
    const vitalLines = psi ? psi.vitals.map((v) => `- ${v.label}: ${v.displayValue} (${v.status})`) : [];

    const combinedScore = wcag?.score ?? psi?.scores.performance ?? 0;

    return {
      id: `cmd-${Date.now().toString(36)}`,
      command,
      intent: "site_audit_combined",
      intentLabel: "Audit Combinat WCAG + Web Vitals",
      title: `Audit Site: ${wcag?.finalHost || psi?.finalUrl || url}`,
      summary: `${wcagPart} ${psiPart}`,
      details: [
        wcagPart,
        psiPart,
        failedLines.length > 0 ? `\nPriorități remediere WCAG:\n${failedLines.join("\n")}` : "",
        vitalLines.length > 0 ? `\nMetrici Core Web Vitals:\n${vitalLines.join("\n")}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
      spokenReply: `Audit finalizat pentru ${wcag?.finalHost || url}. ${wcagPart} ${psiPart}`,
      sourceUrl: wcag?.url || psi?.finalUrl || url,
      score: combinedScore,
      archiveCategory: "audit_wcag",
      citations: [{ title: wcag?.pageTitle || url, url: wcag?.url || url, domain: wcag?.finalHost || "web" }],
      executedAt: new Date().toISOString(),
      latencyMs: Date.now() - started,
    };
  }

  // 3. General Public HTTPS URL -> URL Context Analysis
  if (url) {
    const res = await analyzeUrlsWithContext({
      urls: [url],
      question: command.replace(url, "").trim() || undefined,
    });
    return {
      id: `cmd-${Date.now().toString(36)}`,
      command,
      intent: "url_context",
      intentLabel: "Analiză Pagină Web (URL Context)",
      title: `Analiză Pagină: ${res.citations[0]?.domain || url}`,
      summary: res.answer.slice(0, 420),
      details: res.answer,
      spokenReply: res.answer.slice(0, 360),
      sourceUrl: url,
      score: 0,
      archiveCategory: "cercetare",
      citations: res.citations,
      executedAt: new Date().toISOString(),
      latencyMs: Date.now() - started,
    };
  }

  // 4. EU / RO Public Tenders (TED Europa)
  if (/(licita[tț]i|achizi[tț]i|\bted\b|seap|sicap)/i.test(lower)) {
    const keyword =
      command
        .replace(/(caut[aă]|verific[aă]|licita[tț]ii|achizi[tț]ii|ted|seap|sicap|rom[aâ]nia|eu|pe|în|din|de)/gi, " ")
        .replace(/\s+/g, " ")
        .trim() || "accessibility";
    const ted = await searchTedEuTenders({ keyword, countryCode: "ROU", limit: 6 });
    const lines = ted.tenders.map(
      (t, i) => `${i + 1}. ${t.title} (${t.buyerName || "Autoritate contractantă"} · ${t.publicationDate || "recent"})`
    );
    const summary =
      ted.tenders.length > 0
        ? `Am găsit ${ted.tenders.length} licitații relevante în TED Europa pentru „${keyword}”.`
        : `Nu au fost găsite licitații active TED Europa pentru „${keyword}”.`;
    return {
      id: `cmd-${Date.now().toString(36)}`,
      command,
      intent: "eu_ro_tenders",
      intentLabel: "Licitații TED Europa / RO",
      title: `Licitații TED: ${keyword}`,
      summary,
      details: lines.length > 0 ? lines.join("\n") : summary,
      spokenReply: `${summary} ${lines.slice(0, 2).join(" ")}`,
      sourceUrl: ted.tenders[0]?.url || "https://ted.europa.eu",
      score: 0,
      archiveCategory: "licitatie",
      citations: ted.tenders.slice(0, 5).map((t) => ({
        title: t.title.slice(0, 90),
        url: t.url,
        domain: "ted.europa.eu",
      })),
      executedAt: new Date().toISOString(),
      latencyMs: Date.now() - started,
    };
  }

  // 5. Open Data Romania (data.gov.ro / data.europa.eu mirror)
  if (/(data\.gov|date\s+publice|date\s+deschise|seturi\s+de\s+date)/i.test(lower)) {
    const q =
      command
        .replace(/(caut[aă]|data\.gov\.ro|data\.gov|date\s+publice|date\s+deschise|seturi\s+de\s+date|pe|în|despre)/gi, " ")
        .replace(/\s+/g, " ")
        .trim() || "accesibilitate";
    const dg = await searchDataGovRo(q, 5);
    const lines = dg.datasets.map((d, i) => `${i + 1}. ${d.title} (${d.organization || "Instituție publică"})`);
    const summary = `Am găsit ${dg.datasets.length} seturi de date publice pentru „${q}” (sursă: ${dg.source}).`;
    return {
      id: `cmd-${Date.now().toString(36)}`,
      command,
      intent: "data_gov_ro",
      intentLabel: "Date Publice România (data.gov.ro)",
      title: `Date Publice RO: ${q}`,
      summary,
      details: lines.length > 0 ? lines.join("\n") : summary,
      spokenReply: `${summary} ${lines.slice(0, 2).join(" ")}`,
      sourceUrl: dg.datasets[0]?.url || "https://data.gov.ro",
      score: 0,
      archiveCategory: "cercetare",
      citations: dg.datasets.slice(0, 5).map((d) => ({
        title: d.title.slice(0, 90),
        url: d.url,
        domain: "data.gov.ro",
      })),
      executedAt: new Date().toISOString(),
      latencyMs: Date.now() - started,
    };
  }

  // 6. Daily Romania Briefing / BNR / Automation Flows
  if (/(briefing|curs\s+bnr|curs\s+euro|curs\s+valutar|ruleaz[aă]\s+flux)/i.test(lower)) {
    const run = await apAutomationFlowsEngine.runFlow("flow-daily-ro-briefing", {
      triggerSource: "voice_keyword",
      triggerText: command,
    });
    if (!run) {
      throw new Error("Fluxul „Briefing Zilnic România” nu este disponibil momentan.");
    }
    const details = run.steps.map((s) => `- ${s.stepName}: ${s.summary}`).join("\n");
    const bnrStep = run.steps.find((s) => s.action === "public_api_bnr_rates");
    const summary = bnrStep
      ? `Briefing executat în ${run.durationMs} ms. ${bnrStep.summary}`
      : `Briefing Zilnic România executat (${run.status}) în ${run.durationMs} ms.`;
    return {
      id: `cmd-${Date.now().toString(36)}`,
      command,
      intent: "automation_briefing",
      intentLabel: "AP Automation Flows — Briefing Live",
      title: `Briefing Zilnic România (${new Date().toISOString().slice(0, 10)})`,
      summary,
      details,
      spokenReply: summary,
      sourceUrl: "https://curs.bnr.ro/nbrfxrates.xml",
      score: 100,
      archiveCategory: "general",
      citations: [{ title: "Curs Oficial BNR", url: "https://curs.bnr.ro/nbrfxrates.xml", domain: "curs.bnr.ro" }],
      executedAt: new Date().toISOString(),
      latencyMs: Date.now() - started,
    };
  }

  // 7. Default: Grounded Web Research (#2)
  const research = await runGroundedWebResearch({ query: command, depth: "detaliat" });
  return {
    id: `cmd-${Date.now().toString(36)}`,
    command,
    intent: "grounded_research",
    intentLabel: "Cercetare Web Google (0 €)",
    title: `Cercetare: ${command.slice(0, 90)}`,
    summary: research.answer.slice(0, 420),
    details: research.answer,
    spokenReply: research.answer.slice(0, 360),
    sourceUrl: research.citations[0]?.url || "",
    score: 0,
    archiveCategory: "cercetare",
    citations: research.citations,
    executedAt: new Date().toISOString(),
    latencyMs: Date.now() - started,
  };
}
