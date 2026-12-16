import { globalStop } from "../global-stop";
import { MEMORY_CONFIG } from "./memory-config";
import {
  MemoryRepository,
  memoryRepository,
} from "./memory-repository";
import {
  buildMemoryRecord,
  normalizeMemoryText,
  sanitizeConfidence,
  sanitizeTags,
} from "./memory-schema";
import type {
  CreateMemoryInput,
  MemoryCategory,
  MemoryListOptions,
  MemoryRecord,
  MemorySearchQuery,
  MemorySearchResult,
  MemorySource,
  MemoryValidationState,
  UpdateMemoryInput,
} from "./memory-contract";

export interface MemoryCategoryDefinition {
  id: MemoryCategory;
  label: string;
  description: string;
  persistent: boolean;
  defaultSource: MemorySource;
  defaultValidationState: MemoryValidationState;
  defaultConfidence: number;
}

export const MEMORY_CATEGORY_DEFINITIONS: Record<
  MemoryCategory,
  MemoryCategoryDefinition
> = {
  episodic: {
    id: "episodic",
    label: "Episodic Memory",
    description: "Conversații și experiențe datate",
    persistent: true,
    defaultSource: "conversation",
    defaultValidationState: "unverified",
    defaultConfidence: 0.75,
  },
  semantic: {
    id: "semantic",
    label: "Semantic Memory",
    description: "Cunoștințe și concepte",
    persistent: true,
    defaultSource: "system",
    defaultValidationState: "unverified",
    defaultConfidence: 0.7,
  },
  personal: {
    id: "personal",
    label: "Personal Memory",
    description: "Preferințe și obiective ale utilizatorului",
    persistent: true,
    defaultSource: "user-explicit",
    defaultValidationState: "user-confirmed",
    defaultConfidence: 0.9,
  },
  working: {
    id: "working",
    label: "Working Memory",
    description: "Context conversațional curent (temporar în RAM)",
    persistent: false,
    defaultSource: "conversation",
    defaultValidationState: "system-inferred",
    defaultConfidence: 0.65,
  },
  project: {
    id: "project",
    label: "Project Memory",
    description: "Proiecte și evoluția acestora",
    persistent: true,
    defaultSource: "user-explicit",
    defaultValidationState: "user-confirmed",
    defaultConfidence: 0.85,
  },
  procedural: {
    id: "procedural",
    label: "Procedural Memory",
    description: "Metode, pași și proceduri operaționale",
    persistent: true,
    defaultSource: "user-explicit",
    defaultValidationState: "user-confirmed",
    defaultConfidence: 0.85,
  },
  decision: {
    id: "decision",
    label: "Decision Memory",
    description: "Decizii și justificările acestora",
    persistent: true,
    defaultSource: "user-explicit",
    defaultValidationState: "user-confirmed",
    defaultConfidence: 0.9,
  },
};

export type CategoryCreateInput = Omit<CreateMemoryInput, "category">;
export type CategoryUpdateInput = Omit<UpdateMemoryInput, "category">;
export type CategoryListOptions = Omit<MemoryListOptions, "category">;
export type CategorySearchQuery = Omit<
  MemorySearchQuery,
  "category" | "categories"
>;

export interface CategoryMemoryManager {
  readonly category: MemoryCategory;
  readonly definition: MemoryCategoryDefinition;
  record(
    input: CategoryCreateInput,
    signal?: AbortSignal
  ): Promise<MemoryRecord>;
  getById(id: string, signal?: AbortSignal): Promise<MemoryRecord | null>;
  update(
    id: string,
    patch: CategoryUpdateInput,
    signal?: AbortSignal
  ): Promise<MemoryRecord>;
  remove(id: string, signal?: AbortSignal): Promise<boolean>;
  list(
    options?: CategoryListOptions,
    signal?: AbortSignal
  ): Promise<MemoryRecord[]>;
  search(
    query: CategorySearchQuery | string,
    signal?: AbortSignal
  ): Promise<MemorySearchResult[]>;
  count(signal?: AbortSignal): Promise<number>;
  clear(signal?: AbortSignal): Promise<number>;
}

export class PersistentCategoryManager implements CategoryMemoryManager {
  readonly category: MemoryCategory;
  readonly definition: MemoryCategoryDefinition;
  private readonly repository: MemoryRepository;

  constructor(
    category: Exclude<MemoryCategory, "working">,
    repository: MemoryRepository = memoryRepository
  ) {
    this.category = category;
    this.definition = MEMORY_CATEGORY_DEFINITIONS[category];
    this.repository = repository;
  }

  private assertActive(signal?: AbortSignal): void {
    signal?.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP activ");
    }
  }

  async record(
    input: CategoryCreateInput,
    signal?: AbortSignal
  ): Promise<MemoryRecord> {
    this.assertActive(signal);
    return this.repository.create(
      {
        ...input,
        category: this.category,
        source: input.source ?? this.definition.defaultSource,
        validationState:
          input.validationState ?? this.definition.defaultValidationState,
        confidence: input.confidence ?? this.definition.defaultConfidence,
      },
      signal
    );
  }

  async getById(
    id: string,
    signal?: AbortSignal
  ): Promise<MemoryRecord | null> {
    this.assertActive(signal);
    const found = await this.repository.getById(id, signal);
    if (!found || found.category !== this.category) {
      return null;
    }
    return found;
  }

  async update(
    id: string,
    patch: CategoryUpdateInput,
    signal?: AbortSignal
  ): Promise<MemoryRecord> {
    this.assertActive(signal);
    const existing = await this.getById(id, signal);
    if (!existing) {
      throw new Error(
        `Înregistrarea ${id} nu aparține categoriei ${this.category}`
      );
    }
    return this.repository.update(
      id,
      {
        ...patch,
        category: this.category,
      },
      signal
    );
  }

  async remove(id: string, signal?: AbortSignal): Promise<boolean> {
    this.assertActive(signal);
    const existing = await this.getById(id, signal);
    if (!existing) return false;
    return this.repository.delete(id, signal);
  }

  async list(
    options: CategoryListOptions = {},
    signal?: AbortSignal
  ): Promise<MemoryRecord[]> {
    this.assertActive(signal);
    return this.repository.list(
      {
        ...options,
        category: this.category,
      },
      signal
    );
  }

  async search(
    query: CategorySearchQuery | string,
    signal?: AbortSignal
  ): Promise<MemorySearchResult[]> {
    this.assertActive(signal);
    const normalizedQuery: MemorySearchQuery =
      typeof query === "string"
        ? { text: query, category: this.category }
        : { ...query, category: this.category };
    return this.repository.search(normalizedQuery, signal);
  }

  async count(signal?: AbortSignal): Promise<number> {
    this.assertActive(signal);
    return this.repository.count(this.category, signal);
  }

  async clear(signal?: AbortSignal): Promise<number> {
    this.assertActive(signal);
    return this.repository.deleteByCategory(this.category, signal);
  }
}

export class WorkingMemoryManager implements CategoryMemoryManager {
  readonly category: MemoryCategory = "working";
  readonly definition = MEMORY_CATEGORY_DEFINITIONS.working;

  private readonly maxItems: number;
  private readonly records = new Map<string, MemoryRecord>();

  constructor(maxItems = 32) {
    this.maxItems = Math.max(1, maxItems);
  }

  private assertActive(signal?: AbortSignal): void {
    signal?.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP activ");
    }
  }

  async record(
    input: CategoryCreateInput,
    signal?: AbortSignal
  ): Promise<MemoryRecord> {
    this.assertActive(signal);
    const item = buildMemoryRecord({
      ...input,
      category: "working",
      source: input.source ?? this.definition.defaultSource,
      validationState:
        input.validationState ?? this.definition.defaultValidationState,
      confidence: input.confidence ?? this.definition.defaultConfidence,
    });

    if (this.records.has(item.id)) {
      throw new Error(`Înregistrarea working ${item.id} există deja`);
    }

    this.records.set(item.id, item);

    while (this.records.size > this.maxItems) {
      const oldestKey = this.records.keys().next().value;
      if (!oldestKey) break;
      this.records.delete(oldestKey);
    }

    return structuredClone(item);
  }

  async getById(
    id: string,
    signal?: AbortSignal
  ): Promise<MemoryRecord | null> {
    this.assertActive(signal);
    const item = this.records.get(id);
    return item ? structuredClone(item) : null;
  }

  async update(
    id: string,
    patch: CategoryUpdateInput,
    signal?: AbortSignal
  ): Promise<MemoryRecord> {
    this.assertActive(signal);
    const current = this.records.get(id);
    if (!current) {
      throw new Error(`Înregistrarea ${id} nu aparține categoriei working`);
    }

    const nextContent =
      patch.content !== undefined ? patch.content.trim() : current.content;
    if (!nextContent) {
      throw new Error("Conținutul memoriei nu poate fi gol");
    }

    const updated: MemoryRecord = {
      ...current,
      content: nextContent,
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
      relatedIds:
        patch.relatedIds !== undefined
          ? Array.from(new Set(patch.relatedIds))
          : current.relatedIds,
      sensitive:
        patch.sensitive !== undefined
          ? Boolean(patch.sensitive)
          : Boolean(current.sensitive),
      updatedAt: Math.max(Date.now(), current.updatedAt + 1),
    };

    this.records.set(id, updated);
    return structuredClone(updated);
  }

  async remove(id: string, signal?: AbortSignal): Promise<boolean> {
    this.assertActive(signal);
    return this.records.delete(id);
  }

  async list(
    options: CategoryListOptions = {},
    signal?: AbortSignal
  ): Promise<MemoryRecord[]> {
    this.assertActive(signal);

    const items = Array.from(this.records.values())
      .filter(record => {
        if (
          !options.includeDeprecated &&
          record.validationState === "deprecated"
        ) {
          return false;
        }
        if (
          options.validationState &&
          record.validationState !== options.validationState
        ) {
          return false;
        }
        if (options.source && record.source !== options.source) {
          return false;
        }
        if (
          options.fromTimestamp !== undefined &&
          record.createdAt < options.fromTimestamp
        ) {
          return false;
        }
        if (
          options.toTimestamp !== undefined &&
          record.createdAt > options.toTimestamp
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map(record => structuredClone(record));

    const offset = Math.max(0, options.offset ?? 0);
    const limit =
      options.limit !== undefined
        ? Math.max(0, options.limit)
        : items.length;

    return items.slice(offset, offset + limit);
  }

  async search(
    query: CategorySearchQuery | string,
    signal?: AbortSignal
  ): Promise<MemorySearchResult[]> {
    this.assertActive(signal);
    const q: CategorySearchQuery =
      typeof query === "string" ? { text: query } : query;

    const items = await this.list(
      {
        validationState: q.validationState,
        source: q.source,
        includeDeprecated: q.includeDeprecated,
        fromTimestamp: q.fromTimestamp,
        toTimestamp: q.toTimestamp,
      },
      signal
    );

    const normalizedQuery = q.text ? normalizeMemoryText(q.text) : "";
    const terms = normalizedQuery
      ? normalizedQuery.split(" ").filter(Boolean)
      : [];
    const requiredTags = sanitizeTags(q.tags).map(tag =>
      normalizeMemoryText(tag)
    );

    const results: MemorySearchResult[] = [];

    for (const record of items) {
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

      let matched = 0;
      let score = 0;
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
        if (hit) matched++;
      }

      if (matched > 0) {
        results.push({
          record,
          score: score * (matched / terms.length) + record.confidence * 0.25,
          matchedBy: "text",
        });
      }
    }

    results.sort((a, b) => b.score - a.score);
    const limit = Math.max(
      0,
      Math.min(MEMORY_CONFIG.maxSearchResults, q.limit ?? MEMORY_CONFIG.maxSearchResults)
    );
    return results.slice(0, limit);
  }

  async count(signal?: AbortSignal): Promise<number> {
    this.assertActive(signal);
    return this.records.size;
  }

  async clear(signal?: AbortSignal): Promise<number> {
    this.assertActive(signal);
    const count = this.records.size;
    this.records.clear();
    return count;
  }

  async promoteTo(
    id: string,
    target: Exclude<MemoryCategory, "working">,
    repository: MemoryRepository = memoryRepository,
    overrides: Partial<CategoryCreateInput> = {},
    signal?: AbortSignal
  ): Promise<MemoryRecord> {
    this.assertActive(signal);
    const working = await this.getById(id, signal);
    if (!working) {
      throw new Error(`Working memory ${id} nu a fost găsită`);
    }

    const def = MEMORY_CATEGORY_DEFINITIONS[target];
    return repository.create(
      {
        content: overrides.content ?? working.content,
        category: target,
        source: overrides.source ?? working.source,
        context: overrides.context ?? working.context,
        confidence: overrides.confidence ?? working.confidence,
        validationState:
          overrides.validationState ?? def.defaultValidationState,
        tags: overrides.tags ?? working.tags,
        relatedIds: Array.from(
          new Set([...(working.relatedIds ?? []), ...(overrides.relatedIds ?? [])])
        ),
        sensitive: overrides.sensitive ?? working.sensitive,
      },
      signal
    );
  }
}

export interface MemoryCategorySuite {
  episodic: PersistentCategoryManager;
  semantic: PersistentCategoryManager;
  personal: PersistentCategoryManager;
  working: WorkingMemoryManager;
  project: PersistentCategoryManager;
  procedural: PersistentCategoryManager;
  decision: PersistentCategoryManager;
  get(category: MemoryCategory): CategoryMemoryManager;
  listDefinitions(): MemoryCategoryDefinition[];
}

export function createMemoryCategories(
  repository: MemoryRepository = memoryRepository,
  workingMaxItems = 32
): MemoryCategorySuite {
  const episodic = new PersistentCategoryManager("episodic", repository);
  const semantic = new PersistentCategoryManager("semantic", repository);
  const personal = new PersistentCategoryManager("personal", repository);
  const working = new WorkingMemoryManager(workingMaxItems);
  const project = new PersistentCategoryManager("project", repository);
  const procedural = new PersistentCategoryManager("procedural", repository);
  const decision = new PersistentCategoryManager("decision", repository);

  const byCategory: Record<MemoryCategory, CategoryMemoryManager> = {
    episodic,
    semantic,
    personal,
    working,
    project,
    procedural,
    decision,
  };

  return {
    episodic,
    semantic,
    personal,
    working,
    project,
    procedural,
    decision,
    get(category: MemoryCategory) {
      return byCategory[category];
    },
    listDefinitions() {
      return Object.values(MEMORY_CATEGORY_DEFINITIONS);
    },
  };
}

export const memoryCategories = createMemoryCategories();
