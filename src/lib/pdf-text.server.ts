/** Textul unui PDF: întâi gratuit, pe server; doar scanările și PDF-urile cu text stricat merg la un model AI. */
import { PDFParse } from "pdf-parse";
import { askAi } from "./ai.server";

/** Pagini fără text (scanate) sau text cu multe caractere necunoscute. */
export function needsOcr(pages: string[]): boolean {
  if (!pages.length) return true;
  const empty = pages.filter((p) => p.replace(/\s/g, "").length < 20).length;
  const all = pages.join("").replace(/\s/g, "");
  const broken = (all.match(/[\uFFFD\uE000-\uF8FF\u0000-\u0008]/g) || []).length;
  return empty / pages.length > 0.2 || broken / Math.max(1, all.length) > 0.02;
}

export async function readPdfText(pdf: Buffer, taskId: string, name = "document.pdf"): Promise<{ text: string; by: string }> {
  try {
    const parser = new PDFParse({ data: new Uint8Array(pdf) });
    try {
      const { pages } = await parser.getText();
      const texts = pages.map((p) => p.text);
      if (!needsOcr(texts)) return { text: texts.join("\n\n"), by: "local" };
    } finally {
      await parser.destroy();
    }
  } catch {
    // PDF pe care cititorul local nu îl poate deschide: îl citește modelul
  }
  const out = await askAi({
    messages: [{ role: "user", content: "Extrage textul acestui PDF (fără comentarii), păstrând titlurile, articolele, tabelele și numerotarea." }],
    files: [{ name, mimeType: "application/pdf", data: pdf.toString("base64") }],
    maxTokens: 16000,
    timeoutMs: 90000,
    taskId,
  });
  return { text: out.text, by: out.model };
}
