/**
 * Fraza de trezire, recunoscută din TEXT (după transcriere), nu din sunet.
 * Așa funcționează la fel pe Android, desktop și web, și se poate testa.
 *
 * Acceptă la începutul frazei: „Agent”, „Hei agent”, „Salut agent”, „Alo agent”, „AP Agent”,
 * plus variantele în care Whisper aude „ajent”, „acent”, „a gent”, „agentule”.
 */
export interface WakeMatch {
  matched: boolean;
  /** Ce ai spus după fraza de trezire (comanda), fără punctuația de la început. */
  rest: string;
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

// salut/hei/alo opțional, apoi „ap”/„a pe” opțional, apoi agent (cu variantele auzite greșit).
const WAKE_RE =
  /^[\s,.!?"'„”-]*(?:(?:hei|hey|hai|ei|alo|salut|buna|bună)[\s,.!-]+)?(?:(?:a\s*p|a\s+pe|ape|ei\s*pi)[\s,.-]*)?(?:a\s?gent|ajent|acent|ad?gent|eigent|agentu(?:le)?|agentul)\b[\s,.!?:-]*/;

export function matchWakePhrase(text: string): WakeMatch {
  const original = String(text || "").trim();
  if (!original) return { matched: false, rest: "" };
  const folded = fold(original);
  const m = folded.match(WAKE_RE);
  if (!m) return { matched: false, rest: "" };
  // Lungimea potrivirii e aceeași în textul fără diacritice (NFD + eliminare semne păstrează literele de bază).
  const rest = sliceAfterFolded(original, m[0].length).trim();
  return { matched: true, rest };
}

/** Taie din textul original exact cât s-a potrivit în varianta fără diacritice. */
function sliceAfterFolded(original: string, foldedLen: number): string {
  let consumed = 0;
  for (let i = 0; i < original.length; i++) {
    consumed += fold(original[i]!).length;
    if (consumed >= foldedLen) return original.slice(i + 1);
  }
  return "";
}

/** Fraze de probă, folosite și în documentație. */
export const WAKE_EXAMPLES = ["Agent, ce am azi?", "Hei agent", "Salut agent, notează ceva", "AP Agent, ascultă"];
