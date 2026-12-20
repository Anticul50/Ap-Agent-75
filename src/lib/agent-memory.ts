import type {
  AgentScope,
  MemoryEdge,
  MemoryItem,
  MemoryType,
} from "./agent-types";

export interface MemoryTypeMeta {
  code: string;
  id: MemoryType;
  label: string;
  description: string;
}

export const MEMORY_TYPES: MemoryTypeMeta[] = [
  { code: "01", id: "personala", label: "Personală", description: "Informații despre utilizator" },
  { code: "02", id: "conversationala", label: "Conversațională", description: "Istoricul discuțiilor" },
  { code: "03", id: "semantica", label: "Semantică", description: "Cunoștințe și concepte" },
  { code: "04", id: "episodica", label: "Episodică", description: "Experiențe și evenimente" },
  { code: "05", id: "procedurala", label: "Procedurală", description: "Cum execută sarcinile" },
  { code: "06", id: "relationala", label: "Relațională", description: "Persoane și organizații" },
  { code: "07", id: "temporala", label: "Temporală", description: "Evoluția informațiilor" },
  { code: "08", id: "strategica", label: "Strategică", description: "Viziuni și obiective" },
  { code: "09", id: "operationala", label: "Operațională", description: "Activități și proiecte" },
  { code: "10", id: "decizionala", label: "Decizională", description: "Deciziile și justificările" },
  { code: "11", id: "preferentiala", label: "Preferențială", description: "Preferințe și reguli" },
  { code: "12", id: "documentara", label: "Documentară", description: "Documente și surse" },
  { code: "13", id: "prospectiva", label: "Prospectivă", description: "Intenții și obligații viitoare" },
  { code: "14", id: "corectiva", label: "Corectivă", description: "Greșeli și corecții" },
  { code: "15", id: "inter_agent", label: "Inter-agent", description: "Informații între agenți" },
  { code: "16", id: "senzoriala", label: "Senzorială", description: "Semnale audio, vizuale și senzori" },
  { code: "17", id: "imediata", label: "Imediată", description: "Date din ultimul pas activ" },
  { code: "18", id: "de_lucru", label: "De lucru", description: "Contextul sarcinii curente" },
  { code: "19", id: "contextuala", label: "Contextuală", description: "Situația și mediul curent" },
  { code: "20", id: "de_proiect", label: "De proiect", description: "Stare, decizii și resurse pe proiect" },
  { code: "21", id: "a_erorilor", label: "A erorilor", description: "Erori întâlnite și cauze diagnosticabile" },
  { code: "22", id: "a_competentelor", label: "A competențelor", description: "Abilități și proceduri validate" },
  { code: "23", id: "termen_lung", label: "Pe termen lung", description: "Cunoștințe consolidate durabile" },
];

export const AGENT_SCOPES: AgentScope[] = [
  "AP Agent",
  "AP Hunter",
  "AP Agency",
  "AP Events",
  "AP Studio",
];

export const MEMORY_TYPE_BY_ID: Record<MemoryType, MemoryTypeMeta> = Object.fromEntries(
  MEMORY_TYPES.map((t) => [t.id, t])
) as Record<MemoryType, MemoryTypeMeta>;

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ş/g, "s")
    .replace(/ţ/g, "t")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function inferMemoryType(key: string, value: string): MemoryType {
  const hay = normalizeText(`${key} ${value}`);
  if (/\b(utilizator|nume|fondator|profil|locuieste|telefon personal|varsta)\b/.test(hay)) return "personala";
  if (/\b(obiectiv|strategie|viziune|2027|2030|plan pe termen)\b/.test(hay)) return "strategica";
  if (/\b(prefer|ton|regula|stil|limba|nu imi place|intotdeauna)\b/.test(hay)) return "preferentiala";
  if (/\b(cui|companie|firma|srl|sa|partener|director|persoana|contact|client)\b/.test(hay)) return "relationala";
  if (/\b(decizie|ales|hotarat|justificare|aprobat)\b/.test(hay)) return "decizionala";
  if (/\b(eroare|gresit|corect|rectificat|nu mai|schimbat)\b/.test(hay)) return "corectiva";
  if (/\b(defect|bug|stack|exception|crash|esuat|timeout|fail)\b/.test(hay)) return "a_erorilor";
  if (/\b(competenta|abilitate|stiu sa|certificare|skill|specializare)\b/.test(hay)) return "a_competentelor";
  if (/\b(senzor|audio|captura|ocr|camera|imagine|video|gest)\b/.test(hay)) return "senzoriala";
  if (/\b(urmeaza|viitor|deadline|termen|obligatie|planificat|saptamana viitoare)\b/.test(hay)) return "prospectiva";
  if (/\b(procedura|cum sa|pasi|flux|workflow|metoda)\b/.test(hay)) return "procedurala";
  if (/\b(lege|articol|document|pdf|sursa|anaf|standard|aps)\b/.test(hay)) return "documentara";
  if (/\b(hunter|agency|events|studio|mcp|partajat)\b/.test(hay)) return "inter_agent";
  if (/\b(proiect|milestone|livrabil)\b/.test(hay)) return "de_proiect";
  if (/\b(task|sarcina|campanie|operatiun)\b/.test(hay)) return "operationala";
  if (/\b(eveniment|intalnire|ieri|sedinta|experienta)\b/.test(hay)) return "episodica";
  if (/\b(context|situatie|locatie|mediu)\b/.test(hay)) return "contextuala";
  if (/\b(termen lung|permanent|fundamental)\b/.test(hay)) return "termen_lung";
  return "semantica";
}

export function migrateLegacyMemories(raw: any[]): MemoryItem[] {
  if (!Array.isArray(raw)) return [];
  const now = new Date().toISOString();
  return raw
    .filter((m) => m && typeof m.key === "string" && typeof m.value === "string")
    .map((m) => {
      const memoryType: MemoryType =
        m.memoryType && MEMORY_TYPE_BY_ID[m.memoryType as MemoryType]
          ? (m.memoryType as MemoryType)
          : inferMemoryType(m.key, m.value);

      const sharedWith: AgentScope[] =
        Array.isArray(m.sharedWith) && m.sharedWith.length > 0
          ? m.sharedWith
          : ["AP Agent"];

      return {
        id: String(m.id || `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
        key: m.key.trim(),
        value: m.value.trim(),
        memoryType,
        source: typeof m.source === "string" && m.source ? m.source : "Memorie locală",
        confidence: typeof m.confidence === "number" ? m.confidence : 0.9,
        priority: m.priority === 1 || m.priority === 2 || m.priority === 3 ? m.priority : 2,
        createdAt: typeof m.createdAt === "string" ? m.createdAt : now,
        updatedAt: typeof m.updatedAt === "string" ? m.updatedAt : now,
        validFrom: typeof m.validFrom === "string" ? m.validFrom : now,
        validTo: m.validTo ?? null,
        supersededBy: m.supersededBy ?? null,
        sharedWith,
        tags: Array.isArray(m.tags) ? m.tags : [],
      };
    });
}

const VECTOR_DIM = 128;

function fnv1aHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Vectorizator semantic ușor (n-grame de caractere + tokeni TF normalizați L2)
 * pentru căutare după semnificație și flexiuni în limba română fără dependențe externe.
 */
export function computeLocalEmbedding(text: string): Float32Array {
  const vec = new Float32Array(VECTOR_DIM);
  const norm = normalizeText(text);
  if (!norm) return vec;

  const tokens = norm.split(" ").filter(Boolean);
  for (const tok of tokens) {
    const idx = fnv1aHash(`w:${tok}`) % VECTOR_DIM;
    vec[idx] += 2.0;

    if (tok.length >= 3) {
      for (let i = 0; i <= tok.length - 3; i++) {
        const tri = tok.slice(i, i + 3);
        const triIdx = fnv1aHash(`g:${tri}`) % VECTOR_DIM;
        vec[triIdx] += 1.0;
      }
    }
  }

  let sumSq = 0;
  for (let i = 0; i < VECTOR_DIM; i++) {
    sumSq += vec[i]! * vec[i]!;
  }
  const mag = Math.sqrt(sumSq);
  if (mag > 0) {
    for (let i = 0; i < VECTOR_DIM; i++) {
      vec[i] = vec[i]! / mag;
    }
  }
  return vec;
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  for (let i = 0; i < VECTOR_DIM; i++) {
    dot += a[i]! * b[i]!;
  }
  return dot;
}

export interface UpsertMemoryInput {
  key: string;
  value: string;
  memoryType?: MemoryType;
  source?: string;
  priority?: 1 | 2 | 3;
  sharedWith?: AgentScope[];
  relation?: { relation: string; toLabel: string };
}

export interface UpsertMemoryOutcome {
  items: MemoryItem[];
  edges: MemoryEdge[];
  savedItem: MemoryItem;
  status: "created" | "duplicate_merged" | "contradiction_superseded";
  supersededItem?: MemoryItem;
}

/**
 * Algoritm inspirat din Mem0 + Graphiti:
 * - Detectează duplicate semantice / identice și le consolidează fără a dubla intrările.
 * - Detectează contradicții sau actualizări pe aceeași temă și păstrează istoricul temporal (validTo / supersededBy).
 */
export function upsertMemory(
  currentItems: MemoryItem[],
  currentEdges: MemoryEdge[],
  input: UpsertMemoryInput
): UpsertMemoryOutcome {
  const now = new Date().toISOString();
  const cleanKey = input.key.trim();
  const cleanValue = input.value.trim();
  const memoryType = input.memoryType || inferMemoryType(cleanKey, cleanValue);
  const sharedWith: AgentScope[] =
    input.sharedWith && input.sharedWith.length > 0 ? input.sharedWith : ["AP Agent"];
  const source = input.source || "Utilizator";
  const priority = input.priority || 2;

  const newKeyNorm = normalizeText(cleanKey);
  const newValNorm = normalizeText(cleanValue);
  const newVec = computeLocalEmbedding(`${cleanKey} ${cleanValue}`);

  const activeItems = currentItems.filter((m) => !m.validTo);

  // 1. Check exact / high-similarity duplicate
  for (const existing of activeItems) {
    const exKeyNorm = normalizeText(existing.key);
    const exValNorm = normalizeText(existing.value);
    const sameText = exKeyNorm === newKeyNorm && exValNorm === newValNorm;
    const sim = cosineSimilarity(
      newVec,
      computeLocalEmbedding(`${existing.key} ${existing.value}`)
    );

    if (sameText || (sim >= 0.89 && exKeyNorm === newKeyNorm)) {
      const merged: MemoryItem = {
        ...existing,
        value: cleanValue.length >= existing.value.length ? cleanValue : existing.value,
        updatedAt: now,
        confidence: Math.min(1, Number((existing.confidence + 0.05).toFixed(2))),
        priority: Math.min(existing.priority, priority) as 1 | 2 | 3,
        sharedWith: Array.from(new Set([...existing.sharedWith, ...sharedWith])),
      };
      return {
        items: [merged, ...currentItems.filter((m) => m.id !== existing.id)],
        edges: currentEdges,
        savedItem: merged,
        status: "duplicate_merged",
      };
    }
  }

  const newId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const newItem: MemoryItem = {
    id: newId,
    key: cleanKey,
    value: cleanValue,
    memoryType,
    source,
    confidence: 0.92,
    priority,
    createdAt: now,
    updatedAt: now,
    validFrom: now,
    validTo: null,
    supersededBy: null,
    sharedWith,
  };

  // 2. Check contradiction / temporal update on same key
  const conflicting = activeItems.find((m) => normalizeText(m.key) === newKeyNorm);
  let nextEdges = [...currentEdges];

  if (input.relation?.relation && input.relation?.toLabel) {
    nextEdges = [
      {
        id: `e-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fromId: newId,
        relation: input.relation.relation.trim(),
        toLabel: input.relation.toLabel.trim(),
        createdAt: now,
        validTo: null,
      },
      ...nextEdges,
    ];
  }

  if (conflicting) {
    const resolvedNew: MemoryItem = {
      ...newItem,
      sharedWith:
        input.sharedWith && input.sharedWith.length > 0
          ? Array.from(new Set([...conflicting.sharedWith, ...input.sharedWith]))
          : conflicting.sharedWith,
    };
    const updatedOld: MemoryItem = {
      ...conflicting,
      validTo: now,
      supersededBy: newId,
      updatedAt: now,
    };
    nextEdges = [
      {
        id: `e-sup-${Date.now()}`,
        fromId: newId,
        relation: "actualizează / înlocuiește",
        toLabel: conflicting.value.slice(0, 70),
        toId: conflicting.id,
        createdAt: now,
        validTo: null,
      },
      ...nextEdges,
    ];

    const nextItems = [
      resolvedNew,
      ...currentItems.map((m) => (m.id === conflicting.id ? updatedOld : m)),
    ];

    return {
      items: nextItems,
      edges: nextEdges,
      savedItem: resolvedNew,
      status: "contradiction_superseded",
      supersededItem: updatedOld,
    };
  }

  return {
    items: [newItem, ...currentItems],
    edges: nextEdges,
    savedItem: newItem,
    status: "created",
  };
}

export interface ConsolidationReport {
  items: MemoryItem[];
  edges: MemoryEdge[];
  mergedDuplicates: number;
  supersededConflicts: number;
  edgesCreated: number;
}

/**
 * Consolidare periodică (stil Mem0): combină duplicatele semantice active
 * și marchează conflictele nerezolvate pe aceeași cheie.
 */
export function consolidateMemories(
  currentItems: MemoryItem[],
  currentEdges: MemoryEdge[]
): ConsolidationReport {
  const now = new Date().toISOString();
  const active = currentItems.filter((m) => !m.validTo);
  const historical = currentItems.filter((m) => Boolean(m.validTo));

  const keptActive: MemoryItem[] = [];
  const nextHistorical: MemoryItem[] = [...historical];
  const nextEdges: MemoryEdge[] = [...currentEdges];

  let mergedDuplicates = 0;
  let supersededConflicts = 0;
  let edgesCreated = 0;

  for (const item of active) {
    const itemVec = computeLocalEmbedding(`${item.key} ${item.value}`);
    const itemKey = normalizeText(item.key);

    const dupIdx = keptActive.findIndex((k) => {
      if (k.memoryType !== item.memoryType) return false;
      const sim = cosineSimilarity(itemVec, computeLocalEmbedding(`${k.key} ${k.value}`));
      return sim >= 0.88;
    });

    if (dupIdx >= 0) {
      const target = keptActive[dupIdx]!;
      keptActive[dupIdx] = {
        ...target,
        value: item.value.length > target.value.length ? item.value : target.value,
        updatedAt: now,
        confidence: Math.min(1, Number((target.confidence + 0.05).toFixed(2))),
        sharedWith: Array.from(new Set([...target.sharedWith, ...item.sharedWith])),
      };
      mergedDuplicates++;
      continue;
    }

    const sameKeyIdx = keptActive.findIndex((k) => normalizeText(k.key) === itemKey);
    if (sameKeyIdx >= 0) {
      const newer = keptActive[sameKeyIdx]!;
      // Since active list is newest-first, `item` is older than `newer`
      nextHistorical.push({
        ...item,
        validTo: now,
        supersededBy: newer.id,
        updatedAt: now,
      });
      nextEdges.unshift({
        id: `e-cons-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        fromId: newer.id,
        relation: "consolidare temporală",
        toLabel: item.value.slice(0, 70),
        toId: item.id,
        createdAt: now,
        validTo: null,
      });
      supersededConflicts++;
      edgesCreated++;
      continue;
    }

    keptActive.push(item);
  }

  return {
    items: [...keptActive, ...nextHistorical],
    edges: nextEdges,
    mergedDuplicates,
    supersededConflicts,
    edgesCreated,
  };
}

export interface ScoredMemoryItem extends MemoryItem {
  score: number;
}

/**
 * Căutare hibridă: vector semantic cosine + suprapunere lexicală + prioritate + autorizare inter-agent MCP.
 */
export function searchMemories(
  items: MemoryItem[],
  query: string,
  options?: {
    memoryType?: MemoryType | "ALL";
    agentScope?: AgentScope | "ALL";
    includeHistorical?: boolean;
  }
): ScoredMemoryItem[] {
  const includeHistorical = options?.includeHistorical ?? false;
  const typeFilter = options?.memoryType && options.memoryType !== "ALL" ? options.memoryType : null;
  const scopeFilter = options?.agentScope && options.agentScope !== "ALL" ? options.agentScope : null;

  let filtered = items.filter((m) => (includeHistorical ? true : !m.validTo));
  if (typeFilter) {
    filtered = filtered.filter((m) => m.memoryType === typeFilter);
  }
  if (scopeFilter) {
    filtered = filtered.filter((m) => !Array.isArray(m.sharedWith) || m.sharedWith.includes(scopeFilter));
  }

  const qNorm = normalizeText(query || "");
  if (!qNorm) {
    return filtered
      .map((m) => ({
        ...m,
        score: (4 - (m.priority ?? 2)) * 0.2 + (m.confidence ?? 0.9) * 0.1,
      }))
      .sort(
        (a, b) =>
          (a.priority ?? 2) - (b.priority ?? 2) ||
          String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))
      );
  }

  const qVec = computeLocalEmbedding(query || "");
  const qTerms = qNorm.split(" ").filter((t) => t.length >= 2);

  return filtered
    .map((m) => {
      const hay = `${m.key || ""} ${m.value || ""} ${MEMORY_TYPE_BY_ID[m.memoryType]?.label || ""}`;
      const hayNorm = normalizeText(hay);
      const semanticScore = cosineSimilarity(qVec, computeLocalEmbedding(hay));
      const lexicalHits =
        qTerms.length > 0 ? qTerms.filter((t) => hayNorm.includes(t)).length / qTerms.length : 0;
      const priorityWeight = (4 - (m.priority ?? 2)) / 3;
      const total = 0.55 * semanticScore + 0.35 * lexicalHits + 0.1 * priorityWeight;
      return { ...m, score: Number(total.toFixed(3)) };
    })
    .filter((m) => m.score > 0.08)
    .sort((a, b) => b.score - a.score || (a.priority ?? 2) - (b.priority ?? 2));
}

/**
 * Selectează cele mai relevante amintiri active autorizate pentru conversația curentă.
 */
export function retrieveContextForTurn(
  items: MemoryItem[],
  query: string,
  agentScope: AgentScope = "AP Agent",
  limit = 12
): MemoryItem[] {
  const highPriorityCore = items.filter(
    (m) =>
      !m.validTo &&
      m.priority === 1 &&
      (!Array.isArray(m.sharedWith) || m.sharedWith.includes(agentScope))
  );
  const relevant = searchMemories(items, query, {
    agentScope,
    includeHistorical: false,
  });

  const combined: MemoryItem[] = [];
  const seen = new Set<string>();
  for (const m of [...highPriorityCore, ...relevant]) {
    if (!seen.has(m.id)) {
      seen.add(m.id);
      combined.push(m);
      if (combined.length >= limit) break;
    }
  }
  return combined;
}

/**
 * Candidați pentru căutarea după sens pe server: întâi cele găsite pe cuvinte, apoi restul
 * amintirilor active autorizate (după prioritate și noutate), până la `cap`.
 * Serverul alege dintre ei, după înțeles, cele care contează pentru replica curentă.
 */
export function candidateMemoriesForTurn(
  items: MemoryItem[],
  query: string,
  agentScope: AgentScope = "AP Agent",
  cap = 150
): MemoryItem[] {
  const first = retrieveContextForTurn(items, query, agentScope, Math.min(cap, 40));
  const seen = new Set(first.map((m) => m.id));
  const rest = items
    .filter(
      (m) =>
        !seen.has(m.id) &&
        !m.validTo &&
        (!Array.isArray(m.sharedWith) || m.sharedWith.includes(agentScope))
    )
    .sort(
      (a, b) =>
        (a.priority ?? 2) - (b.priority ?? 2) ||
        String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))
    );
  return [...first, ...rest].slice(0, cap);
}

// ---------- AES-256-GCM Backup & Restore (Web Crypto API, procesare locală) ----------

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]!);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array, usage: KeyUsage[]) {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as unknown as BufferSource,
      iterations: 100_000,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    usage
  );
}

import {
  AEAD_ENVELOPE_FORMAT,
  LEGACY_AEAD_ENVELOPE_FORMAT,
  aeadDecrypt,
  aeadEncrypt,
  type AeadEncryptedEnvelope,
} from "./aead-crypto";

export type MemoryBackupFormat =
  | typeof AEAD_ENVELOPE_FORMAT
  | typeof LEGACY_AEAD_ENVELOPE_FORMAT
  | "ap-memory-aes-gcm-v1";

export async function encryptMemoryBackup(
  payload: { items: MemoryItem[]; edges: MemoryEdge[] },
  passphrase: string,
  associatedContext = "ap-agent:persistent-memory:v2"
): Promise<string> {
  const serialized = JSON.stringify(payload);
  const envelope = await aeadEncrypt(serialized, passphrase, associatedContext);
  return JSON.stringify(envelope, null, 2);
}

export async function decryptMemoryBackup(
  rawJson: string,
  passphrase: string
): Promise<{ items: MemoryItem[]; edges: MemoryEdge[] }> {
  let parsed: any;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error("Fișierul selectat nu este un JSON valid.");
  }

  // AEAD AES-256-GCM format (accepts both ap-aead-aes256gcm-v1 and legacy google-tink-aead-aes256gcm-v1)
  if (
    parsed?.format === AEAD_ENVELOPE_FORMAT ||
    parsed?.format === LEGACY_AEAD_ENVELOPE_FORMAT
  ) {
    const plaintext = await aeadDecrypt(parsed as AeadEncryptedEnvelope, passphrase);
    const decoded = JSON.parse(plaintext);
    return {
      items: migrateLegacyMemories(decoded?.items || []),
      edges: Array.isArray(decoded?.edges) ? decoded.edges : [],
    };
  }

  // Legacy ap-memory-aes-gcm-v1 backward compatibility
  if (parsed?.format === "ap-memory-aes-gcm-v1" && parsed.salt && parsed.iv && parsed.ciphertext) {
    const salt = base64ToBytes(parsed.salt);
    const iv = base64ToBytes(parsed.iv);
    const ciphertext = base64ToBytes(parsed.ciphertext);
    const key = await deriveAesKey(passphrase, salt, ["decrypt"]);
    let plainBuffer: ArrayBuffer;
    try {
      plainBuffer = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: iv as unknown as BufferSource },
        key,
        ciphertext as unknown as BufferSource
      );
    } catch {
      throw new Error("Parolă incorectă sau fișier corupt — decriptarea a eșuat.");
    }
    const decoded = JSON.parse(new TextDecoder().decode(plainBuffer));
    return {
      items: migrateLegacyMemories(decoded?.items || []),
      edges: Array.isArray(decoded?.edges) ? decoded.edges : [],
    };
  }

  throw new Error("Format de backup nerecunoscut (este necesar formatul AEAD AES-256-GCM).");
}
