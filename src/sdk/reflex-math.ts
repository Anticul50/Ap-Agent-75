/**
 * Nivelul Reflex: calcule și date răspunse local, exact, fără model (cost 0).
 *  - „cât face 15% din 240”, „cât e 12 ori 7”, „cât face 1200 împărțit la 3 plus 50”
 *  - „ce dată e mâine / poimâine”, „ce zi e mâine”
 *  - „câte zile mai sunt până la 25 decembrie / Crăciun / Revelion / 1 martie”
 * Ce nu înțelege exact întoarce null și merge mai departe (la model), ca înainte.
 */
import { evalFormula, parseFormula } from "./strategy";

const ZILE = ["duminică", "luni", "marți", "miercuri", "joi", "vineri", "sâmbătă"];
const LUNI = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"];
const LUNI_FOLD = LUNI.map((l) => l.normalize("NFD").replace(/[\u0300-\u036f]/g, ""));

/** Afișare românească: virgulă zecimală, puncte la mii, max 2 zecimale. */
export function fmtRo(n: number): string {
  const r = Math.round(n * 100) / 100;
  return r.toLocaleString("ro-RO", { maximumFractionDigits: 2 });
}

/** `t` vine deja fără diacritice și cu litere mici. */
export function tryCalc(t: string): { reply: string; expr: string } | null {
  const m = /^(?:cat (?:face|fac|e|este|inseamna)|calculeaza|calculeaza-mi)\s+(.+)$/.exec(t);
  if (!m) return null;
  let e = ` ${m[1]!} `;
  // numere românești: 1.200,50 -> 1200.50
  e = e.replace(/(\d{1,3}(?:\.\d{3})+)(?:,(\d+))?/g, (_s, a: string, b?: string) => a.replace(/\./g, "") + (b ? "." + b : ""));
  e = e.replace(/(\d),(\d)/g, "$1.$2");
  // procente: „15% din 240” / „15 la suta din 240”
  e = e.replace(/(\d+(?:\.\d+)?)\s*(?:%|la suta|procente?)\s*din\s*(\d+(?:\.\d+)?)/g, "($1*$2/100)");
  e = e
    .replace(/\b(?:inmultit cu|ori|x)\b/g, " * ")
    .replace(/\b(?:impartit la|supra|pe)\b/g, " / ")
    .replace(/\b(?:plus|si)\b/g, " + ")
    .replace(/\b(?:minus|fara)\b/g, " - ")
    .replace(/\b(?:lei|ron|euro|eur|ani|de)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!/\d/.test(e) || /[a-z]/.test(e)) return null; // rămas text => nu e calcul curat
  if (!/[+\-*/]/.test(e.replace(/^\(?-/, ""))) return null; // un singur număr nu e calcul
  try {
    const v = evalFormula(parseFormula(e), {});
    if (!Number.isFinite(v)) return null;
    return { reply: `Face ${fmtRo(v)}.`, expr: e };
  } catch {
    return null;
  }
}

/** „7 zile”, „73 de zile” (de la 20 în sus, româna cere „de”). */
const zile = (n: number) => (n % 100 === 0 || n % 100 >= 20 ? `${n} de zile` : `${n} zile`);

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

function namedDate(q: string, now: Date): { date: Date; label: string } | null {
  const y = now.getFullYear();
  const next = (m: number, d: number, label: string) => {
    let date = new Date(y, m, d);
    if (startOfDay(date) < startOfDay(now)) date = new Date(y + 1, m, d);
    return { date, label };
  };
  if (/^craciun/.test(q)) return next(11, 25, "Crăciun");
  if (/^(?:revelion|anul nou)/.test(q)) return next(0, 1, "Anul Nou");
  if (/^(?:1|intai) iunie|^ziua copilului/.test(q)) return next(5, 1, "1 Iunie");
  if (/^ziua nationala|^1 decembrie/.test(q)) return next(11, 1, "1 Decembrie");
  const m = /^(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?/.exec(q);
  if (m) {
    const mi = LUNI_FOLD.indexOf(m[2]!);
    if (mi < 0) return null;
    const day = Number(m[1]);
    if (day < 1 || day > 31) return null;
    if (m[3]) return { date: new Date(Number(m[3]), mi, day), label: `${day} ${LUNI[mi]} ${m[3]}` };
    return next(mi, day, `${day} ${LUNI[mi]}`);
  }
  return null;
}

export function tryDate(t: string, now: Date): string | null {
  const rel = /^ce (?:data|zi) (?:e|este|va fi|o sa fie|avem) (maine|poimaine|peste (\d{1,3}) zile)$/.exec(t);
  if (rel) {
    const add = rel[1] === "maine" ? 1 : rel[1] === "poimaine" ? 2 : Number(rel[2]);
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + add);
    const when = rel[1] === "maine" ? "Mâine" : rel[1] === "poimaine" ? "Poimâine" : `Peste ${add} zile`;
    return `${when} e ${ZILE[d.getDay()]}, ${d.getDate()} ${LUNI[d.getMonth()]} ${d.getFullYear()}.`;
  }
  const until = /^(?:cate zile (?:mai )?(?:sunt|raman|am|avem)|in cate zile e|cat mai e) (?:pana )?(?:la|de) (.+)$/.exec(t);
  if (until) {
    const nd = namedDate(until[1]!.trim(), now);
    if (!nd) return null;
    const days = Math.round((startOfDay(nd.date).getTime() - startOfDay(now).getTime()) / 86_400_000);
    if (days === 0) return `${nd.label} e azi.`;
    if (days < 0) return `${nd.label} a fost acum ${-days === 1 ? "o zi" : zile(-days)}.`;
    return `Până la ${nd.label} ${days === 1 ? "mai e o zi" : `mai sunt ${zile(days)}`} (${ZILE[nd.date.getDay()]}).`;
  }
  return null;
}
