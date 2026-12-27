/**
 * Financiar PFA: încasări, cheltuieli, facturi de încasat. Stă pe dispozitiv și se sincronizează (state-sync: „finance”).
 * Sumele sunt în lei. Agentul adaugă intrări prin acțiunile finance_add / finance_paid, după ce i le spui.
 */
const KEY = "ap_finance_v1";

export type FinanceEntry = {
  id: string;
  kind: "incasare" | "cheltuiala" | "factura";
  amount: number;
  party: string;
  note?: string;
  category?: string;
  date: string; // YYYY-MM-DD
  dueDate?: string; // pentru facturi
  paid?: boolean; // pentru facturi
  invoiceNo?: string;
  createdAt: string;
  updatedAt: string;
};

export function loadFinance(): FinanceEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** Aruncă eroare dacă browserul nu a putut salva: nimeni nu are voie să spună „Notat” fără să fie notat. */
function save(list: FinanceEntry[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    throw new Error("Nu am putut salva în evidența financiară: memoria aplicației e plină sau blocată.");
  }
  try {
    window.dispatchEvent(new CustomEvent("ap-finance-updated"));
  } catch {}
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function parseAmount(v: unknown): number {
  const s = String(v ?? "").replace(/\s/g, "").replace(/lei|ron/gi, "");
  // „2.500,50” sau „2,500.50” sau „2500”
  let n: number;
  if (/,\d{1,2}$/.test(s)) n = Number(s.replace(/\./g, "").replace(",", ".")); // 2.500,50
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) n = Number(s.replace(/\./g, "")); // 2.000 (mii, în română)
  else n = Number(s.replace(/,/g, "")); // 2500 sau 1,200.75
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

export function normalizeKind(v: unknown): FinanceEntry["kind"] {
  const s = String(v || "").toLowerCase();
  if (/chelt|plat|cumpar|cost/.test(s)) return "cheltuiala";
  if (/fact/.test(s)) return "factura";
  return "incasare";
}

export function addFinance(input: { kind?: string; amount: unknown; party?: string; note?: string; category?: string; date?: string; dueDate?: string; invoiceNo?: string }): FinanceEntry | null {
  const amount = parseAmount(input.amount);
  if (!amount) return null;
  const now = new Date().toISOString();
  const kind = normalizeKind(input.kind);
  const e: FinanceEntry = {
    id: `fin-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind,
    amount,
    party: String(input.party || "").trim().slice(0, 120) || (kind === "cheltuiala" ? "Cheltuială" : "Client"),
    note: input.note ? String(input.note).slice(0, 300) : undefined,
    category: input.category ? String(input.category).slice(0, 60) : undefined,
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(input.date || "")) ? String(input.date) : today(),
    dueDate: kind === "factura" && /^\d{4}-\d{2}-\d{2}/.test(String(input.dueDate || "")) ? String(input.dueDate).slice(0, 10) : undefined,
    paid: kind === "factura" ? false : undefined,
    invoiceNo: input.invoiceNo ? String(input.invoiceNo).slice(0, 40) : undefined,
    createdAt: now,
    updatedAt: now,
  };
  save([...loadFinance(), e]);
  return e;
}

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
const wordsOf = (s: string) => plain(s).split(/[^a-z0-9]+/).filter(Boolean);

/**
 * Facturile neîncasate care se potrivesc cu id-ul, numărul sau clientul spus. Clientul se caută pe cuvinte întregi
 * („Ana” nu e „Banana SRL”), apoi pe începutul cuvântului, de la 4 litere. Suma, dacă e spusă, alege între mai multe.
 */
export function matchUnpaidInvoices(query: string, amount?: unknown): FinanceEntry[] {
  const q = plain(String(query || ""));
  const words = wordsOf(q);
  if (!words.length) return [];
  const unpaid = loadFinance().filter((e) => e.kind === "factura" && !e.paid);
  const byRef = unpaid.filter((e) => e.id === query || (e.invoiceNo && plain(e.invoiceNo) === q));
  if (byRef.length) return byRef;
  const byName = (same: (word: string, part: string) => boolean) =>
    unpaid.filter((e) => words.every((w) => wordsOf(e.party).some((p) => same(p, w))));
  let found = byName((p, w) => p === w);
  if (!found.length) found = byName((p, w) => p === w || (w.length >= 4 && p.startsWith(w)));
  const sum = parseAmount(amount);
  const bySum = sum ? found.filter((e) => e.amount === sum) : [];
  return bySum.length ? bySum : found;
}

/** Marchează încasată o factură și creează încasarea. Dacă se potrivesc mai multe, nu alege la întâmplare: întoarce null. */
export function markInvoicePaid(query: string, amount?: unknown): FinanceEntry | null {
  const found = matchUnpaidInvoices(query, amount);
  if (found.length !== 1) return null;
  const inv = found[0]!;
  const list = loadFinance();
  const now = new Date().toISOString();
  const next = list.map((e) => (e.id === inv.id ? { ...e, paid: true, updatedAt: now } : e));
  next.push({
    id: `fin-${Date.now()}-p`,
    kind: "incasare",
    amount: inv.amount,
    party: inv.party,
    note: `Încasare factură${inv.invoiceNo ? ` ${inv.invoiceNo}` : ""}`,
    date: today(),
    createdAt: now,
    updatedAt: now,
  });
  save(next);
  return inv;
}

/** Pentru „anulează”: pune la loc lista calculată din ce s-a schimbat. */
export function replaceFinance(list: FinanceEntry[]): void {
  save(list);
}

export function removeFinance(id: string): void {
  save(loadFinance().filter((e) => e.id !== id));
}

export function fmtLei(n: number): string {
  return `${n.toLocaleString("ro-RO", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} lei`;
}

export function financeTotals(list = loadFinance(), now = new Date()) {
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const y = String(now.getFullYear());
  const sum = (f: (e: FinanceEntry) => boolean) => list.filter(f).reduce((a, e) => a + e.amount, 0);
  const t = today();
  const unpaid = list.filter((e) => e.kind === "factura" && !e.paid);
  return {
    monthIncome: sum((e) => e.kind === "incasare" && e.date.startsWith(ym)),
    monthExpense: sum((e) => e.kind === "cheltuiala" && e.date.startsWith(ym)),
    yearIncome: sum((e) => e.kind === "incasare" && e.date.startsWith(y)),
    yearExpense: sum((e) => e.kind === "cheltuiala" && e.date.startsWith(y)),
    unpaid,
    overdue: unpaid.filter((e) => e.dueDate && e.dueDate < t),
  };
}

/** Termenele fiscale ale unui PFA (generic; verifică mereu pe anaf.ro pentru anul curent). */
export function fiscalReminders(now = new Date()): string[] {
  const out: string[] = [];
  const y = now.getFullYear();
  const du = new Date(y, 4, 25); // 25 mai: declarația unică (termen uzual)
  const days = Math.ceil((du.getTime() - now.getTime()) / 86400_000);
  if (days >= 0 && days <= 45) out.push(`Declarația unică (venituri ${y - 1} + estimare ${y}): termenul uzual e 25 mai, peste ${days} zile. Verifică termenul exact pe anaf.ro.`);
  return out;
}

export function financeSnapshot(): string {
  const list = loadFinance();
  if (!list.length) return "";
  const t = financeTotals(list);
  const lines = [
    `FINANCIAR PFA: luna aceasta încasări ${fmtLei(t.monthIncome)}, cheltuieli ${fmtLei(t.monthExpense)}; anul acesta încasări ${fmtLei(t.yearIncome)}, cheltuieli ${fmtLei(t.yearExpense)}.`,
  ];
  if (t.unpaid.length)
    lines.push(
      `Facturi neîncasate: ${t.unpaid
        .slice(0, 10)
        .map((e) => `${e.party} ${fmtLei(e.amount)}${e.dueDate ? ` (scadentă ${e.dueDate}${t.overdue.includes(e) ? ", ÎNTÂRZIATĂ" : ""})` : ""}`)
        .join("; ")}.`
    );
  fiscalReminders().forEach((r) => lines.push(r));
  return lines.join("\n").slice(0, 2500);
}
