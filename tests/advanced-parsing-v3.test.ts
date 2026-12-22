/**
 * AP AGENT — ADVANCED PARSING V3.0 TEST SUITE (APS-PARSE-v3.0)
 * Verifies structural DOM parsing, Romanian diacritics & legislative tags, JSON-LD, and lossless chunking.
 */
import test from "node:test";
import assert from "node:assert";
import { parseAndCleanHtmlDocument } from "../src/sdk/advanced-parsing-v3";

test("AP Advanced Parsing V3.0 — Romanian legislative document and diacritics", () => {
  const html = `
    <html>
      <head>
        <title>Legea privind achizițiile publice</title>
        <script type="application/ld+json">
          {"@context": "https://schema.org", "@type": "Article", "headline": "Legea achizițiilor"}
        </script>
      </head>
      <body>
        <p>Conform art. 15 din ordonanță, entitățile publice trebuie să respecte principiul transparenței.</p>
        <p>Alineatul 2 prevede excepții pentru situații de urgență majoră în România.</p>
      </body>
    </html>
  `;

  const doc = parseAndCleanHtmlDocument(html, "https://legislatie.just.ro/lege");
  assert.equal(doc.metadata.title, "Legea privind achizițiile publice");
  assert.ok(doc.processedContent.includes("transparenței"));
  assert.ok(doc.entities.legislativeReferences.length > 0);
  assert.ok(doc.structuredData.jsonLd);
  assert.ok(doc.indexableChunks.length >= 2);
  assert.equal(doc.completenessScore, 0.95);
  assert.equal(doc.executionCostEur, 0);
});
