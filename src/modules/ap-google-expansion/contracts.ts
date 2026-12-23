/**
 * AP GOOGLE EXPANSION (Items #2 – #6)
 *
 * Shared TypeScript contracts across backend routers, MCP bridge, Firestore Business Archive,
 * and accessible frontend UI panels.
 */

export interface GroundedSourceCitation {
  title: string;
  url: string;
  domain: string;
}

export interface GroundedResearchResult {
  id: string;
  query: string;
  mode: "google_search" | "url_context";
  model: string;
  answer: string;
  citations: GroundedSourceCitation[];
  analyzedUrls?: string[];
  generatedAt: string;
  latencyMs: number;
}

export interface YoutubeVideoMetadata {
  videoId: string;
  url: string;
  title: string;
  authorName: string;
  authorUrl: string;
  thumbnailUrl: string;
  providerName: string;
  publishedAt?: string;
}

export interface YoutubeAnalysisResult {
  id: string;
  metadata: YoutubeVideoMetadata;
  summary: string;
  keyTakeaways: string[];
  chapters: Array<{ label: string; detail: string }>;
  actionItems: string[];
  citations: GroundedSourceCitation[];
  /** Cât din videoclip a fost urmărit. */
  coverage: string;
  model: string;
  analyzedAt: string;
}

export interface YoutubeSearchItem {
  videoId: string;
  title: string;
  channelTitle: string;
  publishedAt: string;
  url: string;
  thumbnailUrl: string;
  source: "youtube_data_api_v3" | "youtube_channel_rss";
}

export interface AccessibleTtsResult {
  audioBase64: string;
  mimeType: "audio/wav";
  voice: string;
  language: string;
  model: string;
  byteLength: number;
  generatedAt: string;
}

export interface AudioTranscriptionResult {
  transcript: string;
  languageHint: string;
  model: string;
  transcribedAt: string;
}

export interface AccessibleVisualCardResult {
  id: string;
  title: string;
  subtitle: string;
  highlights: string[];
  altText: string;
  longDescription: string;
  palette: {
    background: string;
    surface: string;
    accent: string;
    textPrimary: string;
    textSecondary: string;
    contrastNote: string;
  };
  svgMarkup: string;
  model: string;
  generatedAt: string;
}

export interface ImageAltTextResult {
  shortAlt: string;
  extendedDescription: string;
  accessibilityTips: string[];
  detectedText: string;
  model: string;
  analyzedAt: string;
}

export interface CoreWebVitalMetric {
  id: string;
  label: string;
  displayValue: string;
  numericValue: number | null;
  score: number | null;
  status: "bun" | "imbunatatire" | "slab" | "indisponibil";
}

export interface PageSpeedAuditResult {
  id: string;
  url: string;
  finalUrl: string;
  strategy: "mobile" | "desktop";
  auditedAt: string;
  usedApiKey: boolean;
  scores: {
    performance: number | null;
    accessibility: number | null;
    bestPractices: number | null;
    seo: number | null;
  };
  vitals: CoreWebVitalMetric[];
  topOpportunities: Array<{
    id: string;
    title: string;
    savings: string;
  }>;
  wcagCorrelationScore?: number | null;
  wcagCorrelationGrade?: string | null;
}

export type BusinessArchiveCategory =
  | "factura"
  | "audit_wcag"
  | "licitatie"
  | "cercetare"
  | "youtube"
  | "web_vitals"
  | "general";

export interface BusinessArchiveRecord {
  ownerId: string;
  recordId: string;
  category: BusinessArchiveCategory;
  title: string;
  summary: string;
  sourceUrl: string;
  tags: string[];
  score: number;
  amountEur: number;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdAtIso?: string;
  updatedAtIso?: string;
}
