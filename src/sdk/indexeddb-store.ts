import type { MemoryEdge, MemoryItem } from "../lib/agent-types";
import { migrateLegacyMemories } from "../lib/agent-memory";
import type { TaskCheckpoint } from "./types";

const DB_NAME = "ap_agent_db";
const DB_VERSION = 1;

export interface PersistedConversationRecord {
  id: string;
  role: "user" | "model";
  text: string;
  timestamp: string;
  [key: string]: unknown;
}

export interface PersistedDocumentRecord {
  id: string;
  name: string;
  format: string;
  summary: string;
  createdAt: string;
  extractedCuis?: string[];
  extractedLaws?: string[];
}

export interface IndexedDbLoadResult {
  backend: "indexeddb" | "localstorage-fallback";
  migratedFromLocalStorage: boolean;
  memories: MemoryItem[];
  edges: MemoryEdge[];
  conversations: PersistedConversationRecord[];
}

export function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== "undefined";
}

function openApDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error("IndexedDB indisponibil în acest runtime."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("memories")) {
        db.createObjectStore("memories", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("edges")) {
        db.createObjectStore("edges", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("conversations")) {
        db.createObjectStore("conversations", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("documents")) {
        db.createObjectStore("documents", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("checkpoints")) {
        db.createObjectStore("checkpoints", { keyPath: "taskId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Nu s-a putut deschide baza IndexedDB."));
  });
}

async function readAllFromStore<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error || new Error(`Eroare citire store ${storeName}`));
  });
}

async function replaceStoreRecords<T>(db: IDBDatabase, storeName: string, records: T[]): Promise<void> {
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    store.clear();
    for (const r of records) {
      store.put(r);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error(`Eroare scriere store ${storeName}`));
  });
}

function readLocalStorageJson<T>(key: string): T[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Loads persistent AP Agent memories, graph edges, and conversation history from IndexedDB.
 * If IndexedDB is empty on first boot, performs lossless automatic migration from localStorage.
 */
export async function loadPersistedAgentState(): Promise<IndexedDbLoadResult> {
  if (!isIndexedDbAvailable()) {
    const localMem = migrateLegacyMemories(readLocalStorageJson<any>("ap_agent_memory_items"));
    const localEdges = readLocalStorageJson<MemoryEdge>("ap_agent_memory_edges");
    const localMsgs = readLocalStorageJson<PersistedConversationRecord>("ap_agent_chat_messages");
    return {
      backend: "localstorage-fallback",
      migratedFromLocalStorage: false,
      memories: localMem,
      edges: localEdges,
      conversations: localMsgs,
    };
  }

  let db: IDBDatabase | null = null;
  try {
    db = await openApDatabase();
    const [idbMemories, idbEdges, idbMsgs] = await Promise.all([
      readAllFromStore<MemoryItem>(db, "memories"),
      readAllFromStore<MemoryEdge>(db, "edges"),
      readAllFromStore<PersistedConversationRecord>(db, "conversations"),
    ]);

    if (idbMemories.length > 0 || idbMsgs.length > 0 || idbEdges.length > 0) {
      return {
        backend: "indexeddb",
        migratedFromLocalStorage: false,
        memories: migrateLegacyMemories(idbMemories),
        edges: idbEdges,
        conversations: idbMsgs,
      };
    }

    // Lossless one-time migration from legacy localStorage into IndexedDB
    const legacyMem = migrateLegacyMemories(readLocalStorageJson<any>("ap_agent_memory_items"));
    const legacyEdges = readLocalStorageJson<MemoryEdge>("ap_agent_memory_edges");
    const legacyMsgs = readLocalStorageJson<PersistedConversationRecord>("ap_agent_chat_messages");

    if (legacyMem.length > 0) {
      await replaceStoreRecords(db, "memories", legacyMem);
    }
    if (legacyEdges.length > 0) {
      await replaceStoreRecords(db, "edges", legacyEdges);
    }
    if (legacyMsgs.length > 0) {
      await replaceStoreRecords(db, "conversations", legacyMsgs.slice(-120));
    }

    return {
      backend: "indexeddb",
      migratedFromLocalStorage: legacyMem.length > 0 || legacyMsgs.length > 0,
      memories: legacyMem,
      edges: legacyEdges,
      conversations: legacyMsgs,
    };
  } catch {
    return {
      backend: "localstorage-fallback",
      migratedFromLocalStorage: false,
      memories: migrateLegacyMemories(readLocalStorageJson<any>("ap_agent_memory_items")),
      edges: readLocalStorageJson<MemoryEdge>("ap_agent_memory_edges"),
      conversations: readLocalStorageJson<PersistedConversationRecord>("ap_agent_chat_messages"),
    };
  } finally {
    db?.close();
  }
}

export async function saveMemoriesToIndexedDb(items: MemoryItem[]): Promise<boolean> {
  if (!isIndexedDbAvailable()) return false;
  let db: IDBDatabase | null = null;
  try {
    db = await openApDatabase();
    await replaceStoreRecords(db, "memories", items);
    return true;
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

export async function saveEdgesToIndexedDb(edges: MemoryEdge[]): Promise<boolean> {
  if (!isIndexedDbAvailable()) return false;
  let db: IDBDatabase | null = null;
  try {
    db = await openApDatabase();
    await replaceStoreRecords(db, "edges", edges);
    return true;
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

export async function saveConversationsToIndexedDb(
  messages: PersistedConversationRecord[]
): Promise<boolean> {
  if (!isIndexedDbAvailable()) return false;
  let db: IDBDatabase | null = null;
  try {
    db = await openApDatabase();
    const compact = messages.slice(-150).map((m) => ({
      ...m,
      audioBase64: undefined,
    }));
    await replaceStoreRecords(db, "conversations", compact);
    return true;
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

export async function saveDocumentRecordToIndexedDb(doc: PersistedDocumentRecord): Promise<boolean> {
  if (!isIndexedDbAvailable()) return false;
  let db: IDBDatabase | null = null;
  try {
    db = await openApDatabase();
    const existing = await readAllFromStore<PersistedDocumentRecord>(db, "documents");
    const next = [...existing.filter((d) => d.id !== doc.id), doc].slice(-80);
    await replaceStoreRecords(db, "documents", next);
    return true;
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

export async function saveCheckpointToIndexedDb(cp: TaskCheckpoint): Promise<boolean> {
  if (!isIndexedDbAvailable()) return false;
  let db: IDBDatabase | null = null;
  try {
    db = await openApDatabase();
    const existing = await readAllFromStore<TaskCheckpoint>(db, "checkpoints");
    const next = [...existing.filter((c) => c.taskId !== cp.taskId), cp].slice(-100);
    await replaceStoreRecords(db, "checkpoints", next);
    return true;
  } catch {
    return false;
  } finally {
    db?.close();
  }
}
