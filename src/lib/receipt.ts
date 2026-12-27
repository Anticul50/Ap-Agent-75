/** Bonul fotografiat: suma, data, firma și CIF-ul, scoase din textul citit pe telefon. Tu verifici înainte să intre la cheltuieli. */
import { loadFinance, parseAmount, type FinanceEntry } from "./finance";

export interface Receipt {
  amount: number;
  date: string;
  party: string;
  cif: string;
}

const plain = (s: string) => s.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const MONEY = /(?<![\d.,])(\d{1,3}(?:[ .]\d{3})+|\d+)\s?[.,]\s?(\d{2})(?![\d.,%])/g;
const amounts = (line: string) => [...line.matchAll(MONEY)].map((m) => Number(`${m[1]!.replace(/[ .]/g, "")}.${m[2]}`)).filter((n) => n > 0);

/** Cifra de control a unui CIF românesc: un număr citit greșit se vede. */
export function validCif(cif: string): boolean {
  if (!/^\d{2,10}$/.test(cif)) return false;
  const body = cif.slice(0, -1).padStart(9, "0");
  const sum = [7, 5, 3, 2, 1, 7, 5, 3, 2].reduce((s, k, i) => s + k * Number(body[i]), 0);
  return ((sum * 10) % 11) % 10 === Number(cif.at(-1));
}

export function parseReceipt(text: string, now = new Date()): Receipt {
  const raw = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const lines = raw.map(plain);
  const near = (i: number) => (amounts(lines[i]!).length ? amounts(lines[i]!) : amounts(lines[i + 1] || ""));
  const pick = (re: RegExp, not = /$^/) => lines.flatMap((l, i) => (re.test(l) && !not.test(l) ? near(i) : []));
  const total = pick(/\bT[O0]TAL\b/, /SUB ?T[O0]TAL|T[O0]TAL (?:TVA|TAXE|REDUC|DISCOUNT|ART)|TVA/);
  const paid = pick(/\b(?:CARD|NUMERAR|CASH|DE PLATA|ACHITAT)\b/, /REST/);
  const amount = Math.max(0, ...(total.length ? total : paid));

  let date = "";
  for (const l of lines) {
    const a = /\b(\d{1,2})[./-](\d{1,2})[./-](20\d{2}|\d{2})\b/.exec(l);
    const b = /\b(20\d{2})[./-](\d{1,2})[./-](\d{1,2})\b/.exec(l);
    const [y, m, d] = b ? [b[1], b[2], b[3]] : a ? [a[3]!.length === 2 ? `20${a[3]}` : a[3], a[2], a[1]] : [];
    if (!y || Number(m) < 1 || Number(m) > 12 || Number(d) < 1 || Number(d) > 31) continue;
    const iso = `${y}-${m!.padStart(2, "0")}-${d!.padStart(2, "0")}`;
    if (Date.parse(iso) <= now.getTime() + 86_400_000 && Number(y) >= now.getFullYear() - 6) {
      date = iso;
      break;
    }
  }

  let cif = "";
  for (const l of lines) {
    if (/CLIENT|CUMPARATOR/.test(l)) continue;
    const m = /(?:C\.? ?[I1]\.? ?F\.?|C\.? ?U\.? ?I\.?|COD (?:DE )?(?:IDENTIFICARE )?FISCAL\w*)[^0-9]{0,12}(\d{2,10})\b/.exec(l) || /\bRO ?(\d{2,10})\b/.exec(l);
    const n = m?.[1]!.replace(/^0+/, "") || ""; // „RO” citit ca „R0”
    if (validCif(n)) {
      cif = n;
      break;
    }
  }

  const firm = lines.findIndex((l) => /\b(?:S\.? ?R\.? ?L|S\.? ?A|S\.? ?N\.? ?C|P\.? ?F\.? ?A|I\.? ?I)\.?(?=$|[ ,.])/.test(l) && !/CLIENT/.test(l));
  const party = (firm >= 0 ? raw[firm]! : raw.find((l) => /\p{L}{4}/u.test(l) && !/bon fiscal/i.test(l)) || "").slice(0, 80);
  return { amount, date, party, cif };
}

/** Același bon trecut deja? */
export function sameReceipt(r: Pick<Receipt, "amount" | "date">, list: FinanceEntry[] = loadFinance()): FinanceEntry | undefined {
  return list.find((e) => e.kind === "cheltuiala" && e.amount === parseAmount(r.amount) && e.date === r.date);
}
