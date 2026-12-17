import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import JSZip from "jszip";
import {
  buildGeminiPartsForAttachments,
  detectFileSignature,
  ingestUploadedFile,
  normalizeImageForVision,
} from "../src/lib/media-ingest.server";

function build24BitBmp(width: number, height: number): Buffer {
  const rowStride = Math.floor((24 * width + 31) / 32) * 4;
  const pixelSize = rowStride * height;
  const headerSize = 54;
  const buf = Buffer.alloc(headerSize + pixelSize);
  buf.write("BM", 0, "ascii");
  buf.writeUInt32LE(headerSize + pixelSize, 2);
  buf.writeUInt32LE(headerSize, 10);
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(width, 18);
  buf.writeInt32LE(height, 22);
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(24, 28);
  buf.writeUInt32LE(0, 30);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = headerSize + y * rowStride + x * 3;
      buf[idx] = 255; // B
      buf[idx + 1] = 120; // G
      buf[idx + 2] = 60; // R
    }
  }
  return buf;
}

test("detectFileSignature accurately classifies magic bytes for images, videos, PDF, and OOXML", () => {
  assert.equal(detectFileSignature(Buffer.from("%PDF-1.7\n"), "test.bin").detectedFormat, "PDF");
  assert.equal(detectFileSignature(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), "photo.unknown").mimeType, "image/jpeg");
  assert.equal(detectFileSignature(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01]), "clip.webm").kind, "video");
  assert.equal(detectFileSignature(Buffer.from("{\\rtf1\\ansi Salut}"), "nota.rtf").detectedFormat, "RTF");

  const mp4Header = Buffer.alloc(16);
  mp4Header.write("ftyp", 4, "ascii");
  mp4Header.write("isom", 8, "ascii");
  assert.equal(detectFileSignature(mp4Header, "demo.mp4").mimeType, "video/mp4");
});

test("normalizeImageForVision converts SVG and 24-bit BMP images to Gemini-ready PNG", async () => {
  const svgBuf = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"><rect width="120" height="40" fill="#111"/><text x="10" y="25" fill="#fff">CUI RO123456</text></svg>`,
    "utf8"
  );
  const svgNorm = await normalizeImageForVision(svgBuf, "logo.svg", "image/svg+xml");
  assert.equal(svgNorm.normalizedMimeType, "image/png");
  assert.ok(svgNorm.normalizedBase64.length > 50);
  assert.ok(svgNorm.extraText?.includes("RO123456"));

  const bmpBuf = build24BitBmp(16, 16);
  const bmpNorm = await normalizeImageForVision(bmpBuf, "scan.bmp", "image/bmp");
  assert.equal(bmpNorm.normalizedMimeType, "image/png");
  assert.equal(bmpNorm.width, 16);
  assert.equal(bmpNorm.height, 16);
});

test("ingestUploadedFile parses XLSX, PPTX, ZIP, and arbitrary binaries without throwing", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "ap-media-test-"));
  try {
    // 1. XLSX
    const xlsxZip = new JSZip();
    xlsxZip.file(
      "xl/workbook.xml",
      `<workbook><sheets><sheet name="Buget" sheetId="1"/></sheets></workbook>`
    );
    xlsxZip.file(
      "xl/sharedStrings.xml",
      `<sst><si><t>Indicator</t></si><si><t>Valoare RON</t></si><si><t>Venituri Q1</t></si></sst>`
    );
    xlsxZip.file(
      "xl/worksheets/sheet1.xml",
      `<worksheet><sheetData>
        <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
        <row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>45000</v></c></row>
      </sheetData></worksheet>`
    );
    const xlsxPath = path.join(tmpDir, "buget.xlsx");
    await fs.writeFile(xlsxPath, await xlsxZip.generateAsync({ type: "nodebuffer" }));
    const xlsxIngested = await ingestUploadedFile({
      filePath: xlsxPath,
      originalName: "buget.xlsx",
      ai: null,
    });
    assert.equal(xlsxIngested.publicMeta.detectedFormat, "XLSX");
    assert.ok(xlsxIngested.record.extractedText.includes("Venituri Q1"));
    assert.ok(xlsxIngested.record.extractedText.includes("45000"));

    // 2. PPTX
    const pptxZip = new JSZip();
    pptxZip.file("ppt/presentation.xml", `<p:presentation/>`);
    pptxZip.file("ppt/slides/slide1.xml", `<p:sld><a:t>Strategie 2026</a:t><a:t>Expansiune UE</a:t></p:sld>`);
    const pptxPath = path.join(tmpDir, "deck.pptx");
    await fs.writeFile(pptxPath, await pptxZip.generateAsync({ type: "nodebuffer" }));
    const pptxIngested = await ingestUploadedFile({
      filePath: pptxPath,
      originalName: "deck.pptx",
      ai: null,
    });
    assert.equal(pptxIngested.publicMeta.detectedFormat, "PPTX");
    assert.ok(pptxIngested.record.extractedText.includes("Strategie 2026"));

    // 3. Unknown arbitrary binary
    const binPath = path.join(tmpDir, "export.dat");
    await fs.writeFile(binPath, Buffer.from([0xde, 0xad, 0xbe, 0xef, 0x00, ...Buffer.from("CUI 88990011")]));
    const binIngested = await ingestUploadedFile({
      filePath: binPath,
      originalName: "export.dat",
      ai: null,
    });
    assert.equal(binIngested.publicMeta.kind, "binary");
    assert.ok(binIngested.record.extractedText.includes("CUI 88990011"));

    // 4. Gemini multimodal parts assembly
    const parts = buildGeminiPartsForAttachments([xlsxIngested.record]);
    assert.ok(parts.length >= 1);
    assert.ok(parts.some((p) => String(p?.text || "").includes("buget.xlsx")));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("ingestUploadedFile populates standard MIME types and inlineData for PDF, DOCX, XLSX, and PPTX for Gemini analysis", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "ap-doc-mimes-"));
  const mockAi = {} as any; // passes ai check
  try {
    // 1. PDF
    const pdfPath = path.join(tmpDir, "contract.pdf");
    await fs.writeFile(pdfPath, Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF"));
    const pdfRes = await ingestUploadedFile({ filePath: pdfPath, originalName: "contract.pdf", ai: mockAi });
    assert.equal(pdfRes.record.inlineMimeType, "application/pdf");
    assert.ok(pdfRes.record.inlineBase64 && pdfRes.record.inlineBase64.length > 0);
    const pdfParts = buildGeminiPartsForAttachments([pdfRes.record]);
    assert.equal(pdfParts[0]?.inlineData?.mimeType, "application/pdf");
    assert.ok(pdfParts.some((p) => String(p?.text || "").includes("contract.pdf")));

    // 2. DOCX
    const docxZip = new JSZip();
    docxZip.file("word/document.xml", `<w:document><w:body><w:p><w:r><w:t>Acord de Confidențialitate</w:t></w:r></w:p></w:body></w:document>`);
    const docxPath = path.join(tmpDir, "acord.docx");
    await fs.writeFile(docxPath, await docxZip.generateAsync({ type: "nodebuffer" }));
    const docxRes = await ingestUploadedFile({ filePath: docxPath, originalName: "acord.docx", ai: mockAi });
    assert.equal(docxRes.record.inlineMimeType, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    assert.ok(docxRes.record.inlineBase64 && docxRes.record.inlineBase64.length > 0);
    const docxParts = buildGeminiPartsForAttachments([docxRes.record]);
    assert.equal(docxParts[0]?.inlineData?.mimeType, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");

    // 3. XLSX
    const xlsxZip = new JSZip();
    xlsxZip.file("xl/workbook.xml", `<workbook><sheets><sheet name="Bilant" sheetId="1"/></sheets></workbook>`);
    xlsxZip.file("xl/worksheets/sheet1.xml", `<worksheet><sheetData><row r="1"><c r="A1"><v>100</v></c></row></sheetData></worksheet>`);
    const xlsxPath = path.join(tmpDir, "bilant.xlsx");
    await fs.writeFile(xlsxPath, await xlsxZip.generateAsync({ type: "nodebuffer" }));
    const xlsxRes = await ingestUploadedFile({ filePath: xlsxPath, originalName: "bilant.xlsx", ai: mockAi });
    assert.equal(xlsxRes.record.inlineMimeType, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    assert.ok(xlsxRes.record.inlineBase64 && xlsxRes.record.inlineBase64.length > 0);
    const xlsxParts = buildGeminiPartsForAttachments([xlsxRes.record]);
    assert.equal(xlsxParts[0]?.inlineData?.mimeType, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

    // 4. PPTX
    const pptxZip = new JSZip();
    pptxZip.file("ppt/presentation.xml", `<p:presentation/>`);
    pptxZip.file("ppt/slides/slide1.xml", `<p:sld><a:t>Prezentare Q1</a:t></p:sld>`);
    const pptxPath = path.join(tmpDir, "deck.pptx");
    await fs.writeFile(pptxPath, await pptxZip.generateAsync({ type: "nodebuffer" }));
    const pptxRes = await ingestUploadedFile({ filePath: pptxPath, originalName: "deck.pptx", ai: mockAi });
    assert.equal(pptxRes.record.inlineMimeType, "application/vnd.openxmlformats-officedocument.presentationml.presentation");
    assert.ok(pptxRes.record.inlineBase64 && pptxRes.record.inlineBase64.length > 0);
    const pptxParts = buildGeminiPartsForAttachments([pptxRes.record]);
    assert.equal(pptxParts[0]?.inlineData?.mimeType, "application/vnd.openxmlformats-officedocument.presentationml.presentation");
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("ingestUploadedFile successfully processes all file categories: image, audio, video, document, archive, binary", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "ap-all-cat-suite-"));
  try {
    // 1. Image
    const pngPath = path.join(tmpDir, "photo.png");
    await fs.writeFile(pngPath, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
    const imgRes = await ingestUploadedFile({ filePath: pngPath, originalName: "photo.png", ai: null });
    assert.equal(imgRes.publicMeta.kind, "image");

    // 2. Audio
    const wavPath = path.join(tmpDir, "sunet.wav");
    const wavBuf = Buffer.alloc(44);
    wavBuf.write("RIFF", 0);
    wavBuf.writeUInt32LE(36, 4);
    wavBuf.write("WAVE", 8);
    wavBuf.write("fmt ", 12);
    wavBuf.writeUInt32LE(16, 16);
    wavBuf.writeUInt16LE(1, 20);
    wavBuf.writeUInt16LE(1, 22);
    wavBuf.writeUInt32LE(16000, 24);
    wavBuf.writeUInt32LE(32000, 28);
    wavBuf.writeUInt16LE(2, 32);
    wavBuf.writeUInt16LE(16, 34);
    wavBuf.write("data", 36);
    wavBuf.writeUInt32LE(0, 40);
    await fs.writeFile(wavPath, wavBuf);
    const audioRes = await ingestUploadedFile({ filePath: wavPath, originalName: "sunet.wav", ai: null });
    assert.equal(audioRes.publicMeta.kind, "audio");

    // 3. Video
    const mp4Path = path.join(tmpDir, "clip.mp4");
    const mp4Buf = Buffer.alloc(32);
    mp4Buf.writeUInt32BE(32, 0);
    mp4Buf.write("ftyp", 4);
    mp4Buf.write("isom", 8);
    await fs.writeFile(mp4Path, mp4Buf);
    const videoRes = await ingestUploadedFile({ filePath: mp4Path, originalName: "clip.mp4", ai: null });
    assert.equal(videoRes.publicMeta.kind, "video");

    // 4. Document (CSV / TXT)
    const txtPath = path.join(tmpDir, "document.txt");
    await fs.writeFile(txtPath, "Raport de conformitate 2026");
    const docRes = await ingestUploadedFile({ filePath: txtPath, originalName: "document.txt", ai: null });
    assert.equal(docRes.publicMeta.kind, "document");

    // 5. Archive (ZIP)
    const zip = new JSZip();
    zip.file("nota.txt", "Text extras");
    const zipPath = path.join(tmpDir, "arhiva.zip");
    await fs.writeFile(zipPath, await zip.generateAsync({ type: "nodebuffer" }));
    const archRes = await ingestUploadedFile({ filePath: zipPath, originalName: "arhiva.zip", ai: null });
    assert.equal(archRes.publicMeta.kind, "archive");

    // 6. Binary
    const binPath = path.join(tmpDir, "structura.bin");
    await fs.writeFile(binPath, Buffer.from([0x00, 0x01, 0x02, 0xff]));
    const binRes = await ingestUploadedFile({ filePath: binPath, originalName: "structura.bin", ai: null });
    assert.equal(binRes.publicMeta.kind, "binary");
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("ingestUploadedFile successfully processes all file categories: image, audio, video, document, archive, binary", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "ap-all-cat-suite-"));
  try {
    // 1. Image
    const pngPath = path.join(tmpDir, "photo.png");
    await fs.writeFile(pngPath, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
    const imgRes = await ingestUploadedFile({ filePath: pngPath, originalName: "photo.png", ai: null });
    assert.equal(imgRes.publicMeta.kind, "image");

    // 2. Audio
    const wavPath = path.join(tmpDir, "sunet.wav");
    const wavBuf = Buffer.alloc(44);
    wavBuf.write("RIFF", 0);
    wavBuf.writeUInt32LE(36, 4);
    wavBuf.write("WAVE", 8);
    wavBuf.write("fmt ", 12);
    wavBuf.writeUInt32LE(16, 16);
    wavBuf.writeUInt16LE(1, 20);
    wavBuf.writeUInt16LE(1, 22);
    wavBuf.writeUInt32LE(16000, 24);
    wavBuf.writeUInt32LE(32000, 28);
    wavBuf.writeUInt16LE(2, 32);
    wavBuf.writeUInt16LE(16, 34);
    wavBuf.write("data", 36);
    wavBuf.writeUInt32LE(0, 40);
    await fs.writeFile(wavPath, wavBuf);
    const audioRes = await ingestUploadedFile({ filePath: wavPath, originalName: "sunet.wav", ai: null });
    assert.equal(audioRes.publicMeta.kind, "audio");

    // 3. Video
    const mp4Path = path.join(tmpDir, "clip.mp4");
    const mp4Buf = Buffer.alloc(32);
    mp4Buf.writeUInt32BE(32, 0);
    mp4Buf.write("ftyp", 4);
    mp4Buf.write("isom", 8);
    await fs.writeFile(mp4Path, mp4Buf);
    const videoRes = await ingestUploadedFile({ filePath: mp4Path, originalName: "clip.mp4", ai: null });
    assert.equal(videoRes.publicMeta.kind, "video");

    // 4. Document (CSV / TXT)
    const txtPath = path.join(tmpDir, "document.txt");
    await fs.writeFile(txtPath, "Raport de conformitate 2026");
    const docRes = await ingestUploadedFile({ filePath: txtPath, originalName: "document.txt", ai: null });
    assert.equal(docRes.publicMeta.kind, "document");

    // 5. Archive (ZIP)
    const zip = new JSZip();
    zip.file("nota.txt", "Text extras");
    const zipPath = path.join(tmpDir, "arhiva.zip");
    await fs.writeFile(zipPath, await zip.generateAsync({ type: "nodebuffer" }));
    const archRes = await ingestUploadedFile({ filePath: zipPath, originalName: "arhiva.zip", ai: null });
    assert.equal(archRes.publicMeta.kind, "archive");

    // 6. Binary
    const binPath = path.join(tmpDir, "structura.bin");
    await fs.writeFile(binPath, Buffer.from([0x00, 0x01, 0x02, 0xff]));
    const binRes = await ingestUploadedFile({ filePath: binPath, originalName: "structura.bin", ai: null });
    assert.equal(binRes.publicMeta.kind, "binary");
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
