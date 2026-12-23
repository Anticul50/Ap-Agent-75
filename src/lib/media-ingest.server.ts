import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { GoogleGenAI } from "@google/genai";
import JSZip from "jszip";
import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";
import sharp from "sharp";
import { analyzeDocumentContent } from "../sdk/document-intelligence";
import { guardUntrustedContent } from "../sdk/security-cost-guard";
import type { LlmFile } from "../sdk/types";
import { sanitizeForAi } from "./privacy-filter";

export type MediaKind = "image" | "video" | "audio" | "document" | "archive" | "binary";

export interface PublicAttachmentMeta {
  id: string;
  name: string;
  kind: MediaKind;
  mimeType: string;
  detectedFormat: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  pages?: number;
  parserUsed: string;
  summary: string;
  extractedPreview: string;
  knowledgeSnippet?: string;
  geminiReady: boolean;
  entities: {
    cuis: string[];
    ibans: string[];
    amounts: string[];
    dates: string[];
    laws: string[];
  };
  warnings: string[];
}

export interface ServerAttachmentRecord extends PublicAttachmentMeta {
  createdAt: number;
  extractedText: string;
  geminiFileUri?: string;
  geminiFileName?: string;
  geminiMimeType?: string;
  inlineBase64?: string;
  inlineMimeType?: string;
}

const MAX_STORE_SIZE = 80;
const ATTACHMENT_TTL_MS = 45 * 60 * 1000;
const attachmentStore = new Map<string, ServerAttachmentRecord>();

function pruneAttachmentStore() {
  const now = Date.now();
  for (const [id, rec] of attachmentStore.entries()) {
    if (now - rec.createdAt > ATTACHMENT_TTL_MS) {
      attachmentStore.delete(id);
    }
  }
  while (attachmentStore.size > MAX_STORE_SIZE) {
    const oldestKey = attachmentStore.keys().next().value;
    if (!oldestKey) break;
    attachmentStore.delete(oldestKey);
  }
}

export function getAttachmentRecord(id: string): ServerAttachmentRecord | undefined {
  pruneAttachmentStore();
  return attachmentStore.get(id);
}

interface SignatureResult {
  kind: MediaKind;
  detectedFormat: string;
  mimeType: string;
}

const IMAGE_EXT_MIMES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".jfif": "image/jpeg",
  ".pjpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".bmp": "image/bmp",
  ".dib": "image/bmp",
  ".tif": "image/tiff",
  ".tiff": "image/tiff",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".avif": "image/avif",
  ".heic": "image/heic",
  ".heif": "image/heif",
  ".jxl": "image/jxl",
};

const VIDEO_EXT_MIMES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
  ".avi": "video/x-msvideo",
  ".wmv": "video/x-ms-wmv",
  ".flv": "video/x-flv",
  ".3gp": "video/3gpp",
  ".3g2": "video/3gpp2",
  ".mpeg": "video/mpeg",
  ".mpg": "video/mpeg",
  ".ogv": "video/ogg",
  ".ts": "video/mp2t",
};

const AUDIO_EXT_MIMES: Record<string, string> = {
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".opus": "audio/opus",
  ".flac": "audio/flac",
  ".aac": "audio/aac",
  ".m4a": "audio/mp4",
  ".weba": "audio/webm",
  ".wma": "audio/x-ms-wma",
  ".aiff": "audio/aiff",
  ".amr": "audio/amr",
};

export const DOCUMENT_EXT_MIMES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".xlsm": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".doc": "application/msword",
  ".xls": "application/vnd.ms-excel",
  ".ppt": "application/vnd.ms-powerpoint",
  ".txt": "text/plain",
  ".text": "text/plain",
  ".csv": "text/csv",
  ".rtf": "application/rtf",
  ".odt": "application/vnd.oasis.opendocument.text",
  ".ods": "application/vnd.oasis.opendocument.spreadsheet",
  ".odp": "application/vnd.oasis.opendocument.presentation",
  ".md": "text/markdown",
  ".json": "application/json",
  ".xml": "application/xml",
  ".html": "text/html",
  ".htm": "text/html",
};

export const STANDARD_DOCUMENT_MIMES: Record<string, string> = {
  PDF: "application/pdf",
  DOCX: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  XLSX: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  PPTX: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  DOC: "application/msword",
  XLS: "application/vnd.ms-excel",
  PPT: "application/vnd.ms-powerpoint",
  RTF: "application/rtf",
  TXT: "text/plain",
  TEXT: "text/plain",
  CSV: "text/csv",
  MD: "text/markdown",
  JSON: "application/json",
  XML: "application/xml",
  HTML: "text/html",
  ODT: "application/vnd.oasis.opendocument.text",
  ODS: "application/vnd.oasis.opendocument.spreadsheet",
  ODP: "application/vnd.oasis.opendocument.presentation",
};

function sanitizeDisplayName(name: string): string {
  const base = path.basename(name || "fisier");
  return base.replace(/[\r\n\t\x00-\x1f<>:"/\\|?*]+/g, "_").slice(0, 180) || "fisier";
}

function isMostlyUtf8Text(buf: Buffer): boolean {
  const sample = buf.subarray(0, Math.min(buf.length, 4096));
  if (sample.length === 0) return true;
  let controlCount = 0;
  for (let i = 0; i < sample.length; i++) {
    const b = sample[i]!;
    if (b === 0) return false; // binary NUL byte
    if (b < 9 || (b > 13 && b < 32)) controlCount++;
  }
  return controlCount / sample.length < 0.05;
}

export function detectFileSignature(
  buffer: Buffer,
  filename: string,
  clientMime?: string
): SignatureResult {
  const ext = path.extname(filename || "").toLowerCase();
  const mime = String(clientMime || "").split(";")[0].trim().toLowerCase();

  // Magic-byte signatures
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { kind: "image", detectedFormat: "PNG", mimeType: "image/png" };
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { kind: "image", detectedFormat: "JPEG", mimeType: "image/jpeg" };
  }
  if (buffer.length >= 6 && (buffer.subarray(0, 6).toString("ascii") === "GIF87a" || buffer.subarray(0, 6).toString("ascii") === "GIF89a")) {
    return { kind: "image", detectedFormat: "GIF", mimeType: "image/gif" };
  }
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") {
    return { kind: "image", detectedFormat: "WEBP", mimeType: "image/webp" };
  }
  if (buffer.length >= 2 && buffer.subarray(0, 2).toString("ascii") === "BM") {
    return { kind: "image", detectedFormat: "BMP", mimeType: "image/bmp" };
  }
  if (
    buffer.length >= 4 &&
    (buffer.subarray(0, 4).equals(Buffer.from([0x49, 0x49, 0x2a, 0x00])) ||
      buffer.subarray(0, 4).equals(Buffer.from([0x4d, 0x4d, 0x00, 0x2a])))
  ) {
    return { kind: "image", detectedFormat: "TIFF", mimeType: "image/tiff" };
  }
  if (buffer.length >= 4 && buffer.subarray(0, 4).equals(Buffer.from([0x00, 0x00, 0x01, 0x00]))) {
    return { kind: "image", detectedFormat: "ICO", mimeType: "image/x-icon" };
  }
  if (buffer.length >= 12 && buffer.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buffer.subarray(8, 12).toString("ascii").toLowerCase();
    if (brand.startsWith("heic") || brand.startsWith("heix") || brand.startsWith("mif1")) {
      return { kind: "image", detectedFormat: "HEIC", mimeType: "image/heic" };
    }
    if (brand.startsWith("heif") || brand.startsWith("msf1")) {
      return { kind: "image", detectedFormat: "HEIF", mimeType: "image/heif" };
    }
    if (brand.startsWith("avif") || brand.startsWith("avis")) {
      return { kind: "image", detectedFormat: "AVIF", mimeType: "image/avif" };
    }
    if (brand.startsWith("qt  ")) {
      return { kind: "video", detectedFormat: "MOV", mimeType: "video/quicktime" };
    }
    if (brand.startsWith("m4a ")) {
      return { kind: "audio", detectedFormat: "M4A", mimeType: "audio/mp4" };
    }
    return { kind: "video", detectedFormat: "MP4", mimeType: "video/mp4" };
  }
  if (buffer.length >= 4 && buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) {
    const isMkv = ext === ".mkv";
    return {
      kind: "video",
      detectedFormat: isMkv ? "MKV" : "WEBM",
      mimeType: isMkv ? "video/x-matroska" : "video/webm",
    };
  }
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "AVI ") {
    return { kind: "video", detectedFormat: "AVI", mimeType: "video/x-msvideo" };
  }
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WAVE") {
    return { kind: "audio", detectedFormat: "WAV", mimeType: "audio/wav" };
  }
  if (buffer.length >= 4 && (buffer.subarray(0, 3).toString("ascii") === "ID3" || (buffer[0] === 0xff && (buffer[1]! & 0xe0) === 0xe0))) {
    return { kind: "audio", detectedFormat: "MP3", mimeType: "audio/mpeg" };
  }
  if (buffer.length >= 4 && buffer.subarray(0, 4).toString("ascii") === "OggS") {
    if (ext === ".ogv") return { kind: "video", detectedFormat: "OGV", mimeType: "video/ogg" };
    return { kind: "audio", detectedFormat: "OGG", mimeType: "audio/ogg" };
  }
  if (buffer.length >= 4 && buffer.subarray(0, 4).toString("ascii") === "fLaC") {
    return { kind: "audio", detectedFormat: "FLAC", mimeType: "audio/flac" };
  }
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-") {
    return { kind: "document", detectedFormat: "PDF", mimeType: "application/pdf" };
  }
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "{\\rtf") {
    return { kind: "document", detectedFormat: "RTF", mimeType: "application/rtf" };
  }
  if (buffer.length >= 4 && buffer.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]))) {
    const label = ext === ".xls" ? "XLS" : ext === ".ppt" ? "PPT" : "DOC";
    return {
      kind: "document",
      detectedFormat: label,
      mimeType: mime || "application/vnd.ms-office",
    };
  }
  if (buffer.length >= 4 && buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
    if (ext === ".docx") return { kind: "document", detectedFormat: "DOCX", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
    if (ext === ".xlsx" || ext === ".xlsm") return { kind: "document", detectedFormat: "XLSX", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
    if (ext === ".pptx") return { kind: "document", detectedFormat: "PPTX", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" };
    if (ext === ".odt") return { kind: "document", detectedFormat: "ODT", mimeType: "application/vnd.oasis.opendocument.text" };
    if (ext === ".ods") return { kind: "document", detectedFormat: "ODS", mimeType: "application/vnd.oasis.opendocument.spreadsheet" };
    if (ext === ".odp") return { kind: "document", detectedFormat: "ODP", mimeType: "application/vnd.oasis.opendocument.presentation" };
    return { kind: "archive", detectedFormat: "ZIP/OOXML", mimeType: "application/zip" };
  }

  // SVG XML sniff
  const headText = buffer.subarray(0, Math.min(buffer.length, 600)).toString("utf8").trimStart();
  if (ext === ".svg" || mime === "image/svg+xml" || /^<(?:svg|\?xml[^>]*>[\s\S]*<svg)/i.test(headText)) {
    return { kind: "image", detectedFormat: "SVG", mimeType: "image/svg+xml" };
  }

  // Extension fallbacks
  if (IMAGE_EXT_MIMES[ext] || mime.startsWith("image/")) {
    const m = IMAGE_EXT_MIMES[ext] || mime;
    return { kind: "image", detectedFormat: ext.replace(".", "").toUpperCase() || "IMAGE", mimeType: m };
  }
  if (VIDEO_EXT_MIMES[ext] || mime.startsWith("video/")) {
    const m = VIDEO_EXT_MIMES[ext] || mime;
    return { kind: "video", detectedFormat: ext.replace(".", "").toUpperCase() || "VIDEO", mimeType: m };
  }
  if (AUDIO_EXT_MIMES[ext] || mime.startsWith("audio/")) {
    const m = AUDIO_EXT_MIMES[ext] || mime;
    return { kind: "audio", detectedFormat: ext.replace(".", "").toUpperCase() || "AUDIO", mimeType: m };
  }
  if (DOCUMENT_EXT_MIMES[ext]) {
    const formatName = ext.replace(".", "").toUpperCase();
    return { kind: "document", detectedFormat: formatName, mimeType: DOCUMENT_EXT_MIMES[ext]! };
  }

  if (isMostlyUtf8Text(buffer) || mime.startsWith("text/") || mime.includes("json") || mime.includes("xml") || mime.includes("csv")) {
    return {
      kind: "document",
      detectedFormat: ext ? ext.replace(".", "").toUpperCase() : "TEXT",
      mimeType: mime || "text/plain",
    };
  }

  return {
    kind: "binary",
    detectedFormat: ext ? ext.replace(".", "").toUpperCase() : "BINARY",
    mimeType: mime || "application/octet-stream",
  };
}

/**
 * Pure-JS fallback decoder for uncompressed 24/32-bit Windows BMP images
 * in case libvips lacks BMP plugin support in the runtime container.
 */
function decodeUncompressedBmpToRgba(buf: Buffer): { width: number; height: number; rgba: Buffer } | null {
  if (buf.length < 54 || buf[0] !== 0x42 || buf[1] !== 0x4d) return null;
  const pixelOffset = buf.readUInt32LE(10);
  const dibSize = buf.readUInt32LE(14);
  if (dibSize < 40 || pixelOffset >= buf.length) return null;
  const width = buf.readInt32LE(18);
  const rawHeight = buf.readInt32LE(22);
  const height = Math.abs(rawHeight);
  const topDown = rawHeight < 0;
  const planes = buf.readUInt16LE(26);
  const bpp = buf.readUInt16LE(28);
  const compression = buf.readUInt32LE(30);
  if (planes !== 1 || (bpp !== 24 && bpp !== 32) || (compression !== 0 && compression !== 3)) return null;
  if (width <= 0 || height <= 0 || width > 10000 || height > 10000) return null;

  const bytesPerPixel = bpp / 8;
  const rowStride = Math.floor((bpp * width + 31) / 32) * 4;
  if (pixelOffset + rowStride * height > buf.length) return null;

  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    const srcRow = topDown ? y : height - 1 - y;
    const rowStart = pixelOffset + srcRow * rowStride;
    for (let x = 0; x < width; x++) {
      const p = rowStart + x * bytesPerPixel;
      const outIdx = (y * width + x) * 4;
      rgba[outIdx] = buf[p + 2]!; // R
      rgba[outIdx + 1] = buf[p + 1]!; // G
      rgba[outIdx + 2] = buf[p]!; // B
      rgba[outIdx + 3] = bpp === 32 ? buf[p + 3]! : 255; // A
    }
  }
  return { width, height, rgba };
}

export async function normalizeImageForVision(
  buffer: Buffer,
  filename: string,
  clientMime?: string
): Promise<{
  normalizedBase64: string;
  normalizedMimeType: string;
  originalFormat: string;
  width?: number;
  height?: number;
  extraText?: string;
  warnings: string[];
}> {
  const sig = detectFileSignature(buffer, filename, clientMime);
  const warnings: string[] = [];
  let extraText = "";

  if (sig.detectedFormat === "SVG") {
    const rawSvg = buffer.toString("utf8");
    const strippedLabels = rawSvg
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (strippedLabels) {
      extraText = `Text găsit în SVG: ${strippedLabels.slice(0, 2000)}`;
    }
  }

  try {
    const pipeline = sharp(buffer, { failOn: "none", density: 180 });
    const meta = await pipeline.metadata();
    const hasAlpha = Boolean(meta.hasAlpha);
    const out = pipeline
      .rotate()
      .resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true });

    const usePng = hasAlpha || sig.detectedFormat === "SVG" || sig.detectedFormat === "PNG" || sig.detectedFormat === "GIF" || sig.detectedFormat === "TIFF";
    const encoded = usePng
      ? await out.png({ compressionLevel: 7 }).toBuffer()
      : await out.jpeg({ quality: 88, mozjpeg: true }).toBuffer();

    return {
      normalizedBase64: encoded.toString("base64"),
      normalizedMimeType: usePng ? "image/png" : "image/jpeg",
      originalFormat: (meta.format || sig.detectedFormat).toUpperCase(),
      width: meta.width,
      height: meta.height,
      extraText: extraText || undefined,
      warnings,
    };
  } catch (sharpErr: any) {
    // BMP pure-JS fallback
    if (sig.detectedFormat === "BMP") {
      const bmp = decodeUncompressedBmpToRgba(buffer);
      if (bmp) {
        const pngBuf = await sharp(bmp.rgba, {
          raw: { width: bmp.width, height: bmp.height, channels: 4 },
        })
          .resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true })
          .png()
          .toBuffer();
        return {
          normalizedBase64: pngBuf.toString("base64"),
          normalizedMimeType: "image/png",
          originalFormat: "BMP",
          width: bmp.width,
          height: bmp.height,
          warnings,
        };
      }
    }

    // Gemini natively accepts JPEG, PNG, WEBP, HEIC, HEIF even if sharp lacks a codec (e.g. HEIC)
    const geminiNativeMimes = new Set([
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/heic",
      "image/heif",
    ]);
    if (geminiNativeMimes.has(sig.mimeType)) {
      warnings.push(`Imagine trimisă în format nativ (${sig.detectedFormat}).`);
      return {
        normalizedBase64: buffer.toString("base64"),
        normalizedMimeType: sig.mimeType,
        originalFormat: sig.detectedFormat,
        extraText: extraText || undefined,
        warnings,
      };
    }

    throw new Error(
      `Formatul de imagine ${sig.detectedFormat} nu a putut fi decodat (${sharpErr?.message || "codec indisponibil"}).`
    );
  }
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function stripXmlToText(xml: string): string {
  return decodeXmlEntities(
    xml
      .replace(/<\/(?:w:p|text:p|text:h|a:p|p|tr|row)>/gi, "\n")
      .replace(/<w:tab\b[^>]*\/>/gi, "\t")
      .replace(/<[^>]+>/g, " ")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, "").toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

async function parseXlsxArchive(zip: JSZip): Promise<{ markdown: string; sheetCount: number }> {
  // 1. Load shared strings
  const sharedStrings: string[] = [];
  const sstEntry = zip.file("xl/sharedStrings.xml");
  if (sstEntry) {
    const sstXml = await sstEntry.async("string");
    const siMatches = sstXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/gi);
    for (const m of siMatches) {
      const tParts = [...(m[1] || "").matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/gi)].map((t) =>
        decodeXmlEntities(t[1] || "")
      );
      sharedStrings.push(tParts.join(""));
    }
  }

  // 2. Map sheet names if present
  const sheetNames: string[] = [];
  const wbEntry = zip.file("xl/workbook.xml");
  if (wbEntry) {
    const wbXml = await wbEntry.async("string");
    for (const m of wbXml.matchAll(/<sheet\b[^>]*name="([^"]+)"[^>]*\/?>/gi)) {
      sheetNames.push(decodeXmlEntities(m[1] || ""));
    }
  }

  // 3. Collect worksheets sorted numerically
  const sheetPaths = Object.keys(zip.files)
    .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const na = parseInt(a.match(/\d+/)?.[0] || "0", 10);
      const nb = parseInt(b.match(/\d+/)?.[0] || "0", 10);
      return na - nb;
    });

  const sections: string[] = [];
  for (let idx = 0; idx < Math.min(sheetPaths.length, 15); idx++) {
    const entry = zip.file(sheetPaths[idx]!);
    if (!entry) continue;
    const sheetXml = await entry.async("string");
    const title = sheetNames[idx] || `Foaie ${idx + 1}`;
    const rows: string[][] = [];

    for (const rowMatch of sheetXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/gi)) {
      if (rows.length >= 250) break;
      const rowXml = rowMatch[1] || "";
      const rowCells: string[] = [];
      for (const cellMatch of rowXml.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/gi)) {
        const attrs = cellMatch[1] || "";
        const inner = cellMatch[2] || "";
        const refMatch = attrs.match(/\br="([A-Z]+\d+)"/i);
        const typeMatch = attrs.match(/\bt="([^"]+)"/i);
        const colIdx = refMatch ? colRefToIndex(refMatch[1]!) : rowCells.length;
        const cellType = typeMatch ? typeMatch[1]! : "";

        let val = "";
        if (cellType === "inlineStr") {
          val = [...inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/gi)]
            .map((t) => decodeXmlEntities(t[1] || ""))
            .join("");
        } else {
          const vMatch = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/i);
          const rawVal = vMatch ? (vMatch[1] || "").trim() : "";
          if (cellType === "s") {
            const sIdx = parseInt(rawVal, 10);
            val = Number.isFinite(sIdx) && sharedStrings[sIdx] !== undefined ? sharedStrings[sIdx]! : rawVal;
          } else {
            val = decodeXmlEntities(rawVal);
          }
        }
        while (rowCells.length < colIdx) rowCells.push("");
        rowCells[colIdx] = val.replace(/\s+/g, " ").trim();
      }
      if (rowCells.some(Boolean)) rows.push(rowCells);
    }

    if (rows.length > 0) {
      const colCount = Math.min(20, Math.max(...rows.map((r) => r.length)));
      const header = rows[0]!;
      const mdLines = [
        `### ${title} (${rows.length} rânduri)`,
        `| ${Array.from({ length: colCount }, (_, c) => header[c] || `Col ${c + 1}`).join(" | ")} |`,
        `| ${Array.from({ length: colCount }, () => "---").join(" | ")} |`,
        ...rows.slice(1, 150).map(
          (r) => `| ${Array.from({ length: colCount }, (_, c) => r[c] || "").join(" | ")} |`
        ),
      ];
      sections.push(mdLines.join("\n"));
    } else {
      sections.push(`### ${title} (foaie goală)`);
    }
  }

  return { markdown: sections.join("\n\n"), sheetCount: sheetPaths.length };
}

function decodeRtfToPlainText(rtf: string): string {
  return rtf
    .replace(/\\par[d]?/gi, "\n")
    .replace(/\\line/gi, "\n")
    .replace(/\\tab/gi, "\t")
    .replace(/\\'([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\{\\\*\\[^}]+\}/g, " ")
    .replace(/\\[a-z]+-?\d*\s?/gi, "")
    .replace(/[{}]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractReadableStringsFromBinary(buf: Buffer, maxChars = 6000): string {
  const chunks: string[] = [];
  let total = 0;

  // ASCII printable runs (>= 5 chars)
  const asciiMatches = buf.toString("latin1").match(/[\x20-\x7e]{5,}/g) || [];
  for (const s of asciiMatches) {
    const clean = s.trim();
    if (clean.length >= 5) {
      chunks.push(clean);
      total += clean.length + 1;
      if (total >= maxChars) break;
    }
  }

  // UTF-16LE printable runs (common in legacy .doc/.xls)
  if (total < maxChars && buf.length >= 8) {
    const u16Matches = buf.toString("utf16le").match(/[A-Za-zĂÂÎȘȚăâîșț0-9 .,;:!?()\-\/]{5,}/g) || [];
    for (const s of u16Matches) {
      const clean = s.trim();
      if (clean.length >= 5) {
        chunks.push(clean);
        total += clean.length + 1;
        if (total >= maxChars) break;
      }
    }
  }

  return Array.from(new Set(chunks)).join("\n").slice(0, maxChars);
}

async function extractDocumentText(
  buffer: Buffer,
  filename: string,
  sig: SignatureResult
): Promise<{
  text: string;
  pages?: number;
  parserUsed: string;
  warnings: string[];
}> {
  const warnings: string[] = [];
  const ext = path.extname(filename || "").toLowerCase();

  // 1. PDF
  if (sig.detectedFormat === "PDF") {
    try {
      const parser = new PDFParse({ data: buffer });
      try {
        const res = await parser.getText();
        const text = (res?.text || "").trim();
        const pages = Array.isArray(res?.pages) ? res.pages.length : undefined;
        return {
          text: text || "[PDF scanat fără strat de text selectabil — va fi citit vizual de Gemini]",
          pages,
          parserUsed: "pdf-parse+gemini-native",
          warnings,
        };
      } finally {
        await parser.destroy();
      }
    } catch (err: any) {
      warnings.push(`Extragerea textului PDF local nu a reușit (${err?.message || "eroare"}); documentul rămâne accesibil nativ în Gemini.`);
      return {
        text: "[Document PDF — va fi analizat nativ de motorul multimodal]",
        parserUsed: "gemini-pdf-native",
        warnings,
      };
    }
  }

  // 2. ZIP / OOXML / OpenDocument
  if (buffer.length >= 4 && buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
    try {
      const zip = await JSZip.loadAsync(buffer);
      const entryNames = Object.keys(zip.files).filter((n) => !zip.files[n]?.dir);

      // DOCX
      if (ext === ".docx" || entryNames.includes("word/document.xml")) {
        try {
          const docxRes = await mammoth.extractRawText({ buffer });
          if (docxRes.value && docxRes.value.trim()) {
            return {
              text: docxRes.value.trim(),
              parserUsed: "mammoth-docx",
              warnings,
            };
          }
        } catch {
          // Fallback to XML extraction
        }
        const docXml = await zip.file("word/document.xml")?.async("string");
        if (docXml) {
          return {
            text: stripXmlToText(docXml),
            parserUsed: "ooxml-word-xml",
            warnings,
          };
        }
      }

      // XLSX / XLSM
      if (ext === ".xlsx" || ext === ".xlsm" || entryNames.includes("xl/workbook.xml")) {
        const xl = await parseXlsxArchive(zip);
        return {
          text: xl.markdown || "[Registru Excel fără celule populate]",
          pages: xl.sheetCount,
          parserUsed: "ooxml-xlsx-sheets",
          warnings,
        };
      }

      // PPTX
      if (ext === ".pptx" || entryNames.includes("ppt/presentation.xml")) {
        const slidePaths = entryNames
          .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
          .sort((a, b) => {
            const na = parseInt(a.match(/\d+/)?.[0] || "0", 10);
            const nb = parseInt(b.match(/\d+/)?.[0] || "0", 10);
            return na - nb;
          });
        const slidesOut: string[] = [];
        for (let i = 0; i < Math.min(slidePaths.length, 60); i++) {
          const slideXml = await zip.file(slidePaths[i]!)?.async("string");
          if (slideXml) {
            const slideText = stripXmlToText(slideXml);
            slidesOut.push(`### Slide ${i + 1}\n${slideText || "(fără text)"}`);
          }
        }
        return {
          text: slidesOut.join("\n\n") || "[Prezentare PPTX fără text]",
          pages: slidePaths.length,
          parserUsed: "ooxml-pptx-slides",
          warnings,
        };
      }

      // OpenDocument (.odt, .ods, .odp)
      if (entryNames.includes("content.xml") && (ext === ".odt" || ext === ".ods" || ext === ".odp")) {
        const contentXml = await zip.file("content.xml")?.async("string");
        if (contentXml) {
          return {
            text: stripXmlToText(contentXml),
            parserUsed: `opendocument-${ext.replace(".", "")}`,
            warnings,
          };
        }
      }

      // Generic ZIP archive inspection (safe size-capped extraction)
      const listPreview = entryNames
        .slice(0, 80)
        .map((n) => `- ${sanitizeDisplayName(n)}`)
        .join("\n");
      const innerExtracts: string[] = [];
      let totalInnerBytes = 0;

      for (const entryName of entryNames) {
        if (innerExtracts.length >= 8 || totalInnerBytes >= 2_500_000) break;
        const lower = entryName.toLowerCase();
        if (!/\.(txt|md|csv|json|xml|html|htm|log|sql|yml|yaml|ini|env|ts|js|py)$/i.test(lower)) {
          continue;
        }
        const fileObj = zip.file(entryName);
        if (!fileObj) continue;
        const contentBuf = await fileObj.async("nodebuffer");
        totalInnerBytes += contentBuf.length;
        if (contentBuf.length > 500_000 || !isMostlyUtf8Text(contentBuf)) continue;
        innerExtracts.push(
          `--- ${entryName} ---\n${contentBuf.toString("utf8").slice(0, 3000)}`
        );
      }

      return {
        text: [
          `Arhivă ZIP (${entryNames.length} fișiere):`,
          listPreview,
          innerExtracts.length > 0 ? `\nConținut extras:\n${innerExtracts.join("\n\n")}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
        parserUsed: "zip-archive-inspector",
        warnings,
      };
    } catch (zipErr: any) {
      warnings.push(`Nu am putut citi complet arhiva ZIP/OOXML (${zipErr?.message || "format corupt"}).`);
    }
  }

  // 3. RTF
  if (sig.detectedFormat === "RTF") {
    return {
      text: decodeRtfToPlainText(buffer.toString("latin1")),
      parserUsed: "rtf-decoder",
      warnings,
    };
  }

  // 4. Text / Structured / Code / HTML / CSV / JSON / SVG / etc.
  if (isMostlyUtf8Text(buffer)) {
    return {
      text: buffer.toString("utf8"),
      parserUsed: "utf8-text",
      warnings,
    };
  }

  // 5. Legacy OLE2 or unknown arbitrary binary
  const sha = crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 12);
  const extractedStrings = extractReadableStringsFromBinary(buffer, 5000);
  warnings.push(
    `Fișier binar (${sig.detectedFormat}); s-au extras fragmentele text lizibile disponibile.`
  );
  return {
    text: [
      `Metadate fișier binar: ${filename} (${sig.detectedFormat}, ${buffer.length} bytes, SHA256:${sha})`,
      extractedStrings ? `Șiruri lizibile extrase:\n${extractedStrings}` : "Nu conține text lizibil în clar.",
    ].join("\n\n"),
    parserUsed: "binary-string-inspector",
    warnings,
  };
}

async function uploadFileToGemini(
  ai: GoogleGenAI,
  filePath: string,
  mimeType: string,
  displayName: string,
  waitUntilActive: boolean
): Promise<{ uri: string; name: string; mimeType: string }> {
  const uploaded = await ai.files.upload({
    file: filePath,
    config: {
      mimeType,
      displayName,
    },
  });

  if (!uploaded.uri || !uploaded.name) {
    throw new Error("Gemini Files API nu a returnat un URI valid.");
  }

  let current = uploaded;
  if (waitUntilActive && current.state === "PROCESSING") {
    const deadline = Date.now() + 45_000;
    while (current.state === "PROCESSING" && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1200));
      current = await ai.files.get({ name: current.name! });
    }
    if (current.state === "FAILED") {
      throw new Error("Procesarea fișierului multimedia pe serverul Gemini a eșuat.");
    }
  }

  return {
    uri: current.uri || uploaded.uri,
    name: current.name || uploaded.name,
    mimeType: current.mimeType || mimeType,
  };
}

export async function ingestUploadedFile({
  filePath,
  originalName,
  clientMime,
  ai,
}: {
  filePath: string;
  originalName: string;
  clientMime?: string;
  ai?: GoogleGenAI | null;
}): Promise<{ record: ServerAttachmentRecord; publicMeta: PublicAttachmentMeta }> {
  pruneAttachmentStore();

  const safeName = sanitizeDisplayName(originalName);
  const buffer = await fs.readFile(filePath);
  const sig = detectFileSignature(buffer, safeName, clientMime);
  const id = crypto.randomUUID();
  const warnings: string[] = [];

  let extractedText = "";
  let parserUsed = sig.detectedFormat.toLowerCase();
  let width: number | undefined;
  let height: number | undefined;
  let pages: number | undefined;
  let geminiFileUri: string | undefined;
  let geminiFileName: string | undefined;
  let geminiMimeType: string | undefined;
  let inlineBase64: string | undefined;
  let inlineMimeType: string | undefined;
  let entities = {
    cuis: [] as string[],
    ibans: [] as string[],
    amounts: [] as string[],
    dates: [] as string[],
    laws: [] as string[],
  };

  if (sig.kind === "image") {
    const norm = await normalizeImageForVision(buffer, safeName, clientMime);
    width = norm.width;
    height = norm.height;
    warnings.push(...norm.warnings);
    parserUsed = `sharp-${norm.originalFormat.toLowerCase()}-to-${norm.normalizedMimeType.split("/")[1]}`;
    inlineBase64 = norm.normalizedBase64;
    inlineMimeType = norm.normalizedMimeType;
    extractedText = norm.extraText || "";

    // Upload normalized image to temp file if larger than 8 MB for Gemini Files API
    if (ai && process.env.GEMINI_API_KEY && norm.normalizedBase64.length > 10_000_000) {
      const normPath = `${filePath}.norm.${norm.normalizedMimeType === "image/png" ? "png" : "jpg"}`;
      try {
        await fs.writeFile(normPath, Buffer.from(norm.normalizedBase64, "base64"));
        const up = await uploadFileToGemini(ai, normPath, norm.normalizedMimeType, safeName, false);
        geminiFileUri = up.uri;
        geminiFileName = up.name;
        geminiMimeType = up.mimeType;
        inlineBase64 = undefined;
      } catch (e: any) {
        warnings.push(`Upload Gemini Files fallback la inlineData (${e?.message || "eroare"}).`);
      } finally {
        await fs.unlink(normPath).catch(() => {});
      }
    }
  } else if (sig.kind === "video" || sig.kind === "audio") {
    parserUsed = `${sig.kind}-${sig.detectedFormat.toLowerCase()}`;
    if (ai && process.env.GEMINI_API_KEY) {
      try {
        const up = await uploadFileToGemini(
          ai,
          filePath,
          sig.mimeType,
          safeName,
          sig.kind === "video"
        );
        geminiFileUri = up.uri;
        geminiFileName = up.name;
        geminiMimeType = up.mimeType;
      } catch (uploadErr: any) {
        if (buffer.length <= 12 * 1024 * 1024) {
          inlineBase64 = buffer.toString("base64");
          inlineMimeType = sig.mimeType;
          warnings.push(`Video/Audio pregătit prin fallback inline (${uploadErr?.message || "Files API indisponibil"}).`);
        } else {
          warnings.push(
            `Fișierul depășește 12 MB și upload-ul către Gemini Files API a eșuat: ${uploadErr?.message || "eroare"}.`
          );
        }
      }
    } else {
      warnings.push("GEMINI_API_KEY lipsește — fișierul video/audio necesită cheia API pentru înțelegere multimodală.");
    }
    extractedText = `[${sig.kind === "video" ? "Video" : "Audio"} încărcat: ${safeName}, format ${sig.detectedFormat}, ${Math.max(1, Math.round(buffer.length / 1024))} KB]`;
  } else {
    // Document, archive, code, or unknown binary
    const docExtracted = await extractDocumentText(buffer, safeName, sig);
    parserUsed = docExtracted.parserUsed;
    pages = docExtracted.pages;
    warnings.push(...docExtracted.warnings);

    const docAnalysis = analyzeDocumentContent({
      name: safeName,
      content: docExtracted.text,
    });
    const guard = guardUntrustedContent(docExtracted.text, safeName, 36_000);
    const priv = sanitizeForAi(guard.safeText);
    extractedText = priv.sanitizedText;
    entities = {
      cuis: docAnalysis.extractedCuis,
      ibans: docAnalysis.extractedIbans,
      amounts: docAnalysis.extractedAmounts,
      dates: docAnalysis.extractedDates,
      laws: docAnalysis.extractedLaws,
    };

    // Attach document binary (PDF, DOCX, XLSX, PPTX, etc.) with its standard MIME type
    // via inlineData (<= 10MB) or Gemini Files API (> 10MB) so Gemini can summarize key points,
    // extract structured tables and fields, and answer grounded questions.
    const standardDocMime =
      STANDARD_DOCUMENT_MIMES[sig.detectedFormat] ||
      DOCUMENT_EXT_MIMES[path.extname(safeName).toLowerCase()] ||
      (sig.kind === "document" && sig.mimeType && !sig.mimeType.includes("octet-stream")
        ? sig.mimeType
        : undefined);

    if (standardDocMime && ai) {
      if (buffer.length <= 10 * 1024 * 1024) {
        inlineBase64 = buffer.toString("base64");
        inlineMimeType = standardDocMime;
      } else if (process.env.GEMINI_API_KEY) {
        try {
          const up = await uploadFileToGemini(ai, filePath, standardDocMime, safeName, false);
          geminiFileUri = up.uri;
          geminiFileName = up.name;
          geminiMimeType = up.mimeType;
        } catch (err: any) {
          warnings.push(
            `Upload document mare (${sig.detectedFormat}) către Gemini Files API indisponibil (${err?.message || "eroare"}); se folosește textul extras.`
          );
        }
      }
    }
  }

  const kb = Math.max(1, Math.round(buffer.length / 1024));
  const summaryParts = [
    `${safeName} (${sig.detectedFormat}, ${kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`})`,
  ];
  if (width && height) summaryParts.push(`${width}×${height}px`);
  if (pages) summaryParts.push(`${pages} ${sig.detectedFormat === "XLSX" ? "foi" : sig.detectedFormat === "PPTX" ? "slide-uri" : "pagini"}`);
  if (entities.cuis.length) summaryParts.push(`CUI: ${entities.cuis.slice(0, 3).join(", ")}`);

  const record: ServerAttachmentRecord = {
    id,
    name: safeName,
    kind: sig.kind,
    mimeType: sig.mimeType,
    detectedFormat: sig.detectedFormat,
    sizeBytes: buffer.length,
    width,
    height,
    pages,
    parserUsed,
    summary: summaryParts.join(" · "),
    extractedPreview: extractedText.slice(0, 400),
    geminiReady: Boolean(geminiFileUri || inlineBase64 || extractedText),
    entities,
    warnings,
    createdAt: Date.now(),
    extractedText,
    geminiFileUri,
    geminiFileName,
    geminiMimeType,
    inlineBase64,
    inlineMimeType,
  };

  attachmentStore.set(id, record);

  const publicMeta: PublicAttachmentMeta = {
    id: record.id,
    name: record.name,
    kind: record.kind,
    mimeType: record.mimeType,
    detectedFormat: record.detectedFormat,
    sizeBytes: record.sizeBytes,
    width: record.width,
    height: record.height,
    pages: record.pages,
    parserUsed: record.parserUsed,
    summary: record.summary,
    extractedPreview: record.extractedPreview,
    ...(record.extractedText ? { knowledgeSnippet: record.extractedText.slice(0, 2400) } : {}),
    geminiReady: record.geminiReady,
    entities: record.entities,
    warnings: record.warnings,
  };

  return { record, publicMeta };
}

const ROUTER_FILE = /^(image\/(png|jpeg|webp|gif)|application\/pdf)$/;
const TEXT_LIMIT = 22_000;

/**
 * Atașamentele pentru modelele din router (GPT-6 Luna): textul extras aici, plus imaginile și PDF-urile care trebuie văzute.
 * Null dacă vreunul cere Gemini (video, audio, fișiere mari urcate la Google).
 */
export function attachmentsForRouter(records: ServerAttachmentRecord[]): { text: string; files: LlmFile[] } | null {
  const files: LlmFile[] = [];
  for (const rec of records) {
    if (rec.geminiFileUri || rec.kind === "video" || rec.kind === "audio") return null;
    const readable = rec.inlineBase64 && ROUTER_FILE.test(rec.inlineMimeType || "");
    // Un PDF citit întreg pe server nu mai pleacă și ca fișier.
    const textIsEnough = rec.kind === "document" && rec.extractedText && rec.extractedText.length <= TEXT_LIMIT && !rec.extractedText.startsWith("[PDF scanat");
    if (readable && !textIsEnough) files.push({ name: rec.name, mimeType: rec.inlineMimeType!, data: rec.inlineBase64! });
    else if (!rec.extractedText) return null;
  }
  const text = buildGeminiPartsForAttachments(records)
    .map((p) => p.text)
    .filter(Boolean)
    .join("\n\n");
  return { text, files };
}

export function buildGeminiPartsForAttachments(
  records: ServerAttachmentRecord[]
): Array<Record<string, any>> {
  const parts: Array<Record<string, any>> = [];

  for (const rec of records) {
    if (rec.geminiFileUri && rec.geminiMimeType) {
      parts.push({
        fileData: {
          fileUri: rec.geminiFileUri,
          mimeType: rec.geminiMimeType,
        },
      });
    } else if (rec.inlineBase64 && rec.inlineMimeType) {
      parts.push({
        inlineData: {
          mimeType: rec.inlineMimeType,
          data: rec.inlineBase64,
        },
      });
    }

    const headerLines = [
      `[Atașament: ${rec.name} | Tip: ${rec.kind} (${rec.detectedFormat}) | Parser: ${rec.parserUsed}]`,
    ];
    if (rec.entities.cuis.length) headerLines.push(`CUI-uri detectate: ${rec.entities.cuis.join(", ")}`);
    if (rec.entities.ibans.length) headerLines.push(`IBAN-uri detectate: ${rec.entities.ibans.join(", ")}`);
    if (rec.entities.amounts.length) headerLines.push(`Sume detectate: ${rec.entities.amounts.slice(0, 10).join(", ")}`);
    if (rec.entities.laws.length) headerLines.push(`Legi/acte: ${rec.entities.laws.slice(0, 8).join(", ")}`);

    if (rec.extractedText) {
      headerLines.push(`Conținut extras:\n${rec.extractedText.slice(0, TEXT_LIMIT)}`);
    }

    parts.push({ text: headerLines.join("\n") });
  }

  return parts;
}
