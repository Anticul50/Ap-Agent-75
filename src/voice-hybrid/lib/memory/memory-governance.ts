import { globalStop } from "../global-stop";
import {
  type MemoryCategorySuite,
  createMemoryCategories,
  memoryCategories,
} from "./memory-categories";
import {
  MemoryContextBridge,
  memoryContextBridge,
} from "./memory-context-bridge";
import {
  MemoryIntelligenceEngine,
  memoryIntelligence,
} from "./memory-intelligence";
import {
  MemoryRepository,
  memoryRepository,
} from "./memory-repository";
import {
  MEMORY_CATEGORIES,
  MEMORY_SOURCES,
  MEMORY_VALIDATION_STATES,
  detectSensitiveInformation,
  normalizeMemoryText,
  redactSensitiveInformation,
} from "./memory-schema";
import {
  MEMORY_EMBEDDING_DIMENSIONS,
  MemorySemanticEngine,
  memorySemanticEngine,
} from "./memory-semantic";
import type {
  CreateMemoryInput,
  MemoryCategory,
  MemoryDatabaseStats,
  MemoryRecord,
  MemorySource,
  MemoryValidationState,
  UpdateMemoryInput,
} from "./memory-contract";

export const MEMORY_EXPORT_FORMAT = "ap-voice-memory-export" as const;
export const MEMORY_EXPORT_VERSION = 1 as const;

export interface MemoryConsultationOptions {
  category?: MemoryCategory;
  validationState?: MemoryValidationState;
  includeDeprecated?: boolean;
  includeWorking?: boolean;
  onlySensitive?: boolean;
  maskSensitive?: boolean;
  searchText?: string;
  limit?: number;
}

export interface MemoryConsultationResult {
  records: MemoryRecord[];
  workingRecords: MemoryRecord[];
  stats: MemoryDatabaseStats;
  autoMemorizeAuthorized: boolean;
}

export interface MemoryCorrectionInput extends UpdateMemoryInput {
  reindexSemantically?: boolean;
}

export interface MemoryExportOptions {
  includeSensitive?: boolean;
  includeDeprecated?: boolean;
  includeEmbeddings?: boolean;
  categories?: MemoryCategory[];
}

export interface MemoryExportPayload {
  format: typeof MEMORY_EXPORT_FORMAT;
  version: typeof MEMORY_EXPORT_VERSION;
  exportedAt: number;
  autoMemorizeAuthorized: boolean;
  excludedSensitiveCount: number;
  records: MemoryRecord[];
}

export interface MemoryImportOptions {
  mode?: "merge" | "replace";
  confirmReplace?: boolean;
  preserveOriginalSource?: boolean;
  preserveSensitiveFlag?: boolean;
}

export interface MemoryImportResult {
  imported: number;
  skippedDuplicates: number;
  invalidCount: number;
  errors: string[];
}

export interface PurgeAllMemoryOptions {
  confirmedByUser: boolean;
  clearWorkingMemory?: boolean;
}

export interface PurgeAllMemoryResult {
  purgedPersistentCount: number;
  purgedWorkingCount: number;
  autoMemorizeReset: boolean;
}

export class MemoryGovernanceEngine {
  private readonly repository: MemoryRepository;
  private readonly categories: MemoryCategorySuite;
  private readonly semantic: MemorySemanticEngine;
  private readonly intelligence: MemoryIntelligenceEngine;
  private readonly bridge: MemoryContextBridge;

  constructor(deps: {
    repository?: MemoryRepository;
    categories?: MemoryCategorySuite;
    semantic?: MemorySemanticEngine;
    intelligence?: MemoryIntelligenceEngine;
    bridge?: MemoryContextBridge;
  } = {}) {
    this.repository = deps.repository ?? memoryRepository;
    this.categories =
      deps.categories ?? createMemoryCategories(this.repository);
    this.semantic = deps.semantic ?? memorySemanticEngine;
    this.intelligence = deps.intelligence ?? memoryIntelligence;
    this.bridge =
      deps.bridge ??
      new MemoryContextBridge({
        repository: this.repository,
        categories: this.categories,
        semantic: this.semantic,
        intelligence: this.intelligence,
      });
  }

  private assertActive(signal?: AbortSignal): void {
    signal?.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP activ");
    }
  }

  private maskRecordIfNeeded(
    record: MemoryRecord,
    maskSensitive: boolean
  ): MemoryRecord {
    if (!maskSensitive || !record.sensitive) {
      return record;
    }
    const redactedContent = redactSensitiveInformation(record.content);
    const contentChanged = redactedContent !== record.content;
    return {
      ...record,
      content: contentChanged
        ? redactedContent
        : "[INFORMAȚIE SENSIBILĂ PROTEJATĂ]",
      context: record.context
        ? redactSensitiveInformation(record.context)
        : "",
    };
  }

  async consultMemory(
    options: MemoryConsultationOptions = {},
    signal?: AbortSignal
  ): Promise<MemoryConsultationResult> {
    this.assertActive(signal);

    const maskSensitive = Boolean(options.maskSensitive);
    let records = options.searchText?.trim()
      ? (
          await this.repository.search(
            {
              text: options.searchText.trim(),
              category:
                options.category && options.category !== "working"
                  ? options.category
                  : undefined,
              validationState: options.validationState,
              includeDeprecated: options.includeDeprecated ?? true,
              limit: options.limit,
            },
            signal
          )
        ).map(hit => hit.record)
      : await this.repository.list(
          {
            category:
              options.category && options.category !== "working"
                ? options.category
                : undefined,
            validationState: options.validationState,
            includeDeprecated: options.includeDeprecated ?? true,
            limit: options.limit,
          },
          signal
        );

    if (options.category === "working") {
      records = [];
    }

    if (options.onlySensitive) {
      records = records.filter(rec => Boolean(rec.sensitive));
    }

    const workingRecords =
      options.includeWorking || options.category === "working"
        ? await this.categories.working.list({}, signal)
        : [];

    const stats = await this.repository.getStats(signal);
    const autoMemorizeAuthorized =
      await this.bridge.isAutoMemorizeAuthorized(signal);

    return {
      records: records.map(r => this.maskRecordIfNeeded(r, maskSensitive)),
      workingRecords: workingRecords.map(r =>
        this.maskRecordIfNeeded(r, maskSensitive)
      ),
      stats,
      autoMemorizeAuthorized,
    };
  }

  async correctMemory(
    id: string,
    correction: MemoryCorrectionInput,
    signal?: AbortSignal
  ): Promise<{ record: MemoryRecord; reindexed: boolean }> {
    this.assertActive(signal);

    const workingFound = await this.categories.working.getById(id, signal);
    if (workingFound) {
      const updatedWorking = await this.categories.working.update(
        id,
        {
          content: correction.content,
          context: correction.context,
          confidence: correction.confidence,
          validationState: correction.validationState ?? "user-confirmed",
          tags: correction.tags,
          sensitive: correction.sensitive,
        },
        signal
      );
      return { record: updatedWorking, reindexed: false };
    }

    const existing = await this.repository.getById(id, signal);
    if (!existing) {
      throw new Error(`Înregistrarea ${id} nu a fost găsită`);
    }

    const nextContent = correction.content ?? existing.content;
    const autoSensitive =
      correction.sensitive !== undefined
        ? correction.sensitive
        : Boolean(existing.sensitive) ||
          detectSensitiveInformation(nextContent).isSensitive;

    const patch: UpdateMemoryInput = {
      ...correction,
      validationState: correction.validationState ?? "user-confirmed",
      sensitive: autoSensitive,
    };

    if (correction.reindexSemantically !== false && signal) {
      const res = await this.semantic.updateAndReindex(id, patch, signal);
      return { record: res.record, reindexed: res.indexed };
    }

    const updated = await this.repository.update(id, patch, signal);
    return { record: updated, reindexed: false };
  }

  async deleteMemory(id: string, signal?: AbortSignal): Promise<boolean> {
    this.assertActive(signal);
    if (!id.trim()) return false;

    const deletedWorking = await this.categories.working.remove(id, signal);
    const deletedPersistent = await this.repository.delete(id, signal);

    if (!deletedWorking && !deletedPersistent) {
      return false;
    }

    if (deletedPersistent) {
      // Curățăm referințele orfane din relatedIds / supersededBy
      const all = await this.repository.list({ includeDeprecated: true }, signal);
      for (const rec of all) {
        const hasRelated = (rec.relatedIds ?? []).includes(id);
        const hasSuperseded = rec.supersededBy === id;
        if (hasRelated || hasSuperseded) {
          await this.repository.update(
            rec.id,
            {
              relatedIds: (rec.relatedIds ?? []).filter(relId => relId !== id),
              supersededBy: hasSuperseded ? null : rec.supersededBy,
            },
            signal
          );
        }
      }
    }

    return true;
  }

  async purgeAllMemory(
    options: PurgeAllMemoryOptions,
    signal?: AbortSignal
  ): Promise<PurgeAllMemoryResult> {
    this.assertActive(signal);

    if (!options.confirmedByUser) {
      throw new Error(
        "Ștergerea integrală a memoriei necesită confirmarea explicită a utilizatorului"
      );
    }

    const beforePersistent = await this.repository.count(undefined, signal);
    await this.repository.clear(signal);

    let purgedWorkingCount = 0;
    if (options.clearWorkingMemory !== false) {
      purgedWorkingCount = await this.categories.working.clear(signal);
    }

    await this.bridge.setAutoMemorizeAuthorized(false, signal);

    return {
      purgedPersistentCount: beforePersistent,
      purgedWorkingCount,
      autoMemorizeReset: true,
    };
  }

  async isAutoMemorizeEnabled(signal?: AbortSignal): Promise<boolean> {
    this.assertActive(signal);
    return this.bridge.isAutoMemorizeAuthorized(signal);
  }

  async setAutoMemorizeEnabled(
    enabled: boolean,
    signal?: AbortSignal
  ): Promise<boolean> {
    this.assertActive(signal);
    return this.bridge.setAutoMemorizeAuthorized(enabled, signal);
  }

  async exportJSON(
    options: MemoryExportOptions = {},
    signal?: AbortSignal
  ): Promise<string> {
    this.assertActive(signal);

    const includeSensitive = options.includeSensitive === true;
    const includeDeprecated = options.includeDeprecated ?? true;
    const includeEmbeddings = options.includeEmbeddings === true;
    const allowedCategories = options.categories?.length
      ? new Set(options.categories)
      : null;

    const all = await this.repository.list({ includeDeprecated }, signal);
    let excludedSensitiveCount = 0;

    const filtered: MemoryRecord[] = [];
    for (const rec of all) {
      if (allowedCategories && !allowedCategories.has(rec.category)) {
        continue;
      }
      if (rec.sensitive && !includeSensitive) {
        excludedSensitiveCount++;
        continue;
      }
      const copy = structuredClone(rec);
      if (!includeEmbeddings) {
        delete copy.embedding;
        delete copy.embeddingModel;
        copy.indexedAt = null;
      }
      filtered.push(copy);
    }

    const payload: MemoryExportPayload = {
      format: MEMORY_EXPORT_FORMAT,
      version: MEMORY_EXPORT_VERSION,
      exportedAt: Date.now(),
      autoMemorizeAuthorized: await this.bridge.isAutoMemorizeAuthorized(signal),
      excludedSensitiveCount,
      records: filtered,
    };

    return JSON.stringify(payload, null, 2);
  }

  async importJSON(
    rawJson: string,
    options: MemoryImportOptions = {},
    signal?: AbortSignal
  ): Promise<MemoryImportResult> {
    this.assertActive(signal);

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new Error("Fișier JSON invalid pentru importul memoriei");
    }

    if (
      !parsed ||
      typeof parsed !== "object" ||
      (parsed as Record<string, unknown>).format !== MEMORY_EXPORT_FORMAT ||
      (parsed as Record<string, unknown>).version !== MEMORY_EXPORT_VERSION ||
      !Array.isArray((parsed as Record<string, unknown>).records)
    ) {
      throw new Error("Structură JSON incompatibilă cu AP Persistent Memory");
    }

    const mode = options.mode ?? "merge";
    if (mode === "replace") {
      if (!options.confirmReplace) {
        throw new Error(
          "Importul în mod «replace» necesită confirmare explicită"
        );
      }
      await this.repository.clear(signal);
    }

    const incomingRecords = (parsed as { records: unknown[] }).records;
    const existing = await this.repository.list({ includeDeprecated: true }, signal);
    const existingById = new Map(existing.map(r => [r.id, r]));
    const existingNormSet = new Set(
      existing.map(r => `${r.category}::${normalizeMemoryText(r.content)}`)
    );

    let imported = 0;
    let skippedDuplicates = 0;
    let invalidCount = 0;
    const errors: string[] = [];

    for (let idx = 0; idx < incomingRecords.length; idx++) {
      this.assertActive(signal);
      const raw = incomingRecords[idx];

      if (!raw || typeof raw !== "object") {
        invalidCount++;
        errors.push(`Înregistrarea #${idx} nu este un obiect valid`);
        continue;
      }

      const item = raw as Record<string, unknown>;
      const content =
        typeof item.content === "string" ? item.content.trim() : "";
      const category = item.category as MemoryCategory;

      if (!content || !MEMORY_CATEGORIES.includes(category) || category === "working") {
        invalidCount++;
        errors.push(`Înregistrarea #${idx} are conținut sau categorie invalidă`);
        continue;
      }

      const normKey = `${category}::${normalizeMemoryText(content)}`;
      if (mode === "merge" && existingNormSet.has(normKey)) {
        skippedDuplicates++;
        continue;
      }

      const rawId = typeof item.id === "string" ? item.id.trim() : "";
      const id =
        rawId && !existingById.has(rawId) ? rawId : crypto.randomUUID();

      const rawSource = item.source as MemorySource;
      const source: MemorySource =
        options.preserveOriginalSource && MEMORY_SOURCES.includes(rawSource)
          ? rawSource
          : "import-json";

      const rawValidation = item.validationState as MemoryValidationState;
      const validationState: MemoryValidationState =
        MEMORY_VALIDATION_STATES.includes(rawValidation)
          ? rawValidation
          : "unverified";

      let embedding: number[] | undefined;
      if (
        Array.isArray(item.embedding) &&
        item.embedding.length === MEMORY_EMBEDDING_DIMENSIONS &&
        item.embedding.every(n => typeof n === "number" && Number.isFinite(n))
      ) {
        embedding = item.embedding as number[];
      }

      const sensitive =
        (options.preserveSensitiveFlag !== false && Boolean(item.sensitive)) ||
        detectSensitiveInformation(content).isSensitive;

      const input: CreateMemoryInput = {
        id,
        content,
        category,
        source,
        context: typeof item.context === "string" ? item.context : "",
        confidence:
          typeof item.confidence === "number" ? item.confidence : undefined,
        validationState,
        tags: Array.isArray(item.tags)
          ? item.tags.filter((t): t is string => typeof t === "string")
          : [],
        embedding,
        embeddingModel:
          embedding && typeof item.embeddingModel === "string"
            ? item.embeddingModel
            : undefined,
        indexedAt:
          embedding && typeof item.indexedAt === "number"
            ? item.indexedAt
            : null,
        relatedIds: Array.isArray(item.relatedIds)
          ? item.relatedIds.filter((r): r is string => typeof r === "string")
          : [],
        sensitive,
        createdAt:
          typeof item.createdAt === "number" ? item.createdAt : undefined,
        updatedAt:
          typeof item.updatedAt === "number" ? item.updatedAt : undefined,
      };

      try {
        const created = await this.repository.create(input, signal);
        existingById.set(created.id, created);
        existingNormSet.add(normKey);
        imported++;
      } catch (err) {
        invalidCount++;
        errors.push(
          `Înregistrarea #${idx}: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }

    return {
      imported,
      skippedDuplicates,
      invalidCount,
      errors,
    };
  }
}

export const memoryGovernance = new MemoryGovernanceEngine({
  repository: memoryRepository,
  categories: memoryCategories,
  semantic: memorySemanticEngine,
  intelligence: memoryIntelligence,
  bridge: memoryContextBridge,
});
