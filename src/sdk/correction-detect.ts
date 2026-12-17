/**
 * Recunoaște când utilizatorul dă o regulă de durată („de acum…”, „nu mai…”, „întotdeauna…”),
 * ca agentul să propună s-o rețină în profilul de preferințe. Nu salvează nimic singur.
 */
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const STANDING =
  /\b(de acum( inainte)?|de-acum|pe viitor|data viitoare|intotdeauna|mereu|niciodata|de fiecare data|nu mai (face|scrie|folosi|pune|da|raspunde|spune|incepe)|sa nu mai|ti-?am mai spus|ti-?am zis|prefer (sa|ca)?|vreau (sa|ca) (raspunzi|scrii|imi raspunzi|imi scrii|folosesti|vorbesti))\b/;

/** Întrebările nu sunt reguli („nu mai ai nimic de spus?”). */
const QUESTION = /\?\s*$/;

export function looksLikeStandingRule(text: string): boolean {
  const t = fold(text || "").trim();
  if (t.length < 12 || t.length > 400 || QUESTION.test(t)) return false;
  return STANDING.test(t);
}

/** Textul propus pentru regulă: mesajul utilizatorului, curățat, fără politețuri de început. */
export function ruleTextFrom(text: string): string {
  return (text || "")
    .replace(/\s+/g, " ")
    .replace(/^(te rog,?\s*|ok,?\s*|bun,?\s*)/i, "")
    .trim()
    .replace(/^./, (c) => c.toUpperCase())
    .slice(0, 300);
}
