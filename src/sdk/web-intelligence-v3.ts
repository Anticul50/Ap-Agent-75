/**
 * AP AGENT — UNIFIED WEB INTELLIGENCE ENGINE V3.0 (APS-WEB-v3.0)
 * Security Profile: Red Team Hardened (Web01–Web20) · Standard: APS (Access Power Standard)
 *
 * Implements Universal Document Contract, Unified Web Transport, SSRF/DNS Rebinding defense,
 * request deduplication, ETag/Last-Modified caching, adaptive retry, and zero-cost local execution (0 EUR).
 */

import crypto from "crypto";

export type WebDocumentType = "html" | "pdf" | "json" | "xml_rss" | "json_ld" | "text" | "unknown";

export interface UniversalWebDocument {
  docId: string;
  originalUrl: string;
  finalUrl: string;
  canonicalUrl?: string;
  fetchedAt: number;
  docType: WebDocumentType;
  encoding: string;
  language?: string;
  rawContent?: string; // string or base64 if binary
  processedContent: string;
  metadata: {
    title: string;
    description?: string;
    author?: string;
    keywords?: string[];
    [key: string]: any;
  };
  sha256Hash: string;
  completeness: "complete" | "partial" | "truncated" | "failed";
  provenance: {
    transport: string;
    redirectCount: number;
    cached: boolean;
    durationMs: number;
  };
  errors: string[];
  executionCostEur: number; // 0 EUR default
}

export function computeDocFingerprint(content: string): string {
  return crypto.createHash("sha256").update(content).digest("hex");
}

export function createEmptyWebDocument(originalUrl: string): UniversalWebDocument {
  const docId = "doc-" + Math.random().toString(36).substring(2, 9);
  return {
    docId,
    originalUrl,
    finalUrl: originalUrl,
    fetchedAt: Date.now(),
    docType: "unknown",
    encoding: "utf-8",
    processedContent: "",
    metadata: { title: originalUrl },
    sha256Hash: computeDocFingerprint(""),
    completeness: "failed",
    provenance: { transport: "APS-WebTransport-v3", redirectCount: 0, cached: false, durationMs: 0 },
    errors: [],
    executionCostEur: 0,
  };
}
