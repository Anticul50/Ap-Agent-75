/**
 * AP AGENT — DEEP CONTENT EXTRACTION RUNTIME (Server-Side)
 * Executes deep document extraction across multiple formats (PDF, HTML, DOCX, XLSX, Images via OCR)
 * adhering to Access Power Standard (APS) and 0 EUR cost.
 */

import { extractDocumentContent, UniversalExtractionContract, SupportedSourceFormat, ExtractionProfile } from "../sdk/deep-content-extraction-v3";
import { safeFetchPage } from "../lib/safe-fetch.server";

export async function executeDeepExtraction(
  sourceUrlOrText: string,
  format: SupportedSourceFormat = "html",
  profile: ExtractionProfile = "standard",
  isDirectText = false
): Promise<UniversalExtractionContract> {
  let rawContent = sourceUrlOrText;
  let finalUrl = sourceUrlOrText;

  if (!isDirectText && sourceUrlOrText.startsWith("http")) {
    try {
      const fetched = await safeFetchPage(sourceUrlOrText);
      if (fetched.text) {
        rawContent = fetched.text;
      } else if (fetched.pdf) {
        rawContent = `[PDF Document cu ${fetched.pdf.length} octeți]`;
      }
      finalUrl = fetched.finalUrl || sourceUrlOrText;
    } catch (e: any) {
      rawContent = `<html><title>Eroare Acces</title><body>Nu s-a putut accesa ${sourceUrlOrText}: ${e?.message || "Eroare rețea"}</body></html>`;
    }
  }

  return extractDocumentContent(rawContent, finalUrl, format, profile);
}
