/**
 * Library › Legislație: Legi românești citite direct din portalul oficial (legislatie.just.ro),
 * astfel încât textul este întotdeauna forma consolidată la zi.
 */
import laws from "../../data/library/laws.json";
import { plain } from "./library-search";

export interface LawEntry {
  id: string;
  short: string;
  title: string;
  status: string;
  about: string;
  official: string;
  /** Lege de modificare: modificările se citesc din forma la zi a legii de bază */
  readFrom?: string;
  aliases: string[];
  topics: string[];
}

export const LAWS = laws as LawEntry[];

/** Identifică legea dintr-o frază ("legea 448", "232/2022", "EAA") */
export function findLaw(phrase: string): LawEntry | null {
  const text = ` ${plain(phrase)} `;
  const byNumber = [...LAWS].sort((a, b) => Number(!!b.readFrom) - Number(!!a.readFrom));
  for (const law of byNumber) {
    for (const alias of law.aliases.filter((a) => /\d/.test(a))) {
      if (text.includes(` ${plain(alias)} `)) return law;
    }
  }
  for (const law of LAWS) {
    for (const alias of law.aliases) {
      if (text.includes(` ${plain(alias)} `)) return law;
    }
  }
  return null;
}

/** Împarte textul unei legi în articole: "Articolul 78" / "Art. 78" / "Articolul 78^1". */
export function splitArticles(text: string): { n: string; text: string }[] {
  const re = /(?:^|\n)\s*(?:Articolul|Art\.)\s+(\d+(?:\s*\^\s*\d+)?)\s*(?:\.|-|–|\n|$)/g;
  const marks: { n: string; at: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) marks.push({ n: m[1]!.replace(/\s+/g, ""), at: m.index });
  return marks.map((mark, i) => ({
    n: mark.n,
    text: text.slice(mark.at, marks[i + 1]?.at ?? text.length).trim().replace(/\n{3,}/g, "\n\n"),
  }));
}

/** Extrage textul exact al unui articol anume. */
export function findArticle(text: string, n: string): string | null {
  const want = n.replace(/\s+/g, "");
  const found = splitArticles(text).filter((a) => a.n === want);
  if (!found.length) return null;
  return found.reduce((best, a) => (a.text.length > best.text.length ? a : best)).text.slice(0, 6000);
}

/** Caută articole care menționează un subiect ("ce spune legea 232 despre sancțiuni"). */
export function searchArticles(text: string, query: string, limit = 5): { n: string; text: string }[] {
  const words = plain(query)
    .split(" ")
    .filter((w) => w.length > 3)
    .map((w) => (w.length > 6 ? w.slice(0, 6) : w));
  if (!words.length) return [];
  const scored = splitArticles(text)
    .map((a) => {
      const t = plain(a.text);
      const hits = words.filter((w) => t.includes(w)).length;
      return { a, hits };
    })
    .filter((x) => x.hits > 0)
    .sort((x, y) => y.hits - x.hits || x.a.text.length - y.a.text.length);
  const best = scored[0]?.hits ?? 0;
  return scored
    .filter((x) => x.hits === best)
    .slice(0, limit)
    .map((x) => ({ n: x.a.n, text: x.a.text.slice(0, 2500) }));
}

/** Recunoaște comanda vocală sau scrisă: "Ce spune articolul 78 din Legea 448?" */
export function parseLawCommand(input: string): { law: LawEntry; article: string } | null {
  const t = input.trim().replace(/[?.!]+$/, "");
  const m = t.match(/\b(?:articolul|art\.?)\s+(\d+(?:\s*\^\s*\d+)?)\b/i);
  if (!m) return null;
  const law = findLaw(t);
  return law ? { law, article: m[1]!.replace(/\s+/g, "") } : null;
}
