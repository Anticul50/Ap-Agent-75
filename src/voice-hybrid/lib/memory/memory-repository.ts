import { globalStop } from "../global-stop";
import { MEMORY_CONFIG } from "./memory-config";
import {
  MemoryDatabase,
  memoryDatabase,
  requestToPromise,
} from "./memory-database";
import {
  MEMORY_CATEGORIES,
  MEMORY_SOURCES,
  MEMORY_VALIDATION_STATES,
  buildMemoryRecord,
  normalizeMemoryText,
  sanitizeConfidence,
  sanitizeEmbedding,
  sanitizeTags,
} from "./memory-schema";
import type {
  CreateMemoryInput,
  MemoryCategory,
  MemoryDatabaseStats,
  MemoryListOptions,
  MemoryMetadataEntry,
  MemoryRecord,
  MemorySearchQuery,
  MemorySearchResult,
  UpdateMemoryInput,
} from "./memory-contract";

export class MemoryRepository {
  private readonly db: MemoryDatabase;

  constructor(database: MemoryDatabase = memoryDatabase) {
    this.db = database;
  }

  private assertActive(signal?: AbortSignal): void {
    signal?.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP activ");
    }
  }

  async initialize(signal?: AbortSignal): Promise<void> {
    this.assertActive(signal);
    await this.db.open(undefined, signal);
  }

  async create(
    input: CreateMemoryInput,
    signal?: AbortSignal
  ): Promise<MemoryRecord> {
    this.assertActive(signal);
    const record = buildMemoryRecord(input);

    await this.db.runTransaction(
      MEMORY_CONFIG.stores.memories,
      "readwrite",
      async (_tx, getStore) => {
        const store = getStore(MEMORY_CONFIG.stores.memories);
        const existing = await requestToPromise(store.get(record.id));
        if (existing) {
          throw new Error(`Înregistrarea cu id ${record.id} există deja`);
        }
        await requestToPromise(store.add(record));
      },
      signal
    );

    return structuredClone(record);
  }

  async getById(
    id: string,
    signal?: AbortSignal
  ): Promise<MemoryRecord | null> {
    this.assertActive(signal);
    if (!id.trim()) return null;

    const record = await this.db.runTransaction<MemoryRecord | undefined>(
      MEMORY_CONFIG.stores.memories,
      "readonly",
      (_tx, getStore) => {
        const store = getStore(MEMORY_CONFIG.stores.memories);
        return requestToPromise(store.get(id));
      },
      signal
    );

    return record ? structuredClone(record) : null;
  }

  async update(
    id: string,
    patch: UpdateMemoryInput,
    signal?: AbortSignal
  ): Promise<MemoryRecord> {
    this.assertActive(signal);
    if (!id.trim()) {
      throw new Error("Identificator memorie invalid");
    }

    const updated = await this.db.runTransaction<MemoryRecord>(
      MEMORY_CONFIG.stores.memories,
      "readwrite",
      async (_tx, getStore) => {
        const store = getStore(MEMORY_CONFIG.stores.memories);
        const current = (await requestToPromise(
          store.get(id)
        )) as MemoryRecord | undefined;

        if (!current) {
          throw new Error(`Memoria ${id} nu a fost găsită`);
        }

        const nextContent =
          patch.content !== undefined
            ? patch.content.trim()
            : current.content;
        if (!nextContent) {
          throw new Error("Conținutul memoriei nu poate fi gol");
        }
        if (nextContent.length > MEMORY_CONFIG.maxContentLength) {
          throw new Error(
            `Conținutul depășește limita de ${MEMORY_CONFIG.maxContentLength} caractere`
          );
        }

        if (
          patch.category !== undefined &&
          !MEMORY_CATEGORIES.includes(patch.category)
        ) {
          throw new Error(`Categorie de memorie invalidă: ${patch.category}`);
        }

        if (
          patch.source !== undefined &&
          !MEMORY_SOURCES.includes(patch.source)
        ) {
          throw new Error(`Sursă de memorie invalidă: ${patch.source}`);
        }

        if (
          patch.validationState !== undefined &&
          !MEMORY_VALIDATION_STATES.includes(patch.validationState)
        ) {
          throw new Error(
            `Stare de validare invalidă: ${patch.validationState}`
          );
        }

        const textChanged =
          nextContent !== current.content ||
          (patch.context !== undefined &&
            patch.context.trim().slice(0, MEMORY_CONFIG.maxContextLength) !==
              current.context) ||
          patch.tags !== undefined;
        const embeddingProvided = patch.embedding !== undefined;
        const nextEmbedding = embeddingProvided
          ? sanitizeEmbedding(patch.embedding)
          : textChanged
            ? undefined
            : current.embedding;

        const now = Math.max(Date.now(), current.updatedAt + 1);

        const nextRecord: MemoryRecord = {
          ...current,
          content: nextContent,
          category: patch.category ?? current.category,
          source: patch.source ?? current.source,
          context:
            patch.context !== undefined
              ? patch.context.trim().slice(0, MEMORY_CONFIG.maxContextLength)
              : current.context,
          confidence:
            patch.confidence !== undefined
              ? sanitizeConfidence(patch.confidence)
              : current.confidence,
          validationState: patch.validationState ?? current.validationState,
          tags:
            patch.tags !== undefined ? sanitizeTags(patch.tags) : current.tags,
          embedding: nextEmbedding,
          embeddingModel: embeddingProvided
            ? patch.embeddingModel
            : textChanged
              ? undefined
              : current.embeddingModel,
          indexedAt:
            patch.indexedAt !== undefined
              ? patch.indexedAt
              : embeddingProvided
                ? now
                : textChanged
                  ? null
                  : current.indexedAt ?? null,
          supersededBy:
            patch.supersededBy !== undefined
              ? patch.supersededBy
              : current.supersededBy ?? null,
          relatedIds:
            patch.relatedIds !== undefined
              ? Array.from(new Set(patch.relatedIds))
              : current.relatedIds ?? [],
          sensitive:
            patch.sensitive !== undefined
              ? Boolean(patch.sensitive)
              : Boolean(current.sensitive),
          updatedAt: now,
        };

        await requestToPromise(store.put(nextRecord));
        return nextRecord;
      },
      signal
    );

    return structuredClone(updated);
  }

  async delete(id: string, signal?: AbortSignal): Promise<boolean> {
    this.assertActive(signal);
    if (!id.trim()) return false;

    return this.db.runTransaction<boolean>(
      MEMORY_CONFIG.stores.memories,
      "readwrite",
      async (_tx, getStore) => {
        const store = getStore(MEMORY_CONFIG.stores.memories);
        const existing = await requestToPromise(store.get(id));
        if (!existing) return false;
        await requestToPromise(store.delete(id));
        return true;
      },
      signal
    );
  }

  async clear(signal?: AbortSignal): Promise<void> {
    this.assertActive(signal);
    await this.db.runTransaction(
      MEMORY_CONFIG.stores.memories,
      "readwrite",
      async (_tx, getStore) => {
        const store = getStore(MEMORY_CONFIG.stores.memories);
        await requestToPromise(store.clear());
      },
      signal
    );
  }

  async deleteByCategory(
    category: MemoryCategory,
    signal?: AbortSignal
  ): Promise<number> {
    this.assertActive(signal);
    if (!MEMORY_CATEGORIES.includes(category)) {
      throw new Error(`Categorie de memorie invalidă: ${String(category)}`);
    }

    return this.db.runTransaction<number>(
      MEMORY_CONFIG.stores.memories,
      "readwrite",
      (_tx, getStore) => {
        const store = getStore(MEMORY_CONFIG.stores.memories);
        const range =
          typeof IDBKeyRange !== "undefined"
            ? IDBKeyRange.only(category)
            : category;

        return new Promise<number>((resolve, reject) => {
          let deletedCount = 0;
          const req = store.index("by_category").openCursor(range);
          req.onsuccess = () => {
            const cursor = req.result;
            if (!cursor) {
              resolve(deletedCount);
              return;
            }
            const delReq = cursor.delete();
            delReq.onsuccess = () => {
              deletedCount++;
              cursor.continue();
            };
            delReq.onerror = () =>
              reject(delReq.error ?? new Error("Eroare la ștergerea categoriei"));
          };
          req.onerror = () =>
            reject(req.error ?? new Error("Eroare la parcurgerea categoriei"));
        });
      },
      signal
    );
  }

  async list(
    options: MemoryListOptions = {},
    signal?: AbortSignal
  ): Promise<MemoryRecord[]> {
    this.assertActive(signal);

    const records = await this.db.runTransaction<MemoryRecord[]>(
      MEMORY_CONFIG.stores.memories,
      "readonly",
      (_tx, getStore) => {
        const store = getStore(MEMORY_CONFIG.stores.memories);

        return new Promise<MemoryRecord[]>((resolve, reject) => {
          const items: MemoryRecord[] = [];
          const categoryRange =
            options.category && typeof IDBKeyRange !== "undefined"
              ? IDBKeyRange.only(options.category)
              : options.category;
          const source = categoryRange
            ? store.index("by_category").openCursor(categoryRange, "prev")
            : store.index("by_updatedAt").openCursor(null, "prev");

          let scanned = 0;
          const maxScan =
            options.maxScan !== undefined && options.maxScan > 0
              ? Math.floor(options.maxScan)
              : Infinity;

          source.onsuccess = () => {
            const cursor = source.result;
            if (!cursor || scanned >= maxScan) {
              resolve(items);
              return;
            }
            scanned++;

            const record = cursor.value as MemoryRecord;
            let match = true;

            if (
              !options.includeDeprecated &&
              record.validationState === "deprecated"
            ) {
              match = false;
            }
            if (
              match &&
              options.validationState &&
              record.validationState !== options.validationState
            ) {
              match = false;
            }
            if (match && options.source && record.source !== options.source) {
              match = false;
            }
            if (
              match &&
              options.onlyUnindexed &&
              Array.isArray(record.embedding) &&
              record.embedding.length > 0
            ) {
              match = false;
            }
            if (
              match &&
              options.fromTimestamp !== undefined &&
              record.createdAt < options.fromTimestamp
            ) {
              match = false;
            }
            if (
              match &&
              options.toTimestamp !== undefined &&
              record.createdAt > options.toTimestamp
            ) {
              match = false;
            }

            if (match) {
              if (options.omitEmbeddings) {
                const { embedding: _omitted, ...rest } = record;
                items.push(structuredClone(rest) as MemoryRecord);
              } else {
                items.push(structuredClone(record));
              }
            }

            cursor.continue();
          };

          source.onerror = () =>
            reject(source.error ?? new Error("Eroare la listarea memoriei"));
        });
      },
      signal
    );

    records.sort((a, b) => b.updatedAt - a.updatedAt);

    const offset = Math.max(0, options.offset ?? 0);
    const limit =
      options.limit !== undefined
        ? Math.max(0, options.limit)
        : records.length;

    return records.slice(offset, offset + limit);
  }

  async search(
    query: MemorySearchQuery,
    signal?: AbortSignal
  ): Promise<MemorySearchResult[]> {
    this.assertActive(signal);

    const all = await this.list(
      {
        category: query.category,
        validationState: query.validationState,
        source: query.source,
        includeDeprecated: query.includeDeprecated,
        fromTimestamp: query.fromTimestamp,
        toTimestamp: query.toTimestamp,
        omitEmbeddings: query.omitEmbeddings,
      },
      signal
    );

    const normalizedQuery = query.text ? normalizeMemoryText(query.text) : "";
    const terms = normalizedQuery
      ? normalizedQuery.split(" ").filter(Boolean)
      : [];
    const requiredTags = sanitizeTags(query.tags).map(tag =>
      normalizeMemoryText(tag)
    );
    const categorySet = query.categories?.length
      ? new Set<MemoryCategory>(query.categories)
      : null;

    const results: MemorySearchResult[] = [];

    for (const record of all) {
      if (categorySet && !categorySet.has(record.category)) {
        continue;
      }

      const normalizedTags = record.tags.map(tag => normalizeMemoryText(tag));
      if (
        requiredTags.length > 0 &&
        !requiredTags.every(tag => normalizedTags.includes(tag))
      ) {
        continue;
      }

      if (terms.length === 0) {
        results.push({
          record,
          score: record.confidence,
          matchedBy: requiredTags.length > 0 ? "tag" : "filter",
        });
        continue;
      }

      const normContent = normalizeMemoryText(record.content);
      const normContext = normalizeMemoryText(record.context);
      const normTagText = normalizedTags.join(" ");

      let matchedTerms = 0;
      let score = 0;

      if (normContent.includes(normalizedQuery)) {
        score += 2.5;
      }

      for (const term of terms) {
        let hit = false;
        if (normContent.includes(term)) {
          score += 1.0;
          hit = true;
        }
        if (normTagText.includes(term)) {
          score += 0.8;
          hit = true;
        }
        if (normContext.includes(term)) {
          score += 0.5;
          hit = true;
        }
        if (hit) matchedTerms++;
      }

      if (matchedTerms > 0) {
        const coverage = matchedTerms / terms.length;
        results.push({
          record,
          score: score * coverage + record.confidence * 0.25,
          matchedBy: "text",
        });
      }
    }

    results.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.record.updatedAt - a.record.updatedAt;
    });

    const limit = Math.max(
      0,
      Math.min(
        MEMORY_CONFIG.maxSearchResults,
        query.limit ?? MEMORY_CONFIG.maxSearchResults
      )
    );

    return results.slice(0, limit);
  }

  async count(
    category?: MemoryCategory,
    signal?: AbortSignal
  ): Promise<number> {
    this.assertActive(signal);

    return this.db.runTransaction<number>(
      MEMORY_CONFIG.stores.memories,
      "readonly",
      (_tx, getStore) => {
        const store = getStore(MEMORY_CONFIG.stores.memories);
        if (category) {
          const range =
            typeof IDBKeyRange !== "undefined"
              ? IDBKeyRange.only(category)
              : category;
          return requestToPromise(
            store.index("by_category").count(range)
          );
        }
        return requestToPromise(store.count());
      },
      signal
    );
  }

  async getStats(signal?: AbortSignal): Promise<MemoryDatabaseStats> {
    this.assertActive(signal);

    const byCategory = Object.fromEntries(
      MEMORY_CATEGORIES.map(category => [category, 0])
    ) as Record<MemoryCategory, number>;

    const { totalRecords, indexedRecords } = await this.db.runTransaction<{
      totalRecords: number;
      indexedRecords: number;
    }>(
      MEMORY_CONFIG.stores.memories,
      "readonly",
      (_tx, getStore) => {
        const store = getStore(MEMORY_CONFIG.stores.memories);
        return new Promise((resolve, reject) => {
          let total = 0;
          let indexed = 0;
          const req = store.openCursor();
          req.onsuccess = () => {
            const cursor = req.result;
            if (!cursor) {
              resolve({ totalRecords: total, indexedRecords: indexed });
              return;
            }
            const record = cursor.value as MemoryRecord;
            total++;
            byCategory[record.category] = (byCategory[record.category] ?? 0) + 1;
            if (Array.isArray(record.embedding) && record.embedding.length > 0) {
              indexed++;
            }
            cursor.continue();
          };
          req.onerror = () =>
            reject(req.error ?? new Error("Eroare la calcularea statisticilor"));
        });
      },
      signal
    );

    return {
      databaseName: this.db.getName(),
      schemaVersion: this.db.getVersion() ?? this.db.getTargetVersion(),
      totalRecords,
      indexedRecords,
      unindexedRecords: totalRecords - indexedRecords,
      byCategory,
    };
  }

  async getMetadata<T = unknown>(
    key: string,
    signal?: AbortSignal
  ): Promise<MemoryMetadataEntry | null> {
    this.assertActive(signal);
    if (!key.trim()) return null;

    const entry = await this.db.runTransaction<
      (MemoryMetadataEntry & { value: T }) | undefined
    >(
      MEMORY_CONFIG.stores.metadata,
      "readonly",
      (_tx, getStore) => {
        const store = getStore(MEMORY_CONFIG.stores.metadata);
        return requestToPromise(store.get(key));
      },
      signal
    );

    return entry ? structuredClone(entry) : null;
  }

  async setMetadata(
    key: string,
    value: unknown,
    signal?: AbortSignal
  ): Promise<MemoryMetadataEntry> {
    this.assertActive(signal);
    if (!key.trim()) {
      throw new Error("Cheie metadata invalidă");
    }

    const entry: MemoryMetadataEntry = {
      key: key.trim(),
      value,
      updatedAt: Date.now(),
    };

    await this.db.runTransaction(
      MEMORY_CONFIG.stores.metadata,
      "readwrite",
      async (_tx, getStore) => {
        const store = getStore(MEMORY_CONFIG.stores.metadata);
        await requestToPromise(store.put(entry));
      },
      signal
    );

    return structuredClone(entry);
  }
}

export const memoryRepository = new MemoryRepository();
