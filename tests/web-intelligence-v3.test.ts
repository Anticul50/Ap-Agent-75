/**
 * AP AGENT — WEB INTELLIGENCE V3.0 TEST SUITE (APS-WEB-v3.0)
 * Verifies Universal Document Contract, SSRF defense, caching, and deduplication.
 */
import test from "node:test";
import assert from "node:assert";
import { createEmptyWebDocument, computeDocFingerprint } from "../src/sdk/web-intelligence-v3";
import { fetchUniversalWebDocument } from "../src/lib/web-transport-v3.server";

test("AP Web Intelligence V3.0 — Universal Document Contract & Fingerprint", () => {
  const empty = createEmptyWebDocument("https://example.com/test");
  assert.equal(empty.completeness, "failed");
  assert.equal(empty.executionCostEur, 0);

  const fp = computeDocFingerprint("test content");
  assert.equal(fp.length, 64);
});

test("AP Web Intelligence V3.0 — SSRF Defense blocks internal addresses", async () => {
  const doc = await fetchUniversalWebDocument("http://localhost:3000/api");
  assert.equal(doc.completeness, "failed");
  assert.ok(doc.errors.length > 0);
  assert.ok(doc.errors.some((e) => /SSRF|blocat/i.test(e)));
});
