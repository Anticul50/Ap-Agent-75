import { MEMORY_CONFIG } from "./memory-config";
import type {
  CreateMemoryInput,
  MemoryCategory,
  MemoryRecord,
  MemorySource,
  MemoryValidationState,
} from "./memory-contract";

export const MEMORY_CATEGORIES: readonly MemoryCategory[] = [
  "episodic",
  "semantic",
  "personal",
  "working",
  "project",
  "procedural",
  "decision",
] as const;

export const MEMORY_VALIDATION_STATES: readonly MemoryValidationState[] = [
  "unverified",
  "user-confirmed",
  "system-inferred",
  "disputed",
  "deprecated",
] as const;

export const MEMORY_SOURCES: readonly MemorySource[] = [
  "user-explicit",
  "conversation",
  "voice-transcript",
  "import-json",
  "system",
] as const;

export const SCHEMA_VERSION_METADATA_KEY = "schema.migration";

export function normalizeMemoryText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function ensureIndex(
  store: IDBObjectStore,
  name: string,
  keyPath: string | string[],
  options?: IDBIndexParameters
): void {
  if (!store.indexNames.contains(name)) {
    store.createIndex(name, keyPath, options);
  }
}

export function applyMemoryMigrations(
  db: IDBDatabase,
  tx: IDBTransaction,
  oldVersion: number,
  newVersion: number
): void {
  let memoriesStore: IDBObjectStore;

  if (oldVersion < 1) {
    if (!db.objectStoreNames.contains(MEMORY_CONFIG.stores.memories)) {
      memoriesStore = db.createObjectStore(MEMORY_CONFIG.stores.memories, {
        keyPath: "id",
      });
    } else {
      memoriesStore = tx.objectStore(MEMORY_CONFIG.stores.memories);
    }

    ensureIndex(memoriesStore, "by_category", "category", { unique: false });
    ensureIndex(memoriesStore, "by_createdAt", "createdAt", { unique: false });
    ensureIndex(memoriesStore, "by_updatedAt", "updatedAt", { unique: false });
    ensureIndex(memoriesStore, "by_validationState", "validationState", {
      unique: false,
    });
    ensureIndex(memoriesStore, "by_source", "source", { unique: false });
    ensureIndex(memoriesStore, "by_indexedAt", "indexedAt", { unique: false });
  } else {
    memoriesStore = tx.objectStore(MEMORY_CONFIG.stores.memories);
  }

  if (oldVersion < 2 && newVersion >= 2) {
    ensureIndex(memoriesStore, "by_tags", "tags", {
      unique: false,
      multiEntry: true,
    });
    ensureIndex(
      memoriesStore,
      "by_category_updatedAt",
      ["category", "updatedAt"],
      { unique: false }
    );

    const metadataStore = db.objectStoreNames.contains(
      MEMORY_CONFIG.stores.metadata
    )
      ? tx.objectStore(MEMORY_CONFIG.stores.metadata)
      : db.createObjectStore(MEMORY_CONFIG.stores.metadata, {
          keyPath: "key",
        });

    metadataStore.put({
      key: SCHEMA_VERSION_METADATA_KEY,
      value: {
        fromVersion: oldVersion,
        toVersion: newVersion,
        migratedAt: Date.now(),
      },
      updatedAt: Date.now(),
    });
  }
}

export function sanitizeConfidence(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return MEMORY_CONFIG.defaultConfidence;
  }
  return Math.max(0, Math.min(1, value));
}

export function sanitizeTags(tags: string[] | undefined): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const clean: string[] = [];

  for (const tag of tags) {
    if (typeof tag !== "string") continue;
    const trimmed = tag.trim();
    if (!trimmed) continue;
    const key = normalizeMemoryText(trimmed);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    clean.push(trimmed.slice(0, 64));
    if (clean.length >= MEMORY_CONFIG.maxTagsPerRecord) break;
  }

  return clean;
}

export function sanitizeEmbedding(
  embedding: number[] | undefined
): number[] | undefined {
  if (!Array.isArray(embedding) || embedding.length === 0) {
    return undefined;
  }
  if (!embedding.every(value => typeof value === "number" && Number.isFinite(value))) {
    throw new Error("Vector de embedding invalid");
  }
  return [...embedding];
}

export function buildMemoryRecord(input: CreateMemoryInput): MemoryRecord {
  const content = typeof input.content === "string" ? input.content.trim() : "";
  if (!content) {
    throw new Error("Conținutul memoriei nu poate fi gol");
  }
  if (content.length > MEMORY_CONFIG.maxContentLength) {
    throw new Error(
      `Conținutul depășește limita de ${MEMORY_CONFIG.maxContentLength} caractere`
    );
  }
  if (!MEMORY_CATEGORIES.includes(input.category)) {
    throw new Error(`Categorie de memorie invalidă: ${String(input.category)}`);
  }

  const source: MemorySource = input.source ?? "user-explicit";
  if (!MEMORY_SOURCES.includes(source)) {
    throw new Error(`Sursă de memorie invalidă: ${String(source)}`);
  }

  const validationState: MemoryValidationState =
    input.validationState ?? "unverified";
  if (!MEMORY_VALIDATION_STATES.includes(validationState)) {
    throw new Error(
      `Stare de validare invalidă: ${String(validationState)}`
    );
  }

  const now = Date.now();
  const createdAt =
    typeof input.createdAt === "number" && Number.isFinite(input.createdAt)
      ? input.createdAt
      : now;
  const updatedAt =
    typeof input.updatedAt === "number" && Number.isFinite(input.updatedAt)
      ? Math.max(createdAt, input.updatedAt)
      : createdAt;

  const context =
    typeof input.context === "string"
      ? input.context.trim().slice(0, MEMORY_CONFIG.maxContextLength)
      : "";

  const embedding = sanitizeEmbedding(input.embedding);

  return {
    id: input.id?.trim() || crypto.randomUUID(),
    content,
    category: input.category,
    source,
    createdAt,
    updatedAt,
    context,
    confidence: sanitizeConfidence(input.confidence),
    validationState,
    tags: sanitizeTags(input.tags),
    embedding,
    embeddingModel: embedding ? input.embeddingModel : undefined,
    indexedAt: embedding ? (input.indexedAt ?? updatedAt) : (input.indexedAt ?? null),
    supersededBy: input.supersededBy ?? null,
    relatedIds: Array.isArray(input.relatedIds)
      ? Array.from(new Set(input.relatedIds.filter(id => typeof id === "string" && id.trim())))
      : [],
    sensitive:
      Boolean(input.sensitive) ||
      detectSensitiveInformation(content).isSensitive ||
      detectSensitiveInformation(context).isSensitive,
  };
}

export interface SensitiveDetectionResult {
  isSensitive: boolean;
  reasons: string[];
}

const SENSITIVE_RULES: { label: string; pattern: RegExp }[] = [
  { label: "api-key-or-token", pattern: /\b(?:sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z\-_]{20,}|ghp_[A-Za-z0-9]{20,})\b/g },
  { label: "bearer-token", pattern: /\bBearer\s+[A-Za-z0-9\-._~+/]{12,}=*/gi },
  { label: "iban", pattern: /\bRO\d{2}[A-Z]{4}[A-Z0-9]{16}\b|\b[A-Z]{2}\d{2}[A-Z0-9]{12,26}\b/g },
  { label: "cnp", pattern: /\b[1-8]\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{6}\b/g },
  { label: "payment-card", pattern: /\b(?:\d[ -]*?){13,19}\b/g },
  {
    label: "password-or-pin",
    pattern: /(?:parola(?:\s+mea)?|password|cod(?:ul)?\s*pin|cheia\s+(?:privată|privata|secretă|secreta|api))\s*(?:este|:|=)\s*[^\s,;]+/gi,
  },
];

export function detectSensitiveInformation(
  text: string
): SensitiveDetectionResult {
  const reasons: string[] = [];
  if (!text) return { isSensitive: false, reasons };

  for (const rule of SENSITIVE_RULES) {
    rule.pattern.lastIndex = 0;
    if (rule.pattern.test(text)) {
      reasons.push(rule.label);
    }
  }

  return {
    isSensitive: reasons.length > 0,
    reasons,
  };
}

export function redactSensitiveInformation(text: string): string {
  let redacted = text;
  for (const rule of SENSITIVE_RULES) {
    rule.pattern.lastIndex = 0;
    redacted = redacted.replace(rule.pattern, "[DATE SENSIBILE PROTEJATE]");
  }
  return redacted;
}

