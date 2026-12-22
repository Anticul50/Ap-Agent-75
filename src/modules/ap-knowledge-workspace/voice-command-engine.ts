/**
 * AP PERSONAL KNOWLEDGE WORKSPACE — Deterministic Voice Command Parser
 *
 * Parses natural Romanian (and English) spoken commands for:
 * - Creating notes/documents
 * - Consulting / reading documents aloud
 * - Updating / appending content to documents
 * - Creating & completing project tasks
 * - Linking two documents in the knowledge graph
 * - Triggering semantic search
 * - Capturing voice conversation summaries
 *
 * Runs 100% locally at 0 cost with prompt-injection screening.
 */

import { normalizeText } from "../../lib/agent-memory";
import { guardUntrustedContent } from "../../sdk/security-cost-guard";
import type { KnowledgeSpace, ParsedVoiceCommand } from "./contracts";

function inferSpace(text: string): KnowledgeSpace {
  const n = normalizeText(text);
  if (/\b(personal|familie|sanatate|acasa|jurnal|privat)\b/.test(n)) {
    return "personal";
  }
  return "profesional";
}

function cleanPhrase(raw: string): string {
  return raw
    .replace(/^[\s:,\-–—]+|[\s.,;!?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parse a spoken or typed command into a structured workspace action.
 */
export function parseWorkspaceVoiceCommand(rawInput: string): ParsedVoiceCommand {
  const rawText = String(rawInput || "").trim();
  const guarded = guardUntrustedContent(rawText);
  const sanitizedText = guarded.safeText.trim();
  const norm = normalizeText(sanitizedText);

  if (!sanitizedText) {
    return {
      rawText,
      sanitizedText: "",
      intent: "unknown",
      confidence: 0,
    };
  }

  // 1. Capture voice conversation snippet
  const captureMatch = sanitizedText.match(
    /^(?:salveaz[aă]\s+din\s+conversa[tț]i[ae](?:\s+vocal[aă])?|captureaz[aă]\s+conversa[tț]i[ae]|re[tț]ine\s+din\s+discu[tț]ie)\s*[:\-–]?\s*(.+)$/i
  );
  if (captureMatch?.[1]) {
    const content = cleanPhrase(captureMatch[1]);
    return {
      rawText,
      sanitizedText,
      intent: "capture_voice_conversation",
      title: `Captură vocală ${new Date().toLocaleDateString("ro-RO")}`,
      content,
      space: inferSpace(content),
      confidence: 0.94,
    };
  }

  // 2. Link two documents: "conectează X cu Y" / "leagă documentul X de Y"
  const linkMatch = sanitizedText.match(
    /^(?:conecteaz[aă]|leag[aă]|asociaz[aă])(?:\s+documentul|\s+noti[tț]a)?\s+(.+?)\s+(?:cu|de|la)\s+(?:documentul\s+|noti[tț]a\s+)?(.+)$/i
  );
  if (linkMatch?.[1] && linkMatch?.[2]) {
    return {
      rawText,
      sanitizedText,
      intent: "link_documents",
      title: cleanPhrase(linkMatch[1]),
      secondaryTitle: cleanPhrase(linkMatch[2]),
      confidence: 0.92,
    };
  }

  // 3. Complete task: "marchează sarcina X finalizată" / "finalizează sarcina X"
  const completeTaskMatch = sanitizedText.match(
    /^(?:marcheaz[aă]\s+sarcina|finalizeaz[aă]\s+sarcina|închide\s+sarcina|completeaz[aă]\s+task(?:-ul)?)\s+(.+?)(?:\s+(?:ca\s+)?(?:finalizat[aă]|gata|complet[aă]))?$/i
  );
  if (completeTaskMatch?.[1]) {
    return {
      rawText,
      sanitizedText,
      intent: "complete_task",
      title: cleanPhrase(completeTaskMatch[1]),
      confidence: 0.91,
    };
  }

  // 4. Create task: "adaugă sarcină X la proiectul Y" / "creează task X"
  const taskMatch = sanitizedText.match(
    /^(?:adaug[aă]|creeaz[aă]|nou[aă])\s+(?:o\s+)?(?:sarcin[aă]|task)(?:\s+nou[aă])?\s*[:\-–]?\s*(.+?)(?:\s+(?:la|în)\s+proiectul\s+(.+))?$/i
  );
  if (taskMatch?.[1]) {
    const title = cleanPhrase(taskMatch[1]);
    const projectName = taskMatch[2] ? cleanPhrase(taskMatch[2]) : undefined;
    return {
      rawText,
      sanitizedText,
      intent: "create_task",
      title,
      projectName,
      space: inferSpace(`${title} ${projectName || ""}`),
      confidence: 0.92,
    };
  }

  // 5. Append / update existing document:
  //    "actualizează documentul X cu Y" | "adaugă la documentul X: Y" | "completează notița X cu Y"
  const appendMatch = sanitizedText.match(
    /^(?:actualizeaz[aă]|completeaz[aă]|adaug[aă]\s+(?:la|în))(?:\s+(?:documentul|noti[tț]a|nota))?\s+(.+?)(?:\s+cu\s+|\s*[:\-–]\s*)(.+)$/i
  );
  if (appendMatch?.[1] && appendMatch?.[2]) {
    return {
      rawText,
      sanitizedText,
      intent: "append_document",
      title: cleanPhrase(appendMatch[1]),
      content: cleanPhrase(appendMatch[2]),
      confidence: 0.93,
    };
  }

  // 6. Read / consult document: "citește documentul X" | "consultă notița X" | "deschide documentul X"
  const readMatch = sanitizedText.match(
    /^(?:cite[sș]te|consult[aă]|deschide|rezum[aă]|arat[aă](?:-mi)?)\s+(?:documentul|noti[tț]a|nota|fi[sș]a)?\s*(.+)$/i
  );
  if (readMatch?.[1]) {
    return {
      rawText,
      sanitizedText,
      intent: "read_document",
      title: cleanPhrase(readMatch[1]),
      confidence: 0.9,
    };
  }

  // 7. Create note / document:
  //    "creează notiță [Titlu] despre [Conținut]" | "creează document [Titlu]: [Conținut]"
  const createMatch = sanitizedText.match(
    /^(?:creeaz[aă]|salveaz[aă]|noteaz[aă]|scrie)(?:\s+(?:o\s+|un\s+)?)?(?:noti[tț][aă]|not[aă]|document)(?:\s+nou[aă]?)?\s*(?:cu\s+titlul\s+)?(.+)$/i
  );
  if (createMatch?.[1]) {
    const rest = cleanPhrase(createMatch[1]);
    const splitMatch = rest.match(/^(.+?)(?:\s+(?:despre|cu\s+con[tț]inutul|cu\s+textul)\s+|\s*[:\-–]\s*)(.+)$/i);
    if (splitMatch?.[1] && splitMatch?.[2]) {
      const title = cleanPhrase(splitMatch[1]);
      const content = cleanPhrase(splitMatch[2]);
      return {
        rawText,
        sanitizedText,
        intent: "create_document",
        title,
        content,
        space: inferSpace(`${title} ${content}`),
        confidence: 0.93,
      };
    }
    return {
      rawText,
      sanitizedText,
      intent: "create_document",
      title: rest.slice(0, 80),
      content: rest,
      space: inferSpace(rest),
      confidence: 0.85,
    };
  }

  // 8. Semantic search: "caută semantic X" | "caută în documente X" | "găsește informații despre X"
  const searchMatch = sanitizedText.match(
    /^(?:caut[aă]|g[aă]se[sș]te)(?:\s+semantic)?(?:\s+în\s+(?:documente|noti[tț]e|cuno[sș]tin[tț]e))?(?:\s+informa[tț]ii\s+despre|\s+despre)?\s+(.+)$/i
  );
  if (searchMatch?.[1]) {
    return {
      rawText,
      sanitizedText,
      intent: "semantic_search",
      query: cleanPhrase(searchMatch[1]),
      confidence: 0.9,
    };
  }

  // Fallback heuristic when user starts with "cauta"
  if (norm.startsWith("cauta ") || norm.startsWith("search ")) {
    return {
      rawText,
      sanitizedText,
      intent: "semantic_search",
      query: cleanPhrase(sanitizedText.replace(/^(caut[aă]|search)\s+/i, "")),
      confidence: 0.8,
    };
  }

  return {
    rawText,
    sanitizedText,
    intent: "unknown",
    query: sanitizedText,
    confidence: 0.25,
  };
}
