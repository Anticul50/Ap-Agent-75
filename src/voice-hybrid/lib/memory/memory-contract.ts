export type MemoryCategory =
  | "episodic"
  | "semantic"
  | "personal"
  | "working"
  | "project"
  | "procedural"
  | "decision";

export type MemoryValidationState =
  | "unverified"
  | "user-confirmed"
  | "system-inferred"
  | "disputed"
  | "deprecated";

export type MemorySource =
  | "user-explicit"
  | "conversation"
  | "voice-transcript"
  | "import-json"
  | "system";

export interface MemoryRecord {
  id: string;
  content: string;
  category: MemoryCategory;
  source: MemorySource;
  createdAt: number;
  updatedAt: number;
  context: string;
  confidence: number;
  validationState: MemoryValidationState;
  tags: string[];
  embedding?: number[];
  embeddingModel?: string;
  indexedAt?: number | null;
  supersededBy?: string | null;
  relatedIds?: string[];
  sensitive?: boolean;
}

export interface CreateMemoryInput {
  id?: string;
  content: string;
  category: MemoryCategory;
  source?: MemorySource;
  context?: string;
  confidence?: number;
  validationState?: MemoryValidationState;
  tags?: string[];
  embedding?: number[];
  embeddingModel?: string;
  indexedAt?: number | null;
  supersededBy?: string | null;
  relatedIds?: string[];
  sensitive?: boolean;
  createdAt?: number;
  updatedAt?: number;
}

export interface UpdateMemoryInput {
  content?: string;
  category?: MemoryCategory;
  source?: MemorySource;
  context?: string;
  confidence?: number;
  validationState?: MemoryValidationState;
  tags?: string[];
  embedding?: number[];
  embeddingModel?: string;
  indexedAt?: number | null;
  supersededBy?: string | null;
  relatedIds?: string[];
  sensitive?: boolean;
}

export interface MemoryListOptions {
  category?: MemoryCategory;
  validationState?: MemoryValidationState;
  source?: MemorySource;
  onlyUnindexed?: boolean;
  includeDeprecated?: boolean;
  fromTimestamp?: number;
  toTimestamp?: number;
  limit?: number;
  offset?: number;
  omitEmbeddings?: boolean;
  maxScan?: number;
}

export interface MemorySearchQuery {
  text?: string;
  category?: MemoryCategory;
  categories?: MemoryCategory[];
  validationState?: MemoryValidationState;
  source?: MemorySource;
  tags?: string[];
  includeDeprecated?: boolean;
  fromTimestamp?: number;
  toTimestamp?: number;
  limit?: number;
  omitEmbeddings?: boolean;
}

export interface MemorySearchResult {
  record: MemoryRecord;
  score: number;
  matchedBy: "text" | "tag" | "filter";
}

export interface MemoryMetadataEntry {
  key: string;
  value: unknown;
  updatedAt: number;
}

export interface MemoryDatabaseStats {
  databaseName: string;
  schemaVersion: number;
  totalRecords: number;
  indexedRecords: number;
  unindexedRecords: number;
  byCategory: Record<MemoryCategory, number>;
}
