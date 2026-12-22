/**
 * AP PERSONAL KNOWLEDGE WORKSPACE — Contracts & License Audit
 *
 * Modular, provider-independent, local-first knowledge workspace reusing
 * strictly MIT-licensed CRDT components from the AFFiNE / BlockSuite ecosystem
 * (`yjs` + `y-indexeddb` + dual Page/Edgeless block architecture), while
 * excluding proprietary/AGPL server packages (`packages/backend`, `packages/common/native`).
 */

export type KnowledgeSpace = "personal" | "profesional";

export type BlockType =
  | "heading"
  | "paragraph"
  | "todo"
  | "callout"
  | "quote"
  | "code"
  | "voice_capture";

export interface DocumentBlock {
  id: string;
  type: BlockType;
  text: string;
  checked?: boolean;
  createdAt: string;
  source?: "manual" | "voice_command" | "voice_conversation" | "aura_memory";
}

export interface WorkspaceDocument {
  id: string;
  title: string;
  space: KnowledgeSpace;
  projectId: string | null;
  tags: string[];
  blocks: DocumentBlock[];
  linkedDocIds: string[];
  auraMemoryId?: string | null;
  voiceCaptured?: boolean;
  pinned?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceProject {
  id: string;
  name: string;
  description: string;
  space: KnowledgeSpace;
  status: "activ" | "planificat" | "finalizat" | "arhivat";
  createdAt: string;
  updatedAt: string;
}

export type WorkspaceTaskPriority = "ridicată" | "medie" | "scăzută";
export type WorkspaceTaskStatus = "de_facut" | "in_lucru" | "finalizat";

export interface WorkspaceTask {
  id: string;
  title: string;
  projectId: string | null;
  documentId: string | null;
  space: KnowledgeSpace;
  priority: WorkspaceTaskPriority;
  status: WorkspaceTaskStatus;
  dueDate: string;
  source?: "manual" | "voice_command" | "voice_conversation";
  createdAt: string;
  updatedAt: string;
}

export interface ConceptMapNode {
  id: string;
  label: string;
  kind: "document" | "concept" | "project" | "memory";
  refId?: string | null;
  space: KnowledgeSpace;
  x: number;
  y: number;
  summary?: string;
}

export interface ConceptMapEdge {
  id: string;
  fromId: string;
  toId: string;
  relation: string;
  origin: "wikilink" | "manual" | "memory_graph" | "voice_command";
}

export interface DocumentBacklink {
  fromDocId: string;
  fromDocTitle: string;
  snippet: string;
  origin: "wikilink" | "explicit";
}

export interface WorkspaceSnapshot {
  schemaVersion: "APS-PKW-v1";
  exportedAt: string;
  documents: WorkspaceDocument[];
  projects: WorkspaceProject[];
  tasks: WorkspaceTask[];
  conceptNodes: ConceptMapNode[];
  conceptEdges: ConceptMapEdge[];
}

export interface WorkspaceSemanticMatch {
  id: string;
  kind: "document" | "task" | "memory";
  title: string;
  snippet: string;
  score: number;
  space: KnowledgeSpace | "memorie";
  engine: "local-vector" | "gemini-embedding-2" | "hybrid";
}

export type VoiceCommandIntent =
  | "create_document"
  | "append_document"
  | "read_document"
  | "create_task"
  | "complete_task"
  | "link_documents"
  | "semantic_search"
  | "capture_voice_conversation"
  | "unknown";

export interface ParsedVoiceCommand {
  rawText: string;
  sanitizedText: string;
  intent: VoiceCommandIntent;
  title?: string;
  secondaryTitle?: string;
  content?: string;
  projectName?: string;
  space?: KnowledgeSpace;
  query?: string;
  confidence: number;
}

export interface VoiceCommandExecutionResult {
  ok: boolean;
  intent: VoiceCommandIntent;
  spokenReply: string;
  affectedId?: string;
  affectedTitle?: string;
  searchQuery?: string;
  openDocumentId?: string;
}

export interface AffineComponentAuditEntry {
  component: string;
  packageName: string;
  version: string;
  license: string;
  decision: "inclus" | "exclus";
  rationale: string;
}

export const AP_AFFINE_COMPONENT_AUDIT: readonly AffineComponentAuditEntry[] = [
  {
    component: "Yjs CRDT Document & State Vector Engine",
    packageName: "yjs",
    version: "13.6.33",
    license: "MIT",
    decision: "inclus",
    rationale: "Nucleul real CRDT local-first folosit de AFFiNE/BlockSuite; licență permisivă MIT, zero dependențe grele.",
  },
  {
    component: "Yjs IndexedDB Local-First Persistence",
    packageName: "y-indexeddb",
    version: "9.0.12",
    license: "MIT",
    decision: "inclus",
    rationale: "Stocare local-first offline în browser și sincronizare CRDT fără server extern, licență MIT stabilă.",
  },
  {
    component: "Dual Page + Edgeless Block Schema",
    packageName: "ap-knowledge-workspace/crdt-workspace-store",
    version: "APS-PKW-v1",
    license: "MIT / Clean-Room AURA",
    decision: "inclus",
    rationale: "Modelul dual AFFiNE/BlockSuite (blocuri structurate + hartă conceptuală spațială) implementat nativ React 19 + WCAG AA.",
  },
  {
    component: "AFFiNE Server, OctoBase & Enterprise Backend",
    packageName: "toeverything/AFFiNE (packages/backend, packages/common/native)",
    version: "canary",
    license: "Restricted / Non-MIT Server License",
    decision: "exclus",
    rationale: "Exclus deliberat din motive juridice (licență restricționată server) și independență tehnologică.",
  },
  {
    component: "AFFiNE Monolith & Electron/Lit Shell",
    packageName: "@toeverything/infra / @blocksuite/presets",
    version: "0.10.0-canary / 0.19.5",
    license: "MIT / MPL-2.0 (cu dependențe Electron/Lit)",
    decision: "exclus",
    rationale: "Exclus pentru a evita dependențele Electron/WebComponents incompatibile cu bugetul ușor PWA/React 19 al AURA.",
  },
] as const;

export const WORKSPACE_EXPORT_FORMATS = [
  { id: "markdown", label: "Markdown (.md)", mime: "text/markdown;charset=utf-8", ext: "md" },
  { id: "jsonld", label: "JSON-LD APS-PKW-v1 (.json)", mime: "application/ld+json;charset=utf-8", ext: "json" },
  { id: "html", label: "HTML5 Accesibil (.html)", mime: "text/html;charset=utf-8", ext: "html" },
  { id: "mermaid", label: "Hartă Conceptuală Mermaid (.mmd)", mime: "text/plain;charset=utf-8", ext: "mmd" },
  { id: "csv", label: "Proiecte & Sarcini (.csv)", mime: "text/csv;charset=utf-8", ext: "csv" },
  { id: "yjs_snapshot", label: "Snapshot CRDT Yjs (.yjs.json)", mime: "application/json;charset=utf-8", ext: "yjs.json" },
] as const;

export type WorkspaceExportFormatId = (typeof WORKSPACE_EXPORT_FORMATS)[number]["id"];
