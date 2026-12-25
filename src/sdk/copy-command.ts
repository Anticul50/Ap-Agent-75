/**
 * Potrivire strictă pentru comanda vocală/scrisă de copiere.
 * Se activează DOAR când ÎNTREGUL mesaj este comanda (ex.: „copiază ultimul răspuns”, „copiază promptul”).
 * Orice alt mesaj (ex.: „Copiază mesajul lui Ion în notițe”) merge mai departe la AI.
 */
export type CopyCommandTarget = "reply" | "prompt";

const EXACT_COPY_RE =
  /^(?:(?:te\s+rog|rog|poti\s+sa|hai\s+sa)\s+)?(?:(?:copiaza|copie|da\s+copy|copy)(?:\s+la)?|fa\s+copy(?:\s+la)?)\s+(?:(?:ultimul|ultima|cel\s+mai\s+recent)\s+)?(raspuns|raspunsul|prompt|promptul|mesaj|mesajul)(?:\s+(?:tau|de\s+mai\s+sus|precedent|generat|primit))?$/;

export function parseExactCopyCommand(raw: string): CopyCommandTarget | null {
  if (typeof raw !== "string") return null;
  const norm = raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[,;:]+/g, " ")
    .replace(/[.!?…]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!norm) return null;
  const match = norm.match(EXACT_COPY_RE);
  if (!match) return null;

  const target = match[1];
  return target === "prompt" || target === "promptul" ? "prompt" : "reply";
}
