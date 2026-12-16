import { globalStop } from "../global-stop";
import { cosineSimilarity } from "../semantic/semantic-integration";
import {
  MemoryRepository,
  memoryRepository,
} from "./memory-repository";
import {
  normalizeMemoryText,
  sanitizeTags,
} from "./memory-schema";
import {
  MEMORY_EMBEDDING_DIMENSIONS,
  MemorySemanticEngine,
  memorySemanticEngine,
} from "./memory-semantic";
import type {
  CreateMemoryInput,
  MemoryCategory,
  MemoryRecord,
  MemorySource,
  MemoryValidationState,
} from "./memory-contract";

export type EpistemicStatus =
  | "confirmed-fact"
  | "hypothesis"
  | "disputed"
  | "deprecated";

export interface ContextClassification {
  category: MemoryCategory;
  confidence: number;
  suggestedTags: string[];
  hasHypothesisMarkers: boolean;
  suggestedValidationState: MemoryValidationState;
}

export interface DuplicateMatch {
  record: MemoryRecord;
  similarity: number;
  reason: "exact-normalized" | "lexical-overlap" | "semantic-embedding";
}

export interface ContradictionFinding {
  existingRecord: MemoryRecord;
  topicOverlap: number;
  reason: string;
  requiresUserValidation: true;
}

export interface MemoryIngestOptions {
  category?: MemoryCategory;
  source?: MemorySource;
  context?: string;
  confidence?: number;
  validationState?: MemoryValidationState;
  tags?: string[];
  sensitive?: boolean;
  indexSemantically?: boolean;
  maxAssociations?: number;
}

export interface MemoryIngestResult {
  action: "created" | "duplicate-merged" | "flagged-contradiction";
  record: MemoryRecord;
  duplicateOf: MemoryRecord | null;
  contradictions: ContradictionFinding[];
  associations: MemoryRecord[];
  indexed: boolean;
}

export interface PrioritizedMemory {
  record: MemoryRecord;
  relevanceScore: number;
  epistemicStatus: EpistemicStatus;
  reasons: string[];
}

const STOPWORDS = new Set([
  "si", "sau", "dar", "ca", "sa", "de", "la", "in", "pe", "cu", "din", "pentru",
  "este", "sunt", "am", "ai", "are", "un", "o", "una", "unei", "unui", "cel",
  "cea", "care", "ce", "cum", "cand", "unde", "mai", "fost", "fi", "va", "voi",
  "eu", "tu", "el", "ea", "noi", "voi", "ei", "ele", "acest", "aceasta", "despre",
  "foarte", "doar", "acum", "aici", "acolo", "spre", "catre", "prin", "sub",
]);

const HYPOTHESIS_MARKERS = [
  "poate",
  "probabil",
  "posibil",
  "presupun",
  "cred ca",
  "banuiesc",
  "ipoteza",
  "estimat",
  "estimez",
  "s ar putea",
  "pare ca",
  "incert",
  "neconfirmat",
];

const NEGATION_MARKERS = [
  "nu",
  "fara",
  "niciodata",
  "deloc",
  "nicidecum",
  "dezactivat",
  "oprit",
  "anulat",
  "exclus",
  "renunt",
  "renuntam",
];

const CATEGORY_KEYWORDS: Record<Exclude<MemoryCategory, "working">, string[]> = {
  decision: [
    "decizie", "decis", "ales", "alegem", "hotarat", "justificare",
    "motiv", "strategia", "folosim", "renuntam", "preferam",
  ],
  project: [
    "proiect", "etapa", "arhitectura", "ap voice", "modul", "transfer",
    "roadmap", "lansare", "implementare", "integrare", "dezvoltare",
  ],
  procedural: [
    "procedura", "pasi", "cum sa", "protocol", "regula", "ghid",
    "instructiuni", "verificare", "flux", "proces", "workflow",
  ],
  personal: [
    "prefer", "preferinta", "obiectiv", "imi place", "vreau", "doresc",
    "programul meu", "obisnuiesc", "rutina", "nume", "profil",
  ],
  semantic: [
    "definitie", "inseamna", "concept", "teorie", "standard", "protocol",
    "biblioteca", "model", "algoritm", "onnx", "webgpu", "indexeddb",
  ],
  episodic: [
    "ieri", "astazi", "azi", "dimineata", "seara", "discutat", "am vorbit",
    "intalnire", "conversatie", "sedinta", "eveniment", "saptamana",
  ],
};

function tokenizeMeaningful(text: string): string[] {
  const normalized = normalizeMemoryText(text);
  if (!normalized) return [];
  return normalized
    .split(" ")
    .filter(token => token.length >= 2 && !STOPWORDS.has(token));
}

function extractNumbers(text: string): string[] {
  const matches = normalizeMemoryText(text).match(/\b\d+(?:[.,]\d+)?\b/g);
  return matches ? Array.from(new Set(matches)) : [];
}

function jaccardSimilarity(tokensA: string[], tokensB: string[]): number {
  if (!tokensA.length || !tokensB.length) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function hasNegation(text: string): boolean {
  const tokens = normalizeMemoryText(text).split(" ");
  return tokens.some(token => NEGATION_MARKERS.includes(token));
}

function hasExplicitChangePhrase(text: string): boolean {
  const norm = normalizeMemoryText(text);
  return (
    norm.includes("in loc de") ||
    norm.includes("nu mai") ||
    norm.includes("am schimbat") ||
    norm.includes("schimbam") ||
    norm.includes("am mutat") ||
    norm.includes("actualizare")
  );
}

export function hasHypothesisMarkers(text: string): boolean {
  const norm = ` ${normalizeMemoryText(text)} `;
  return HYPOTHESIS_MARKERS.some(marker => norm.includes(` ${marker} `));
}

export function classifyEpistemicStatus(
  record: Pick<MemoryRecord, "validationState" | "content" | "confidence">
): EpistemicStatus {
  if (record.validationState === "deprecated") {
    return "deprecated";
  }
  if (record.validationState === "disputed") {
    return "disputed";
  }
  if (
    record.validationState === "user-confirmed" &&
    !hasHypothesisMarkers(record.content)
  ) {
    return "confirmed-fact";
  }
  return "hypothesis";
}

export function separateFactsAndHypotheses(records: MemoryRecord[]): {
  confirmedFacts: MemoryRecord[];
  hypotheses: MemoryRecord[];
  disputed: MemoryRecord[];
  deprecated: MemoryRecord[];
} {
  const confirmedFacts: MemoryRecord[] = [];
  const hypotheses: MemoryRecord[] = [];
  const disputed: MemoryRecord[] = [];
  const deprecated: MemoryRecord[] = [];

  for (const record of records) {
    const status = classifyEpistemicStatus(record);
    if (status === "confirmed-fact") confirmedFacts.push(record);
    else if (status === "hypothesis") hypotheses.push(record);
    else if (status === "disputed") disputed.push(record);
    else deprecated.push(record);
  }

  return { confirmedFacts, hypotheses, disputed, deprecated };
}

export function classifyMemoryContext(
  text: string,
  context = ""
): ContextClassification {
  const combined = ` ${normalizeMemoryText(`${text} ${context}`)} `;
  const hypothesis = hasHypothesisMarkers(text);

  let bestCategory: Exclude<MemoryCategory, "working"> = "episodic";
  let bestScore = 0;

  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS) as [
    Exclude<MemoryCategory, "working">,
    string[],
  ][]) {
    let score = 0;
    for (const keyword of keywords) {
      if (combined.includes(` ${keyword} `)) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = category;
    }
  }

  const tokens = tokenizeMeaningful(text);
  const suggestedTags = sanitizeTags(
    tokens.filter(t => t.length >= 4).slice(0, 5)
  );

  const suggestedValidationState: MemoryValidationState = hypothesis
    ? "unverified"
    : "system-inferred";

  return {
    category: bestCategory,
    confidence: bestScore > 0 ? Math.min(0.9, 0.65 + bestScore * 0.08) : 0.6,
    suggestedTags,
    hasHypothesisMarkers: hypothesis,
    suggestedValidationState,
  };
}

export class MemoryIntelligenceEngine {
  private readonly repository: MemoryRepository;
  private readonly semantic: MemorySemanticEngine;

  constructor(
    repository: MemoryRepository = memoryRepository,
    semantic: MemorySemanticEngine = memorySemanticEngine
  ) {
    this.repository = repository;
    this.semantic = semantic;
  }

  private assertActive(signal?: AbortSignal): void {
    signal?.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP activ");
    }
  }

  detectDuplicates(
    candidate: Pick<MemoryRecord, "content" | "category" | "embedding">,
    existingRecords: MemoryRecord[]
  ): DuplicateMatch[] {
    const normCandidate = normalizeMemoryText(candidate.content);
    const candidateTokens = tokenizeMeaningful(candidate.content);
    const matches: DuplicateMatch[] = [];

    for (const existing of existingRecords) {
      if (existing.validationState === "deprecated") continue;

      const normExisting = normalizeMemoryText(existing.content);
      if (normCandidate && normCandidate === normExisting) {
        matches.push({
          record: existing,
          similarity: 1,
          reason: "exact-normalized",
        });
        continue;
      }

      const lexical = jaccardSimilarity(
        candidateTokens,
        tokenizeMeaningful(existing.content)
      );
      if (
        lexical >= 0.85 &&
        existing.category === candidate.category
      ) {
        matches.push({
          record: existing,
          similarity: lexical,
          reason: "lexical-overlap",
        });
        continue;
      }

      if (
        Array.isArray(candidate.embedding) &&
        candidate.embedding.length === MEMORY_EMBEDDING_DIMENSIONS &&
        Array.isArray(existing.embedding) &&
        existing.embedding.length === MEMORY_EMBEDDING_DIMENSIONS &&
        existing.category === candidate.category
      ) {
        const cosine = cosineSimilarity(
          Float32Array.from(candidate.embedding),
          Float32Array.from(existing.embedding)
        );
        if (cosine >= 0.94 && lexical >= 0.5) {
          matches.push({
            record: existing,
            similarity: cosine,
            reason: "semantic-embedding",
          });
        }
      }
    }

    matches.sort((a, b) => b.similarity - a.similarity);
    return matches;
  }

  detectContradictions(
    candidate: Pick<MemoryRecord, "content" | "category" | "embedding" | "tags">,
    existingRecords: MemoryRecord[]
  ): ContradictionFinding[] {
    const normCandidate = normalizeMemoryText(candidate.content);
    const candidateTokens = tokenizeMeaningful(candidate.content);
    const candidateNeg = hasNegation(candidate.content);
    const candidateNums = extractNumbers(candidate.content);
    const candidateChangePhrase = hasExplicitChangePhrase(candidate.content);
    const findings: ContradictionFinding[] = [];

    for (const existing of existingRecords) {
      if (existing.validationState === "deprecated") continue;
      const normExisting = normalizeMemoryText(existing.content);
      if (normCandidate === normExisting) continue;

      const existingTokens = tokenizeMeaningful(existing.content);
      const overlap = jaccardSimilarity(candidateTokens, existingTokens);

      let semanticSim = 0;
      if (
        Array.isArray(candidate.embedding) &&
        candidate.embedding.length === MEMORY_EMBEDDING_DIMENSIONS &&
        Array.isArray(existing.embedding) &&
        existing.embedding.length === MEMORY_EMBEDDING_DIMENSIONS
      ) {
        semanticSim = cosineSimilarity(
          Float32Array.from(candidate.embedding),
          Float32Array.from(existing.embedding)
        );
      }

      const topicRelated =
        overlap >= 0.32 ||
        (semanticSim >= 0.65 && overlap >= 0.2);

      if (!topicRelated) continue;

      const existingNeg = hasNegation(existing.content);
      const existingNums = extractNumbers(existing.content);

      const polarityConflict = candidateNeg !== existingNeg;
      const numericConflict =
        candidateNums.length > 0 &&
        existingNums.length > 0 &&
        candidateNums.some(n => !existingNums.includes(n)) &&
        existingNums.some(n => !candidateNums.includes(n));
      const explicitRevisionConflict =
        candidateChangePhrase && overlap >= 0.3;

      if (polarityConflict || numericConflict || explicitRevisionConflict) {
        const reasons: string[] = [];
        if (polarityConflict) reasons.push("polaritate opusă (afirmație vs negație)");
        if (numericConflict) reasons.push("valori numerice divergente pe același subiect");
        if (explicitRevisionConflict) reasons.push("formulare de schimbare față de o informație existentă");

        findings.push({
          existingRecord: existing,
          topicOverlap: Math.max(overlap, semanticSim),
          reason: reasons.join("; "),
          requiresUserValidation: true,
        });
      }
    }

    findings.sort((a, b) => b.topicOverlap - a.topicOverlap);
    return findings;
  }

  findAssociations(
    target: Pick<MemoryRecord, "id" | "content" | "category" | "tags" | "embedding">,
    candidates: MemoryRecord[],
    limit = 5
  ): MemoryRecord[] {
    const targetTokens = tokenizeMeaningful(target.content);
    const targetTags = new Set(target.tags.map(t => normalizeMemoryText(t)));

    const scored: { record: MemoryRecord; score: number }[] = [];

    for (const candidate of candidates) {
      if (candidate.id === target.id) continue;
      if (candidate.validationState === "deprecated") continue;

      const candTokens = tokenizeMeaningful(candidate.content);
      const lexical = jaccardSimilarity(targetTokens, candTokens);

      const sharedTags = candidate.tags.filter(tag =>
        targetTags.has(normalizeMemoryText(tag))
      ).length;

      let semantic = 0;
      if (
        Array.isArray(target.embedding) &&
        target.embedding.length === MEMORY_EMBEDDING_DIMENSIONS &&
        Array.isArray(candidate.embedding) &&
        candidate.embedding.length === MEMORY_EMBEDDING_DIMENSIONS
      ) {
        semantic = cosineSimilarity(
          Float32Array.from(target.embedding),
          Float32Array.from(candidate.embedding)
        );
      }

      const score =
        lexical * 0.45 +
        Math.min(1, sharedTags * 0.35) +
        Math.max(0, semantic) * 0.45;

      if (lexical >= 0.25 || sharedTags >= 1 || semantic >= 0.55) {
        scored.push({ record: candidate, score });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, Math.max(0, limit)).map(item => item.record);
  }

  async linkRecords(
    recordIdA: string,
    recordIdB: string,
    signal?: AbortSignal
  ): Promise<void> {
    this.assertActive(signal);
    if (recordIdA === recordIdB) return;

    const a = await this.repository.getById(recordIdA, signal);
    const b = await this.repository.getById(recordIdB, signal);
    if (!a || !b) return;

    const nextA = Array.from(new Set([...(a.relatedIds ?? []), b.id]));
    const nextB = Array.from(new Set([...(b.relatedIds ?? []), a.id]));

    if (nextA.length !== (a.relatedIds ?? []).length) {
      await this.repository.update(a.id, { relatedIds: nextA }, signal);
    }
    if (nextB.length !== (b.relatedIds ?? []).length) {
      await this.repository.update(b.id, { relatedIds: nextB }, signal);
    }
  }

  async ingest(
    content: string,
    options: MemoryIngestOptions = {},
    signal?: AbortSignal
  ): Promise<MemoryIngestResult> {
    this.assertActive(signal);
    const cleanContent = content.trim();
    if (!cleanContent) {
      throw new Error("Conținutul memoriei nu poate fi gol");
    }

    const classification = classifyMemoryContext(
      cleanContent,
      options.context ?? ""
    );

    const category = options.category ?? classification.category;
    const mergedTags = sanitizeTags([
      ...classification.suggestedTags,
      ...(options.tags ?? []),
    ]);

    // Important: similaritatea semantică nu confirmă fapte;
    // dacă există markeri de ipoteză și utilizatorul nu a confirmat explicit, rămâne unverified.
    let validationState: MemoryValidationState =
      options.validationState ??
      (options.source === "user-explicit" && !classification.hasHypothesisMarkers
        ? "user-confirmed"
        : classification.suggestedValidationState);

    if (
      classification.hasHypothesisMarkers &&
      options.validationState !== "user-confirmed"
    ) {
      validationState = "unverified";
    }

    const existing = await this.repository.list(
      { includeDeprecated: false },
      signal
    );

    const duplicates = this.detectDuplicates(
      { content: cleanContent, category },
      existing
    );

    if (duplicates.length > 0) {
      const target = duplicates[0].record;
      const mergedTagSet = sanitizeTags([...target.tags, ...mergedTags]);
      const nextContext =
        options.context?.trim() &&
        !target.context.includes(options.context.trim())
          ? target.context
            ? `${target.context} | ${options.context.trim()}`
            : options.context.trim()
          : target.context;

      // Păstrează proveniența existentă; nu șterge și nu suprascrie conținutul.
      // Confirmă validarea doar dacă noua sursă e explicit confirmată de utilizator fără ipoteze.
      const nextValidationState =
        target.validationState === "user-confirmed"
          ? "user-confirmed"
          : validationState === "user-confirmed"
            ? "user-confirmed"
            : target.validationState;

      const updated = await this.repository.update(
        target.id,
        {
          tags: mergedTagSet,
          context: nextContext,
          validationState: nextValidationState,
          confidence: Math.max(
            target.confidence,
            options.confidence ?? classification.confidence
          ),
        },
        signal
      );

      return {
        action: "duplicate-merged",
        record: updated,
        duplicateOf: target,
        contradictions: [],
        associations: [],
        indexed: Boolean(updated.embedding?.length),
      };
    }

    const contradictions = this.detectContradictions(
      { content: cleanContent, category, tags: mergedTags },
      existing
    );

    // Dacă există posibile contradicții, NU modificăm înregistrările vechi automat!
    // Salvăm noua înregistrare marcată ca "disputed" cu legături către sursele contradictorii.
    const effectiveValidationState: MemoryValidationState =
      contradictions.length > 0 && validationState !== "user-confirmed"
        ? "disputed"
        : contradictions.length > 0
          ? "disputed"
          : validationState;

    const contradictionIds = contradictions.map(c => c.existingRecord.id);

    const input: CreateMemoryInput = {
      content: cleanContent,
      category,
      source: options.source ?? "conversation",
      context: options.context?.trim() ?? "",
      confidence: options.confidence ?? classification.confidence,
      validationState: effectiveValidationState,
      tags: mergedTags,
      relatedIds: contradictionIds,
      sensitive: options.sensitive,
    };

    let saved: MemoryRecord;
    let indexed = false;

    if (options.indexSemantically && signal) {
      const storeRes = await this.semantic.createAndIndex(input, signal);
      saved = storeRes.record;
      indexed = storeRes.indexed;
    } else {
      saved = await this.repository.create(input, signal);
    }

    const associations = this.findAssociations(
      saved,
      existing,
      options.maxAssociations ?? 3
    );

    for (const related of associations) {
      await this.linkRecords(saved.id, related.id, signal);
    }

    const refreshed = (await this.repository.getById(saved.id, signal)) ?? saved;

    return {
      action:
        contradictions.length > 0 ? "flagged-contradiction" : "created",
      record: refreshed,
      duplicateOf: null,
      contradictions,
      associations,
      indexed,
    };
  }

  async supersedeRecord(
    outdatedId: string,
    replacement: {
      content: string;
      context?: string;
      source?: MemorySource;
      validatedByUser: boolean;
      tags?: string[];
    },
    signal?: AbortSignal
  ): Promise<{ outdated: MemoryRecord; replacement: MemoryRecord }> {
    this.assertActive(signal);

    if (!replacement.validatedByUser) {
      throw new Error(
        "Înlocuirea unei informații depășite sau contradictorii necesită validare explicită"
      );
    }

    const oldRecord = await this.repository.getById(outdatedId, signal);
    if (!oldRecord) {
      throw new Error(`Înregistrarea ${outdatedId} nu există`);
    }

    const newRecord = await this.repository.create(
      {
        content: replacement.content,
        category: oldRecord.category,
        source: replacement.source ?? "user-explicit",
        context:
          replacement.context ??
          `Actualizează informația anterioară (${oldRecord.id})`,
        confidence: 0.95,
        validationState: "user-confirmed",
        tags: sanitizeTags([...oldRecord.tags, ...(replacement.tags ?? [])]),
        relatedIds: [oldRecord.id],
      },
      signal
    );

    const deprecatedOld = await this.repository.update(
      oldRecord.id,
      {
        validationState: "deprecated",
        supersededBy: newRecord.id,
        relatedIds: Array.from(
          new Set([...(oldRecord.relatedIds ?? []), newRecord.id])
        ),
      },
      signal
    );

    return {
      outdated: deprecatedOld,
      replacement: newRecord,
    };
  }

  async resolveContradiction(
    winningId: string,
    losingId: string,
    validatedByUser: boolean,
    signal?: AbortSignal
  ): Promise<{ winning: MemoryRecord; losing: MemoryRecord }> {
    this.assertActive(signal);

    if (!validatedByUser) {
      throw new Error(
        "Rezolvarea contradicțiilor necesită confirmarea explicită a utilizatorului"
      );
    }

    const winner = await this.repository.getById(winningId, signal);
    const loser = await this.repository.getById(losingId, signal);

    if (!winner || !loser) {
      throw new Error("Una dintre înregistrările contradictorii lipsește");
    }

    const updatedWinner = await this.repository.update(
      winner.id,
      {
        validationState: "user-confirmed",
        confidence: Math.max(0.9, winner.confidence),
        relatedIds: Array.from(
          new Set([...(winner.relatedIds ?? []), loser.id])
        ),
      },
      signal
    );

    const updatedLoser = await this.repository.update(
      loser.id,
      {
        validationState: "deprecated",
        supersededBy: winner.id,
        relatedIds: Array.from(
          new Set([...(loser.relatedIds ?? []), winner.id])
        ),
      },
      signal
    );

    return {
      winning: updatedWinner,
      losing: updatedLoser,
    };
  }

  prioritize(
    records: MemoryRecord[],
    options: {
      queryText?: string;
      preferredCategory?: MemoryCategory;
      semanticScores?: Map<string, number>;
      includeDeprecated?: boolean;
      now?: number;
    } = {}
  ): PrioritizedMemory[] {
    const now = options.now ?? Date.now();
    const queryTokens = options.queryText
      ? tokenizeMeaningful(options.queryText)
      : [];
    const targetCategory =
      options.preferredCategory ??
      (options.queryText
        ? classifyMemoryContext(options.queryText).category
        : undefined);

    const results: PrioritizedMemory[] = [];

    for (const record of records) {
      const epistemicStatus = classifyEpistemicStatus(record);
      if (!options.includeDeprecated && epistemicStatus === "deprecated") {
        continue;
      }

      const reasons: string[] = [];
      let score = 0;

      // 1. Semantic / lexical relevance
      const sem = options.semanticScores?.get(record.id);
      if (sem !== undefined) {
        score += Math.max(0, sem) * 2.0;
        reasons.push(`similaritate semantică (${sem.toFixed(2)})`);
      } else if (queryTokens.length > 0) {
        const lex = jaccardSimilarity(
          queryTokens,
          tokenizeMeaningful(`${record.content} ${record.context}`)
        );
        score += lex * 1.6;
        if (lex > 0) reasons.push(`potrivire lexicală (${lex.toFixed(2)})`);
      }

      // 2. Epistemic status weight (fapte confirmate > ipoteze > disputate)
      if (epistemicStatus === "confirmed-fact") {
        score += 0.65;
        reasons.push("fapt confirmat");
      } else if (epistemicStatus === "hypothesis") {
        score += 0.25;
        reasons.push("ipoteză / neconfirmat");
      } else if (epistemicStatus === "disputed") {
        score += 0.05;
        reasons.push("în conflict / necesită validare");
      } else {
        score -= 0.5;
        reasons.push("depășit");
      }

      // 3. Confidence + Recency decay (30 days half-life scale)
      score += record.confidence * 0.4;
      const ageDays = Math.max(0, (now - record.updatedAt) / (1000 * 60 * 60 * 24));
      const recency = 1 / (1 + ageDays / 30);
      score += recency * 0.35;

      // 4. Contextual category alignment
      if (targetCategory && record.category === targetCategory) {
        score += 0.3;
        reasons.push(`categorie contextuală (${targetCategory})`);
      }

      results.push({
        record,
        relevanceScore: Number(score.toFixed(4)),
        epistemicStatus,
        reasons,
      });
    }

    results.sort((a, b) => b.relevanceScore - a.relevanceScore);
    return results;
  }
}

export const memoryIntelligence = new MemoryIntelligenceEngine();
