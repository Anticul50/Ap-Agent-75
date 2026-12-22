import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckSquare,
  Cloud,
  Copy,
  Download,
  FileText,
  FolderKanban,
  Link2,
  Lock,
  Mic,
  MicOff,
  Network,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import type { MemoryEdge, MemoryItem } from "../../lib/agent-types";
import { migrateLegacyMemories } from "../../lib/agent-memory";
import { auth } from "../../lib/firebase-client";
import { syncMemoriesToCloud } from "../../lib/firebase-sync";
import {
  AP_AFFINE_COMPONENT_AUDIT,
  WORKSPACE_EXPORT_FORMATS,
  type BlockType,
  type ConceptMapEdge,
  type ConceptMapNode,
  type KnowledgeSpace,
  type VoiceCommandExecutionResult,
  type WorkspaceDocument,
  type WorkspaceExportFormatId,
  type WorkspaceProject,
  type WorkspaceSemanticMatch,
  type WorkspaceTask,
  type WorkspaceTaskPriority,
  type WorkspaceTaskStatus,
} from "./contracts";
import {
  documentPlainText,
  extractWikilinkTitles,
  getSharedKnowledgeWorkspaceStore,
} from "./crdt-workspace-store";

type WorkspaceTab = "documents" | "projects" | "concept_map" | "voice_search" | "sync_export";

interface APKnowledgeWorkspaceProps {
  memoryItems?: MemoryItem[];
  memoryEdges?: MemoryEdge[];
  onUpdateMemoryStore?: (nextItems: MemoryItem[], nextEdges: MemoryEdge[]) => void;
  onLogJournal?: (actionType: string, outcome: string) => void;
}

interface BackendStatus {
  optionalServerSync: {
    available: boolean;
    hasSnapshot: boolean;
    revision: number;
    updatedAt: string | null;
    sizeBytes: number;
  };
  semanticSearch: {
    localVectorReady: boolean;
    geminiEmbeddingsAvailable: boolean;
  };
  costGuard: {
    active: boolean;
    dailySpentEur: number;
    monthlySpentEur: number;
    remainingDailyEur: number;
    remainingMonthlyEur: number;
    canUsePaidAi: boolean;
  };
}

interface RecentVoiceExcerpt {
  id: string;
  role: string;
  text: string;
  timestamp: string;
}

const BLOCK_TYPE_LABELS: Record<BlockType, string> = {
  heading: "Titlu secțiune",
  paragraph: "Paragraf",
  todo: "Listă verificare",
  callout: "Notă evidențiată",
  quote: "Citat",
  code: "Bloc cod",
  voice_capture: "Captură vocală",
};

const TASK_STATUS_LABELS: Record<WorkspaceTaskStatus, string> = {
  de_facut: "De făcut",
  in_lucru: "În lucru",
  finalizat: "Finalizat",
};

function readFallbackMemories(): { items: MemoryItem[]; edges: MemoryEdge[] } {
  try {
    const rawItems = localStorage.getItem("ap_memory_v2") || localStorage.getItem("ap_memory");
    const rawEdges = localStorage.getItem("ap_memory_edges_v2");
    return {
      items: rawItems ? migrateLegacyMemories(JSON.parse(rawItems)) : [],
      edges: rawEdges ? (JSON.parse(rawEdges) as MemoryEdge[]) : [],
    };
  } catch {
    return { items: [], edges: [] };
  }
}

function readRecentAuraConversations(): RecentVoiceExcerpt[] {
  const keys = ["ap_messages", "ap_chat_history", "aura_messages", "ap_voice_history"];
  const results: RecentVoiceExcerpt[] = [];
  for (const key of keys) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) continue;
      for (const entry of parsed.slice(-12)) {
        const text = String(entry?.text || entry?.content || "").trim();
        if (text.length >= 12) {
          results.push({
            id: String(entry?.id || `${key}-${results.length}`),
            role: entry?.role === "user" ? "Utilizator" : "AURA",
            text,
            timestamp: String(entry?.timestamp || entry?.createdAt || ""),
          });
        }
      }
      if (results.length > 0) break;
    } catch {
      // ignore invalid storage
    }
  }
  return results.reverse().slice(0, 8);
}

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function speakRomanian(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.slice(0, 500));
    utter.lang = "ro-RO";
    utter.rate = 1.02;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech synthesis failures on restricted devices
  }
}

export function APKnowledgeWorkspace({
  memoryItems: propMemoryItems,
  memoryEdges: propMemoryEdges,
  onUpdateMemoryStore,
  onLogJournal,
}: APKnowledgeWorkspaceProps) {
  const store = useMemo(() => getSharedKnowledgeWorkspaceStore(), []);
  const [, setVersion] = useState(0);

  // Sync with live Yjs CRDT store
  useEffect(() => {
    const unsub = store.subscribe(() => setVersion((v) => v + 1));
    return unsub;
  }, [store]);

  const [fallbackMem, setFallbackMem] = useState(() => readFallbackMemories());
  const effectiveMemoryItems = propMemoryItems ?? fallbackMem.items;
  const effectiveMemoryEdges = propMemoryEdges ?? fallbackMem.edges;

  const commitMemoryUpdate = useCallback(
    (nextItems: MemoryItem[], nextEdges: MemoryEdge[]) => {
      if (onUpdateMemoryStore) {
        onUpdateMemoryStore(nextItems, nextEdges);
      } else {
        setFallbackMem({ items: nextItems, edges: nextEdges });
        try {
          localStorage.setItem("ap_memory_v2", JSON.stringify(nextItems));
          localStorage.setItem("ap_memory_edges_v2", JSON.stringify(nextEdges));
        } catch {
          // ignore storage quota errors
        }
      }
    },
    [onUpdateMemoryStore]
  );

  const documents = store.getDocuments();
  const projects = store.getProjects();
  const tasks = store.getTasks();
  const conceptNodes = store.getConceptNodes();
  const conceptEdges = store.getConceptEdges();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>("documents");
  const [spaceFilter, setSpaceFilter] = useState<"toate" | KnowledgeSpace>("toate");
  const [selectedDocId, setSelectedDocId] = useState<string>(() => documents[0]?.id || "");
  const [statusNotice, setStatusNotice] = useState("");
  const [statusError, setStatusError] = useState("");
  const [backendStatus, setBackendStatus] = useState<BackendStatus | null>(null);

  // Keep selectedDocId valid as documents load from IndexedDB
  useEffect(() => {
    if (!selectedDocId && documents.length > 0) {
      setSelectedDocId(documents[0]!.id);
    } else if (selectedDocId && !documents.some((d) => d.id === selectedDocId)) {
      setSelectedDocId(documents[0]?.id || "");
    }
  }, [documents, selectedDocId]);

  const fetchBackendStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/integrations/knowledge-workspace/status");
      if (res.ok) {
        const data = (await res.json()) as BackendStatus;
        setBackendStatus(data);
      }
    } catch {
      // Local-first mode works seamlessly even if server is offline
    }
  }, []);

  useEffect(() => {
    fetchBackendStatus();
  }, [fetchBackendStatus]);

  const announce = (msg: string, isError = false) => {
    if (isError) {
      setStatusError(msg);
      setStatusNotice("");
    } else {
      setStatusNotice(msg);
      setStatusError("");
    }
  };

  const filteredDocs = useMemo(
    () =>
      spaceFilter === "toate"
        ? documents
        : documents.filter((d) => d.space === spaceFilter),
    [documents, spaceFilter]
  );

  const activeDoc: WorkspaceDocument | null = useMemo(
    () => documents.find((d) => d.id === selectedDocId) || filteredDocs[0] || null,
    [documents, filteredDocs, selectedDocId]
  );

  const activeBacklinks = useMemo(
    () => (activeDoc ? store.getBacklinksForDocument(activeDoc.id) : []),
    [activeDoc, store, documents]
  );

  // ───────── Document Editor Local Inputs ─────────
  const [newDocTitle, setNewDocTitle] = useState("");
  const [newBlockType, setNewBlockType] = useState<BlockType>("paragraph");
  const [newBlockText, setNewBlockText] = useState("");
  const [tagDraft, setTagDraft] = useState("");
  const [linkTargetDocId, setLinkTargetDocId] = useState("");

  const handleCreateDocument = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newDocTitle.trim() || `Notiță ${new Date().toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" })}`;
    const created = store.createDocument({
      title,
      space: spaceFilter === "personal" ? "personal" : "profesional",
      initialText: "",
    });
    setSelectedDocId(created.id);
    setNewDocTitle("");
    announce(`Documentul „${created.title}” a fost creat local în Yjs CRDT.`);
    onLogJournal?.("pkw_doc_created", created.title);
  };

  const handleAddBlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDoc || !newBlockText.trim()) return;
    store.appendBlockToDocument(activeDoc.id, newBlockText.trim(), newBlockType, "manual");
    setNewBlockText("");
    announce(`Bloc nou (${BLOCK_TYPE_LABELS[newBlockType]}) salvat local.`);
  };

  const handleUpdateBlockText = (blockId: string, nextText: string) => {
    if (!activeDoc) return;
    store.updateDocument(activeDoc.id, {
      blocks: activeDoc.blocks.map((b) => (b.id === blockId ? { ...b, text: nextText } : b)),
    });
  };

  const handleToggleBlockTodo = (blockId: string) => {
    if (!activeDoc) return;
    store.updateDocument(activeDoc.id, {
      blocks: activeDoc.blocks.map((b) =>
        b.id === blockId ? { ...b, checked: !b.checked } : b
      ),
    });
  };

  const handleDeleteBlock = (blockId: string) => {
    if (!activeDoc) return;
    store.updateDocument(activeDoc.id, {
      blocks: activeDoc.blocks.filter((b) => b.id !== blockId),
    });
  };

  const handleAddTag = () => {
    if (!activeDoc || !tagDraft.trim()) return;
    const clean = tagDraft.trim().toLowerCase().replace(/\s+/g, "-");
    if (!activeDoc.tags.includes(clean)) {
      store.updateDocument(activeDoc.id, { tags: [...activeDoc.tags, clean] });
    }
    setTagDraft("");
  };

  const handleLinkToDocument = () => {
    if (!activeDoc || !linkTargetDocId || linkTargetDocId === activeDoc.id) return;
    const target = store.getDocumentById(linkTargetDocId);
    if (!target) return;
    store.linkDocuments(activeDoc.id, target.id, "referențiază", "manual");
    store.appendBlockToDocument(activeDoc.id, `Legătură document: [[${target.title}]]`, "paragraph", "manual");
    setLinkTargetDocId("");
    announce(`Conexiune bidirecțională creată între „${activeDoc.title}” și „${target.title}”.`);
  };

  const handlePushDocToMemory = () => {
    if (!activeDoc) return;
    const res = store.pushDocumentToAuraMemory(
      activeDoc.id,
      effectiveMemoryItems,
      effectiveMemoryEdges
    );
    if (res) {
      commitMemoryUpdate(res.items, res.edges);
      announce(`Documentul „${activeDoc.title}” a fost sincronizat în Memoria Persistentă AURA.`);
      onLogJournal?.("pkw_memory_push", activeDoc.title);
    }
  };

  const handleImportFromMemory = () => {
    const count = store.importAuraMemories(effectiveMemoryItems, 20);
    if (count > 0) {
      announce(`Au fost importate ${count} cunoștințe noi din Memoria AURA în spațiul de lucru.`);
      onLogJournal?.("pkw_memory_import", `${count} elemente`);
    } else {
      announce("Toate amintirile active din AURA sunt deja sincronizate în workspace.");
    }
  };

  // ───────── Projects & Tasks State ─────────
  const [newProjName, setNewProjName] = useState("");
  const [newProjDesc, setNewProjDesc] = useState("");
  const [newProjSpace, setNewProjSpace] = useState<KnowledgeSpace>("profesional");
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskProjId, setNewTaskProjId] = useState("");
  const [newTaskPriority, setNewTaskPriority] = useState<WorkspaceTaskPriority>("medie");
  const [newTaskDue, setNewTaskDue] = useState(() => new Date().toISOString().slice(0, 10));

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName.trim()) return;
    const proj = store.createProject({
      name: newProjName.trim(),
      description: newProjDesc.trim(),
      space: newProjSpace,
    });
    setNewProjName("");
    setNewProjDesc("");
    announce(`Proiectul „${proj.name}” a fost creat.`);
  };

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    const proj = projects.find((p) => p.id === newTaskProjId);
    const task = store.createTask({
      title: newTaskTitle.trim(),
      projectId: proj?.id ?? null,
      documentId: activeDoc?.id ?? null,
      space: proj?.space ?? (spaceFilter === "personal" ? "personal" : "profesional"),
      priority: newTaskPriority,
      dueDate: newTaskDue,
    });
    setNewTaskTitle("");
    announce(`Sarcina „${task.title}” a fost adăugată.`);
  };

  const cycleTaskStatus = (task: WorkspaceTask) => {
    const order: WorkspaceTaskStatus[] = ["de_facut", "in_lucru", "finalizat"];
    const next = order[(order.indexOf(task.status) + 1) % order.length]!;
    store.updateTaskStatus(task.id, next);
  };

  // ───────── Edgeless Concept Map State ─────────
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [draggingNode, setDraggingNode] = useState<{ id: string; offsetX: number; offsetY: number } | null>(null);
  const [newConceptLabel, setNewConceptLabel] = useState("");
  const [newConceptSummary, setNewConceptSummary] = useState("");
  const [edgeFromId, setEdgeFromId] = useState("");
  const [edgeToId, setEdgeToId] = useState("");
  const [edgeRelation, setEdgeRelation] = useState("susține");

  const handleNodePointerDown = (e: React.PointerEvent, node: ConceptMapNode) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const pointerX = e.clientX - rect.left;
    const pointerY = e.clientY - rect.top;
    setDraggingNode({
      id: node.id,
      offsetX: pointerX - node.x,
      offsetY: pointerY - node.y,
    });
  };

  const handleCanvasPointerMove = (e: React.PointerEvent) => {
    if (!draggingNode || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = Math.min(Math.max(16, e.clientX - rect.left - draggingNode.offsetX), Math.max(480, rect.width - 190));
    const y = Math.min(Math.max(16, e.clientY - rect.top - draggingNode.offsetY), Math.max(340, rect.height - 84));
    store.moveConceptNode(draggingNode.id, x, y);
  };

  const handleCanvasPointerUp = () => {
    setDraggingNode(null);
  };

  const handleAddConceptNode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newConceptLabel.trim()) return;
    store.addConceptNode({
      label: newConceptLabel.trim(),
      summary: newConceptSummary.trim(),
      kind: "concept",
      space: spaceFilter === "personal" ? "personal" : "profesional",
    });
    setNewConceptLabel("");
    setNewConceptSummary("");
    announce("Nod conceptual adăugat pe harta spațială.");
  };

  const handleAddConceptEdge = (e: React.FormEvent) => {
    e.preventDefault();
    if (!edgeFromId || !edgeToId || edgeFromId === edgeToId) return;
    store.addConceptEdge(edgeFromId, edgeToId, edgeRelation.trim() || "conectat cu");
    announce("Conexiune semantică adăugată pe harta conceptuală.");
  };

  // ───────── Semantic Search & Voice Commands State ─────────
  const [semanticQuery, setSemanticQuery] = useState("");
  const [searchEngineMode, setSearchEngineMode] = useState<"local" | "hybrid">("local");
  const [semanticResults, setSemanticResults] = useState<WorkspaceSemanticMatch[]>([]);
  const [searchMeta, setSearchMeta] = useState<{ engine: string; latencyMs: number } | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);

  const [voiceInput, setVoiceInput] = useState("");
  const [voiceListening, setVoiceListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(true);
  const [lastVoiceResult, setLastVoiceResult] = useState<VoiceCommandExecutionResult | null>(null);
  const [voiceCaptureText, setVoiceCaptureText] = useState("");
  const [recentConversations, setRecentConversations] = useState<RecentVoiceExcerpt[]>(() =>
    readRecentAuraConversations()
  );

  const runSemanticSearch = useCallback(
    async (queryText: string, mode: "local" | "hybrid") => {
      const q = queryText.trim();
      if (!q) {
        setSemanticResults([]);
        setSearchMeta(null);
        return;
      }

      if (mode === "local") {
        const t0 = performance.now();
        const localHits = store.searchLocalSemantic(q, effectiveMemoryItems, 12);
        setSemanticResults(localHits);
        setSearchMeta({
          engine: "LocalVectorIndex (0 EUR, offline)",
          latencyMs: Number((performance.now() - t0).toFixed(2)),
        });
        return;
      }

      setSearchLoading(true);
      try {
        const payloadItems = [
          ...documents.map((d) => ({
            id: d.id,
            kind: "document" as const,
            title: d.title,
            text: documentPlainText(d),
            space: d.space,
          })),
          ...tasks.map((t) => ({
            id: t.id,
            kind: "task" as const,
            title: t.title,
            text: `${t.title} ${t.status} ${t.priority} ${t.dueDate}`,
            space: t.space,
          })),
          ...effectiveMemoryItems
            .filter((m) => !m.validTo)
            .slice(0, 25)
            .map((m) => ({
              id: `mem:${m.id}`,
              kind: "memory" as const,
              title: m.key,
              text: m.value,
              space: "memorie",
            })),
        ];

        const res = await fetch("/api/integrations/knowledge-workspace/semantic-search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: q, items: payloadItems, mode: "hybrid", topK: 10 }),
        });
        const data = await res.json();
        if (res.ok && data.ok) {
          setSemanticResults(data.matches || []);
          setSearchMeta({
            engine:
              data.engine === "hybrid"
                ? "Hibrid (Gemini Embeddings + LocalVector, AP Cost Guard)"
                : "LocalVectorIndex (fallback automat 0 EUR)",
            latencyMs: Number(data.latencyMs || 0),
          });
        } else {
          throw new Error(data.error || "Eroare la căutarea hibridă.");
        }
      } catch {
        const localHits = store.searchLocalSemantic(q, effectiveMemoryItems, 10);
        setSemanticResults(localHits);
        setSearchMeta({ engine: "LocalVectorIndex (fallback offline)", latencyMs: 0 });
      } finally {
        setSearchLoading(false);
      }
    },
    [documents, effectiveMemoryItems, store, tasks]
  );

  const handleExecuteVoiceCommand = (rawCommand: string) => {
    const text = rawCommand.trim();
    if (!text) return;

    const result = store.executeVoiceCommand(text, {
      items: effectiveMemoryItems,
      edges: effectiveMemoryEdges,
      onUpdateMemory: commitMemoryUpdate,
    });
    setLastVoiceResult(result);
    if (result.searchQuery) {
      setSemanticQuery(result.searchQuery);
      runSemanticSearch(result.searchQuery, searchEngineMode);
    }
    if (result.openDocumentId) {
      setSelectedDocId(result.openDocumentId);
    }
    if (speakReplies && result.spokenReply) {
      speakRomanian(result.spokenReply);
    }
    announce(result.spokenReply, !result.ok);
    onLogJournal?.("pkw_voice_command", `${result.intent}: ${text.slice(0, 60)}`);
  };

  const handleToggleSpeechRecognition = () => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      announce(
        "Browserul curent nu oferă SpeechRecognition nativ; poți tasta comanda în câmpul de mai jos sau folosi microfonul Gemini Live din AURA.",
        true
      );
      return;
    }

    if (voiceListening) {
      setVoiceListening(false);
      return;
    }

    const recognition = new SpeechRec();
    recognition.lang = "ro-RO";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    setVoiceListening(true);

    recognition.onresult = (event: any) => {
      const transcript = String(event?.results?.[0]?.[0]?.transcript || "").trim();
      setVoiceListening(false);
      if (transcript) {
        setVoiceInput(transcript);
        handleExecuteVoiceCommand(transcript);
      }
    };
    recognition.onerror = () => {
      setVoiceListening(false);
      announce("Nu s-a putut capta microfonul. Verifică permisiunea sau rulează comanda prin text.", true);
    };
    recognition.onend = () => {
      setVoiceListening(false);
    };
    recognition.start();
  };

  const handleCaptureConversationExcerpt = (excerpt: string, label?: string) => {
    const clean = excerpt.trim();
    if (!clean) return;
    const doc = store.createDocument({
      title: label || `Notiță din conversație vocală (${new Date().toLocaleDateString("ro-RO")})`,
      space: "personal",
      tags: ["conversatie-vocala", "aura"],
      initialText: clean,
      blockType: "voice_capture",
      source: "voice_conversation",
      voiceCaptured: true,
    });
    const memRes = store.pushDocumentToAuraMemory(
      doc.id,
      effectiveMemoryItems,
      effectiveMemoryEdges
    );
    if (memRes) {
      commitMemoryUpdate(memRes.items, memRes.edges);
    }
    setSelectedDocId(doc.id);
    setVoiceCaptureText("");
    announce(`Fragmentul din conversație a fost salvat în „${doc.title}” și în Memoria AURA.`);
  };

  // ───────── Sync & Open-Format Export State ─────────
  const [syncLoading, setSyncLoading] = useState(false);
  const [backupPassphrase, setBackupPassphrase] = useState("");
  const [copiedMcp, setCopiedMcp] = useState(false);

  const handleExportOpenFormat = (formatId: WorkspaceExportFormatId) => {
    const dateTag = new Date().toISOString().slice(0, 10);
    const meta = WORKSPACE_EXPORT_FORMATS.find((f) => f.id === formatId);
    if (!meta) return;

    let content = "";
    if (formatId === "markdown") content = store.exportMarkdown();
    else if (formatId === "jsonld") content = store.exportJsonLd();
    else if (formatId === "html") content = store.exportAccessibleHtml();
    else if (formatId === "mermaid") content = store.exportMermaidConceptMap();
    else if (formatId === "csv") content = store.exportTasksCsv();
    else if (formatId === "yjs_snapshot") {
      content = JSON.stringify(
        {
          schemaVersion: "APS-PKW-YJS-v1",
          exportedAt: new Date().toISOString(),
          stateBase64: store.encodeCrdtStateBase64(),
        },
        null,
        2
      );
    }

    downloadTextFile(`ap-knowledge-workspace-${dateTag}.${meta.ext}`, content, meta.mime);
    announce(`Export deschis ${meta.label} descărcat local.`);
    onLogJournal?.("pkw_export", formatId);
  };

  const handleExportEncrypted = async () => {
    try {
      const payload = await store.exportEncryptedBackup(backupPassphrase);
      downloadTextFile(
        `ap-knowledge-workspace-${new Date().toISOString().slice(0, 10)}.apkw.enc.json`,
        payload,
        "application/json;charset=utf-8"
      );
      announce("Backup criptat AES-256-GCM descărcat local.");
    } catch (err: any) {
      announce(err?.message || "Eroare la criptare.", true);
    }
  };

  const handleImportFile = async (file: File) => {
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      if (parsed?.format && (parsed?.ciphertext || parsed?.ciphertextB64)) {
        if (!backupPassphrase) {
          announce("Introdu parola de decriptare înainte de a importa un backup criptat.", true);
          return;
        }
        const res = await store.importEncryptedBackup(raw, backupPassphrase);
        announce(`Restaurat din backup criptat: ${res.docsImported} documente, ${res.tasksImported} sarcini.`);
      } else if (parsed?.stateBase64 && typeof parsed.stateBase64 === "string") {
        store.applyCrdtUpdateBase64(parsed.stateBase64);
        announce("Snapshot CRDT Yjs fuzionat fără conflicte în workspace.");
      } else {
        const res = store.importSnapshotJson(raw);
        announce(`Import JSON reușit: ${res.docsImported} documente și ${res.tasksImported} sarcini.`);
      }
    } catch (err: any) {
      announce(err?.message || "Fișierul selectat nu a putut fi importat.", true);
    }
  };

  const handleOptionalServerCrdtSync = async () => {
    setSyncLoading(true);
    try {
      const localStateBase64 = store.encodeCrdtStateBase64();
      const res = await fetch("/api/integrations/knowledge-workspace/sync/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stateBase64: localStateBase64 }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Sincronizarea opțională CRDT a eșuat.");
      }
      if (data.stateBase64) {
        store.applyCrdtUpdateBase64(data.stateBase64);
      }
      await fetchBackendStatus();
      announce(
        `Sincronizare CRDT Yjs finalizată (revizia ${data.revision}, ${data.sizeBytes} bytes, fuziune fără conflicte).`
      );
    } catch (err: any) {
      announce(err?.message || "Serverul de sincronizare opțională nu este disponibil; datele rămân salvate local.", true);
    } finally {
      setSyncLoading(false);
    }
  };

  const handleOptionalFirestoreCloudSync = async () => {
    setSyncLoading(true);
    try {
      if (!auth.currentUser) {
        announce(
          "Sincronizarea Cloud Firestore este opțională și necesită autentificare Google în panoul Cloud Sync. Datele tale sunt deja salvate local-first în IndexedDB.",
          true
        );
        return;
      }
      // Push all workspace docs into AURA Memory first, then trigger existing verified Firestore sync
      let nextItems = effectiveMemoryItems;
      let nextEdges = effectiveMemoryEdges;
      for (const doc of documents.slice(0, 20)) {
        const res = store.pushDocumentToAuraMemory(doc.id, nextItems, nextEdges);
        if (res) {
          nextItems = res.items;
          nextEdges = res.edges;
        }
      }
      commitMemoryUpdate(nextItems, nextEdges);
      const count = await syncMemoriesToCloud(nextItems, false, "");
      announce(`Sincronizate ${count} intrări (inclusiv documentele workspace) cu Firestore Cloud Sync.`);
    } catch (err: any) {
      announce(err?.message || "Sincronizarea Cloud a întâmpinat o eroare.", true);
    } finally {
      setSyncLoading(false);
    }
  };

  const mcpEndpointUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/integrations/knowledge-workspace/mcp`
      : "/api/integrations/knowledge-workspace/mcp";

  const handleCopyMcpUrl = async () => {
    try {
      await navigator.clipboard.writeText(mcpEndpointUrl);
      setCopiedMcp(true);
      setTimeout(() => setCopiedMcp(false), 2000);
    } catch {
      announce("Copiază manual adresa MCP din câmpul afișat.");
    }
  };

  const nodeById = useMemo(
    () => new Map(conceptNodes.map((n) => [n.id, n])),
    [conceptNodes]
  );

  return (
    <section
      aria-label="AP Personal Knowledge Workspace"
      className="w-full flex flex-col gap-5 text-slate-100"
    >
      {/* Top Contextual Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-purple-900/40 pb-4">
        <div className="min-w-0">
          <h3 className="text-lg font-bold text-white tracking-tight">
            AP Personal Knowledge Workspace
          </h3>
          <p className="text-xs text-purple-200/75 mt-1 tabular-nums">
            <span>Local-first Yjs CRDT (MIT)</span>
            <span aria-hidden="true"> · </span>
            <span>{documents.length} documente</span>
            <span aria-hidden="true"> · </span>
            <span>{projects.length} proiecte</span>
            <span aria-hidden="true"> · </span>
            <span>{tasks.filter((t) => t.status !== "finalizat").length} sarcini active</span>
            <span aria-hidden="true"> · </span>
            <span>{conceptNodes.length} noduri hartă</span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleImportFromMemory}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-purple-800/60 bg-[#141126] hover:bg-purple-950/60 text-xs font-medium text-purple-100 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-purple-400"
          >
            Importă din Memoria AURA
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("voice_search")}
            className="min-h-[44px] px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-purple-300"
          >
            <Mic className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Comandă Vocală</span>
          </button>
        </div>
      </header>

      {/* Primary Workspace Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav
          role="tablist"
          aria-label="Secțiuni AP Personal Knowledge Workspace"
          className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#120f24] border border-purple-900/40"
        >
          {(
            [
              { id: "documents", label: "Documente & Notițe", icon: FileText },
              { id: "projects", label: "Proiecte & Sarcini", icon: FolderKanban },
              { id: "concept_map", label: "Hartă Conceptuală", icon: Network },
              { id: "voice_search", label: "Căutare Semantică & Voce", icon: Search },
              { id: "sync_export", label: "Sync, Export & Audit", icon: ShieldCheck },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              onClick={() => setActiveTab(id)}
              className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-purple-400 ${
                activeTab === id
                  ? "bg-purple-600 text-white"
                  : "text-purple-200/80 hover:text-white hover:bg-purple-950/50"
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        {/* Space Filter (Personal / Profesional) */}
        <div
          role="group"
          aria-label="Filtru spațiu cunoștințe"
          className="flex items-center gap-1 p-1 rounded-xl bg-[#120f24] border border-purple-900/40"
        >
          {(
            [
              ["toate", "Toate"],
              ["personal", "Personal"],
              ["profesional", "Profesional"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSpaceFilter(id)}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                spaceFilter === id
                  ? "bg-slate-100 text-slate-950"
                  : "text-purple-200/75 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Live Accessible Feedback Region */}
      {(statusNotice || statusError) && (
        <div
          role="status"
          aria-live="polite"
          className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            statusError
              ? "bg-rose-950/40 border-rose-500/40 text-rose-100"
              : "bg-emerald-950/35 border-emerald-500/35 text-emerald-100"
          }`}
        >
          <span>{statusError || statusNotice}</span>
          <button
            type="button"
            onClick={() => {
              setStatusNotice("");
              setStatusError("");
            }}
            className="text-xs underline shrink-0 min-h-[32px] px-2"
          >
            Închide
          </button>
        </div>
      )}

      {/* ═══════════════════════ 1. DOCUMENTS & NOTES (PAGE MODE) ═══════════════════════ */}
      {activeTab === "documents" && (
        <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-5 items-start">
          {/* Document List Sidebar */}
          <aside
            aria-label="Listă documente și notițe"
            className="bg-[#120f24] border border-purple-900/40 rounded-xl p-4 flex flex-col gap-3"
          >
            <form onSubmit={handleCreateDocument} className="flex flex-col gap-2">
              <label htmlFor="pkw-new-doc-title" className="text-xs font-medium text-purple-200">
                Document nou
              </label>
              <div className="flex gap-1.5">
                <input
                  id="pkw-new-doc-title"
                  type="text"
                  value={newDocTitle}
                  onChange={(e) => setNewDocTitle(e.target.value)}
                  placeholder="Titlu notiță sau document..."
                  className="flex-1 min-w-0 min-h-[40px] px-3 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white placeholder:text-purple-300/45 focus:outline-none focus:border-purple-400"
                />
                <button
                  type="submit"
                  aria-label="Creează document"
                  className="min-h-[40px] min-w-[40px] px-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white flex items-center justify-center shrink-0"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </form>

            <div className="border-t border-purple-900/30 pt-3 flex flex-col gap-1 max-h-[460px] overflow-y-auto">
              {filteredDocs.length === 0 ? (
                <p className="text-xs text-purple-300/80 py-4 text-center">
                  Niciun document în acest spațiu. Creează primul document mai sus.
                </p>
              ) : (
                filteredDocs.map((doc) => {
                  const selected = activeDoc?.id === doc.id;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => setSelectedDocId(doc.id)}
                      className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors border ${
                        selected
                          ? "bg-purple-950/75 border-purple-500/60 text-white"
                          : "bg-transparent border-transparent hover:bg-purple-950/35 text-purple-100/85"
                      }`}
                    >
                      <div className="text-xs font-semibold truncate">{doc.title}</div>
                      <div className="text-[11px] text-purple-300/80 mt-0.5 tabular-nums truncate">
                        <span>{doc.space === "personal" ? "Personal" : "Profesional"}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{doc.blocks.length} blocuri</span>
                        {doc.voiceCaptured && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>Voce</span>
                          </>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Structured Block Editor Surface */}
          <div className="bg-[#120f24] border border-purple-900/40 rounded-xl p-5 flex flex-col gap-5 min-w-0">
            {!activeDoc ? (
              <div className="py-12 text-center text-sm text-purple-200/70">
                Selectează un document din stânga sau creează o notiță nouă pentru a începe.
              </div>
            ) : (
              <>
                {/* Document Header & Metadata */}
                <div className="flex flex-col gap-3 border-b border-purple-900/35 pb-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <input
                      type="text"
                      aria-label="Titlu document"
                      value={activeDoc.title}
                      onChange={(e) =>
                        store.updateDocument(activeDoc.id, { title: e.target.value })
                      }
                      className="flex-1 min-w-[220px] bg-transparent text-lg font-bold text-white focus:outline-none border-b border-transparent focus:border-purple-500 pb-0.5"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          speakRomanian(
                            `${activeDoc.title}. ${activeDoc.blocks.map((b) => b.text).join(". ")}`
                          )
                        }
                        aria-label="Citește documentul cu voce tare"
                        className="min-h-[40px] px-3 rounded-lg border border-purple-800/50 text-xs text-purple-100 hover:bg-purple-950/60 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Citește</span>
                      </button>
                      <button
                        type="button"
                        onClick={handlePushDocToMemory}
                        className="min-h-[40px] px-3 rounded-lg bg-purple-600/90 hover:bg-purple-500 text-xs font-medium text-white whitespace-nowrap shrink-0"
                      >
                        Salvează în Memoria AURA
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          store.deleteDocument(activeDoc.id);
                          announce(`Documentul „${activeDoc.title}” a fost șters local.`);
                        }}
                        aria-label="Șterge documentul curent"
                        className="min-h-[40px] min-w-[40px] rounded-lg border border-rose-900/50 text-rose-300 hover:bg-rose-950/50 flex items-center justify-center shrink-0"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Clean Metadata Row */}
                  <div className="flex flex-wrap items-center gap-4 text-xs text-purple-200/75 tabular-nums">
                    <label className="flex items-center gap-2">
                      <span>Spațiu:</span>
                      <select
                        value={activeDoc.space}
                        onChange={(e) =>
                          store.updateDocument(activeDoc.id, {
                            space: e.target.value as KnowledgeSpace,
                          })
                        }
                        className="min-h-[34px] px-2 rounded-md bg-[#0b0917] border border-purple-900/50 text-xs text-white"
                      >
                        <option value="profesional">Profesional</option>
                        <option value="personal">Personal</option>
                      </select>
                    </label>

                    <label className="flex items-center gap-2">
                      <span>Proiect:</span>
                      <select
                        value={activeDoc.projectId || ""}
                        onChange={(e) =>
                          store.updateDocument(activeDoc.id, {
                            projectId: e.target.value || null,
                          })
                        }
                        className="min-h-[34px] px-2 rounded-md bg-[#0b0917] border border-purple-900/50 text-xs text-white"
                      >
                        <option value="">Fără proiect</option>
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <span>Actualizat: {new Date(activeDoc.updatedAt).toLocaleString("ro-RO")}</span>
                    {activeDoc.auraMemoryId && <span>Sincronizat cu Memoria AURA</span>}
                  </div>

                  {/* Tags inline text + quick add */}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-purple-300/80">
                    <span>Etichete:</span>
                    {activeDoc.tags.length === 0 ? (
                      <span className="text-purple-300/80">niciuna</span>
                    ) : (
                      activeDoc.tags.map((tag, idx) => (
                        <span key={tag} className="inline-flex items-center gap-1">
                          {idx > 0 && <span aria-hidden="true">·</span>}
                          <span>#{tag}</span>
                          <button
                            type="button"
                            aria-label={`Elimină eticheta ${tag}`}
                            onClick={() =>
                              store.updateDocument(activeDoc.id, {
                                tags: activeDoc.tags.filter((t) => t !== tag),
                              })
                            }
                            className="text-purple-400 hover:text-rose-300"
                          >
                            ×
                          </button>
                        </span>
                      ))
                    )}
                    <div className="flex items-center gap-1 ml-2">
                      <input
                        type="text"
                        value={tagDraft}
                        onChange={(e) => setTagDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddTag();
                          }
                        }}
                        placeholder="+ etichetă"
                        aria-label="Adaugă etichetă"
                        className="w-28 min-h-[30px] px-2 rounded bg-[#0b0917] border border-purple-900/50 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={handleAddTag}
                        className="min-h-[30px] px-2 rounded border border-purple-800/50 text-xs text-purple-200 hover:text-white"
                      >
                        Adaugă
                      </button>
                    </div>
                  </div>
                </div>

                {/* AFFiNE-Style Structured Blocks */}
                <div className="flex flex-col gap-3">
                  {activeDoc.blocks.map((block) => (
                    <div
                      key={block.id}
                      className="group flex items-start gap-2.5 py-2 border-b border-purple-900/20 last:border-b-0"
                    >
                      <div className="w-24 shrink-0 pt-1.5 text-[11px] text-purple-300/80">
                        {BLOCK_TYPE_LABELS[block.type]}
                      </div>

                      {block.type === "todo" && (
                        <input
                          type="checkbox"
                          checked={Boolean(block.checked)}
                          onChange={() => handleToggleBlockTodo(block.id)}
                          aria-label={`Bifează sarcina: ${block.text}`}
                          className="mt-2 h-4 w-4 accent-purple-500 shrink-0"
                        />
                      )}

                      <textarea
                        rows={block.type === "code" ? 3 : 2}
                        value={block.text}
                        aria-label={`Conținut bloc ${BLOCK_TYPE_LABELS[block.type]}`}
                        onChange={(e) => handleUpdateBlockText(block.id, e.target.value)}
                        className={`flex-1 min-w-0 bg-[#0b0917] border border-purple-900/40 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-purple-400 resize-y ${
                          block.type === "heading"
                            ? "font-bold text-white text-base"
                            : block.type === "code"
                            ? "font-mono text-xs text-emerald-200"
                            : block.type === "todo" && block.checked
                            ? "line-through text-purple-300/80"
                            : "text-slate-100"
                        }`}
                      />

                      <button
                        type="button"
                        onClick={() => handleDeleteBlock(block.id)}
                        aria-label="Șterge blocul"
                        className="min-h-[36px] min-w-[36px] rounded-lg text-purple-300/80 hover:text-rose-300 hover:bg-rose-950/30 flex items-center justify-center shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Add New Block Form */}
                <form
                  onSubmit={handleAddBlock}
                  className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-purple-900/35"
                >
                  <select
                    aria-label="Tip bloc nou"
                    value={newBlockType}
                    onChange={(e) => setNewBlockType(e.target.value as BlockType)}
                    className="min-h-[44px] px-3 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white shrink-0"
                  >
                    {Object.entries(BLOCK_TYPE_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={newBlockText}
                    onChange={(e) => setNewBlockText(e.target.value)}
                    placeholder="Scrie un bloc nou... (folosește [[Titlu Document]] pentru conexiuni automate)"
                    className="flex-1 min-w-0 min-h-[44px] px-3 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white placeholder:text-purple-300/45 focus:outline-none focus:border-purple-400"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  >
                    Adaugă bloc
                  </button>
                </form>

                {/* Document Connections & Backlinks */}
                <div className="border-t border-purple-900/35 pt-4 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-purple-100 flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />
                      <span>Conexiuni între documente &amp; Backlinks</span>
                    </h4>

                    <div className="flex items-center gap-2">
                      <select
                        aria-label="Alege document de conectat"
                        value={linkTargetDocId}
                        onChange={(e) => setLinkTargetDocId(e.target.value)}
                        className="min-h-[38px] px-2.5 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
                      >
                        <option value="">Conectează cu alt document...</option>
                        {documents
                          .filter((d) => d.id !== activeDoc.id)
                          .map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.title}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        onClick={handleLinkToDocument}
                        disabled={!linkTargetDocId}
                        className="min-h-[38px] px-3 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 disabled:opacity-40 whitespace-nowrap shrink-0"
                      >
                        Conectează
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div>
                      <p className="text-purple-300/70 mb-1.5">
                        Referințe [[Wikilink]] și legături ieșire ({activeDoc.linkedDocIds.length})
                      </p>
                      {activeDoc.linkedDocIds.length === 0 &&
                      extractWikilinkTitles(activeDoc.blocks).length === 0 ? (
                        <p className="text-purple-300/80">
                          Nicio legătură încă. Scrie [[Titlu Document]] în text sau alege un document mai sus.
                        </p>
                      ) : (
                        <ul className="flex flex-col gap-1">
                          {activeDoc.linkedDocIds.map((targetId) => {
                            const target = store.getDocumentById(targetId);
                            if (!target) return null;
                            return (
                              <li key={targetId}>
                                <button
                                  type="button"
                                  onClick={() => setSelectedDocId(target.id)}
                                  className="text-purple-200 hover:text-white underline inline-flex items-center gap-1"
                                >
                                  <ArrowRight className="w-3 h-3" aria-hidden="true" />
                                  <span>{target.title}</span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>

                    <div>
                      <p className="text-purple-300/70 mb-1.5">
                        Backlinks (documente care trimit aici: {activeBacklinks.length})
                      </p>
                      {activeBacklinks.length === 0 ? (
                        <p className="text-purple-300/80">
                          Niciun alt document nu referențiază încă acest titlu.
                        </p>
                      ) : (
                        <ul className="flex flex-col gap-1.5">
                          {activeBacklinks.map((bl) => (
                            <li key={bl.fromDocId}>
                              <button
                                type="button"
                                onClick={() => setSelectedDocId(bl.fromDocId)}
                                className="text-purple-200 hover:text-white underline font-medium"
                              >
                                {bl.fromDocTitle}
                              </button>
                              <p className="text-[11px] text-purple-300/80 truncate">{bl.snippet}</p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ═══════════════════════ 2. PROJECTS & TASKS ═══════════════════════ */}
      {activeTab === "projects" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {/* Projects Column */}
          <div className="bg-[#120f24] border border-purple-900/40 rounded-xl p-5 flex flex-col gap-4">
            <h4 className="text-sm font-bold text-white">Proiecte ({projects.length})</h4>

            <form onSubmit={handleCreateProject} className="flex flex-col gap-2.5">
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={newProjName}
                  onChange={(e) => setNewProjName(e.target.value)}
                  placeholder="Nume proiect..."
                  aria-label="Nume proiect nou"
                  className="flex-1 min-w-[160px] min-h-[42px] px-3 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
                />
                <select
                  aria-label="Spațiu proiect"
                  value={newProjSpace}
                  onChange={(e) => setNewProjSpace(e.target.value as KnowledgeSpace)}
                  className="min-h-[42px] px-3 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
                >
                  <option value="profesional">Profesional</option>
                  <option value="personal">Personal</option>
                </select>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newProjDesc}
                  onChange={(e) => setNewProjDesc(e.target.value)}
                  placeholder="Descriere scurtă proiect..."
                  aria-label="Descriere proiect"
                  className="flex-1 min-w-0 min-h-[42px] px-3 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
                />
                <button
                  type="submit"
                  className="min-h-[42px] px-4 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                >
                  Creează proiect
                </button>
              </div>
            </form>

            <div className="divide-y divide-purple-900/30">
              {projects
                .filter((p) => spaceFilter === "toate" || p.space === spaceFilter)
                .map((proj) => {
                  const projDocs = documents.filter((d) => d.projectId === proj.id).length;
                  const projTasks = tasks.filter((t) => t.projectId === proj.id);
                  const openTasks = projTasks.filter((t) => t.status !== "finalizat").length;
                  return (
                    <div key={proj.id} className="py-3 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white">{proj.name}</p>
                        {proj.description && (
                          <p className="text-xs text-purple-200/70 mt-0.5">{proj.description}</p>
                        )}
                        <p className="text-[11px] text-purple-300/80 mt-1 tabular-nums">
                          <span>{proj.space === "personal" ? "Personal" : "Profesional"}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{projDocs} documente</span>
                          <span aria-hidden="true"> · </span>
                          <span>{openTasks} sarcini deschise</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => store.deleteProject(proj.id)}
                        aria-label={`Șterge proiectul ${proj.name}`}
                        className="min-h-[36px] min-w-[36px] rounded-lg text-purple-300/80 hover:text-rose-300 flex items-center justify-center shrink-0"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Tasks Column */}
          <div className="bg-[#120f24] border border-purple-900/40 rounded-xl p-5 flex flex-col gap-4">
            <h4 className="text-sm font-bold text-white">Sarcini ({tasks.length})</h4>

            <form onSubmit={handleCreateTask} className="flex flex-col gap-2.5">
              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="Titlu sarcină nouă..."
                aria-label="Titlu sarcină nouă"
                className="w-full min-h-[42px] px-3 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
              />
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Proiect asociat sarcinii"
                  value={newTaskProjId}
                  onChange={(e) => setNewTaskProjId(e.target.value)}
                  className="flex-1 min-w-[140px] min-h-[40px] px-2.5 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
                >
                  <option value="">Fără proiect</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Prioritate sarcină"
                  value={newTaskPriority}
                  onChange={(e) => setNewTaskPriority(e.target.value as WorkspaceTaskPriority)}
                  className="min-h-[40px] px-2.5 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
                >
                  <option value="ridicată">Prioritate ridicată</option>
                  <option value="medie">Prioritate medie</option>
                  <option value="scăzută">Prioritate scăzută</option>
                </select>
                <input
                  type="date"
                  aria-label="Termen sarcină"
                  value={newTaskDue}
                  onChange={(e) => setNewTaskDue(e.target.value)}
                  className="min-h-[40px] px-2.5 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white tabular-nums"
                />
                <button
                  type="submit"
                  className="min-h-[40px] px-4 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                >
                  Adaugă sarcină
                </button>
              </div>
            </form>

            <div className="divide-y divide-purple-900/30 max-h-[420px] overflow-y-auto">
              {tasks
                .filter((t) => spaceFilter === "toate" || t.space === spaceFilter)
                .map((task) => {
                  const proj = projects.find((p) => p.id === task.projectId);
                  return (
                    <div key={task.id} className="py-3 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => cycleTaskStatus(task)}
                        className="flex items-start gap-2.5 text-left min-w-0 flex-1"
                      >
                        <CheckSquare
                          className={`w-4 h-4 mt-0.5 shrink-0 ${
                            task.status === "finalizat"
                              ? "text-emerald-400"
                              : task.status === "in_lucru"
                              ? "text-amber-400"
                              : "text-purple-400/70"
                          }`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p
                            className={`text-xs font-medium ${
                              task.status === "finalizat"
                                ? "line-through text-purple-300/80"
                                : "text-white"
                            }`}
                          >
                            {task.title}
                          </p>
                          <p className="text-[11px] text-purple-300/80 mt-0.5 tabular-nums">
                            <span>{TASK_STATUS_LABELS[task.status]}</span>
                            <span aria-hidden="true"> · </span>
                            <span>Prioritate {task.priority}</span>
                            <span aria-hidden="true"> · </span>
                            <span>Termen {task.dueDate}</span>
                            {proj && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>{proj.name}</span>
                              </>
                            )}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => store.deleteTask(task.id)}
                        aria-label={`Șterge sarcina ${task.title}`}
                        className="min-h-[36px] min-w-[36px] rounded-lg text-purple-300/80 hover:text-rose-300 flex items-center justify-center shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════ 3. EDGELESS CONCEPT MAP ═══════════════════════ */}
      {activeTab === "concept_map" && (
        <div className="bg-[#120f24] border border-purple-900/40 rounded-xl p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-white">
                Hartă Conceptuală Spațială (Mod Edgeless)
              </h4>
              <p className="text-xs text-purple-300/70 mt-0.5">
                Trage nodurile pentru a reorganiza vizual cunoștințele; pozițiile și legăturile se salvează instant în CRDT Yjs.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleExportOpenFormat("mermaid")}
              className="min-h-[40px] px-3.5 rounded-lg border border-purple-700/60 text-xs font-medium text-purple-100 hover:bg-purple-950/60 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Exportă Mermaid (.mmd)</span>
            </button>
          </div>

          {/* Add Concept Node & Connect Controls */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pb-3 border-b border-purple-900/35">
            <form onSubmit={handleAddConceptNode} className="flex flex-wrap gap-2">
              <input
                type="text"
                value={newConceptLabel}
                onChange={(e) => setNewConceptLabel(e.target.value)}
                placeholder="Concept nou pe hartă..."
                aria-label="Nume concept nou"
                className="flex-1 min-w-[140px] min-h-[40px] px-3 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
              />
              <input
                type="text"
                value={newConceptSummary}
                onChange={(e) => setNewConceptSummary(e.target.value)}
                placeholder="Descriere scurtă..."
                aria-label="Descriere concept"
                className="flex-1 min-w-[130px] min-h-[40px] px-3 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
              />
              <button
                type="submit"
                className="min-h-[40px] px-3.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white whitespace-nowrap shrink-0"
              >
                Adaugă nod
              </button>
            </form>

            <form onSubmit={handleAddConceptEdge} className="flex flex-wrap gap-2">
              <select
                aria-label="Nod sursă"
                value={edgeFromId}
                onChange={(e) => setEdgeFromId(e.target.value)}
                className="flex-1 min-w-[120px] min-h-[40px] px-2.5 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
              >
                <option value="">De la nod...</option>
                {conceptNodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={edgeRelation}
                onChange={(e) => setEdgeRelation(e.target.value)}
                placeholder="Relație"
                aria-label="Nume relație"
                className="w-28 min-h-[40px] px-2.5 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
              />
              <select
                aria-label="Nod țintă"
                value={edgeToId}
                onChange={(e) => setEdgeToId(e.target.value)}
                className="flex-1 min-w-[120px] min-h-[40px] px-2.5 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
              >
                <option value="">Către nod...</option>
                {conceptNodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="min-h-[40px] px-3.5 rounded-lg border border-purple-700/60 text-xs font-medium text-purple-100 hover:bg-purple-950/60 whitespace-nowrap shrink-0"
              >
                Leagă
              </button>
            </form>
          </div>

          {/* Interactive SVG + Draggable Nodes Canvas */}
          <div
            ref={canvasRef}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerLeave={handleCanvasPointerUp}
            role="region"
            aria-label="Suprafață hartă conceptuală"
            className="relative w-full h-[460px] rounded-xl bg-[#090714] border border-purple-900/45 overflow-auto select-none"
          >
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none"
              aria-hidden="true"
            >
              {conceptEdges.map((edge) => {
                const from = nodeById.get(edge.fromId);
                const to = nodeById.get(edge.toId);
                if (!from || !to) return null;
                const x1 = from.x + 92;
                const y1 = from.y + 34;
                const x2 = to.x + 92;
                const y2 = to.y + 34;
                const midX = (x1 + x2) / 2;
                const midY = (y1 + y2) / 2 - 12;
                return (
                  <g key={edge.id}>
                    <path
                      d={`M ${x1} ${y1} Q ${midX} ${midY} ${x2} ${y2}`}
                      stroke="#8b5cf6"
                      strokeOpacity="0.65"
                      strokeWidth="1.75"
                      fill="none"
                    />
                    <text
                      x={midX}
                      y={midY}
                      textAnchor="middle"
                      fill="#c4b5fd"
                      fontSize="11"
                    >
                      {edge.relation}
                    </text>
                  </g>
                );
              })}
            </svg>

            {conceptNodes.map((node) => (
              <div
                key={node.id}
                onPointerDown={(e) => handleNodePointerDown(e, node)}
                style={{ left: `${node.x}px`, top: `${node.y}px` }}
                className="absolute w-[184px] rounded-lg bg-[#17132c] border border-purple-700/60 p-2.5 cursor-grab active:cursor-grabbing shadow-sm"
              >
                <div className="flex items-start justify-between gap-1.5">
                  <span className="text-xs font-semibold text-white leading-snug line-clamp-2">
                    {node.label}
                  </span>
                  {node.kind !== "document" && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => store.deleteConceptNode(node.id)}
                      aria-label={`Șterge nodul ${node.label}`}
                      className="text-purple-300/80 hover:text-rose-300 text-xs shrink-0"
                    >
                      ×
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-purple-300/80 mt-1">
                  {node.kind === "document" ? "Document" : "Concept"} · {node.space}
                </p>
                {node.refId && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      setSelectedDocId(node.refId!);
                      setActiveTab("documents");
                    }}
                    className="mt-1.5 text-[11px] text-purple-300 hover:text-white underline"
                  >
                    Deschide document
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Accessible Edge List Fallback for Screen Readers / Keyboard */}
          {conceptEdges.length > 0 && (
            <div className="text-xs text-purple-200/80 border-t border-purple-900/30 pt-3">
              <p className="font-semibold text-white mb-1.5">
                Relații active în hartă ({conceptEdges.length})
              </p>
              <ul className="flex flex-col gap-1">
                {conceptEdges.map((edge) => {
                  const from = nodeById.get(edge.fromId);
                  const to = nodeById.get(edge.toId);
                  if (!from || !to) return null;
                  return (
                    <li key={edge.id} className="flex items-center justify-between gap-2">
                      <span>
                        {from.label} — <em>{edge.relation}</em> → {to.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => store.deleteConceptEdge(edge.id)}
                        className="text-rose-300 hover:underline shrink-0"
                      >
                        Elimină
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════ 4. SEMANTIC SEARCH & VOICE COMMANDS ═══════════════════════ */}
      {activeTab === "voice_search" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {/* Voice Commands & Conversation Capture */}
          <div className="bg-[#120f24] border border-purple-900/40 rounded-xl p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-white">
                  Comenzi Vocale pentru Documente &amp; Sarcini
                </h4>
                <p className="text-xs text-purple-300/70 mt-0.5">
                  Consultă, creează, actualizează și conectează documente prin voce (ro-RO) sau text.
                </p>
              </div>
              <label className="flex items-center gap-1.5 text-xs text-purple-200 shrink-0">
                <input
                  type="checkbox"
                  checked={speakReplies}
                  onChange={(e) => setSpeakReplies(e.target.checked)}
                  className="accent-purple-500"
                />
                <span>Răspuns vocal</span>
              </label>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleToggleSpeechRecognition}
                className={`min-h-[44px] px-4 rounded-lg text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                  voiceListening
                    ? "bg-rose-600 text-white"
                    : "bg-purple-600 hover:bg-purple-500 text-white"
                }`}
              >
                {voiceListening ? (
                  <>
                    <MicOff className="w-4 h-4" aria-hidden="true" />
                    <span>Ascult...</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4" aria-hidden="true" />
                    <span>Dictează comandă</span>
                  </>
                )}
              </button>

              <input
                type="text"
                value={voiceInput}
                onChange={(e) => setVoiceInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleExecuteVoiceCommand(voiceInput);
                  }
                }}
                placeholder="Ex: actualizează documentul Ghid cu O idee nouă"
                aria-label="Comandă vocală sau text pentru workspace"
                className="flex-1 min-w-0 min-h-[44px] px-3 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
              />
              <button
                type="button"
                onClick={() => handleExecuteVoiceCommand(voiceInput)}
                className="min-h-[44px] px-4 rounded-lg border border-purple-700/60 text-xs font-medium text-purple-100 hover:bg-purple-950/60 whitespace-nowrap shrink-0"
              >
                Execută
              </button>
            </div>

            {/* Quick Example Voice Commands */}
            <div className="flex flex-wrap gap-1.5">
              {[
                "citește documentul Ghid AP Personal Knowledge Workspace",
                "creează notiță Plan Săptămânal despre priorități accesibilitate",
                "adaugă sarcină Revizie raport lunar la proiectul Access Power",
                "caută semantic local-first",
              ].map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => {
                    setVoiceInput(example);
                    handleExecuteVoiceCommand(example);
                  }}
                  className="text-left text-[11px] px-2.5 py-1.5 rounded-lg bg-[#0b0917] border border-purple-900/40 text-purple-200 hover:border-purple-500 hover:text-white transition-colors"
                >
                  „{example}”
                </button>
              ))}
            </div>

            {lastVoiceResult && (
              <div className="p-3.5 rounded-lg bg-[#0b0917] border border-purple-800/50 text-xs">
                <p className="text-purple-300/75">
                  Intenție detectată: <strong className="text-white">{lastVoiceResult.intent}</strong>
                </p>
                <p className="text-slate-100 mt-1">{lastVoiceResult.spokenReply}</p>
                {lastVoiceResult.openDocumentId && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDocId(lastVoiceResult.openDocumentId!);
                      setActiveTab("documents");
                    }}
                    className="mt-2 text-purple-300 hover:text-white underline"
                  >
                    Deschide documentul afectat
                  </button>
                )}
              </div>
            )}

            {/* Save from Voice Conversations */}
            <div className="border-t border-purple-900/35 pt-4 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <h5 className="text-xs font-semibold text-white">
                  Salvare din conversațiile vocale AURA
                </h5>
                <button
                  type="button"
                  onClick={() => setRecentConversations(readRecentAuraConversations())}
                  className="text-[11px] text-purple-300 hover:text-white underline"
                >
                  Reîmprospătează istoric
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={voiceCaptureText}
                  onChange={(e) => setVoiceCaptureText(e.target.value)}
                  placeholder="Lipește sau scrie un rezumat din conversația vocală pentru salvare..."
                  aria-label="Text captură conversație vocală"
                  className="flex-1 min-w-0 min-h-[40px] px-3 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => handleCaptureConversationExcerpt(voiceCaptureText)}
                  disabled={!voiceCaptureText.trim()}
                  className="min-h-[40px] px-3.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                >
                  Salvează
                </button>
              </div>

              {recentConversations.length > 0 && (
                <div className="flex flex-col gap-1.5 max-h-44 overflow-y-auto">
                  {recentConversations.map((msg) => (
                    <div
                      key={msg.id}
                      className="p-2.5 rounded-lg bg-[#0b0917] border border-purple-900/35 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-[11px] text-purple-300/70">{msg.role}</p>
                        <p className="text-xs text-slate-200 line-clamp-2">{msg.text}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCaptureConversationExcerpt(
                            msg.text,
                            `Captură ${msg.role} ${new Date().toLocaleDateString("ro-RO")}`
                          )
                        }
                        className="text-[11px] text-purple-300 hover:text-white underline shrink-0"
                      >
                        Salvează
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Hybrid Semantic Search */}
          <div className="bg-[#120f24] border border-purple-900/40 rounded-xl p-5 flex flex-col gap-4">
            <div>
              <h4 className="text-sm font-bold text-white">
                Căutare Semantică (Documente + Sarcini + Memorie AURA)
              </h4>
              <p className="text-xs text-purple-300/70 mt-0.5">
                Implicit 0 EUR local prin LocalVectorIndex; opțional hibrid cu Gemini Embeddings protejat de AP Cost Guard.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="search"
                value={semanticQuery}
                onChange={(e) => setSemanticQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    runSemanticSearch(semanticQuery, searchEngineMode);
                  }
                }}
                placeholder="Caută după concept, temă sau întrebare..."
                aria-label="Interogare căutare semantică"
                className="flex-1 min-w-[180px] min-h-[44px] px-3 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
              />
              <select
                aria-label="Motor căutare semantică"
                value={searchEngineMode}
                onChange={(e) => setSearchEngineMode(e.target.value as "local" | "hybrid")}
                className="min-h-[44px] px-2.5 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
              >
                <option value="local">Local Vector (0 EUR)</option>
                <option value="hybrid">Hibrid AI (AP Cost Guard)</option>
              </select>
              <button
                type="button"
                onClick={() => runSemanticSearch(semanticQuery, searchEngineMode)}
                disabled={searchLoading}
                className="min-h-[44px] px-4 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white whitespace-nowrap shrink-0"
              >
                {searchLoading ? "Caută..." : "Caută"}
              </button>
            </div>

            {searchMeta && (
              <p className="text-[11px] text-purple-300/75 tabular-nums">
                Motor activ: {searchMeta.engine} · Latență: {searchMeta.latencyMs} ms ·{" "}
                {semanticResults.length} rezultate
              </p>
            )}

            <div className="divide-y divide-purple-900/30 max-h-[380px] overflow-y-auto">
              {semanticResults.length === 0 ? (
                <p className="text-xs text-purple-300/80 py-8 text-center">
                  Introdu un termen sau un concept pentru a căuta simultan în documente, sarcini și memoria AURA.
                </p>
              ) : (
                semanticResults.map((match) => (
                  <div key={`${match.kind}-${match.id}`} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">{match.title}</p>
                      <p className="text-xs text-purple-200/75 mt-0.5 line-clamp-2">
                        {match.snippet}
                      </p>
                      <p className="text-[11px] text-purple-300/80 mt-1 tabular-nums">
                        <span>
                          {match.kind === "document"
                            ? "Document"
                            : match.kind === "task"
                            ? "Sarcină"
                            : "Memorie AURA"}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span>Scor {(match.score * 100).toFixed(1)}%</span>
                      </p>
                    </div>
                    {match.kind === "document" && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDocId(match.id);
                          setActiveTab("documents");
                        }}
                        className="text-xs text-purple-300 hover:text-white underline shrink-0 min-h-[36px]"
                      >
                        Deschide
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════ 5. SYNC, OPEN EXPORT & AFFINE AUDIT ═══════════════════════ */}
      {activeTab === "sync_export" && (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Local-First & Optional Sync */}
            <div className="bg-[#120f24] border border-purple-900/40 rounded-xl p-5 flex flex-col gap-4">
              <div>
                <h4 className="text-sm font-bold text-white">
                  Local-First &amp; Sincronizare Opțională
                </h4>
                <p className="text-xs text-purple-300/75 mt-1 tabular-nums">
                  Stocare principală:{" "}
                  <strong className="text-emerald-300">
                    {store.persistenceMode === "indexeddb"
                      ? "IndexedDB Local (Yjs CRDT activ)"
                      : "Memorie locală"}
                  </strong>
                  {backendStatus && (
                    <>
                      {" · "}Revizie server opțional:{" "}
                      <span className="font-mono">{backendStatus.optionalServerSync.revision}</span>
                    </>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={syncLoading}
                  onClick={handleOptionalServerCrdtSync}
                  className="min-h-[44px] px-4 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sincronizează CRDT cu serverul local</span>
                </button>
                <button
                  type="button"
                  disabled={syncLoading}
                  onClick={handleOptionalFirestoreCloudSync}
                  className="min-h-[44px] px-4 rounded-lg border border-purple-700/60 hover:bg-purple-950/60 text-xs font-medium text-purple-100 flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sync opțional Firestore (Google)</span>
                </button>
              </div>

              {/* MCP Interoperability & AP Cost Guard Summary */}
              <div className="border-t border-purple-900/35 pt-3.5 flex flex-col gap-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-purple-200/80">Endpoint MCP JSON-RPC 2.0:</span>
                  <button
                    type="button"
                    onClick={handleCopyMcpUrl}
                    className="text-purple-300 hover:text-white inline-flex items-center gap-1"
                  >
                    {copiedMcp ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                        <span>Copiat</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copiază URL</span>
                      </>
                    )}
                  </button>
                </div>
                <code className="block px-3 py-2 rounded-lg bg-[#0b0917] border border-purple-900/40 text-[11px] font-mono text-purple-200 break-all">
                  {mcpEndpointUrl}
                </code>

                {backendStatus?.costGuard && (
                  <p className="text-[11px] text-purple-300/75 tabular-nums pt-1">
                    AP Cost Guard activ · Cheltuit azi:{" "}
                    <span className="font-mono">{backendStatus.costGuard.dailySpentEur} EUR</span> ·
                    Buget zilnic rămas:{" "}
                    <span className="font-mono">{backendStatus.costGuard.remainingDailyEur} EUR</span>
                  </p>
                )}
              </div>
            </div>

            {/* Open-Format Exports & AEAD Backup */}
            <div className="bg-[#120f24] border border-purple-900/40 rounded-xl p-5 flex flex-col gap-4">
              <div>
                <h4 className="text-sm font-bold text-white">
                  Export în Formate Deschise &amp; Backup Criptat
                </h4>
                <p className="text-xs text-purple-300/70 mt-0.5">
                  Independență tehnologică totală: zero vendor lock-in, export oricând fără costuri.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {WORKSPACE_EXPORT_FORMATS.map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => handleExportOpenFormat(fmt.id)}
                    className="min-h-[42px] px-3.5 rounded-lg bg-[#0b0917] border border-purple-900/50 hover:border-purple-500 text-xs text-purple-100 flex items-center justify-between gap-2 text-left"
                  >
                    <span>{fmt.label}</span>
                    <Download className="w-3.5 h-3.5 text-purple-400 shrink-0" aria-hidden="true" />
                  </button>
                ))}
              </div>

              {/* Encrypted Backup & Import */}
              <div className="border-t border-purple-900/35 pt-3.5 flex flex-col gap-2">
                <label
                  htmlFor="pkw-backup-pass"
                  className="text-xs font-medium text-purple-200 flex items-center gap-1.5"
                >
                  <Lock className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />
                  <span>Backup criptat local AEAD AES-256-GCM / Import JSON sau CRDT</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    id="pkw-backup-pass"
                    type="password"
                    value={backupPassphrase}
                    onChange={(e) => setBackupPassphrase(e.target.value)}
                    placeholder="Parolă criptare/decriptare (min. 4 caractere)"
                    className="flex-1 min-w-[180px] min-h-[40px] px-3 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={handleExportEncrypted}
                    className="min-h-[40px] px-3.5 rounded-lg border border-purple-700/60 hover:bg-purple-950/60 text-xs text-purple-100 whitespace-nowrap shrink-0"
                  >
                    Exportă Criptat
                  </button>
                  <label className="min-h-[40px] px-3.5 rounded-lg border border-purple-700/60 hover:bg-purple-950/60 text-xs text-purple-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Importă fișier</span>
                    <input
                      type="file"
                      accept=".json"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleImportFile(file);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* Transparent AFFiNE Component Selection & Legal Audit Table */}
          <div className="bg-[#120f24] border border-purple-900/40 rounded-xl p-5 flex flex-col gap-3">
            <div>
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-purple-400" aria-hidden="true" />
                <span>Audit Tehnic și Juridic Componente AFFiNE (Selecție Modulară)</span>
              </h4>
              <p className="text-xs text-purple-300/70 mt-0.5">
                Au fost integrate exclusiv componentele MIT local-first compatibile; backend-ul restricționat și monolitul Electron au fost excluse deliberat.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-purple-900/40 text-purple-300/80">
                    <th className="py-2 pr-4 font-semibold">Componentă</th>
                    <th className="py-2 pr-4 font-semibold">Pachet</th>
                    <th className="py-2 pr-4 font-semibold">Licență</th>
                    <th className="py-2 pr-4 font-semibold">Decizie</th>
                    <th className="py-2 font-semibold">Justificare</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-purple-900/25">
                  {AP_AFFINE_COMPONENT_AUDIT.map((entry) => (
                    <tr key={entry.component} className="align-top">
                      <td className="py-2.5 pr-4 font-medium text-white">{entry.component}</td>
                      <td className="py-2.5 pr-4 font-mono text-[11px] text-purple-200/85">
                        {entry.packageName}
                      </td>
                      <td className="py-2.5 pr-4 text-purple-200/85">{entry.license}</td>
                      <td
                        className={`py-2.5 pr-4 font-semibold ${
                          entry.decision === "inclus" ? "text-emerald-400" : "text-amber-300"
                        }`}
                      >
                        {entry.decision === "inclus" ? "Inclus" : "Exclus"}
                      </td>
                      <td className="py-2.5 text-purple-200/75">{entry.rationale}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
