/** Citirea textului din poze: literele românești și sursa modelelor. */
import test from "node:test";
import assert from "node:assert/strict";
import { OCR_MODEL_FILES, romanianLetters } from "../src/lib/local-ocr";

test("ş/ţ cu sedilă devin ș/ț", () => {
  assert.equal(romanianLetters("Şoseaua, soluţii, ŢARA, aşa"), "Șoseaua, soluții, ȚARA, așa");
});

test("modelele de citire au versiune și amprentă fixe și nu vin de pe servere din China", () => {
  for (const f of Object.values(OCR_MODEL_FILES)) {
    assert.match(new URL(f.url).hostname, /\.githubusercontent\.com$/);
    assert.match(f.url, /\/[0-9a-f]{40}\//);
    assert.match(f.sha256, /^[0-9a-f]{64}$/);
  }
});
