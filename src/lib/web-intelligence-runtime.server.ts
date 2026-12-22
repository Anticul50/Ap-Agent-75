/**
 * AP AGENT — WEB INTELLIGENCE SERVER RUNTIME (APS-WEB-v2.0)
 * Safely fetches web pages using SSRF protection, parses content, computes SHA-256 fingerprints,
 * extracts entities, and integrates with AP Agent knowledge.
 */
import { safeFetchPage } from "./safe-fetch.server";
import { parseAndExtractWebData, type WebExtractionResult, WEB_RED_TEAM_20 } from "../sdk/web-intelligence";

export async function executeWebIntelligenceFetch(rawUrl: string): Promise<{
  ok: boolean;
  result?: WebExtractionResult;
  redTeam: typeof WEB_RED_TEAM_20;
  error?: string;
}> {
  try {
    const fetched = await safeFetchPage(rawUrl);
    let sourceType: WebExtractionResult["sourceType"] = "html";
    if (fetched.pdf) sourceType = "pdf";

    const contentSource = fetched.pdf ? `[PDF Document cu dimensiunea ${fetched.pdf.length} bytes]` : (fetched.text || "");
    const result = parseAndExtractWebData(contentSource, rawUrl, sourceType);
    result.finalUrl = fetched.finalUrl;
    result.title = fetched.title || result.title;

    return {
      ok: true,
      result,
      redTeam: WEB_RED_TEAM_20,
    };
  } catch (err: any) {
    return {
      ok: false,
      redTeam: WEB_RED_TEAM_20,
      error: err?.message || String(err),
    };
  }
}
