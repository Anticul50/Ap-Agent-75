import { globalStop } from "../global-stop";
import { semanticEngine } from "../semantic/semantic-engine";
import { cosineSimilarity } from "../semantic/semantic-integration";
import { MEMORY_CONFIG } from "./memory-config";
import {
  MemoryMobileOptimizer,
  memoryMobileOptimizer,
  yieldToEventLoop,
} from "./memory-mobile";
import {
  MemoryRepository,
  memoryRepository,
} from "./memory-repository";
import type {
  CreateMemoryInput,
  MemoryCategory,
  MemoryRecord,
  MemoryValidationState,
  UpdateMemoryInput,
} from "./memory-contract";

export const MEMORY_EMBEDDING_MODEL =
  "Xenova/paraphrase-multilingual-MiniLM-L12-v2";
export const MEMORY_EMBEDDING_DIMENSIONS = 384;
export const MEMORY_EMBEDDING_BATCH_LIMIT = 8;

export interface MemoryEmbedderStatus {
  ready: boolean;
  processing: boolean;
  localInference: boolean;
  dimensions: number;
}

export interface MemoryEmbedder {
  embed(texts: string[], signal: AbortSignal): Promise<Float32Array[]>;
  getStatus(): MemoryEmbedderStatus;
}

export const defaultSemanticEmbedder: MemoryEmbedder = {
  embed(texts: string[], signal: AbortSignal) {
    return semanticEngine.embed(texts, signal);
  },
  getStatus() {
    return semanticEngine.getStatus();
  },
};

export interface MemorySemanticStatus {
  modelId: string;
  dimensions: number;
  modelAvailable: boolean;
  state: "ready" | "uninitialized" | "unavailable" | "stopped";
  lastError: string | null;
  totalRecords: number;
  indexedRecords: number;
  unindexedRecords: number;
}

export interface SemanticStoreResult {
  record: MemoryRecord;
  indexed: boolean;
  modelAvailable: boolean;
  error: string | null;
}

export interface SemanticBatchIndexResult {
  processed: number;
  indexed: number;
  failed: number;
  remainingUnindexed: number;
  modelAvailable: boolean;
  error: string | null;
}

export interface SemanticMemorySearchOptions {
  category?: MemoryCategory;
  categories?: MemoryCategory[];
  validationState?: MemoryValidationState;
  includeDeprecated?: boolean;
  limit?: number;
  minSimilarity?: number;
  maxVectorsScanned?: number;
  chunkSize?: number;
}

export interface SemanticMemoryMatch {
  record: MemoryRecord;
  similarity: number;
  modelId: string;
}

export interface SemanticMemorySearchResponse {
  query: string;
  matches: SemanticMemoryMatch[];
  searchedIndexedCount: number;
  skippedUnindexedCount: number;
  truncatedByBudget?: boolean;
  modelId: string;
  durationMs: number;
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof DOMException && error.name === "AbortError"
  ) || (error instanceof Error && error.name === "AbortError");
}

export function composeMemoryIndexText(record: Pick<MemoryRecord, "content" | "context" | "tags">): string {
  const parts = [record.content.trim()];
  if (record.context?.trim()) {
    parts.push(record.context.trim());
  }
  if (record.tags?.length) {
    parts.push(record.tags.join(", "));
  }
  return parts.join("\n").slice(0, 4000);
}

export class MemorySemanticEngine {
  private readonly repository: MemoryRepository;
  private readonly embedder: MemoryEmbedder;
  private readonly mobileOptimizer: MemoryMobileOptimizer;
  private readonly scratchVector = new Float32Array(MEMORY_EMBEDDING_DIMENSIONS);

  private modelAvailable: boolean | null = null;
  private lastError: string | null = null;

  constructor(
    repository: MemoryRepository = memoryRepository,
    embedder: MemoryEmbedder = defaultSemanticEmbedder,
    mobileOptimizer: MemoryMobileOptimizer = memoryMobileOptimizer
  ) {
    this.repository = repository;
    this.embedder = embedder;
    this.mobileOptimizer = mobileOptimizer;
  }

  private assertActive(signal: AbortSignal): void {
    signal.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP activ");
    }
  }

  private async embedTexts(
    texts: string[],
    signal: AbortSignal
  ): Promise<Float32Array[]> {
    this.assertActive(signal);
    this.mobileOptimizer.markActivity(false);

    if (!texts.length || texts.length > MEMORY_EMBEDDING_BATCH_LIMIT) {
      throw new Error("Lot invalid pentru indexare semantică");
    }

    try {
      const vectors = await this.embedder.embed(texts, signal);
      this.assertActive(signal);

      if (vectors.length !== texts.length) {
        throw new Error("Număr invalid de vectori returnați");
      }

      for (const vec of vectors) {
        if (
          !(vec instanceof Float32Array) ||
          vec.length !== MEMORY_EMBEDDING_DIMENSIONS ||
          !vec.every(Number.isFinite)
        ) {
          throw new Error("Dimensiune sau valori invalide pentru vectorul neuronal");
        }
      }

      this.modelAvailable = true;
      this.lastError = null;
      return vectors;
    } catch (error) {
      if (isAbortError(error) || globalStop.isHalted()) {
        throw error;
      }
      this.modelAvailable = false;
      this.lastError =
        error instanceof Error ? error.message : String(error);
      throw error;
    }
  }

  async generateVector(
    text: string,
    signal: AbortSignal
  ): Promise<number[]> {
    const clean = text.trim();
    if (!clean) {
      throw new Error("Text gol pentru generarea vectorului semantic");
    }
    const [vector] = await this.embedTexts([clean], signal);
    return Array.from(vector);
  }

  async createAndIndex(
    input: CreateMemoryInput,
    signal: AbortSignal
  ): Promise<SemanticStoreResult> {
    this.assertActive(signal);

    const created = await this.repository.create(input, signal);

    if (created.category === "working") {
      return {
        record: created,
        indexed: false,
        modelAvailable: this.modelAvailable ?? this.embedder.getStatus().ready,
        error: null,
      };
    }

    try {
      const vector = await this.generateVector(
        composeMemoryIndexText(created),
        signal
      );

      const indexedRecord = await this.repository.update(
        created.id,
        {
          embedding: vector,
          embeddingModel: MEMORY_EMBEDDING_MODEL,
          indexedAt: Date.now(),
        },
        signal
      );

      return {
        record: indexedRecord,
        indexed: true,
        modelAvailable: true,
        error: null,
      };
    } catch (error) {
      if (isAbortError(error) || globalStop.isHalted()) {
        throw error;
      }

      return {
        record: created,
        indexed: false,
        modelAvailable: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async updateAndReindex(
    id: string,
    patch: UpdateMemoryInput,
    signal: AbortSignal
  ): Promise<SemanticStoreResult> {
    this.assertActive(signal);

    const updated = await this.repository.update(id, patch, signal);

    try {
      const vector = await this.generateVector(
        composeMemoryIndexText(updated),
        signal
      );

      const reindexed = await this.repository.update(
        updated.id,
        {
          embedding: vector,
          embeddingModel: MEMORY_EMBEDDING_MODEL,
          indexedAt: Date.now(),
        },
        signal
      );

      return {
        record: reindexed,
        indexed: true,
        modelAvailable: true,
        error: null,
      };
    } catch (error) {
      if (isAbortError(error) || globalStop.isHalted()) {
        throw error;
      }

      return {
        record: updated,
        indexed: false,
        modelAvailable: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async indexPending(
    options: { batchSize?: number; maxRecords?: number } = {},
    signal: AbortSignal
  ): Promise<SemanticBatchIndexResult> {
    this.assertActive(signal);
    const budget = this.mobileOptimizer.getBudget();

    const batchSize = Math.max(
      1,
      Math.min(
        MEMORY_EMBEDDING_BATCH_LIMIT,
        options.batchSize ?? budget.maxSemanticBatchSize
      )
    );

    const pendingAll = await this.repository.list(
      { onlyUnindexed: true, includeDeprecated: false, omitEmbeddings: true },
      signal
    );

    const effectiveMaxRecords =
      options.maxRecords !== undefined
        ? Math.max(0, options.maxRecords)
        : budget.maxIncrementalRecordsPerPass;
    const targetList = Number.isFinite(effectiveMaxRecords)
      ? pendingAll.slice(0, effectiveMaxRecords)
      : pendingAll;

    let processed = 0;
    let indexed = 0;
    let failed = 0;
    let lastError: string | null = null;
    let available = true;

    for (let i = 0; i < targetList.length; i += batchSize) {
      this.assertActive(signal);
      const batch = targetList.slice(i, i + batchSize);
      const texts = batch.map(composeMemoryIndexText);

      try {
        const vectors = await this.embedTexts(texts, signal);

        for (let j = 0; j < batch.length; j++) {
          this.assertActive(signal);
          await this.repository.update(
            batch[j].id,
            {
              embedding: Array.from(vectors[j]),
              embeddingModel: MEMORY_EMBEDDING_MODEL,
              indexedAt: Date.now(),
            },
            signal
          );
          indexed++;
          processed++;
        }
      } catch (error) {
        if (isAbortError(error) || globalStop.isHalted()) {
          throw error;
        }
        available = false;
        failed += batch.length;
        processed += batch.length;
        lastError = error instanceof Error ? error.message : String(error);
        break;
      }

      if (i + batchSize < targetList.length) {
        await yieldToEventLoop(signal);
      }
    }

    const remaining = (
      await this.repository.list(
        { onlyUnindexed: true, includeDeprecated: false },
        signal
      )
    ).length;

    return {
      processed,
      indexed,
      failed,
      remainingUnindexed: remaining,
      modelAvailable: available,
      error: lastError,
    };
  }

  async reindexAll(
    options: { batchSize?: number; includeDeprecated?: boolean } = {},
    signal: AbortSignal
  ): Promise<SemanticBatchIndexResult> {
    this.assertActive(signal);
    const budget = this.mobileOptimizer.getBudget();

    const batchSize = Math.max(
      1,
      Math.min(
        MEMORY_EMBEDDING_BATCH_LIMIT,
        options.batchSize ?? budget.maxSemanticBatchSize
      )
    );

    const all = await this.repository.list(
      { includeDeprecated: Boolean(options.includeDeprecated), omitEmbeddings: true },
      signal
    );

    let processed = 0;
    let indexed = 0;
    let failed = 0;
    let lastError: string | null = null;
    let available = true;

    for (let i = 0; i < all.length; i += batchSize) {
      this.assertActive(signal);
      const batch = all.slice(i, i + batchSize);
      const texts = batch.map(composeMemoryIndexText);

      try {
        const vectors = await this.embedTexts(texts, signal);

        for (let j = 0; j < batch.length; j++) {
          this.assertActive(signal);
          await this.repository.update(
            batch[j].id,
            {
              embedding: Array.from(vectors[j]),
              embeddingModel: MEMORY_EMBEDDING_MODEL,
              indexedAt: Date.now(),
            },
            signal
          );
          indexed++;
          processed++;
        }
      } catch (error) {
        if (isAbortError(error) || globalStop.isHalted()) {
          throw error;
        }
        available = false;
        failed += batch.length;
        processed += batch.length;
        lastError = error instanceof Error ? error.message : String(error);
        break;
      }

      if (i + batchSize < all.length) {
        await yieldToEventLoop(signal);
      }
    }

    const remainingUnindexed = (
      await this.repository.list(
        { onlyUnindexed: true, includeDeprecated: false },
        signal
      )
    ).length;

    return {
      processed,
      indexed,
      failed,
      remainingUnindexed,
      modelAvailable: available,
      error: lastError,
    };
  }

  async searchSemantic(
    queryText: string,
    options: SemanticMemorySearchOptions = {},
    signal: AbortSignal
  ): Promise<SemanticMemorySearchResponse> {
    this.assertActive(signal);
    const budget = this.mobileOptimizer.getBudget();

    const cleanQuery = queryText.trim();
    if (!cleanQuery) {
      throw new Error("Interogarea semantică nu poate fi goală");
    }

    const started = performance.now();
    const [queryVector] = await this.embedTexts([cleanQuery], signal);

    const maxVectorsScanned = Math.max(
      1,
      options.maxVectorsScanned ?? budget.maxVectorsScanned
    );
    const chunkSize = Math.max(
      1,
      options.chunkSize ?? budget.maxVectorsPerChunk
    );

    const candidates = await this.repository.list(
      {
        category: options.category,
        validationState: options.validationState,
        includeDeprecated: options.includeDeprecated,
      },
      signal
    );

    const categorySet = options.categories?.length
      ? new Set<MemoryCategory>(options.categories)
      : null;

    const minSimilarity = options.minSimilarity ?? 0.2;
    const matches: SemanticMemoryMatch[] = [];
    let searchedIndexedCount = 0;
    let skippedUnindexedCount = 0;
    let truncatedByBudget = false;
    let processedInChunk = 0;

    for (const record of candidates) {
      if (categorySet && !categorySet.has(record.category)) {
        continue;
      }

      if (
        !Array.isArray(record.embedding) ||
        record.embedding.length !== MEMORY_EMBEDDING_DIMENSIONS
      ) {
        skippedUnindexedCount++;
        continue;
      }

      if (searchedIndexedCount >= maxVectorsScanned) {
        truncatedByBudget = true;
        break;
      }

      searchedIndexedCount++;
      processedInChunk++;

      // Reutilizăm buffer-ul scratch pentru a evita alocări Float32Array per înregistrare
      for (let k = 0; k < MEMORY_EMBEDDING_DIMENSIONS; k++) {
        this.scratchVector[k] = record.embedding[k];
      }
      const similarity = cosineSimilarity(queryVector, this.scratchVector);

      if (similarity >= minSimilarity) {
        matches.push({
          record,
          similarity,
          modelId: record.embeddingModel ?? MEMORY_EMBEDDING_MODEL,
        });
      }

      if (processedInChunk >= chunkSize) {
        processedInChunk = 0;
        await yieldToEventLoop(signal);
      }
    }

    matches.sort((a, b) => {
      if (b.similarity !== a.similarity) return b.similarity - a.similarity;
      return b.record.updatedAt - a.record.updatedAt;
    });

    const limit = Math.max(
      0,
      Math.min(
        MEMORY_CONFIG.maxSearchResults,
        options.limit ?? 10
      )
    );

    return {
      query: cleanQuery,
      matches: matches.slice(0, limit),
      searchedIndexedCount,
      skippedUnindexedCount,
      truncatedByBudget,
      modelId: MEMORY_EMBEDDING_MODEL,
      durationMs: performance.now() - started,
    };
  }

  async getStatus(signal?: AbortSignal): Promise<MemorySemanticStatus> {
    signal?.throwIfAborted();

    const stats = await this.repository.getStats(signal);
    const embedderStatus = this.embedder.getStatus();

    let state: MemorySemanticStatus["state"] = "uninitialized";
    if (globalStop.isHalted()) {
      state = "stopped";
    } else if (this.modelAvailable === false) {
      state = "unavailable";
    } else if (this.modelAvailable === true || embedderStatus.ready) {
      state = "ready";
    }

    return {
      modelId: MEMORY_EMBEDDING_MODEL,
      dimensions: MEMORY_EMBEDDING_DIMENSIONS,
      modelAvailable: this.modelAvailable ?? embedderStatus.ready,
      state,
      lastError: this.lastError,
      totalRecords: stats.totalRecords,
      indexedRecords: stats.indexedRecords,
      unindexedRecords: stats.unindexedRecords,
    };
  }
}

export const memorySemanticEngine = new MemorySemanticEngine();
