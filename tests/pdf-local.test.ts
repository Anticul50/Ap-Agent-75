/** PDF-urile cu text se citesc gratuit pe server; scanările cer un model. */
import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { needsOcr, readPdfText } from "../src/lib/pdf-text.server";

test("un PDF cu text e citit fără niciun model AI", async () => {
  const doc = await PDFDocument.create();
  doc.addPage().drawText("Factura 12 din 23 decembrie, total 480 lei, scadenta 30 de zile.", { size: 12, x: 40, y: 600 });
  const { text, by } = await readPdfText(Buffer.from(await doc.save()), "test");
  assert.equal(by, "local");
  assert.match(text, /total 480 lei/);
});

test("un PDF fără text (scanat) nu trece drept citit", async () => {
  const doc = await PDFDocument.create();
  doc.addPage();
  await assert.rejects(readPdfText(Buffer.from(await doc.save()), "test"), /Modelele AI/);
  assert.equal(needsOcr(["text destul de lung ca să conteze", "și încă o pagină cu text bun aici"]), false);
  assert.equal(needsOcr(["\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD text cu litere pierdute \uE001\uE002"]), true);
});
