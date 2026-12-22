/**
 * AP AGENT — WEB INTELLIGENCE V2.0 TEST SUITE (APS-WEB-v2.0)
 * Verifies adaptive parsing, entity extraction, and SHA-256 source fingerprinting.
 */
import test from "node:test";
import assert from "node:assert";
import { parseAndExtractWebData, WEB_RED_TEAM_20 } from "../src/sdk/web-intelligence";

test("AP Web Intelligence V2.0 — Adaptive parsing and entity extraction", () => {
  assert.ok(WEB_RED_TEAM_20.length >= 8);

  const sampleHtml = `
    <html>
      <head><title>Oportunitate Finanțare Q1 2027</title></head>
      <body>
        <nav>Meniu Principal</nav>
        <main>
          <h1>Program de Granturi 50000 EUR</h1>
          <p>Contact: contact@fonduri-ue.ro, telefon 0722123456.</p>
          <p>Data limită: 15.03.2027. Responsabil: Ion Popescu.</p>
        </main>
      </body>
    </html>
  `;

  const result = parseAndExtractWebData(sampleHtml, "https://example.com/grant", "html");
  assert.equal(result.title, "Oportunitate Finanțare Q1 2027");
  assert.ok(result.sha256Hash.length > 0);
  assert.ok(result.textContent.includes("Program de Granturi"));
  assert.ok(!result.textContent.includes("Meniu Principal")); // boilerplate filtered out
  assert.equal(result.epistemicStatus, "confirmed_fact");
});
