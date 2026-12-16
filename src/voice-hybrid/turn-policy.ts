/**
 * Reguli de conversație pentru ture vocale (fără dependențe, testabile).
 *
 * - isStopCommand: replica e doar o comandă de oprire („Stop”, „Stai”, „Gata”…).
 * - endsWithContinuation: fraza se termină într-un cuvânt de legătură, deci ideea nu e gata
 *   („…și”, „…pentru că”, „…deci”). În acest caz agentul mai ascultă în loc să răspundă.
 */

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP_PATTERN =
  /^(?:(?:hei|hey|ap|agent|ap agent)\s+)?(?:stop|stai|gata|opreste(?:-te)?|oprestete|taci|ajunge|halt)(?:\s+(?:te rog|putin|acum|asa|un pic|o clipa))?$/;

export function isStopCommand(text: string): boolean {
  const t = normalize(text);
  if (!t || t.split(" ").length > 4) return false;
  return STOP_PATTERN.test(t);
}

/** Cuvinte după care o frază rămâne, de regulă, neterminată în română. */
const CONTINUATION_WORDS = new Set([
  "si", "iar", "sau", "ori", "dar", "insa", "deci", "ca", "pentru", "fiindca", "deoarece",
  "daca", "cand", "care", "adica", "plus", "respectiv", "cu", "de", "la", "in", "pe", "din",
  "spre", "despre", "catre", "ca sa", "astfel", "apoi", "mai", "foarte", "cel", "cea", "un", "o",
]);

const CONTINUATION_BIGRAMS = new Set(["pentru ca", "ca sa", "in care", "pe care", "astfel incat", "si apoi"]);

export function endsWithContinuation(text: string): boolean {
  const raw = text.trim();
  if (!raw) return false;
  // Puncte de suspensie sau virgulă la final = idee în curs.
  if (/(\.\.\.|…|,)\s*$/.test(raw)) return true;
  const words = normalize(raw).split(" ").filter(Boolean);
  if (words.length === 0) return false;
  const last = words[words.length - 1];
  const lastTwo = words.slice(-2).join(" ");
  return CONTINUATION_BIGRAMS.has(lastTwo) || CONTINUATION_WORDS.has(last);
}

/** Lipește continuarea de fragmentul anterior. */
export function mergeContinuation(prefix: string, next: string): string {
  const a = prefix.trim().replace(/[.…]+$/, "");
  const b = next.trim();
  if (!a) return b;
  if (!b) return a;
  return `${a} ${b.charAt(0).toLowerCase()}${b.slice(1)}`;
}

/** Câte prelungiri consecutive acceptăm, ca să nu ascultăm la nesfârșit. */
export const MAX_CONTINUATIONS = 2;

/** Liniștea după care considerăm că ai terminat ideea (ms). Înainte era 800 ms. */
export const END_OF_TURN_SILENCE_MS = 1600;

/** Cât timp trebuie să vorbești peste agent ca să-l întrerupi (ms) — filtrează zgomotele scurte. */
export const BARGE_IN_MIN_SPEECH_MS = 280;
