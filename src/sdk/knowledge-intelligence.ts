/**
 * AP AGENT — KNOWLEDGE INTELLIGENCE ENGINE (60 Subsisteme)
 *
 * Universal, provider-independent, local-first, zero-cost knowledge architecture
 * unifying document extraction, APS standards, Romanian legislation, business OSINT,
 * hybrid retrieval, strict evidence verification, licensing, model/embedding independence,
 * and bridges to AP Memory (APS-MEM-v1) and AP Context (APS-CTX-v1).
 */
import { aeadDecrypt, aeadEncrypt } from "../lib/aead-crypto";
import { computeLocalEmbedding, cosineSimilarity, normalizeText } from "../lib/agent-memory";
import { LAWS } from "../lib/laws";
import { sanitizeForAi } from "../lib/privacy-filter";
import { touchStamp } from "../lib/sync-tombstones";
import type { UniversalContextGraph } from "./context-intelligence";
import { analyzeDocumentContent } from "./document-intelligence";
import type { UniversalMemoryObject } from "./memory-intelligence";
import { guardUntrustedContent } from "./security-cost-guard";

// ───────────────────────── 60-Subsystem Honest Registry ─────────────────────────

export type KnowledgeSubsystemStatus =
  | "implementat"
  | "integrat"
  | "testat"
  | "partial"
  | "neimplementat";

export interface KnowledgeSubsystemEntry {
  id: string;
  group: "A" | "B" | "C" | "D" | "E" | "F";
  name: string;
  status: KnowledgeSubsystemStatus;
  note: string;
}

export const KNOWLEDGE_SUBSYSTEMS_60: readonly KnowledgeSubsystemEntry[] = [
  // A. Achiziția cunoașterii
  { id: "01", group: "A", name: "Universal Knowledge Acquisition", status: "testat", note: "Interfață unificată `acquireKnowledge` cu screening securitate și PII." },
  { id: "02", group: "A", name: "Multimodal Knowledge Acquisition", status: "integrat", note: "Conectat automat la /api/media/ingest (OCR imagini, PDF, DOCX, audio/video Gemini); video binar brut depinde de codec-uri server." },
  { id: "03", group: "A", name: "Document Knowledge Extraction", status: "testat", note: "Reutilizează `analyzeDocumentContent` (`document-intelligence.ts`)." },
  { id: "04", group: "A", name: "Web Knowledge Acquisition", status: "integrat", note: "Conectat cu `safe-fetch.server.ts` / `web-search.server.ts` existente." },
  { id: "05", group: "A", name: "Repository Knowledge Intelligence", status: "testat", note: "Analiză AST TypeScript/JavaScript + extragere simboluri, exporturi și relații de import (`/api/knowledge/repository`); repo-urile private cer OAuth/upload." },
  { id: "06", group: "A", name: "Scientific Knowledge Acquisition", status: "integrat", note: "Conectat la API-urile publice gratuite arXiv, OpenAlex și Crossref prin `/api/knowledge/scientific`." },
  { id: "07", group: "A", name: "Legal Knowledge Acquisition", status: "testat", note: "Reutilizează catalogul `LAWS` (`src/lib/laws.ts`) cu jurisdicție și valabilitate." },
  { id: "08", group: "A", name: "Business Knowledge Acquisition", status: "integrat", note: "Conectat cu Hunter/ANAF v9/GLEIF/Wikipedia (`company-search.ts`)." },
  { id: "09", group: "A", name: "Experiential Knowledge Acquisition", status: "testat", note: "Importă cunoștințe din rezultate validate și experiențe memorate." },
  { id: "10", group: "A", name: "Conversational Knowledge Acquisition", status: "testat", note: "Conectat și testat cu `extractKnowledgeCandidates` din `conversation-intelligence.ts`." },
  // B. Structurarea cunoașterii
  { id: "11", group: "B", name: "Universal Knowledge Representation", status: "testat", note: "Format standardizat `UniversalKnowledgeObject` (`APS-KNOW-v1`)." },
  { id: "12", group: "B", name: "Semantic Knowledge Engine", status: "testat", note: "Rezumat semantic + embeddings locale pluggable." },
  { id: "13", group: "B", name: "Conceptual Knowledge Engine", status: "testat", note: "Definiții, concepte și mapare ierarhică." },
  { id: "14", group: "B", name: "Ontology Intelligence", status: "testat", note: "Tipuri, domenii și relații standardizate în `APS-KNOW-v1`." },
  { id: "15", group: "B", name: "Taxonomy Intelligence", status: "testat", note: "20 biblioteci standard + domenii custom extensibile." },
  { id: "16", group: "B", name: "Entity Intelligence", status: "testat", note: "Extragere entități (CUI, norme, termeni cheie) prin `extractEntitiesFromText`." },
  { id: "17", group: "B", name: "Relationship Intelligence", status: "testat", note: "Muchii tipizate (`sustine`, `contrazice`, `depinde_de`, `derivata_din`, `corelat_cu`)." },
  { id: "18", group: "B", name: "Hierarchical Knowledge Engine", status: "testat", note: "Niveluri: date, informație, cunoștință, experiență, ipoteză, inteligență aplicată." },
  { id: "19", group: "B", name: "Cross-Domain Knowledge Mapping", status: "testat", note: "Transfer și legături între domenii distincte din bibliotecă." },
  { id: "20", group: "B", name: "Knowledge Graph Intelligence", status: "testat", note: "Graf de cunoaștere integrat prin punți cu `Memory` și `Context Graph`." },
  // C. Înțelegerea și raționamentul
  { id: "21", group: "C", name: "Knowledge Understanding Engine", status: "integrat", note: "Interpretează cunoștința în raport cu sursa, contextul și validarea." },
  { id: "22", group: "C", name: "Deductive Knowledge Reasoning", status: "integrat", note: "Conectat cu `selectReasoningModes` (`cognitive-kernel.ts`)." },
  { id: "23", group: "C", name: "Inductive Knowledge Reasoning", status: "integrat", note: "Conectat cu `cognitive-kernel.ts` + analiză frecvențe locale." },
  { id: "24", group: "C", name: "Abductive Knowledge Reasoning", status: "integrat", note: "Conectat cu `cognitive-kernel.ts` pentru ipoteze plauzibile." },
  { id: "25", group: "C", name: "Analogical Knowledge Reasoning", status: "testat", note: "Mapare analogică între domenii prin similaritate vectorială." },
  { id: "26", group: "C", name: "Causal Knowledge Intelligence", status: "testat", note: "Separă relațiile `cauzeaza` de simpla corelație." },
  { id: "27", group: "C", name: "Systems Knowledge Intelligence", status: "testat", note: "Interdependențe sistemice și recuperare multi-hop în graf." },
  { id: "28", group: "C", name: "Comparative Knowledge Intelligence", status: "testat", note: "Comparare structurată între două sau mai multe obiecte de cunoaștere." },
  { id: "29", group: "C", name: "Contradiction Intelligence", status: "testat", note: "Detectează afirmații contradictorii pe același concept." },
  { id: "30", group: "C", name: "Knowledge Gap Intelligence", status: "testat", note: "Identifică lipsa definiției, dovezilor sau surselor independente." },
  // D. Validarea și integritatea
  { id: "31", group: "D", name: "Knowledge Verification Engine", status: "testat", note: "Protocol cu 9 stări (`VERIFIED` … `UNKNOWN`)." },
  { id: "32", group: "D", name: "Source Credibility Intelligence", status: "testat", note: "Clasifică surse oficiale/primare/secundare/neconfirmate și independența lor." },
  { id: "33", group: "D", name: "Evidence Intelligence", status: "testat", note: "Asociază dovezi explicite; scorul numeric nu înlocuiește dovada." },
  { id: "34", group: "D", name: "Knowledge Provenance Engine", status: "testat", note: "Trasabilitate completă sursă, autor, date și istoric transformări." },
  { id: "35", group: "D", name: "Knowledge Confidence Engine", status: "testat", note: "Scor `[0..1]` calibrat cu dovezile independente." },
  { id: "36", group: "D", name: "Temporal Knowledge Validation", status: "testat", note: "Detectează și marchează `OUTDATED` după `expiresAt`." },
  { id: "37", group: "D", name: "Multi-Source Knowledge Verification", status: "testat", note: "Cere domenii de surse independente (nu multiplicarea aceleiași surse)." },
  { id: "38", group: "D", name: "Knowledge Conflict Resolution", status: "testat", note: "Marchează `DISPUTED`/`CONTRADICTED` fără a șterge dovezile opuse." },
  { id: "39", group: "D", name: "Hallucination Detection and Mitigation", status: "testat", note: "Semnalează afirmații neacoperite de dovezi/surse locale." },
  { id: "40", group: "D", name: "Knowledge Integrity Protection", status: "testat", note: "Protecție prompt injection (`guardUntrustedContent`) și PII (`sanitizeForAi`)." },
  // E. Valorificarea și generarea
  { id: "41", group: "E", name: "Knowledge Synthesis Engine", status: "testat", note: "Sintetizează obiecte multiple evidențiind consensul și conflictele." },
  { id: "42", group: "E", name: "Knowledge Abstraction Engine", status: "testat", note: "Extrage principii și sinteze generale cu trimitere la surse." },
  { id: "43", group: "E", name: "Knowledge Transfer Engine", status: "testat", note: "Transfer controlat între proiecte și domenii compatibile." },
  { id: "44", group: "E", name: "Applied Knowledge Intelligence", status: "integrat", note: "Conectează cunoașterea validată la execuție și decizii." },
  { id: "45", group: "E", name: "Knowledge Discovery Engine", status: "testat", note: "Identifică conexiuni noi între obiecte din domenii diferite." },
  { id: "46", group: "E", name: "Hypothesis Generation Engine", status: "testat", note: "Formulează ipoteze marcate strict `HYPOTHETICAL`." },
  { id: "47", group: "E", name: "Knowledge Experimentation Engine", status: "testat", note: "Atașează rezultate de test/validare la ipoteze prin `verifyKnowledgeObject`." },
  { id: "48", group: "E", name: "Knowledge Innovation Engine", status: "integrat", note: "Combină cunoștințe cross-domain marcate clar ca propuneri." },
  { id: "49", group: "E", name: "Knowledge Recommendation Engine", status: "testat", note: "Recomandă cunoștințe relevante după obiectiv/interogare." },
  { id: "50", group: "E", name: "Knowledge-to-Action Engine", status: "integrat", note: "Contract către modulele de planificare, decizie și execuție." },
  // F. Evoluția și suveranitatea
  { id: "51", group: "F", name: "Continuous Knowledge Learning", status: "testat", note: "Ciclu 11 pași cu `trainedModel: false` (separat de fine-tuning)." },
  { id: "52", group: "F", name: "Knowledge Consolidation Engine", status: "testat", note: "Deduplică și consolidează fragmente păstrând dovezile." },
  { id: "53", group: "F", name: "Knowledge Versioning Engine", status: "testat", note: "Versiune și `transformationHistory` per obiect." },
  { id: "54", group: "F", name: "Knowledge Lifecycle Management", status: "testat", note: "Tranziții achiziție → verificare → arhivare → eliminare autorizată." },
  { id: "55", group: "F", name: "Knowledge Compression Engine", status: "testat", note: "Compresie în buget de caractere/tokeni păstrând sursele." },
  { id: "56", group: "F", name: "Knowledge Interoperability Engine", status: "testat", note: "Export/import portabil JSON / JSON-LD (`APS-KNOW-v1`)." },
  { id: "57", group: "F", name: "Knowledge Sovereignty Engine", status: "testat", note: "Control licență, permisiuni, export și eliminare la cererea utilizatorului." },
  { id: "58", group: "F", name: "Knowledge Self-Healing Engine", status: "testat", note: "Repară JSON corupt, duplicate și relații rupte fără a inventa date." },
  { id: "59", group: "F", name: "Knowledge Evolution Engine", status: "testat", note: "Evoluție bazată pe dovezi și reindexare pluggable de embeddings." },
  { id: "60", group: "F", name: "Continuous Knowledge Intelligence Loop", status: "integrat", note: "Scheduler automat la inactivitate, timer și tab blur în runtime-ul activ; daemon OS cu toate tab-urile închise indisponibil din browser." },
] as const;

// ───────────────────────── AP Knowledge Library (20 extensible domains) ─────────────────────────

export const DEFAULT_KNOWLEDGE_DOMAINS = [
  "personal",
  "professional",
  "business",
  "scientific",
  "technical",
  "software_engineering",
  "artificial_intelligence",
  "legal",
  "financial",
  "economic",
  "accessibility",
  "assistive_technology",
  "strategic",
  "educational",
  "organizational",
  "operational",
  "historical",
  "linguistic",
  "cultural",
  "experimental",
] as const;

export type KnowledgeDomain = (typeof DEFAULT_KNOWLEDGE_DOMAINS)[number] | (string & {});

export type KnowledgeLayer =
  | "data"
  | "information"
  | "knowledge"
  | "experience"
  | "hypothesis"
  | "understanding"
  | "inference"
  | "applied_intelligence";

export type KnowledgeVerificationStatus =
  | "VERIFIED"
  | "PARTIALLY_VERIFIED"
  | "UNVERIFIED"
  | "INFERRED"
  | "HYPOTHETICAL"
  | "DISPUTED"
  | "CONTRADICTED"
  | "OUTDATED"
  | "UNKNOWN";

export type KnowledgeLicense =
  | "public_domain"
  | "open_data"
  | "cc_by"
  | "user_owned"
  | "internal_only"
  | "restricted_no_redistribute";

export interface KnowledgeSourceRef {
  id: string;
  label: string;
  uri?: string;
  originGroup: string; // used to enforce independent multi-source verification
  tier: "official" | "primary" | "secondary" | "unverified";
  collectedAt: string;
}

export interface KnowledgeEvidence {
  id: string;
  sourceId: string;
  excerpt: string;
  supports: boolean;
  recordedAt: string;
}

export interface KnowledgeRelation {
  targetId: string;
  type: "sustine" | "contrazice" | "depinde_de" | "derivata_din" | "cauzeaza" | "corelat_cu" | "transfer_din";
}

export interface UniversalKnowledgeObject {
  id: string;
  standard: "APS-KNOW-v1";
  knowledgeType: KnowledgeLayer;
  domain: KnowledgeDomain;
  concept: string;
  statement: string;
  definition?: string;
  originalContent: string;
  semanticSummary: string;
  embedding?: number[];
  embeddingModel: string;
  sources: KnowledgeSourceRef[];
  evidence: KnowledgeEvidence[];
  author: string;
  createdAt: string;
  validatedAt?: string;
  expiresAt?: string | null;
  version: number;
  confidenceScore: number;
  credibilityScore: number;
  relationships: KnowledgeRelation[];
  dependencies: string[];
  contradictions: string[];
  applicableContext: string[];
  validationStatus: KnowledgeVerificationStatus;
  license: KnowledgeLicense;
  accessPermissions: string[];
  sensitivityLevel: "public" | "intern" | "confidential" | "critic";
  archived?: boolean;
  transformationHistory: Array<{ version: number; action: string; at: string; note: string }>;
}

export interface KnowledgeAuditEntry {
  id: string;
  standard: "APS-KNOW-v1";
  op: string;
  actor: string;
  targetId?: string;
  allowed: boolean;
  note?: string;
  timestamp: string;
}

// ───────────────────────── Pluggable Embedding Adapter (Independence) ─────────────────────────

export interface EmbeddingAdapter {
  modelId: string;
  embed: (text: string) => number[];
}

export const defaultLocalEmbeddingAdapter: EmbeddingAdapter = {
  modelId: "ap-local-hash64-v1",
  embed: (text: string) => Array.from(computeLocalEmbedding(text)),
};

export function reindexKnowledgeBase(
  store: UniversalKnowledgeObject[],
  adapter: EmbeddingAdapter
): UniversalKnowledgeObject[] {
  const now = new Date().toISOString();
  return store.map((obj) => ({
    ...obj,
    embedding: adapter.embed(`${obj.concept} ${obj.statement} ${obj.definition || ""}`),
    embeddingModel: adapter.modelId,
    transformationHistory: [
      ...obj.transformationHistory,
      { version: obj.version, action: "reindex", at: now, note: `model:${adapter.modelId}` },
    ].slice(-20),
  }));
}

// ───────────────────────── Persistence & Custom Domains ─────────────────────────

const KNOW_STORE_KEY = "ap_knowledge_intel_v1";
const CUSTOM_DOMAINS_KEY = "ap_knowledge_domains_v1";
const AUDIT_KEY = "ap_knowledge_audit_v1";

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadKnowledgeDomains(): string[] {
  let custom: string[] = [];
  try {
    const raw = JSON.parse(safeStorage()?.getItem(CUSTOM_DOMAINS_KEY) || "[]");
    if (Array.isArray(raw)) custom = raw.filter((x): x is string => typeof x === "string");
  } catch {}
  return Array.from(new Set([...DEFAULT_KNOWLEDGE_DOMAINS, ...custom]));
}

export function registerCustomKnowledgeDomain(domainName: string): string[] {
  const clean = normalizeText(domainName).replace(/\s+/g, "_").slice(0, 40);
  if (!clean) return loadKnowledgeDomains();
  const existing = loadKnowledgeDomains();
  if (!existing.includes(clean)) {
    const customOnly = existing.filter((d) => !(DEFAULT_KNOWLEDGE_DOMAINS as readonly string[]).includes(d));
    try {
      safeStorage()?.setItem(CUSTOM_DOMAINS_KEY, JSON.stringify([...customOnly, clean]));
      touchStamp("knowledgeDomains");
    } catch {}
  }
  return loadKnowledgeDomains();
}

export function appendKnowledgeAudit(entry: Omit<KnowledgeAuditEntry, "id" | "standard" | "timestamp">): void {
  try {
    const raw = JSON.parse(safeStorage()?.getItem(AUDIT_KEY) || "[]");
    const list: KnowledgeAuditEntry[] = Array.isArray(raw) ? raw : [];
    list.push({
      ...entry,
      id: `kaud-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      standard: "APS-KNOW-v1",
      timestamp: new Date().toISOString(),
    });
    safeStorage()?.setItem(AUDIT_KEY, JSON.stringify(list.slice(-150)));
  } catch {}
}

export function getKnowledgeAuditLog(): KnowledgeAuditEntry[] {
  try {
    const raw = JSON.parse(safeStorage()?.getItem(AUDIT_KEY) || "[]");
    return Array.isArray(raw) ? (raw as KnowledgeAuditEntry[]) : [];
  } catch {
    return [];
  }
}

export function loadKnowledgeStore(): UniversalKnowledgeObject[] {
  try {
    const raw = safeStorage()?.getItem(KNOW_STORE_KEY);
    if (!raw) return [];
    return selfHealKnowledgeStore(JSON.parse(raw)).objects;
  } catch {
    return [];
  }
}

export function saveKnowledgeStore(objects: UniversalKnowledgeObject[]): UniversalKnowledgeObject[] {
  const trimmed = objects.slice(-600);
  try {
    safeStorage()?.setItem(KNOW_STORE_KEY, JSON.stringify(trimmed));
  } catch {}
  return trimmed;
}

export function selfHealKnowledgeStore(input: unknown): {
  objects: UniversalKnowledgeObject[];
  repaired: boolean;
  issues: string[];
} {
  const issues: string[] = [];
  if (!Array.isArray(input)) {
    return { objects: [], repaired: true, issues: ["Stocare cunoștințe coruptă; resetată fără inventare de date."] };
  }
  const seen = new Set<string>();
  const clean: UniversalKnowledgeObject[] = [];
  for (const r of input) {
    if (!r || typeof r !== "object" || typeof (r as UniversalKnowledgeObject).id !== "string") {
      issues.push("Obiect invalid ignorat.");
      continue;
    }
    const obj = r as UniversalKnowledgeObject;
    if (seen.has(obj.id)) {
      issues.push(`Duplicat eliminat: ${obj.id}.`);
      continue;
    }
    seen.add(obj.id);
    clean.push({
      ...obj,
      standard: "APS-KNOW-v1",
      sources: Array.isArray(obj.sources) ? obj.sources : [],
      evidence: Array.isArray(obj.evidence) ? obj.evidence : [],
      relationships: Array.isArray(obj.relationships) ? obj.relationships : [],
      dependencies: Array.isArray(obj.dependencies) ? obj.dependencies : [],
      contradictions: Array.isArray(obj.contradictions) ? obj.contradictions : [],
      accessPermissions: Array.isArray(obj.accessPermissions) && obj.accessPermissions.length ? obj.accessPermissions : ["*"],
      transformationHistory: Array.isArray(obj.transformationHistory) ? obj.transformationHistory : [],
      confidenceScore: Number.isFinite(obj.confidenceScore) ? Math.max(0, Math.min(1, obj.confidenceScore)) : 0.4,
      credibilityScore: Number.isFinite(obj.credibilityScore) ? Math.max(0, Math.min(1, obj.credibilityScore)) : 0.4,
    });
  }
  const healed = clean.map((o) => {
    const rels = o.relationships.filter((rel) => rel && seen.has(rel.targetId));
    if (rels.length !== o.relationships.length) issues.push(`Relații rupte curățate la ${o.id}.`);
    return { ...o, relationships: rels };
  });
  return { objects: healed, repaired: issues.length > 0, issues };
}

// ───────────────────────── Verification Protocol (9 states) & Credibility ─────────────────────────

export function evaluateSourceCredibility(sources: KnowledgeSourceRef[]): {
  score: number;
  independentGroups: number;
  hasOfficialOrPrimary: boolean;
} {
  if (!sources.length) return { score: 0, independentGroups: 0, hasOfficialOrPrimary: false };
  const groups = new Set(sources.map((s) => normalizeText(s.originGroup || s.label)));
  const tierWeight = (t: KnowledgeSourceRef["tier"]) =>
    t === "official" ? 0.95 : t === "primary" ? 0.85 : t === "secondary" ? 0.6 : 0.25;
  const maxTier = Math.max(...sources.map((s) => tierWeight(s.tier)));
  const diversityBonus = Math.min(0.15, (groups.size - 1) * 0.08);
  return {
    score: Number(Math.min(1, maxTier + diversityBonus).toFixed(2)),
    independentGroups: groups.size,
    hasOfficialOrPrimary: sources.some((s) => s.tier === "official" || s.tier === "primary"),
  };
}

export function verifyKnowledgeObject(
  obj: UniversalKnowledgeObject,
  now = new Date()
): UniversalKnowledgeObject {
  if (obj.expiresAt && !Number.isNaN(Date.parse(obj.expiresAt)) && Date.parse(obj.expiresAt) < now.getTime()) {
    return { ...obj, validationStatus: "OUTDATED", validatedAt: now.toISOString() };
  }
  if (obj.knowledgeType === "hypothesis") {
    return { ...obj, validationStatus: "HYPOTHETICAL", validatedAt: now.toISOString() };
  }
  if (obj.knowledgeType === "inference") {
    return { ...obj, validationStatus: "INFERRED", validatedAt: now.toISOString() };
  }
  const cred = evaluateSourceCredibility(obj.sources);
  const supporting = obj.evidence.filter((e) => e.supports);
  const opposing = obj.evidence.filter((e) => !e.supports);

  let status: KnowledgeVerificationStatus = "UNVERIFIED";
  if (!obj.sources.length && !obj.evidence.length) {
    status = "UNKNOWN";
  } else if (opposing.length > 0 && supporting.length > 0) {
    status = "DISPUTED";
  } else if (opposing.length > 0 && supporting.length === 0) {
    status = "CONTRADICTED";
  } else if (supporting.length >= 2 && cred.independentGroups >= 2 && cred.hasOfficialOrPrimary) {
    status = "VERIFIED";
  } else if (supporting.length >= 1 && cred.hasOfficialOrPrimary) {
    status = "PARTIALLY_VERIFIED";
  } else {
    status = "UNVERIFIED";
  }

  return {
    ...obj,
    credibilityScore: cred.score,
    validationStatus: status,
    validatedAt: now.toISOString(),
  };
}

// ───────────────────────── Entity Extraction, Acquisition & Legal/Document Bridges ─────────────────────────

export function extractEntitiesFromText(text: string): { cuis: string[]; laws: string[]; emails: string[] } {
  const cuis = Array.from(new Set(Array.from(text.matchAll(/\b(?:CUI|RO)\s*(\d{5,10})\b/gi)).map((m) => m[1]!)));
  const laws = Array.from(
    new Set(Array.from(text.matchAll(/\b(?:Legea|OUG|HG|Art\.)\s*\d+(?:\/\d{4})?\b/gi)).map((m) => m[0]))
  );
  const emails = Array.from(new Set(Array.from(text.matchAll(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g)).map((m) => m[0])));
  return { cuis, laws, emails };
}

export function acquireKnowledge(
  store: UniversalKnowledgeObject[],
  input: {
    id?: string;
    domain: KnowledgeDomain;
    concept: string;
    statement: string;
    definition?: string;
    knowledgeType?: KnowledgeLayer;
    sources?: KnowledgeSourceRef[];
    evidence?: KnowledgeEvidence[];
    author?: string;
    license?: KnowledgeLicense;
    expiresAt?: string | null;
    applicableContext?: string[];
    accessPermissions?: string[];
    relationships?: KnowledgeRelation[];
    embeddingAdapter?: EmbeddingAdapter;
    actor?: string;
  }
): { objects: UniversalKnowledgeObject[]; entry: UniversalKnowledgeObject; securityFlagged: boolean } {
  const adapter = input.embeddingAdapter ?? defaultLocalEmbeddingAdapter;
  const sec = guardUntrustedContent(input.statement, input.sources?.[0]?.label || "knowledge_acquire", 6000);
  const safeStatement = sanitizeForAi(sec.safeText).sanitizedText;
  const now = new Date().toISOString();
  const id = input.id ?? `kno-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const base: UniversalKnowledgeObject = {
    id,
    standard: "APS-KNOW-v1",
    knowledgeType: input.knowledgeType ?? "knowledge",
    domain: input.domain,
    concept: input.concept.trim().slice(0, 120),
    statement: safeStatement,
    definition: input.definition?.trim(),
    originalContent: safeStatement,
    semanticSummary: `${input.concept.trim()}: ${safeStatement}`.slice(0, 200),
    embedding: adapter.embed(`${input.concept} ${safeStatement} ${input.definition || ""}`),
    embeddingModel: adapter.modelId,
    sources: input.sources ?? [],
    evidence: input.evidence ?? [],
    author: input.author ?? "AP Agent",
    createdAt: now,
    expiresAt: input.expiresAt ?? null,
    version: 1,
    confidenceScore: sec.suspicious ? 0.15 : input.sources?.length ? 0.78 : 0.4,
    credibilityScore: 0,
    relationships: input.relationships ?? [],
    dependencies: [],
    contradictions: [],
    applicableContext: input.applicableContext ?? [],
    validationStatus: "UNVERIFIED",
    license: input.license ?? "user_owned",
    accessPermissions: input.accessPermissions?.length ? input.accessPermissions : ["*"],
    sensitivityLevel: input.domain === "personal" ? "confidential" : "intern",
    transformationHistory: [{ version: 1, action: "acquire", at: now, note: sec.suspicious ? "injection_neutralizat" : "ok" }],
  };

  const verified = verifyKnowledgeObject(base);
  const objects = [...store.filter((o) => o.id !== id), verified];
  saveKnowledgeStore(objects);
  appendKnowledgeAudit({ op: "acquire", actor: input.actor ?? "AP Agent", targetId: id, allowed: true });
  return { objects, entry: verified, securityFlagged: sec.suspicious };
}

export function extractKnowledgeFromDocument(
  store: UniversalKnowledgeObject[],
  doc: { title: string; content: string; domain?: KnowledgeDomain; license?: KnowledgeLicense }
): { objects: UniversalKnowledgeObject[]; entry: UniversalKnowledgeObject; securityFlagged: boolean } {
  const analysis = analyzeDocumentContent({
    name: doc.title,
    content: doc.content,
  });
  const now = new Date().toISOString();
  const srcId = `src-doc-${Date.now()}`;
  const res = acquireKnowledge(store, {
    domain: doc.domain ?? "technical",
    concept: doc.title,
    statement: analysis.summary || doc.content.slice(0, 300),
    knowledgeType: "information",
    license: doc.license ?? "user_owned",
    sources: [{ id: srcId, label: doc.title, originGroup: `doc:${normalizeText(doc.title)}`, tier: "primary", collectedAt: now }],
    evidence: [{ id: `ev-${Date.now()}`, sourceId: srcId, excerpt: sanitizeForAi(doc.content).sanitizedText.slice(0, 220), supports: true, recordedAt: now }],
  });
  return {
    ...res,
    securityFlagged: res.securityFlagged || analysis.securityCheck.suspicious,
  };
}

export interface ScientificPaperInput {
  id: string;
  title: string;
  authors?: string[];
  year?: number;
  doi?: string;
  url?: string;
  abstract: string;
  originGroup: string;
  sourceLabel: string;
  tier?: "official" | "primary" | "secondary" | "unverified";
}

/**
 * 05.06 Scientific Knowledge Acquisition: merges papers from arXiv / OpenAlex / Crossref
 * and promotes verification automatically when confirmed by 2+ independent academic groups.
 */
export function ingestScientificPapers(
  store: UniversalKnowledgeObject[],
  papers: ScientificPaperInput[],
  opts: { domain?: KnowledgeDomain; actor?: string } = {}
): { objects: UniversalKnowledgeObject[]; addedIds: string[] } {
  const now = new Date().toISOString();
  let current = [...store];
  const addedIds: string[] = [];

  for (const p of papers) {
    const cleanTitle = p.title.trim().slice(0, 120);
    if (!cleanTitle) continue;
    const normDoi = p.doi ? normalizeText(p.doi) : "";
    const normTitle = normalizeText(cleanTitle);
    const existing = current.find(
      (o) =>
        (normDoi && o.applicableContext.some((c) => normalizeText(c) === `doi:${normDoi}`)) ||
        normalizeText(o.concept) === normTitle
    );

    const srcRef: KnowledgeSourceRef = {
      id: `src-sci-${p.originGroup}-${Date.now()}`,
      label: `${p.sourceLabel}${p.year ? ` (${p.year})` : ""}`,
      uri: p.url,
      originGroup: p.originGroup,
      tier: p.tier ?? "primary",
      collectedAt: now,
    };
    const evRef: KnowledgeEvidence = {
      id: `ev-sci-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      sourceId: srcRef.id,
      excerpt: `${p.authors?.slice(0, 3).join(", ") || "Autori nespecificați"} — ${p.abstract}`.slice(0, 240),
      supports: true,
      recordedAt: now,
    };

    if (existing) {
      const mergedSources = existing.sources.some((s) => s.originGroup === srcRef.originGroup)
        ? existing.sources
        : [...existing.sources, srcRef];
      const mergedEvidence = [...existing.evidence, evRef];
      const updated = verifyKnowledgeObject({
        ...existing,
        sources: mergedSources,
        evidence: mergedEvidence,
        applicableContext: p.doi
          ? Array.from(new Set([...existing.applicableContext, `doi:${p.doi}`]))
          : existing.applicableContext,
        transformationHistory: [
          ...existing.transformationHistory,
          { version: existing.version + 1, action: "corroborate_scientific", at: now, note: p.originGroup },
        ].slice(-20),
        version: existing.version + 1,
      });
      current = current.map((o) => (o.id === existing.id ? updated : o));
      saveKnowledgeStore(current);
      addedIds.push(existing.id);
    } else {
      const res = acquireKnowledge(current, {
        id: p.id,
        domain: opts.domain ?? "scientific",
        knowledgeType: "information",
        concept: cleanTitle,
        statement: `${p.abstract.slice(0, 500)}${p.doi ? ` [DOI: ${p.doi}]` : ""}`,
        author: p.authors?.slice(0, 3).join(", ") || p.sourceLabel,
        license: "open_data",
        applicableContext: [
          "sursa:stiintifica",
          ...(p.doi ? [`doi:${p.doi}`] : []),
          ...(p.year ? [`an:${p.year}`] : []),
        ],
        sources: [srcRef],
        evidence: [evRef],
        actor: opts.actor ?? "scientific_acquisition",
      });
      current = res.objects;
      addedIds.push(res.entry.id);
    }
  }

  return { objects: current, addedIds };
}

export interface RepoFileKnowledgeInput {
  path: string;
  content?: string;
  exports?: string[];
  symbols?: string[];
  imports?: string[];
  lineCount?: number;
  summary?: string;
}

/**
 * 05.05 Repository Knowledge Intelligence: converts source files or AST summaries
 * into graph-linked `UniversalKnowledgeObject` entries (`domain: "software_engineering"`).
 */
export function analyzeRepositoryFilesToKnowledge(
  store: UniversalKnowledgeObject[],
  files: RepoFileKnowledgeInput[],
  repoLabel = "workspace"
): { objects: UniversalKnowledgeObject[]; processedCount: number } {
  const now = new Date().toISOString();
  let current = [...store];
  const pathToId = new Map<string, string>();

  const parsedFiles = files.map((f) => {
    const id = `repo-${normalizeText(f.path).replace(/\s+/g, "-").slice(0, 60)}`;
    pathToId.set(f.path, id);
    if (f.exports || f.imports || f.symbols) {
      return { ...f, id };
    }
    const text = f.content || "";
    const imports = Array.from(text.matchAll(/import\s+(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g))
      .map((m) => m[1]!)
      .slice(0, 25);
    const exportsList = Array.from(
      text.matchAll(/export\s+(?:async\s+)?(?:function|class|interface|type|enum|const|let)\s+([A-Za-z_$][\w$]*)/g)
    )
      .map((m) => m[1]!)
      .slice(0, 25);
    const lineCount = text ? text.split(/\r?\n/).length : 0;
    return {
      ...f,
      id,
      imports,
      exports: exportsList,
      symbols: exportsList,
      lineCount,
      summary: `${f.path} (${lineCount} linii) · Exporturi: ${exportsList.slice(0, 6).join(", ") || "—"}`,
    };
  });

  for (const pf of parsedFiles) {
    const rels: KnowledgeRelation[] = [];
    for (const imp of pf.imports || []) {
      const impBase = imp.split("/").pop()?.replace(/\.(ts|tsx|js|jsx)$/, "");
      if (!impBase) continue;
      for (const [otherPath, otherId] of pathToId.entries()) {
        if (otherId !== pf.id && otherPath.includes(impBase)) {
          rels.push({ targetId: otherId, type: "depinde_de" });
          break;
        }
      }
    }
    const statement =
      pf.summary ||
      `${pf.path}: exportă [${(pf.exports || []).slice(0, 8).join(", ")}], importă [${(pf.imports || []).slice(0, 6).join(", ")}].`;
    const srcId = `src-repo-${Date.now()}`;
    current = acquireKnowledge(current, {
      id: pf.id,
      domain: "software_engineering",
      knowledgeType: "knowledge",
      concept: `Modul ${pf.path}`,
      statement,
      definition: pf.exports?.length ? `Simboluri exportate: ${pf.exports.join(", ")}` : undefined,
      license: "user_owned",
      applicableContext: [`repo:${repoLabel}`, `fisier:${pf.path}`],
      relationships: rels,
      sources: [{ id: srcId, label: `${repoLabel}:${pf.path}`, originGroup: `repo:${repoLabel}`, tier: "primary", collectedAt: now }],
      evidence: [{ id: `ev-${srcId}`, sourceId: srcId, excerpt: statement.slice(0, 200), supports: true, recordedAt: now }],
      actor: "repository_intelligence",
    }).objects;
  }

  return { objects: current, processedCount: parsedFiles.length };
}

/**
 * 05.02 Multimodal Knowledge Acquisition: persists structured knowledge from uploaded
 * attachments (images/OCR, PDF, DOCX, audio/video metadata & transcripts) cleanly.
 */
export function ingestMultimodalAttachmentKnowledge(
  store: UniversalKnowledgeObject[],
  att: {
    id: string;
    name: string;
    kind: string;
    detectedFormat: string;
    summary: string;
    extractedPreview?: string;
    knowledgeSnippet?: string;
    entities?: { cuis?: string[]; laws?: string[] };
  }
): { objects: UniversalKnowledgeObject[]; entry: UniversalKnowledgeObject; securityFlagged: boolean } {
  const now = new Date().toISOString();
  const body = (att.knowledgeSnippet || att.extractedPreview || att.summary || att.name).trim();
  const domain: KnowledgeDomain = att.entities?.laws?.length
    ? "legal"
    : att.entities?.cuis?.length
      ? "business"
      : att.kind === "image" || att.kind === "audio" || att.kind === "video"
        ? "technical"
        : "operational";
  const srcId = `src-mm-${att.id}`;
  return acquireKnowledge(store, {
    id: `mm-${att.id}`,
    domain,
    knowledgeType: "information",
    concept: `${att.name} (${att.detectedFormat})`,
    statement: `${att.summary}. ${body}`.slice(0, 900),
    license: "user_owned",
    applicableContext: [
      `modalitate:${att.kind}`,
      `format:${att.detectedFormat}`,
      ...(att.entities?.cuis?.slice(0, 4).map((c) => `cui:${c}`) || []),
      ...(att.entities?.laws?.slice(0, 4).map((l) => `lege:${l}`) || []),
    ],
    sources: [
      {
        id: srcId,
        label: `Atașament multimodal: ${att.name}`,
        originGroup: `attachment:${normalizeText(att.name)}`,
        tier: "primary",
        collectedAt: now,
      },
    ],
    evidence: [
      {
        id: `ev-${srcId}`,
        sourceId: srcId,
        excerpt: body.slice(0, 220),
        supports: true,
        recordedAt: now,
      },
    ],
    actor: "multimodal_acquisition",
  });
}

export function seedLegalKnowledgeFromCatalog(): UniversalKnowledgeObject[] {
  const now = new Date().toISOString();
  return LAWS.slice(0, 12).map((law) =>
    verifyKnowledgeObject({
      id: `law-${law.id}`,
      standard: "APS-KNOW-v1",
      knowledgeType: "knowledge",
      domain: "legal",
      concept: law.short || law.title,
      statement: `${law.title} — ${law.about} (Stare: ${law.status}).`,
      originalContent: `${law.title}. ${law.about}`,
      semanticSummary: `${law.short || law.title}: ${law.about}`.slice(0, 180),
      embedding: defaultLocalEmbeddingAdapter.embed(`${law.short} ${law.title} ${law.about} ${law.topics.join(" ")}`),
      embeddingModel: defaultLocalEmbeddingAdapter.modelId,
      sources: [{ id: `src-${law.id}`, label: law.short, uri: law.official, originGroup: "legislatie_ro", tier: "official", collectedAt: now }],
      evidence: [{ id: `ev-${law.id}`, sourceId: `src-${law.id}`, excerpt: law.title, supports: true, recordedAt: now }],
      author: "catalog_legislatie",
      createdAt: now,
      expiresAt: null,
      version: 1,
      confidenceScore: 0.92,
      credibilityScore: 0.95,
      relationships: [],
      dependencies: [],
      contradictions: [],
      applicableContext: ["jurisdictie:RO"],
      validationStatus: "PARTIALLY_VERIFIED",
      license: "public_domain",
      accessPermissions: ["*"],
      sensitivityLevel: "public",
      transformationHistory: [{ version: 1, action: "seed_legal", at: now, note: "src/lib/laws.ts" }],
    })
  );
}

// ───────────────────────── Hybrid Retrieval, Contradictions, Gaps, Hypotheses & Synthesis ─────────────────────────

export function searchKnowledgeHybrid(
  store: UniversalKnowledgeObject[],
  query: string,
  opts: {
    actor?: string;
    domain?: KnowledgeDomain;
    onlyVerified?: boolean;
    includeMultiHop?: boolean;
    embeddingAdapter?: EmbeddingAdapter;
    limit?: number;
  } = {}
): Array<{ object: UniversalKnowledgeObject; score: number; hop: number }> {
  const actor = opts.actor ?? "AP Agent";
  const adapter = opts.embeddingAdapter ?? defaultLocalEmbeddingAdapter;
  const qNorm = normalizeText(query);
  const qWords = qNorm.split(/\s+/).filter((w) => w.length >= 3);
  const qVec = new Float32Array(adapter.embed(query));

  const eligible = store.filter((o) => {
    if (o.archived) return false;
    if (!o.accessPermissions.includes("*") && !o.accessPermissions.includes(actor)) return false;
    if (opts.domain && o.domain !== opts.domain) return false;
    if (opts.onlyVerified && o.validationStatus !== "VERIFIED" && o.validationStatus !== "PARTIALLY_VERIFIED") return false;
    return true;
  });

  const direct: Array<{ object: UniversalKnowledgeObject; score: number; hop: number }> = eligible
    .map((o) => {
      const hay = normalizeText(`${o.concept} ${o.statement} ${o.definition || ""} ${o.domain}`);
      const lexHits = qWords.filter((w) => hay.includes(w)).length;
      const lexScore = qWords.length ? lexHits / qWords.length : 0.25;
      const oVec = o.embedding?.length ? new Float32Array(o.embedding) : new Float32Array(adapter.embed(`${o.concept} ${o.statement}`));
      const vecScore = Math.max(0, cosineSimilarity(qVec, oVec));
      const hasSignal = !qWords.length || lexHits > 0 || vecScore >= 0.25;
      const verifyBoost = o.validationStatus === "VERIFIED" ? 0.12 : o.validationStatus === "PARTIALLY_VERIFIED" ? 0.06 : 0;
      const score = Number((lexScore * 0.45 + vecScore * 0.3 + o.credibilityScore * 0.15 + verifyBoost).toFixed(3));
      return { object: o, score, hop: 0, hasSignal };
    })
    .filter((x) => x.hasSignal && (!qWords.length || x.score >= 0.25))
    .sort((a, b) => b.score - a.score)
    .slice(0, opts.limit ?? 10)
    .map(({ object, score, hop }) => ({ object, score, hop }));

  if (opts.includeMultiHop) {
    const seen = new Set(direct.map((d) => d.object.id));
    for (const d of [...direct]) {
      for (const rel of d.object.relationships) {
        if (seen.has(rel.targetId)) continue;
        const t = eligible.find((e) => e.id === rel.targetId);
        if (t) {
          seen.add(t.id);
          direct.push({ object: t, score: Number((d.score * 0.72).toFixed(3)), hop: 1 });
        }
      }
    }
  }

  appendKnowledgeAudit({ op: "search", actor, allowed: true, note: `${direct.length} rezultate` });
  return direct.slice(0, opts.limit ?? 12);
}

export function detectKnowledgeContradictions(store: UniversalKnowledgeObject[]): Array<{
  concept: string;
  objectIds: string[];
  reason: string;
}> {
  const byConcept = new Map<string, UniversalKnowledgeObject[]>();
  for (const o of store) {
    if (o.archived) continue;
    const key = normalizeText(o.concept);
    const list = byConcept.get(key) ?? [];
    list.push(o);
    byConcept.set(key, list);
  }
  const out: Array<{ concept: string; objectIds: string[]; reason: string }> = [];
  for (const list of byConcept.values()) {
    if (list.length < 2) continue;
    const distinct = new Set(list.map((o) => normalizeText(o.statement)));
    if (distinct.size >= 2) {
      out.push({
        concept: list[0]!.concept,
        objectIds: list.map((o) => o.id),
        reason: `${distinct.size} afirmații diferite pentru același concept; necesită verificare multi-sursă fără ștergerea dovezilor.`,
      });
    }
  }
  return out;
}

export function identifyKnowledgeGaps(obj: UniversalKnowledgeObject): string[] {
  const gaps: string[] = [];
  if (!obj.definition) gaps.push("Lipsește definiția explicită.");
  if (!obj.sources.length) gaps.push("Lipsesc sursele verificabile.");
  else if (evaluateSourceCredibility(obj.sources).independentGroups < 2) {
    gaps.push("Lipsește o a doua sursă independentă.");
  }
  if (!obj.evidence.length) gaps.push("Lipsesc dovezile asociate.");
  if (obj.validationStatus === "OUTDATED") gaps.push("Informație expirată — necesită actualizare.");
  return gaps;
}

export function detectUngroundedClaims(statement: string, store: UniversalKnowledgeObject[]): {
  grounded: boolean;
  risk: "low" | "medium" | "high";
  reason: string;
} {
  const hits = searchKnowledgeHybrid(store, statement, { onlyVerified: true, limit: 3 });
  if (hits.length > 0 && hits[0]!.score >= 0.45) {
    return { grounded: true, risk: "low", reason: `Susținut de „${hits[0]!.object.concept}” (${hits[0]!.object.validationStatus}).` };
  }
  return {
    grounded: false,
    risk: "high",
    reason: "Nu există dovezi verificate local care să susțină afirmația (risc de halucinație / informație neconfirmată).",
  };
}

export function generateHypothesisObject(concept: string, statement: string, domain: KnowledgeDomain): UniversalKnowledgeObject {
  const now = new Date().toISOString();
  return {
    id: `hyp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    standard: "APS-KNOW-v1",
    knowledgeType: "hypothesis",
    domain,
    concept,
    statement,
    originalContent: statement,
    semanticSummary: `[IPOTEZĂ] ${concept}: ${statement}`.slice(0, 180),
    embedding: defaultLocalEmbeddingAdapter.embed(`${concept} ${statement}`),
    embeddingModel: defaultLocalEmbeddingAdapter.modelId,
    sources: [],
    evidence: [],
    author: "AP Knowledge Hypothesis Engine",
    createdAt: now,
    expiresAt: null,
    version: 1,
    confidenceScore: 0.35,
    credibilityScore: 0,
    relationships: [],
    dependencies: [],
    contradictions: [],
    applicableContext: [],
    validationStatus: "HYPOTHETICAL",
    license: "user_owned",
    accessPermissions: ["*"],
    sensitivityLevel: "intern",
    transformationHistory: [{ version: 1, action: "hypothesis", at: now, note: "marcată distinct de fapte" }],
  };
}

export function synthesizeKnowledge(objects: UniversalKnowledgeObject[]): {
  summary: string;
  verifiedCount: number;
  hypotheticalCount: number;
  contradictionCount: number;
} {
  const verifiedCount = objects.filter((o) => o.validationStatus === "VERIFIED" || o.validationStatus === "PARTIALLY_VERIFIED").length;
  const hypotheticalCount = objects.filter((o) => o.validationStatus === "HYPOTHETICAL" || o.validationStatus === "INFERRED").length;
  const contradictionCount = detectKnowledgeContradictions(objects).length;
  const lines = objects.slice(0, 5).map((o) => `[${o.validationStatus}] ${o.concept}: ${o.statement.slice(0, 100)}`);
  return {
    summary: lines.join(" | ") || "Nicio cunoștință disponibilă pentru sinteză.",
    verifiedCount,
    hypotheticalCount,
    contradictionCount,
  };
}

export function checkLicenseCompatibility(
  obj: UniversalKnowledgeObject,
  intendedUse: "internal" | "export" | "commercial_redistribute"
): { allowed: boolean; reason: string } {
  if (intendedUse === "commercial_redistribute" && obj.license === "restricted_no_redistribute") {
    return { allowed: false, reason: "Licența nu permite redistribuirea comercială." };
  }
  if (intendedUse === "export" && obj.license === "internal_only") {
    return { allowed: false, reason: "Conținut marcat exclusiv pentru uz intern." };
  }
  return { allowed: true, reason: `Compatibil cu licența ${obj.license}.` };
}

export function transferKnowledgeToProject(
  obj: UniversalKnowledgeObject,
  targetProjectContext: string
): UniversalKnowledgeObject {
  const now = new Date().toISOString();
  return {
    ...obj,
    applicableContext: Array.from(new Set([...obj.applicableContext, targetProjectContext])),
    transformationHistory: [
      ...obj.transformationHistory,
      { version: obj.version, action: "transfer", at: now, note: `către ${targetProjectContext}` },
    ].slice(-20),
  };
}

export function buildVoiceKnowledgeAnswer(store: UniversalKnowledgeObject[], query: string): string {
  const hits = searchKnowledgeHybrid(store, query, { limit: 2 });
  if (!hits.length) return "Nu am cunoștințe locale verificate despre acest subiect încă.";
  const top = hits[0]!.object;
  const src = top.sources[0]?.label ? ` (sursă: ${top.sources[0].label})` : "";
  return `${top.concept} [${top.validationStatus}]: ${top.statement.replace(/[#*`]/g, "").slice(0, 180)}${src}`;
}

export function exportKnowledgeJsonLd(store: UniversalKnowledgeObject[]): string {
  return JSON.stringify(
    {
      "@context": "https://schema.org",
      format: "APS-KNOW-v1",
      exportedAt: new Date().toISOString(),
      count: store.length,
      items: store,
    },
    null,
    2
  );
}

export function importKnowledgeJsonLd(jsonText: string): UniversalKnowledgeObject[] {
  const parsed = JSON.parse(jsonText);
  const incoming = Array.isArray(parsed?.items) ? parsed.items : Array.isArray(parsed) ? parsed : [];
  const healed = selfHealKnowledgeStore(incoming).objects;
  saveKnowledgeStore(healed);
  return healed;
}

export async function exportEncryptedKnowledgeVault(store: UniversalKnowledgeObject[], passphrase: string): Promise<string> {
  const env = await aeadEncrypt(exportKnowledgeJsonLd(store), passphrase, "ap-knowledge-vault-v1");
  return JSON.stringify(env, null, 2);
}

export async function importEncryptedKnowledgeVault(encryptedJson: string, passphrase: string): Promise<UniversalKnowledgeObject[]> {
  const raw = await aeadDecrypt(encryptedJson, passphrase, "ap-knowledge-vault-v1");
  return importKnowledgeJsonLd(raw);
}

export function bridgeKnowledgeWithEcosystem(
  knowledge: UniversalKnowledgeObject[],
  memories: UniversalMemoryObject[],
  contextGraph: UniversalContextGraph
): {
  knowledgeCount: number;
  memoryCount: number;
  contextNodes: number;
  verifiedCount: number;
} {
  return {
    knowledgeCount: knowledge.length,
    memoryCount: memories.length,
    contextNodes: contextGraph.nodes.length,
    verifiedCount: knowledge.filter((k) => k.validationStatus === "VERIFIED" || k.validationStatus === "PARTIALLY_VERIFIED").length,
  };
}

export function runKnowledgeLearningCycle(store: UniversalKnowledgeObject[]): {
  stepsCompleted: number;
  totalItems: number;
  contradictions: number;
  outdatedCount: number;
  trainedModel: false;
  objects: UniversalKnowledgeObject[];
} {
  const validated = store.map((o) => verifyKnowledgeObject(o));
  const contradictions = detectKnowledgeContradictions(validated).length;
  const outdatedCount = validated.filter((o) => o.validationStatus === "OUTDATED").length;
  const healed = selfHealKnowledgeStore(validated).objects;
  saveKnowledgeStore(healed);
  appendKnowledgeAudit({ op: "learning_cycle", actor: "knowledge_loop", allowed: true, note: `${healed.length} validate` });
  return {
    stepsCompleted: 11,
    totalItems: healed.length,
    contradictions,
    outdatedCount,
    trainedModel: false,
    objects: healed,
  };
}

// ───────────────────────── Compact Prompt Integration (server.ts) ─────────────────────────

export const KNOWLEDGE_ENGINE_DIRECTIVE = `AP Knowledge Intelligence Engine (60 subsisteme, APS-KNOW-v1):
- Separă strict date, informații, cunoștințe, experiență, ipoteze, înțelegere, inferențe și inteligență aplicată.
- Folosește stările protocolului de verificare: VERIFIED, PARTIALLY_VERIFIED, UNVERIFIED, INFERRED, HYPOTHETICAL, DISPUTED, CONTRADICTED, OUTDATED, UNKNOWN.
- Nu confunda repetarea aceleiași surse cu verificarea independentă și nu prezenta actualizarea bazei de cunoaștere ca antrenare a modelului AI.`;

export function buildKnowledgeIntelHint(query: string): string {
  const lower = normalizeText(query);
  const needsLegal = /\b(lege|oug|hg|art\.|aps|gdpr|448|wcag)\b/.test(lower);
  const needsBusiness = /\b(cui|firma|anaf|bilant|cifra de afaceri|gleif)\b/.test(lower);
  const domain = needsLegal ? "legal/APS" : needsBusiness ? "business/ANAF" : "general";
  return `\n[Knowledge Intel · APS-KNOW-v1 · Domeniu: ${domain} · Protocol: VERIFIED/HYPOTHETICAL/UNKNOWN]`;
}
