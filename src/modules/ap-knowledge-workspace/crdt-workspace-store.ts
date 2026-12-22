/**
 * AP PERSONAL KNOWLEDGE WORKSPACE — Local-First Yjs CRDT Store
 *
 * Built on MIT-licensed `yjs` + `y-indexeddb` (the exact CRDT foundation of AFFiNE/BlockSuite).
 * Features:
 * - Local-first browser IndexedDB persistence (works 100% offline; Node-safe for testing)
 * - Dual Page (structured blocks) + Edgeless (concept map nodes/edges) inside one Y.Doc
 * - Automatic [[Wikilink]] resolution & live Backlinks graph
 * - Bidirectional sync bridge with AURA's existing 23-type Persistent Memory
 * - Hybrid semantic search (LocalVectorIndex 0-cost + optional Gemini Embeddings via AURA)
 * - Open-format exports (Markdown, JSON-LD APS-PKW-v1, HTML5, Mermaid, CSV, Yjs Snapshot, AEAD)
 */

import * as Y from "yjs";
import { IndexeddbPersistence } from "y-indexeddb";
import { aeadDecrypt, aeadEncrypt, type AeadEncryptedEnvelope } from "../../lib/aead-crypto";
import { normalizeText, upsertMemory } from "../../lib/agent-memory";
import type { MemoryEdge, MemoryItem } from "../../lib/agent-types";
import { LocalVectorIndex } from "../../lib/vector-index";
import type {
  BlockType,
  ConceptMapEdge,
  ConceptMapNode,
  DocumentBacklink,
  DocumentBlock,
  KnowledgeSpace,
  VoiceCommandExecutionResult,
  WorkspaceDocument,
  WorkspaceProject,
  WorkspaceSemanticMatch,
  WorkspaceSnapshot,
  WorkspaceTask,
  WorkspaceTaskPriority,
  WorkspaceTaskStatus,
} from "./contracts";
import { parseWorkspaceVoiceCommand } from "./voice-command-engine";

const DEFAULT_DB_NAME = "ap-personal-knowledge-workspace-yjs-v1";

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]!);
  }
  return btoa(bin);
}

function base64ToUint8(b64: string): Uint8Array {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(b64, "base64"));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeCsvCell(val: string): string {
  const s = String(val ?? "");
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function extractWikilinkTitles(blocks: DocumentBlock[]): string[] {
  const found = new Set<string>();
  const regex = /\[\[([^[\]]+)\]\]/g;
  for (const b of blocks) {
    let m: RegExpExecArray | null;
    while ((m = regex.exec(b.text || "")) !== null) {
      const cleaned = m[1]?.trim();
      if (cleaned) found.add(cleaned);
    }
  }
  return Array.from(found);
}

export function documentPlainText(doc: WorkspaceDocument): string {
  return [
    doc.title,
    doc.tags.join(" "),
    ...doc.blocks.map((b) => b.text),
  ]
    .filter(Boolean)
    .join("\n");
}

export class APKnowledgeWorkspaceStore {
  public readonly ydoc: Y.Doc;
  private readonly docsMap: Y.Map<string>;
  private readonly projectsMap: Y.Map<string>;
  private readonly tasksMap: Y.Map<string>;
  private readonly nodesMap: Y.Map<string>;
  private readonly edgesMap: Y.Map<string>;
  private persistence: IndexeddbPersistence | null = null;
  private listeners = new Set<() => void>();
  public isIndexedDbReady = false;
  public readonly persistenceMode: "indexeddb" | "memory-only";

  constructor(options?: { dbName?: string; enableIndexedDb?: boolean; seedInitial?: boolean }) {
    this.ydoc = new Y.Doc();
    this.docsMap = this.ydoc.getMap<string>("pkw_documents");
    this.projectsMap = this.ydoc.getMap<string>("pkw_projects");
    this.tasksMap = this.ydoc.getMap<string>("pkw_tasks");
    this.nodesMap = this.ydoc.getMap<string>("pkw_concept_nodes");
    this.edgesMap = this.ydoc.getMap<string>("pkw_concept_edges");

    const canUseIndexedDb =
      (options?.enableIndexedDb ?? true) &&
      typeof window !== "undefined" &&
      typeof indexedDB !== "undefined";

    if (canUseIndexedDb) {
      this.persistenceMode = "indexeddb";
      this.persistence = new IndexeddbPersistence(options?.dbName || DEFAULT_DB_NAME, this.ydoc);
      this.persistence.whenSynced.then(() => {
        this.isIndexedDbReady = true;
        if ((options?.seedInitial ?? true) && this.docsMap.size === 0 && this.projectsMap.size === 0) {
          this.seedDefaultStarterWorkspace();
        }
        this.emitChange();
      });
    } else {
      this.persistenceMode = "memory-only";
      this.isIndexedDbReady = true;
      if (options?.seedInitial) {
        this.seedDefaultStarterWorkspace();
      }
    }

    this.ydoc.on("update", () => {
      this.emitChange();
    });
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitChange(): void {
    for (const fn of this.listeners) {
      fn();
    }
  }

  public destroy(): void {
    this.persistence?.destroy();
    this.ydoc.destroy();
    this.listeners.clear();
  }

  private seedDefaultStarterWorkspace(): void {
    const now = new Date().toISOString();
    const projProf: WorkspaceProject = {
      id: "proj-ap-standard",
      name: "Access Power Standard & Strategii",
      description: "Documentație operațională, decizii strategice și proiecte profesionale AURA.",
      space: "profesional",
      status: "activ",
      createdAt: now,
      updatedAt: now,
    };
    const projPersonal: WorkspaceProject = {
      id: "proj-personal-hub",
      name: "Obiective & Notițe Personale",
      description: "Jurnal de idei, planuri personale, lecturi și capturi rapide prin voce.",
      space: "personal",
      status: "activ",
      createdAt: now,
      updatedAt: now,
    };

    const doc1: WorkspaceDocument = {
      id: "doc-welcome-pkw",
      title: "Ghid AP Personal Knowledge Workspace",
      space: "profesional",
      projectId: projProf.id,
      tags: ["arhitectura", "local-first", "yjs"],
      linkedDocIds: ["doc-voice-workflow"],
      pinned: true,
      createdAt: now,
      updatedAt: now,
      blocks: [
        {
          id: createId("blk"),
          type: "heading",
          text: "Spațiu Local-First pe nucleul CRDT Yjs (MIT)",
          createdAt: now,
          source: "manual",
        },
        {
          id: createId("blk"),
          type: "paragraph",
          text: "Toate notițele, proiectele și hărțile conceptuale se salvează imediat în IndexedDB local, fără dependență de servere proprietare. Conectează documente scriind [[Flux Comenzi Vocale & Memorie AURA]].",
          createdAt: now,
          source: "manual",
        },
        {
          id: createId("blk"),
          type: "todo",
          text: "Testează comanda vocală: „actualizează documentul Ghid AP Personal Knowledge Workspace cu O nouă idee”",
          checked: false,
          createdAt: now,
          source: "manual",
        },
        {
          id: createId("blk"),
          type: "callout",
          text: "Datele tale rămân portabile: poți exporta oricând în Markdown (.md), JSON-LD, HTML5, Mermaid sau CSV.",
          createdAt: now,
          source: "manual",
        },
      ],
    };

    const doc2: WorkspaceDocument = {
      id: "doc-voice-workflow",
      title: "Flux Comenzi Vocale & Memorie AURA",
      space: "personal",
      projectId: projPersonal.id,
      tags: ["voce", "memorie", "aura"],
      linkedDocIds: ["doc-welcome-pkw"],
      createdAt: now,
      updatedAt: now,
      blocks: [
        {
          id: createId("blk"),
          type: "heading",
          text: "Captură vocală și integrare cu memoria persistentă",
          createdAt: now,
          source: "manual",
        },
        {
          id: createId("blk"),
          type: "paragraph",
          text: "Poți salva fragmente din conversațiile vocale AURA și poți dicta comenzi directe pentru a crea, consulta sau actualiza documente legate de [[Ghid AP Personal Knowledge Workspace]].",
          createdAt: now,
          source: "manual",
        },
        {
          id: createId("blk"),
          type: "quote",
          text: "Cunoașterea personală aparține utilizatorului: local-first, accesibilă și verificabilă.",
          createdAt: now,
          source: "manual",
        },
      ],
    };

    const task1: WorkspaceTask = {
      id: "task-export-open",
      title: "Verifică exportul deschis Markdown & JSON-LD al spațiului de lucru",
      projectId: projProf.id,
      documentId: doc1.id,
      space: "profesional",
      priority: "ridicată",
      status: "in_lucru",
      dueDate: now.slice(0, 10),
      source: "manual",
      createdAt: now,
      updatedAt: now,
    };

    this.ydoc.transact(() => {
      this.projectsMap.set(projProf.id, JSON.stringify(projProf));
      this.projectsMap.set(projPersonal.id, JSON.stringify(projPersonal));
      this.docsMap.set(doc1.id, JSON.stringify(doc1));
      this.docsMap.set(doc2.id, JSON.stringify(doc2));
      this.tasksMap.set(task1.id, JSON.stringify(task1));

      this.nodesMap.set(
        `node-${doc1.id}`,
        JSON.stringify({
          id: `node-${doc1.id}`,
          label: doc1.title,
          kind: "document",
          refId: doc1.id,
          space: doc1.space,
          x: 110,
          y: 120,
          summary: "Document central local-first pe CRDT Yjs.",
        } satisfies ConceptMapNode)
      );
      this.nodesMap.set(
        `node-${doc2.id}`,
        JSON.stringify({
          id: `node-${doc2.id}`,
          label: doc2.title,
          kind: "document",
          refId: doc2.id,
          space: doc2.space,
          x: 470,
          y: 230,
          summary: "Captură vocală și punte spre memoria AURA.",
        } satisfies ConceptMapNode)
      );
      this.nodesMap.set(
        "node-concept-sovereignty",
        JSON.stringify({
          id: "node-concept-sovereignty",
          label: "Suveranitate & Formate Deschise",
          kind: "concept",
          refId: null,
          space: "profesional",
          x: 470,
          y: 65,
          summary: "Markdown, JSON-LD, Mermaid, CSV și criptare AEAD.",
        } satisfies ConceptMapNode)
      );

      this.edgesMap.set(
        "edge-starter-1",
        JSON.stringify({
          id: "edge-starter-1",
          fromId: `node-${doc1.id}`,
          toId: `node-${doc2.id}`,
          relation: "integrează",
          origin: "wikilink",
        } satisfies ConceptMapEdge)
      );
      this.edgesMap.set(
        "edge-starter-2",
        JSON.stringify({
          id: "edge-starter-2",
          fromId: `node-${doc1.id}`,
          toId: "node-concept-sovereignty",
          relation: "garantează",
          origin: "manual",
        } satisfies ConceptMapEdge)
      );
    });
  }

  // ───────────────────────── Readers ─────────────────────────

  private readMap<T>(ymap: Y.Map<string>): T[] {
    const out: T[] = [];
    ymap.forEach((raw) => {
      try {
        out.push(JSON.parse(raw) as T);
      } catch {
        // Ignore malformed entry safely
      }
    });
    return out;
  }

  public getDocuments(): WorkspaceDocument[] {
    return this.readMap<WorkspaceDocument>(this.docsMap).sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
    });
  }

  public getDocumentById(id: string): WorkspaceDocument | null {
    const raw = this.docsMap.get(id);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as WorkspaceDocument;
    } catch {
      return null;
    }
  }

  public findDocumentByTitle(titleQuery: string): WorkspaceDocument | null {
    const target = normalizeText(titleQuery);
    if (!target) return null;
    const docs = this.getDocuments();
    const exact = docs.find((d) => normalizeText(d.title) === target);
    if (exact) return exact;
    const partial = docs.find(
      (d) => normalizeText(d.title).includes(target) || target.includes(normalizeText(d.title))
    );
    return partial || null;
  }

  public getProjects(): WorkspaceProject[] {
    return this.readMap<WorkspaceProject>(this.projectsMap).sort((a, b) =>
      String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))
    );
  }

  public getTasks(): WorkspaceTask[] {
    return this.readMap<WorkspaceTask>(this.tasksMap).sort((a, b) => {
      if (a.status === "finalizat" && b.status !== "finalizat") return 1;
      if (a.status !== "finalizat" && b.status === "finalizat") return -1;
      return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
    });
  }

  public getConceptNodes(): ConceptMapNode[] {
    return this.readMap<ConceptMapNode>(this.nodesMap);
  }

  public getConceptEdges(): ConceptMapEdge[] {
    return this.readMap<ConceptMapEdge>(this.edgesMap);
  }

  public getSnapshot(): WorkspaceSnapshot {
    return {
      schemaVersion: "APS-PKW-v1",
      exportedAt: new Date().toISOString(),
      documents: this.getDocuments(),
      projects: this.getProjects(),
      tasks: this.getTasks(),
      conceptNodes: this.getConceptNodes(),
      conceptEdges: this.getConceptEdges(),
    };
  }

  /**
   * Computes incoming Backlinks for a document from both [[Wikilinks]] and explicit links.
   */
  public getBacklinksForDocument(docId: string): DocumentBacklink[] {
    const target = this.getDocumentById(docId);
    if (!target) return [];
    const targetNorm = normalizeText(target.title);
    const backlinks: DocumentBacklink[] = [];

    for (const doc of this.getDocuments()) {
      if (doc.id === docId) continue;
      const wikiTitles = extractWikilinkTitles(doc.blocks);
      const matchedWiki = wikiTitles.some((t) => normalizeText(t) === targetNorm);
      const matchedExplicit = Array.isArray(doc.linkedDocIds) && doc.linkedDocIds.includes(docId);

      if (matchedWiki || matchedExplicit) {
        const blockHit =
          doc.blocks.find((b) => normalizeText(b.text).includes(targetNorm)) || doc.blocks[0];
        backlinks.push({
          fromDocId: doc.id,
          fromDocTitle: doc.title,
          snippet: (blockHit?.text || "").slice(0, 140),
          origin: matchedWiki ? "wikilink" : "explicit",
        });
      }
    }
    return backlinks;
  }

  // ───────────────────────── Document Mutations ─────────────────────────

  public createDocument(input: {
    title: string;
    space?: KnowledgeSpace;
    projectId?: string | null;
    tags?: string[];
    initialText?: string;
    blockType?: BlockType;
    source?: DocumentBlock["source"];
    voiceCaptured?: boolean;
    auraMemoryId?: string | null;
  }): WorkspaceDocument {
    const now = new Date().toISOString();
    const id = createId("doc");
    const doc: WorkspaceDocument = {
      id,
      title: input.title.trim() || "Document fără titlu",
      space: input.space || "profesional",
      projectId: input.projectId ?? null,
      tags: input.tags || [],
      linkedDocIds: [],
      auraMemoryId: input.auraMemoryId ?? null,
      voiceCaptured: Boolean(input.voiceCaptured),
      pinned: false,
      createdAt: now,
      updatedAt: now,
      blocks: [
        {
          id: createId("blk"),
          type: input.blockType || (input.voiceCaptured ? "voice_capture" : "paragraph"),
          text: input.initialText?.trim() || "",
          createdAt: now,
          source: input.source || "manual",
        },
      ],
    };

    this.ydoc.transact(() => {
      this.docsMap.set(doc.id, JSON.stringify(doc));
      const existingCount = this.nodesMap.size;
      const node: ConceptMapNode = {
        id: `node-${doc.id}`,
        label: doc.title,
        kind: "document",
        refId: doc.id,
        space: doc.space,
        x: 90 + (existingCount % 4) * 210,
        y: 80 + Math.floor(existingCount / 4) * 145,
        summary: (input.initialText || "").slice(0, 120),
      };
      this.nodesMap.set(node.id, JSON.stringify(node));
    });

    this.syncDocumentWikilinksToGraph(doc);
    return doc;
  }

  public updateDocument(docId: string, patch: Partial<WorkspaceDocument>): WorkspaceDocument | null {
    const current = this.getDocumentById(docId);
    if (!current) return null;
    const updated: WorkspaceDocument = {
      ...current,
      ...patch,
      id: current.id,
      updatedAt: new Date().toISOString(),
    };

    this.ydoc.transact(() => {
      this.docsMap.set(updated.id, JSON.stringify(updated));
      const nodeId = `node-${updated.id}`;
      const rawNode = this.nodesMap.get(nodeId);
      if (rawNode) {
        try {
          const parsed = JSON.parse(rawNode) as ConceptMapNode;
          this.nodesMap.set(
            nodeId,
            JSON.stringify({
              ...parsed,
              label: updated.title,
              space: updated.space,
              summary: updated.blocks[0]?.text?.slice(0, 120) || parsed.summary,
            } satisfies ConceptMapNode)
          );
        } catch {
          // ignore
        }
      }
    });

    this.syncDocumentWikilinksToGraph(updated);
    return updated;
  }

  public appendBlockToDocument(
    docId: string,
    text: string,
    type: BlockType = "paragraph",
    source: DocumentBlock["source"] = "manual"
  ): WorkspaceDocument | null {
    const current = this.getDocumentById(docId);
    if (!current) return null;
    const nextBlock: DocumentBlock = {
      id: createId("blk"),
      type,
      text: text.trim(),
      checked: type === "todo" ? false : undefined,
      createdAt: new Date().toISOString(),
      source,
    };
    return this.updateDocument(docId, {
      blocks: [...current.blocks, nextBlock],
    });
  }

  public deleteDocument(docId: string): void {
    const nodeId = `node-${docId}`;
    this.ydoc.transact(() => {
      this.docsMap.delete(docId);
      this.nodesMap.delete(nodeId);
      this.edgesMap.forEach((raw, key) => {
        try {
          const edge = JSON.parse(raw) as ConceptMapEdge;
          if (edge.fromId === nodeId || edge.toId === nodeId) {
            this.edgesMap.delete(key);
          }
        } catch {
          // ignore
        }
      });
    });
  }

  public linkDocuments(
    fromDocId: string,
    toDocId: string,
    relation = "conectat cu",
    origin: ConceptMapEdge["origin"] = "manual"
  ): boolean {
    if (fromDocId === toDocId) return false;
    const fromDoc = this.getDocumentById(fromDocId);
    const toDoc = this.getDocumentById(toDocId);
    if (!fromDoc || !toDoc) return false;

    const nextLinks = Array.from(new Set([...(fromDoc.linkedDocIds || []), toDocId]));
    this.updateDocument(fromDocId, { linkedDocIds: nextLinks });

    const edgeId = `edge-${fromDocId}-${toDocId}`;
    const edge: ConceptMapEdge = {
      id: edgeId,
      fromId: `node-${fromDocId}`,
      toId: `node-${toDocId}`,
      relation,
      origin,
    };
    this.edgesMap.set(edgeId, JSON.stringify(edge));
    return true;
  }

  private syncDocumentWikilinksToGraph(doc: WorkspaceDocument): void {
    const titles = extractWikilinkTitles(doc.blocks);
    if (titles.length === 0) return;

    const allDocs = this.getDocuments();
    const resolvedIds = new Set<string>(doc.linkedDocIds || []);

    this.ydoc.transact(() => {
      for (const title of titles) {
        const match = allDocs.find(
          (candidate) => candidate.id !== doc.id && normalizeText(candidate.title) === normalizeText(title)
        );
        if (match) {
          resolvedIds.add(match.id);
          const edgeId = `edge-wiki-${doc.id}-${match.id}`;
          if (!this.edgesMap.has(edgeId)) {
            this.edgesMap.set(
              edgeId,
              JSON.stringify({
                id: edgeId,
                fromId: `node-${doc.id}`,
                toId: `node-${match.id}`,
                relation: "referențiază",
                origin: "wikilink",
              } satisfies ConceptMapEdge)
            );
          }
        }
      }
      if (resolvedIds.size !== (doc.linkedDocIds || []).length) {
        this.docsMap.set(
          doc.id,
          JSON.stringify({
            ...doc,
            linkedDocIds: Array.from(resolvedIds),
          } satisfies WorkspaceDocument)
        );
      }
    });
  }

  // ───────────────────────── Projects & Tasks ─────────────────────────

  public createProject(input: {
    name: string;
    description?: string;
    space?: KnowledgeSpace;
  }): WorkspaceProject {
    const now = new Date().toISOString();
    const proj: WorkspaceProject = {
      id: createId("proj"),
      name: input.name.trim() || "Proiect nou",
      description: (input.description || "").trim(),
      space: input.space || "profesional",
      status: "activ",
      createdAt: now,
      updatedAt: now,
    };
    this.projectsMap.set(proj.id, JSON.stringify(proj));
    return proj;
  }

  public deleteProject(projectId: string): void {
    this.projectsMap.delete(projectId);
  }

  public createTask(input: {
    title: string;
    projectId?: string | null;
    documentId?: string | null;
    space?: KnowledgeSpace;
    priority?: WorkspaceTaskPriority;
    dueDate?: string;
    source?: WorkspaceTask["source"];
  }): WorkspaceTask {
    const now = new Date().toISOString();
    const task: WorkspaceTask = {
      id: createId("task"),
      title: input.title.trim() || "Sarcină nouă",
      projectId: input.projectId ?? null,
      documentId: input.documentId ?? null,
      space: input.space || "profesional",
      priority: input.priority || "medie",
      status: "de_facut",
      dueDate: input.dueDate || now.slice(0, 10),
      source: input.source || "manual",
      createdAt: now,
      updatedAt: now,
    };
    this.tasksMap.set(task.id, JSON.stringify(task));
    return task;
  }

  public updateTaskStatus(taskId: string, status: WorkspaceTaskStatus): WorkspaceTask | null {
    const raw = this.tasksMap.get(taskId);
    if (!raw) return null;
    try {
      const current = JSON.parse(raw) as WorkspaceTask;
      const updated: WorkspaceTask = {
        ...current,
        status,
        updatedAt: new Date().toISOString(),
      };
      this.tasksMap.set(taskId, JSON.stringify(updated));
      return updated;
    } catch {
      return null;
    }
  }

  public deleteTask(taskId: string): void {
    this.tasksMap.delete(taskId);
  }

  // ───────────────────────── Edgeless Concept Map ─────────────────────────

  public addConceptNode(input: {
    label: string;
    kind?: ConceptMapNode["kind"];
    space?: KnowledgeSpace;
    summary?: string;
    x?: number;
    y?: number;
    refId?: string | null;
  }): ConceptMapNode {
    const count = this.nodesMap.size;
    const node: ConceptMapNode = {
      id: createId("node"),
      label: input.label.trim() || "Concept",
      kind: input.kind || "concept",
      refId: input.refId ?? null,
      space: input.space || "profesional",
      x: input.x ?? 120 + (count % 4) * 200,
      y: input.y ?? 90 + Math.floor(count / 4) * 140,
      summary: (input.summary || "").trim(),
    };
    this.nodesMap.set(node.id, JSON.stringify(node));
    return node;
  }

  public moveConceptNode(nodeId: string, x: number, y: number): void {
    const raw = this.nodesMap.get(nodeId);
    if (!raw) return;
    try {
      const node = JSON.parse(raw) as ConceptMapNode;
      this.nodesMap.set(
        nodeId,
        JSON.stringify({
          ...node,
          x: Math.max(16, Math.round(x)),
          y: Math.max(16, Math.round(y)),
        } satisfies ConceptMapNode)
      );
    } catch {
      // ignore
    }
  }

  public addConceptEdge(fromId: string, toId: string, relation: string): ConceptMapEdge | null {
    if (!fromId || !toId || fromId === toId) return null;
    const edge: ConceptMapEdge = {
      id: createId("edge"),
      fromId,
      toId,
      relation: relation.trim() || "conectat cu",
      origin: "manual",
    };
    this.edgesMap.set(edge.id, JSON.stringify(edge));
    return edge;
  }

  public deleteConceptEdge(edgeId: string): void {
    this.edgesMap.delete(edgeId);
  }

  public deleteConceptNode(nodeId: string): void {
    this.ydoc.transact(() => {
      this.nodesMap.delete(nodeId);
      this.edgesMap.forEach((raw, key) => {
        try {
          const edge = JSON.parse(raw) as ConceptMapEdge;
          if (edge.fromId === nodeId || edge.toId === nodeId) {
            this.edgesMap.delete(key);
          }
        } catch {
          // ignore
        }
      });
    });
  }

  // ───────────────────────── AURA Memory Bidirectional Bridge ─────────────────────────

  public pushDocumentToAuraMemory(
    docId: string,
    currentItems: MemoryItem[],
    currentEdges: MemoryEdge[]
  ): { items: MemoryItem[]; edges: MemoryEdge[]; savedId: string } | null {
    const doc = this.getDocumentById(docId);
    if (!doc) return null;
    const summaryText = doc.blocks
      .map((b) => b.text)
      .filter(Boolean)
      .join(" | ")
      .slice(0, 1200);

    const outcome = upsertMemory(currentItems, currentEdges, {
      key: `Workspace: ${doc.title}`,
      value: summaryText || doc.title,
      memoryType: doc.space === "personal" ? "personala" : "documentara",
      source: "AP Personal Knowledge Workspace",
      priority: doc.pinned ? 1 : 2,
      sharedWith: ["AP Agent"],
    });

    this.updateDocument(doc.id, { auraMemoryId: outcome.savedItem.id });
    return {
      items: outcome.items,
      edges: outcome.edges,
      savedId: outcome.savedItem.id,
    };
  }

  public importAuraMemories(memoryItems: MemoryItem[], maxItems = 15): number {
    const existingDocs = this.getDocuments();
    const existingMemIds = new Set(existingDocs.map((d) => d.auraMemoryId).filter(Boolean));
    let imported = 0;

    for (const mem of memoryItems.filter((m) => !m.validTo).slice(0, maxItems)) {
      if (existingMemIds.has(mem.id)) continue;
      if (existingDocs.some((d) => normalizeText(d.title) === normalizeText(mem.key))) continue;

      const space: KnowledgeSpace =
        mem.memoryType === "personala" || mem.memoryType === "preferentiala"
          ? "personal"
          : "profesional";

      this.createDocument({
        title: mem.key.replace(/^Workspace:\s*/i, ""),
        space,
        tags: ["memorie-aura", mem.memoryType],
        initialText: mem.value,
        blockType: "paragraph",
        source: "aura_memory",
        auraMemoryId: mem.id,
      });
      existingMemIds.add(mem.id);
      imported++;
    }
    return imported;
  }

  // ───────────────────────── Hybrid Semantic Search ─────────────────────────

  public searchLocalSemantic(
    query: string,
    auraMemories: MemoryItem[] = [],
    topK = 10
  ): WorkspaceSemanticMatch[] {
    const q = query.trim();
    if (!q) return [];
    const index = new LocalVectorIndex<{
      kind: "document" | "task" | "memory";
      title: string;
      space: KnowledgeSpace | "memorie";
      snippet: string;
    }>(64);

    for (const doc of this.getDocuments()) {
      const text = documentPlainText(doc);
      index.add(doc.id, text, {
        kind: "document",
        title: doc.title,
        space: doc.space,
        snippet: (doc.blocks[0]?.text || doc.title).slice(0, 160),
      });
    }

    for (const task of this.getTasks()) {
      index.add(task.id, `${task.title} ${task.status} ${task.priority}`, {
        kind: "task",
        title: task.title,
        space: task.space,
        snippet: `Sarcină (${task.status}, prioritate ${task.priority}, termen ${task.dueDate})`,
      });
    }

    for (const mem of auraMemories.filter((m) => !m.validTo)) {
      index.add(`mem:${mem.id}`, `${mem.key} ${mem.value}`, {
        kind: "memory",
        title: mem.key,
        space: "memorie",
        snippet: mem.value.slice(0, 160),
      });
    }

    const qNorm = normalizeText(q);
    const { results } = index.search(q, topK, 0.08);
    const seen = new Set(results.map((r) => r.id));

    const matches: WorkspaceSemanticMatch[] = results.map((r) => ({
      id: r.id,
      kind: r.metadata.kind,
      title: r.metadata.title,
      snippet: r.metadata.snippet,
      score: r.score,
      space: r.metadata.space,
      engine: "local-vector",
    }));

    // Boost exact substring matches in titles if not already high enough
    for (const doc of this.getDocuments()) {
      if (!seen.has(doc.id) && normalizeText(documentPlainText(doc)).includes(qNorm)) {
        matches.push({
          id: doc.id,
          kind: "document",
          title: doc.title,
          snippet: (doc.blocks[0]?.text || doc.title).slice(0, 160),
          score: 0.72,
          space: doc.space,
          engine: "local-vector",
        });
      }
    }

    return matches.sort((a, b) => b.score - a.score).slice(0, topK);
  }

  // ───────────────────────── Voice Command Execution ─────────────────────────

  public executeVoiceCommand(
    spokenText: string,
    memoryBridge?: {
      items: MemoryItem[];
      edges: MemoryEdge[];
      onUpdateMemory: (items: MemoryItem[], edges: MemoryEdge[]) => void;
    }
  ): VoiceCommandExecutionResult {
    const parsed = parseWorkspaceVoiceCommand(spokenText);

    switch (parsed.intent) {
      case "capture_voice_conversation": {
        const doc = this.createDocument({
          title: parsed.title || `Captură vocală ${new Date().toLocaleDateString("ro-RO")}`,
          space: parsed.space || "personal",
          tags: ["captura-vocala", "conversatie"],
          initialText: parsed.content || parsed.sanitizedText,
          blockType: "voice_capture",
          source: "voice_conversation",
          voiceCaptured: true,
        });
        if (memoryBridge) {
          const synced = this.pushDocumentToAuraMemory(doc.id, memoryBridge.items, memoryBridge.edges);
          if (synced) memoryBridge.onUpdateMemory(synced.items, synced.edges);
        }
        return {
          ok: true,
          intent: parsed.intent,
          affectedId: doc.id,
          affectedTitle: doc.title,
          openDocumentId: doc.id,
          spokenReply: `Am salvat captura din conversația vocală în documentul „${doc.title}” și am actualizat memoria AURA.`,
        };
      }

      case "create_document": {
        const doc = this.createDocument({
          title: parsed.title || "Notiță vocală",
          space: parsed.space || "profesional",
          tags: ["voce"],
          initialText: parsed.content || "",
          blockType: "paragraph",
          source: "voice_command",
          voiceCaptured: true,
        });
        if (memoryBridge) {
          const synced = this.pushDocumentToAuraMemory(doc.id, memoryBridge.items, memoryBridge.edges);
          if (synced) memoryBridge.onUpdateMemory(synced.items, synced.edges);
        }
        return {
          ok: true,
          intent: parsed.intent,
          affectedId: doc.id,
          affectedTitle: doc.title,
          openDocumentId: doc.id,
          spokenReply: `Am creat documentul „${doc.title}” în spațiul ${doc.space}.`,
        };
      }

      case "append_document": {
        const target = parsed.title ? this.findDocumentByTitle(parsed.title) : null;
        if (!target) {
          const created = this.createDocument({
            title: parsed.title || "Notiță vocală",
            initialText: parsed.content || "",
            source: "voice_command",
            voiceCaptured: true,
          });
          return {
            ok: true,
            intent: "create_document",
            affectedId: created.id,
            affectedTitle: created.title,
            openDocumentId: created.id,
            spokenReply: `Documentul „${parsed.title}” nu exista încă, așa că l-am creat și am adăugat conținutul dictat.`,
          };
        }
        this.appendBlockToDocument(target.id, parsed.content || "", "paragraph", "voice_command");
        if (memoryBridge) {
          const synced = this.pushDocumentToAuraMemory(target.id, memoryBridge.items, memoryBridge.edges);
          if (synced) memoryBridge.onUpdateMemory(synced.items, synced.edges);
        }
        return {
          ok: true,
          intent: parsed.intent,
          affectedId: target.id,
          affectedTitle: target.title,
          openDocumentId: target.id,
          spokenReply: `Am actualizat documentul „${target.title}” cu noul text dictat.`,
        };
      }

      case "read_document": {
        const target = parsed.title ? this.findDocumentByTitle(parsed.title) : null;
        if (!target) {
          return {
            ok: false,
            intent: parsed.intent,
            spokenReply: `Nu am găsit niciun document cu titlul „${parsed.title || ""}”. Poți încerca o căutare semantică.`,
          };
        }
        const preview = target.blocks
          .map((b) => b.text)
          .filter(Boolean)
          .join(". ")
          .slice(0, 320);
        return {
          ok: true,
          intent: parsed.intent,
          affectedId: target.id,
          affectedTitle: target.title,
          openDocumentId: target.id,
          spokenReply: `Documentul „${target.title}” (${target.space}): ${preview || "Nu are încă blocuri de text."}`,
        };
      }

      case "create_task": {
        const projects = this.getProjects();
        const matchedProj = parsed.projectName
          ? projects.find((p) => normalizeText(p.name).includes(normalizeText(parsed.projectName!)))
          : null;
        const task = this.createTask({
          title: parsed.title || "Sarcină vocală",
          projectId: matchedProj?.id ?? null,
          space: matchedProj?.space ?? parsed.space ?? "profesional",
          priority: "medie",
          source: "voice_command",
        });
        return {
          ok: true,
          intent: parsed.intent,
          affectedId: task.id,
          affectedTitle: task.title,
          spokenReply: `Am adăugat sarcina „${task.title}”${matchedProj ? ` în proiectul „${matchedProj.name}”` : ""}.`,
        };
      }

      case "complete_task": {
        const targetTitle = normalizeText(parsed.title || "");
        const match = this.getTasks().find(
          (t) => t.status !== "finalizat" && normalizeText(t.title).includes(targetTitle)
        );
        if (!match) {
          return {
            ok: false,
            intent: parsed.intent,
            spokenReply: `Nu am găsit o sarcină activă care să conțină „${parsed.title || ""}”.`,
          };
        }
        this.updateTaskStatus(match.id, "finalizat");
        return {
          ok: true,
          intent: parsed.intent,
          affectedId: match.id,
          affectedTitle: match.title,
          spokenReply: `Sarcina „${match.title}” a fost marcată ca finalizată.`,
        };
      }

      case "link_documents": {
        const docA = parsed.title ? this.findDocumentByTitle(parsed.title) : null;
        const docB = parsed.secondaryTitle ? this.findDocumentByTitle(parsed.secondaryTitle) : null;
        if (!docA || !docB) {
          return {
            ok: false,
            intent: parsed.intent,
            spokenReply: `Nu am putut identifica ambele documente (${parsed.title || "?"} și ${parsed.secondaryTitle || "?"}).`,
          };
        }
        this.linkDocuments(docA.id, docB.id, "conectat vocal", "voice_command");
        this.appendBlockToDocument(docA.id, `Conexiune adăugată vocal: [[${docB.title}]]`, "callout", "voice_command");
        return {
          ok: true,
          intent: parsed.intent,
          affectedId: docA.id,
          affectedTitle: `${docA.title} ↔ ${docB.title}`,
          openDocumentId: docA.id,
          spokenReply: `Am conectat „${docA.title}” cu „${docB.title}” atât prin wikilink, cât și pe harta conceptuală.`,
        };
      }

      case "semantic_search": {
        const q = parsed.query || parsed.sanitizedText;
        const hits = this.searchLocalSemantic(q, memoryBridge?.items || [], 3);
        const summary =
          hits.length > 0
            ? `Am găsit ${hits.length} rezultate relevante: ${hits.map((h) => h.title).join(", ")}.`
            : `Nu am găsit rezultate locale pentru „${q}”.`;
        return {
          ok: true,
          intent: parsed.intent,
          searchQuery: q,
          openDocumentId: hits[0]?.kind === "document" ? hits[0].id : undefined,
          spokenReply: summary,
        };
      }

      default:
        return {
          ok: false,
          intent: "unknown",
          spokenReply:
            "Nu am recunoscut comanda. Exemple valide: „creează notiță Plan Q3 despre buget”, „actualizează documentul Ghid cu un nou punct”, „citește documentul Ghid”, „adaugă sarcină Revizie contract”, „conectează Doc A cu Doc B” sau „caută semantic accesibilitate”.",
        };
    }
  }

  // ───────────────────────── CRDT Binary Sync (Yjs State Update) ─────────────────────────

  public encodeCrdtStateBase64(): string {
    return uint8ToBase64(Y.encodeStateAsUpdate(this.ydoc));
  }

  public applyCrdtUpdateBase64(base64Update: string): void {
    const bytes = base64ToUint8(base64Update);
    if (bytes.byteLength > 0) {
      Y.applyUpdate(this.ydoc, bytes);
    }
  }

  public importSnapshotJson(rawJson: string): { docsImported: number; tasksImported: number } {
    const parsed = JSON.parse(rawJson) as Partial<WorkspaceSnapshot>;
    let docsImported = 0;
    let tasksImported = 0;

    this.ydoc.transact(() => {
      for (const proj of parsed.projects || []) {
        if (proj?.id && proj?.name) {
          this.projectsMap.set(proj.id, JSON.stringify(proj));
        }
      }
      for (const doc of parsed.documents || []) {
        if (doc?.id && doc?.title) {
          this.docsMap.set(doc.id, JSON.stringify(doc));
          docsImported++;
        }
      }
      for (const task of parsed.tasks || []) {
        if (task?.id && task?.title) {
          this.tasksMap.set(task.id, JSON.stringify(task));
          tasksImported++;
        }
      }
      for (const node of parsed.conceptNodes || []) {
        if (node?.id && node?.label) {
          this.nodesMap.set(node.id, JSON.stringify(node));
        }
      }
      for (const edge of parsed.conceptEdges || []) {
        if (edge?.id && edge?.fromId && edge?.toId) {
          this.edgesMap.set(edge.id, JSON.stringify(edge));
        }
      }
    });

    return { docsImported, tasksImported };
  }

  // ───────────────────────── Open-Format Exporters ─────────────────────────

  public exportMarkdown(): string {
    const docs = this.getDocuments();
    const tasks = this.getTasks();
    const lines: string[] = [
      "---",
      `generator: "AP Personal Knowledge Workspace (APS-PKW-v1)"`,
      `exported_at: "${new Date().toISOString()}"`,
      `documents_count: ${docs.length}`,
      `tasks_count: ${tasks.length}`,
      "---",
      "",
      "# AP Personal Knowledge Workspace",
      "",
    ];

    for (const doc of docs) {
      lines.push(`## ${doc.title}`);
      lines.push(`> Spațiu: ${doc.space} | Actualizat: ${doc.updatedAt} | Etichete: ${doc.tags.join(", ") || "niciuna"}`);
      lines.push("");
      for (const b of doc.blocks) {
        if (b.type === "heading") lines.push(`### ${b.text}`);
        else if (b.type === "todo") lines.push(`- [${b.checked ? "x" : " "}] ${b.text}`);
        else if (b.type === "quote") lines.push(`> ${b.text}`);
        else if (b.type === "callout") lines.push(`> **Notă:** ${b.text}`);
        else if (b.type === "code") lines.push("```\n" + b.text + "\n```");
        else if (b.type === "voice_capture") lines.push(`> *[Captură vocală]* ${b.text}`);
        else lines.push(b.text);
        lines.push("");
      }
    }

    if (tasks.length > 0) {
      lines.push("## Proiecte și Sarcini");
      lines.push("");
      for (const t of tasks) {
        lines.push(`- [${t.status === "finalizat" ? "x" : " "}] **${t.title}** (${t.space}, prioritate ${t.priority}, termen ${t.dueDate})`);
      }
      lines.push("");
    }

    return lines.join("\n");
  }

  public exportJsonLd(): string {
    const snap = this.getSnapshot();
    const jsonLd = {
      "@context": {
        "@vocab": "https://schema.org/",
        aps: "https://accesspower.standard/pkw/v1#",
      },
      "@type": "Dataset",
      name: "AP Personal Knowledge Workspace",
      ...snap,
    };
    return JSON.stringify(jsonLd, null, 2);
  }

  public exportMermaidConceptMap(): string {
    const nodes = this.getConceptNodes();
    const edges = this.getConceptEdges();
    const safeId = (id: string) => id.replace(/[^a-zA-Z0-9_]/g, "_");
    const safeLabel = (label: string) => label.replace(/"/g, "'");

    const lines = ["graph LR"];
    for (const n of nodes) {
      const sid = safeId(n.id);
      const lbl = safeLabel(n.label);
      if (n.kind === "concept") lines.push(`  ${sid}(("${lbl}"))`);
      else if (n.kind === "project") lines.push(`  ${sid}[["${lbl}"]]`);
      else lines.push(`  ${sid}["${lbl}"]`);
    }
    for (const e of edges) {
      lines.push(`  ${safeId(e.fromId)} -->|"${safeLabel(e.relation)}"| ${safeId(e.toId)}`);
    }
    return lines.join("\n") + "\n";
  }

  public exportTasksCsv(): string {
    const projById = new Map(this.getProjects().map((p) => [p.id, p.name]));
    const rows = [
      ["ID", "Titlu", "Spațiu", "Proiect", "Prioritate", "Status", "Termen", "Sursă"].join(","),
    ];
    for (const t of this.getTasks()) {
      rows.push(
        [
          t.id,
          t.title,
          t.space,
          t.projectId ? projById.get(t.projectId) || "" : "",
          t.priority,
          t.status,
          t.dueDate,
          t.source || "manual",
        ]
          .map(escapeCsvCell)
          .join(",")
      );
    }
    return rows.join("\n") + "\n";
  }

  public exportAccessibleHtml(): string {
    const docs = this.getDocuments();
    const tasks = this.getTasks();
    const docSections = docs
      .map(
        (d) => `
      <article style="margin-bottom:2rem;padding-bottom:1.5rem;border-bottom:1px solid #d4d4d8;">
        <h2>${escapeHtml(d.title)}</h2>
        <p style="color:#52525b;font-size:0.875rem;">Spațiu: ${escapeHtml(d.space)} · Actualizat: ${escapeHtml(d.updatedAt)}</p>
        ${d.blocks
          .map((b) => {
            if (b.type === "heading") return `<h3>${escapeHtml(b.text)}</h3>`;
            if (b.type === "todo") return `<p>[${b.checked ? "x" : " "}] ${escapeHtml(b.text)}</p>`;
            if (b.type === "quote") return `<blockquote style="padding-left:1rem;color:#3f3f46;">${escapeHtml(b.text)}</blockquote>`;
            if (b.type === "code") return `<pre style="background:#f4f4f5;padding:0.75rem;overflow:auto;"><code>${escapeHtml(b.text)}</code></pre>`;
            return `<p>${escapeHtml(b.text)}</p>`;
          })
          .join("\n")}
      </article>`
      )
      .join("\n");

    const taskItems = tasks
      .map(
        (t) =>
          `<li>[${t.status === "finalizat" ? "x" : " "}] <strong>${escapeHtml(t.title)}</strong> — ${escapeHtml(t.space)}, prioritate ${escapeHtml(t.priority)}, termen ${escapeHtml(t.dueDate)}</li>`
      )
      .join("\n");

    return `<!DOCTYPE html>
<html lang="ro">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>AP Personal Knowledge Workspace — Export Deschis</title>
</head>
<body style="font-family:system-ui,sans-serif;line-height:1.6;max-width:52rem;margin:2rem auto;padding:0 1rem;color:#18181b;">
  <main>
    <h1>AP Personal Knowledge Workspace</h1>
    <p>Exportat la ${escapeHtml(new Date().toISOString())} în format HTML5 accesibil.</p>
    ${docSections}
    <section>
      <h2>Proiecte și Sarcini</h2>
      <ul>${taskItems}</ul>
    </section>
  </main>
</body>
</html>`;
  }

  public async exportEncryptedBackup(passphrase: string): Promise<string> {
    if (!passphrase || passphrase.length < 4) {
      throw new Error("Parola de criptare trebuie să aibă cel puțin 4 caractere.");
    }
    const envelope = await aeadEncrypt(
      JSON.stringify(this.getSnapshot()),
      passphrase,
      "ap-pkw:encrypted-backup:v1"
    );
    return JSON.stringify(envelope, null, 2);
  }

  public async importEncryptedBackup(rawJson: string, passphrase: string): Promise<{ docsImported: number; tasksImported: number }> {
    const parsed = JSON.parse(rawJson) as AeadEncryptedEnvelope;
    const plaintext = await aeadDecrypt(parsed, passphrase, "ap-pkw:encrypted-backup:v1");
    return this.importSnapshotJson(plaintext);
  }
}

let sharedBrowserStore: APKnowledgeWorkspaceStore | null = null;

export function getSharedKnowledgeWorkspaceStore(): APKnowledgeWorkspaceStore {
  if (!sharedBrowserStore) {
    sharedBrowserStore = new APKnowledgeWorkspaceStore({
      dbName: DEFAULT_DB_NAME,
      enableIndexedDb: true,
      seedInitial: true,
    });
  }
  return sharedBrowserStore;
}
