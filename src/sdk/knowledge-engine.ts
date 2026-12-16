import type { AgentScope, MemoryEdge, MemoryItem, MemoryType } from "../lib/agent-types";
import {
  consolidateMemories,
  migrateLegacyMemories,
  normalizeText,
  retrieveContextForTurn,
  upsertMemory,
} from "../lib/agent-memory";
import { LocalVectorIndex } from "../lib/vector-index";
import type {
  ConversationSummary,
  EpistemicStatus,
  KnowledgeEntry,
  KnowledgeRetrievalResult,
} from "./types";

/**
 * Classifies whether a stored memory represents an empirically verified fact,
 * a working hypothesis, a user opinion/preference, or an inference.
 */
export function classifyEpistemicStatus(item: Pick<MemoryItem, "memoryType" | "source" | "value" | "confidence">): EpistemicStatus {
  const src = normalizeText(item.source || "");
  const val = normalizeText(item.value || "");

  if (
    src.includes("anaf") ||
    src.includes("legislat") ||
    src.includes("aps") ||
    src.includes("gleif") ||
    src.includes("ocr")
  ) {
    return "fact";
  }
  if (item.memoryType === "preferentiala" || /\b(prefer|consider|cred ca|parere|stil)\b/.test(val)) {
    return "opinion";
  }
  if (/\b(ipoteza|estimare|posibil|probabil|s ar putea|risc)\b/.test(val) || item.confidence < 0.72) {
    return "hypothesis";
  }
  if (item.memoryType === "decizionala" || item.memoryType === "strategica" || item.memoryType === "personala") {
    return "fact";
  }
  return "inference";
}

export class ApKnowledgeEngine {
  private readonly vectorIndex = new LocalVectorIndex<KnowledgeEntry>();

  public syncMemories(items: MemoryItem[]): KnowledgeEntry[] {
    this.vectorIndex.clear();
    const active = items.filter((m) => !m.validTo);
    const enriched: KnowledgeEntry[] = active.map((m) => {
      const epistemicStatus = classifyEpistemicStatus(m);
      return {
        ...m,
        epistemicStatus,
        verified: epistemicStatus === "fact" && m.confidence >= 0.85,
      };
    });

    this.vectorIndex.addBatch(
      enriched.map((entry) => ({
        id: entry.id,
        text: `${entry.key} ${entry.value} ${(entry.tags || []).join(" ")} ${entry.memoryType}`,
        metadata: entry,
      }))
    );

    return enriched;
  }

  /**
   * Retrieves top-K selective relevant memories + linked Knowledge Graph edges
   * instead of dumping the entire memory store into prompts.
   */
  public retrieveRelevantKnowledge(
    query: string,
    items: MemoryItem[],
    edges: MemoryEdge[],
    options?: { agentScope?: AgentScope; limit?: number }
  ): KnowledgeRetrievalResult {
    const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    const limit = Math.max(1, Math.min(options?.limit ?? 10, 20));
    const scope = options?.agentScope ?? "AP Agent";

    this.syncMemories(items);
    const vectorHits = query.trim() ? this.vectorIndex.search(query, limit, 0.14).results : [];
    const hybridHits = retrieveContextForTurn(items, query, scope, limit);

    const byId = new Map<string, MemoryItem>();
    for (const hit of vectorHits) {
      if (
        !Array.isArray(hit.metadata?.sharedWith) ||
        hit.metadata.sharedWith.includes(scope)
      ) {
        byId.set(hit.id, hit.metadata);
      }
    }
    for (const h of hybridHits) {
      if (!byId.has(h.id)) byId.set(h.id, h);
    }

    const selected = Array.from(byId.values()).slice(0, limit);
    const selectedIds = new Set(selected.map((m) => m.id));
    const relatedEdges = edges.filter(
      (e) => !e.validTo && (selectedIds.has(e.fromId) || (e.toId && selectedIds.has(e.toId)))
    );

    let factsCount = 0;
    let hypothesesCount = 0;
    const lines = selected.map((m) => {
      const status = classifyEpistemicStatus(m);
      if (status === "fact") factsCount++;
      else if (status === "hypothesis" || status === "inference") hypothesesCount++;
      return `- [${m.memoryType}|${status}] ${m.key}: ${m.value} (sursă: ${m.source})`;
    });

    const elapsed =
      typeof performance !== "undefined" ? performance.now() - t0 : Date.now() - t0;

    return {
      memories: selected,
      edges: relatedEdges.slice(0, 12),
      factsCount,
      hypothesesCount,
      summaryText: lines.join("\n"),
      latencyMs: Number(elapsed.toFixed(2)),
    };
  }

  /**
   * Builds a rolling summary for long conversation histories so context stays continuous
   * across page reloads without bloating prompts.
   */
  public summarizeConversationEpisode(
    messages: Array<{ role: string; text: string; timestamp?: string }>
  ): ConversationSummary {
    const userTurns = messages.filter((m) => m.role === "user" && m.text.trim());
    const decisions: string[] = [];
    const corrections: string[] = [];
    const topics = new Set<string>();

    for (const m of userTurns) {
      const txt = m.text.trim();
      const norm = normalizeText(txt);
      if (/\b(decid|aleg|mergem pe|aprob|facem|incepem)\b/.test(norm)) {
        decisions.push(txt.slice(0, 140));
      }
      if (/\b(nu mai|de fapt|gresit|corectez|schimba|nu vreau)\b/.test(norm)) {
        corrections.push(txt.slice(0, 140));
      }
      const words = norm.split(" ").filter((w) => w.length >= 5);
      for (const w of words.slice(0, 3)) topics.add(w);
    }

    const recentSlice = messages
      .slice(-6)
      .map((m) => `${m.role === "user" ? "Utilizator" : "Agent"}: ${m.text.slice(0, 130)}`)
      .join(" | ");

    return {
      id: `ep-${Date.now()}`,
      createdAt: new Date().toISOString(),
      messageCount: messages.length,
      summary: recentSlice || "Fără mesaje recente.",
      extractedDecisions: decisions.slice(-4),
      extractedCorrections: corrections.slice(-4),
      topics: Array.from(topics).slice(0, 8),
    };
  }

  /**
   * Procedural / corrective / preference learning from explicit user feedback
   * without contaminating model weights.
   */
  public learnFromInteraction(
    userMessage: string,
    currentItems: MemoryItem[],
    currentEdges: MemoryEdge[]
  ): {
    items: MemoryItem[];
    edges: MemoryEdge[];
    learned: Array<{ key: string; value: string; memoryType: MemoryType }>;
  } {
    const clean = userMessage.trim();
    const norm = normalizeText(clean);
    if (clean.length < 8) {
      return { items: currentItems, edges: currentEdges, learned: [] };
    }

    let nextItems = currentItems;
    let nextEdges = currentEdges;
    const learned: Array<{ key: string; value: string; memoryType: MemoryType }> = [];

    const rules: Array<{
      pattern: RegExp;
      keyPrefix: string;
      memoryType: MemoryType;
      relation?: string;
    }> = [
      {
        pattern: /\b(nu mai vreau|nu vreau|opreste|nu folosi|evita|gresit|de fapt)\b/i,
        keyPrefix: "Corecție utilizator",
        memoryType: "corectiva",
        relation: "corectează_comportament",
      },
      {
        pattern: /\b(prefer sa|prefer să|intotdeauna|regula mea|stilul meu)\b/i,
        keyPrefix: "Regulă operațională",
        memoryType: "preferentiala",
        relation: "definește_regulă",
      },
      {
        pattern: /\b(retine ca|reține că|tine minte|ține minte|memoreaza|memorează|obiectivul nostru)\b/i,
        keyPrefix: "Directivă strategică",
        memoryType: "strategica",
        relation: "stabilește_obiectiv",
      },
    ];

    for (const r of rules) {
      if (r.pattern.test(clean) || r.pattern.test(norm)) {
        const shortTopic = norm
          .split(" ")
          .filter((w) => w.length > 3)
          .slice(0, 4)
          .join("_");
        const key = `${r.keyPrefix} (${shortTopic || "general"})`;
        const outcome = upsertMemory(nextItems, nextEdges, {
          key,
          value: clean.slice(0, 260),
          memoryType: r.memoryType,
          source: "Învățare procedurală conversațională",
          priority: r.memoryType === "corectiva" ? 1 : 2,
          sharedWith: ["AP Agent"],
          relation: r.relation ? { relation: r.relation, toLabel: r.memoryType } : undefined,
        });
        nextItems = outcome.items;
        nextEdges = outcome.edges;
        learned.push({ key, value: clean.slice(0, 260), memoryType: r.memoryType });
        break;
      }
    }

    return { items: nextItems, edges: nextEdges, learned };
  }

  public consolidate(items: MemoryItem[], edges: MemoryEdge[]) {
    return consolidateMemories(items, edges);
  }

  public exportKnowledgeBundle(items: MemoryItem[], edges: MemoryEdge[]): string {
    return JSON.stringify(
      {
        format: "ap-knowledge-bundle-v1",
        exportedAt: new Date().toISOString(),
        items: items.map((m) => ({
          ...m,
          epistemicStatus: classifyEpistemicStatus(m),
        })),
        edges,
      },
      null,
      2
    );
  }

  public importKnowledgeBundle(
    rawJson: string,
    existingItems: MemoryItem[] = [],
    existingEdges: MemoryEdge[] = []
  ): { items: MemoryItem[]; edges: MemoryEdge[]; importedCount: number } {
    const parsed = JSON.parse(rawJson);
    const incomingItems = migrateLegacyMemories(parsed?.items || []);
    const incomingEdges: MemoryEdge[] = Array.isArray(parsed?.edges) ? parsed.edges : [];

    let nextItems = [...existingItems];
    let nextEdges = [...existingEdges];

    for (const item of incomingItems) {
      const outcome = upsertMemory(nextItems, nextEdges, {
        key: item.key,
        value: item.value,
        memoryType: item.memoryType,
        source: item.source || "Import JSON",
        priority: item.priority,
        sharedWith: item.sharedWith,
      });
      nextItems = outcome.items;
      nextEdges = outcome.edges;
    }

    const existingEdgeIds = new Set(nextEdges.map((e) => e.id));
    for (const e of incomingEdges) {
      if (e?.id && !existingEdgeIds.has(e.id)) {
        nextEdges.push(e);
      }
    }

    return {
      items: nextItems,
      edges: nextEdges,
      importedCount: incomingItems.length,
    };
  }
}

export const defaultKnowledgeEngine = new ApKnowledgeEngine();
