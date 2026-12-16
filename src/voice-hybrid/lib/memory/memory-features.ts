import { globalStop } from "../global-stop";
import {
  type MemoryCategorySuite,
  createMemoryCategories,
  memoryCategories,
} from "./memory-categories";
import {
  MemoryIntelligenceEngine,
  classifyEpistemicStatus,
  memoryIntelligence,
  type MemoryIngestResult,
} from "./memory-intelligence";
import {
  MemoryRepository,
  memoryRepository,
} from "./memory-repository";
import {
  MemorySemanticEngine,
  memorySemanticEngine,
} from "./memory-semantic";
import {
  MemoryGovernanceEngine,
  memoryGovernance,
} from "./memory-governance";
import { redactSensitiveInformation } from "./memory-schema";
import type { MemoryRecord } from "./memory-contract";

export interface MemorizeActionResult {
  saved: boolean;
  ingestResult: MemoryIngestResult;
  confirmationText: string;
}

export interface DailySummaryResult {
  hasData: boolean;
  dateISO: string;
  totalEvents: number;
  records: MemoryRecord[];
  summary: string;
  usedLLM: boolean;
}

export interface RoutinesFeatureStatus {
  enabled: false;
  message: string;
}

export interface CorrectMemoryResult {
  corrected: boolean;
  reason: "updated" | "not-found";
  previousContent: string | null;
  record: MemoryRecord | null;
  reindexed: boolean;
  confirmationText: string;
}

export interface ForgetMemoryResult {
  deleted: boolean;
  deletedRecord: MemoryRecord | null;
  confirmationText: string;
}

export interface ExplicitMemoryCommandResult {
  action: "memorize" | "correct" | "delete";
  confirmationText: string;
}

export type OptionalLLMSummarizer = (
  promptData: string,
  signal: AbortSignal
) => Promise<string | null>;

function getDayBounds(referenceDate: Date = new Date()): {
  startOfDay: number;
  endOfDay: number;
  dateISO: string;
} {
  const start = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    0,
    0,
    0,
    0
  );
  const end = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    23,
    59,
    59,
    999
  );
  const year = start.getFullYear();
  const month = String(start.getMonth() + 1).padStart(2, "0");
  const day = String(start.getDate()).padStart(2, "0");

  return {
    startOfDay: start.getTime(),
    endOfDay: end.getTime(),
    dateISO: `${year}-${month}-${day}`,
  };
}

const CATEGORY_LABELS_RO: Record<MemoryRecord["category"], string> = {
  episodic: "evenimente",
  semantic: "cunoștințe",
  personal: "preferințe personale",
  working: "context curent",
  project: "proiecte",
  procedural: "proceduri",
  decision: "decizii",
};

export class MemoryFeaturesService {
  private readonly repository: MemoryRepository;
  private readonly categories: MemoryCategorySuite;
  private readonly semantic: MemorySemanticEngine;
  private readonly intelligence: MemoryIntelligenceEngine;
  private readonly governance: MemoryGovernanceEngine;

  constructor(deps: {
    repository?: MemoryRepository;
    categories?: MemoryCategorySuite;
    semantic?: MemorySemanticEngine;
    intelligence?: MemoryIntelligenceEngine;
    governance?: MemoryGovernanceEngine;
  } = {}) {
    this.repository = deps.repository ?? memoryRepository;
    this.categories =
      deps.categories ?? createMemoryCategories(this.repository);
    this.semantic = deps.semantic ?? memorySemanticEngine;
    this.intelligence = deps.intelligence ?? memoryIntelligence;
    this.governance =
      deps.governance ??
      new MemoryGovernanceEngine({
        repository: this.repository,
        categories: this.categories,
        semantic: this.semantic,
        intelligence: this.intelligence,
      });
  }

  private assertActive(signal: AbortSignal): void {
    signal.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP activ");
    }
  }

  async memorizeNote(
    rawText: string,
    signal: AbortSignal,
    options: { context?: string; tags?: string[] } = {}
  ): Promise<MemorizeActionResult> {
    this.assertActive(signal);

    const cleaned = rawText
      .replace(/^(memorează|memoreaza|ține minte|tine minte|notează|noteaza)\s*[:,-]?\s*/i, "")
      .trim();

    if (!cleaned) {
      throw new Error("Introdu sau rostește textul pe care dorești să îl memorez.");
    }

    const ingestResult = await this.intelligence.ingest(
      cleaned,
      {
        source: "user-explicit",
        context: options.context ?? "Salvare explicită prin «Memorează ceva»",
        tags: options.tags,
        indexSemantically: true,
      },
      signal
    );

    const catLabel = CATEGORY_LABELS_RO[ingestResult.record.category];
    const indexLabel = ingestResult.indexed
      ? "indexat semantic"
      : "salvat local (neindexat semantic)";

    let confirmationText: string;
    if (ingestResult.action === "duplicate-merged") {
      confirmationText = `Informația există deja în categoria «${catLabel}» și a fost actualizată fără duplicare: „${ingestResult.record.content}”.`;
    } else if (ingestResult.action === "flagged-contradiction") {
      const firstConflict = ingestResult.contradictions[0]?.existingRecord.content ?? "";
      confirmationText = `Am salvat nota ca disputată în «${catLabel}» (${indexLabel}), deoarece poate contrazice o informație anterioară („${firstConflict}”). Informația existentă nu a fost modificată automat.`;
    } else {
      const epistemicNote =
        classifyEpistemicStatus(ingestResult.record) === "confirmed-fact"
          ? "confirmată"
          : "salvată ca neconfirmată / ipoteză";
      confirmationText = `Am memorat în categoria «${catLabel}» (${epistemicNote}, ${indexLabel}): „${ingestResult.record.content}”.`;
    }

    return {
      saved: true,
      ingestResult,
      confirmationText,
    };
  }

  async recallMemory(
    query: string,
    signal: AbortSignal,
    limit = 5
  ): Promise<{
    records: MemoryRecord[];
    usedSemanticSearch: boolean;
  }> {
    this.assertActive(signal);

    try {
      const semanticRes = await this.semantic.searchSemantic(
        query,
        { limit, minSimilarity: 0.18 },
        signal
      );
      if (semanticRes.matches.length > 0) {
        return {
          records: semanticRes.matches.map(m => m.record),
          usedSemanticSearch: true,
        };
      }
    } catch (error) {
      if (
        (error instanceof DOMException && error.name === "AbortError") ||
        globalStop.isHalted()
      ) {
        throw error;
      }
    }

    const lexicalRes = await this.repository.search(
      { text: query, limit, omitEmbeddings: true },
      signal
    );
    return {
      records: lexicalRes.map(hit => hit.record),
      usedSemanticSearch: false,
    };
  }

  async generateDailySummary(
    signal: AbortSignal,
    options: {
      referenceDate?: Date;
      llmSummarizer?: OptionalLLMSummarizer;
    } = {}
  ): Promise<DailySummaryResult> {
    this.assertActive(signal);

    const { startOfDay, endOfDay, dateISO } = getDayBounds(
      options.referenceDate
    );

    const [persistentToday, workingToday] = await Promise.all([
      this.repository.list(
        {
          fromTimestamp: startOfDay,
          toTimestamp: endOfDay,
          includeDeprecated: false,
          omitEmbeddings: true,
        },
        signal
      ),
      this.categories.working.list(
        {
          fromTimestamp: startOfDay,
          toTimestamp: endOfDay,
          includeDeprecated: false,
        },
        signal
      ),
    ]);

    const combined = [...persistentToday, ...workingToday].sort(
      (a, b) => b.updatedAt - a.updatedAt
    );

    if (combined.length === 0) {
      return {
        hasData: false,
        dateISO,
        totalEvents: 0,
        records: [],
        summary: `Nu există evenimente sau informații memorate astăzi (${dateISO}) pentru a genera un rezumat al zilei.`,
        usedLLM: false,
      };
    }

    const grouped = new Map<MemoryRecord["category"], MemoryRecord[]>();
    for (const item of combined) {
      const list = grouped.get(item.category) ?? [];
      list.push(item);
      grouped.set(item.category, list);
    }

    const bulletLines: string[] = [];
    for (const [category, items] of grouped.entries()) {
      const label = CATEGORY_LABELS_RO[category];
      const previews = items
        .slice(0, 3)
        .map(rec => {
          const status = classifyEpistemicStatus(rec);
          const tag =
            status === "confirmed-fact"
              ? ""
              : status === "disputed"
                ? " [în conflict]"
                : " [neconfirmat]";
          const safeContent = rec.sensitive
            ? redactSensitiveInformation(rec.content)
            : rec.content;
          const displayContent =
            rec.sensitive && safeContent === rec.content
              ? "[informație sensibilă protejată]"
              : safeContent;
          return `${displayContent}${tag}`;
        })
        .join("; ");
      bulletLines.push(`• ${label} (${items.length}): ${previews}`);
    }

    const deterministicSummary = [
      `Rezumatul zilei (${dateISO}) — ${combined.length} ${combined.length === 1 ? "element înregistrat" : "elemente înregistrate"}:`,
      ...bulletLines,
    ].join("\n");

    if (options.llmSummarizer) {
      try {
        const nonSensitiveForLLM = combined.filter(item => !item.sensitive);
        if (nonSensitiveForLLM.length === 0) {
          return {
            hasData: true,
            dateISO,
            totalEvents: combined.length,
            records: combined,
            summary: deterministicSummary,
            usedLLM: false,
          };
        }

        const llmInput = nonSensitiveForLLM
          .slice(0, 12)
          .map(
            item =>
              `[${item.category}] (${new Date(item.createdAt).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" })}) ${item.content}`
          )
          .join("\n");

        const llmText = await options.llmSummarizer(
          `Rezumă concis în limba română exclusiv pe baza următoarelor înregistrări reale de astăzi (${dateISO}), fără a inventa detalii:\n${llmInput}`,
          signal
        );

        if (llmText && llmText.trim()) {
          return {
            hasData: true,
            dateISO,
            totalEvents: combined.length,
            records: combined,
            summary: llmText.trim(),
            usedLLM: true,
          };
        }
      } catch (error) {
        if (
          (error instanceof DOMException && error.name === "AbortError") ||
          globalStop.isHalted()
        ) {
          throw error;
        }
        // Fallback sigur la rezumatul determinist din datele reale
      }
    }

    return {
      hasData: true,
      dateISO,
      totalEvents: combined.length,
      records: combined,
      summary: deterministicSummary,
      usedLLM: false,
    };
  }

  async correctNote(
    queryOrId: string,
    newContent: string,
    signal: AbortSignal,
    options: { tags?: string[]; context?: string } = {}
  ): Promise<CorrectMemoryResult> {
    this.assertActive(signal);
    const targetQuery = queryOrId.trim();
    const cleanNew = newContent.trim();
    if (!targetQuery || !cleanNew) {
      throw new Error("Specifică atât informația vizată, cât și noul conținut.");
    }

    let target = await this.repository.getById(targetQuery, signal);
    if (!target) {
      const recalled = await this.recallMemory(targetQuery, signal, 1);
      target = recalled.records[0] ?? null;
    }

    if (!target) {
      return {
        corrected: false,
        reason: "not-found",
        previousContent: null,
        record: null,
        reindexed: false,
        confirmationText: `Nu am găsit nicio informație memorată despre „${targetQuery}” pentru a o corecta.`,
      };
    }

    const updated = await this.governance.correctMemory(
      target.id,
      {
        content: cleanNew,
        tags: options.tags,
        context: options.context,
        validationState: "user-confirmed",
        reindexSemantically: true,
      },
      signal
    );

    const indexNote = updated.reindexed ? " și reindexat semantic" : "";
    return {
      corrected: true,
      reason: "updated",
      previousContent: target.content,
      record: updated.record,
      reindexed: updated.reindexed,
      confirmationText: `Am corectat informația din memorie${indexNote}: „${updated.record.content}”.`,
    };
  }

  async forgetNote(
    queryOrId: string,
    signal: AbortSignal
  ): Promise<ForgetMemoryResult> {
    this.assertActive(signal);
    const targetQuery = queryOrId.trim();
    if (!targetQuery) {
      throw new Error("Specifică ce informație dorești să ștergi din memorie.");
    }

    let target = await this.repository.getById(targetQuery, signal);
    if (!target) {
      const recalled = await this.recallMemory(targetQuery, signal, 1);
      target = recalled.records[0] ?? null;
    }

    if (!target) {
      return {
        deleted: false,
        deletedRecord: null,
        confirmationText: `Nu am găsit nicio informație memorată despre „${targetQuery}”.`,
      };
    }

    const deleted = await this.governance.deleteMemory(target.id, signal);
    if (!deleted) {
      return {
        deleted: false,
        deletedRecord: null,
        confirmationText: `Nu am putut șterge informația despre „${targetQuery}”.`,
      };
    }

    return {
      deleted: true,
      deletedRecord: target,
      confirmationText: `Am șters din memoria locală: „${target.content}”.`,
    };
  }

  async handleExplicitMemoryCommand(
    rawText: string,
    signal: AbortSignal
  ): Promise<ExplicitMemoryCommandResult | null> {
    this.assertActive(signal);
    const trimmed = rawText.trim();
    if (!trimmed) return null;

    const correctMatch = trimmed.match(
      /^(?:corecteaz[aă]\s+(?:în|in)\s+memorie|actualizeaz[aă]\s+(?:în|in)\s+memorie)\s*[:,-]?\s*(.+?)\s*(?:->|=>|\bcu\b)\s*(.+)$/i
    );
    if (correctMatch) {
      const res = await this.correctNote(correctMatch[1], correctMatch[2], signal);
      return { action: "correct", confirmationText: res.confirmationText };
    }

    const deleteMatch = trimmed.match(
      /^(?:[sș]terge\s+din\s+memorie|uit[aă]\s+din\s+memorie|[sș]terge\s+nota(?:\s+despre)?)\s*[:,-]?\s+(.+)$/i
    );
    if (deleteMatch) {
      const res = await this.forgetNote(deleteMatch[1], signal);
      return { action: "delete", confirmationText: res.confirmationText };
    }

    const memorizeMatch = trimmed.match(
      /^(?:memoreaz[aă]|ține minte|tine minte|noteaz[aă])\s*[:,-]?\s+(.+)$/i
    );
    if (memorizeMatch) {
      const res = await this.memorizeNote(memorizeMatch[1], signal);
      return { action: "memorize", confirmationText: res.confirmationText };
    }

    return null;
  }

  getRoutinesStatus(): RoutinesFeatureStatus {
    return {
      enabled: false,
      message:
        "Funcționalitatea «Rutinele mele» este dezactivată până la implementarea motorului dedicat.",
    };
  }
}

export const memoryFeatures = new MemoryFeaturesService({
  repository: memoryRepository,
  categories: memoryCategories,
  semantic: memorySemanticEngine,
  intelligence: memoryIntelligence,
  governance: memoryGovernance,
});
