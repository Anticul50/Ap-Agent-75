/**
 * AP AGENT — AUTONOMOUS WEB BROWSER SERVER RUNTIME (APS-BROWSER-v3.0)
 * Orchestrates adaptive browser sessions (L0–L3 emulation), URL filtering,
 * autonomous multi-page exploration, and document extraction at 0 EUR.
 */
import { UniversalBrowserSession, createBrowserSession, BROWSER_RED_TEAM_20 } from "../sdk/browser-intelligence-v3";
import { fetchUniversalWebDocument } from "./web-transport-v3.server";
import { parseAndCleanHtmlDocument } from "../sdk/advanced-parsing-v3";

export async function executeBrowserExplorationSession(
  objective: string,
  startUrls: string[],
  maxPages = 3
): Promise<{
  ok: boolean;
  session?: UniversalBrowserSession;
  redTeam: typeof BROWSER_RED_TEAM_20;
  error?: string;
}> {
  try {
    const domains = startUrls.map((u) => {
      try {
        return new URL(u).hostname;
      } catch {
        return "";
      }
    }).filter(Boolean);

    const session = createBrowserSession(objective, domains, 2, maxPages);
    session.state = "RUNNING";
    const startTime = Date.now();

    for (const rawUrl of startUrls.slice(0, maxPages)) {
      if (session.visitedUrls.includes(rawUrl)) continue;
      session.visitedUrls.push(rawUrl);
      session.navigationHistory.push({ url: rawUrl, timestamp: Date.now(), status: "FETCHING" });
      session.resourcesConsumed.requestsCount++;

      const webDoc = await fetchUniversalWebDocument(rawUrl);
      if (webDoc.completeness === "complete" && webDoc.rawContent) {
        const parsed = parseAndCleanHtmlDocument(webDoc.rawContent, rawUrl);
        session.extractedDocuments.push(parsed);
        session.navigationHistory.push({ url: rawUrl, timestamp: Date.now(), status: "SUCCESS" });
        session.resourcesConsumed.bytesDownloaded += webDoc.rawContent.length;
      } else {
        session.navigationHistory.push({ url: rawUrl, timestamp: Date.now(), status: "FAILED" });
        if (webDoc.errors.length) session.errors.push(...webDoc.errors);
      }
    }

    session.state = "COMPLETED";
    session.resourcesConsumed.durationMs = Date.now() - startTime;
    session.checkpoints.push({ checkpointId: "cp-done", state: "COMPLETED", at: Date.now() });

    return {
      ok: true,
      session,
      redTeam: BROWSER_RED_TEAM_20,
    };
  } catch (err: any) {
    return {
      ok: false,
      redTeam: BROWSER_RED_TEAM_20,
      error: err?.message || String(err),
    };
  }
}
