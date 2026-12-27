/** Dosarul unei licitații: tipurile comune, împărțirea textului și documentul final. */
import { localList } from "./local-list";

export interface DocText {
  name: string;
  text: string;
}
export interface Quoted {
  text: string;
  /** Fragmentul din documente pe care se sprijină. */
  quote?: string;
  /** Fragmentul chiar există în documente. */
  checked?: boolean;
  doc?: string;
}
export interface TenderFacts {
  object: string;
  requirements: Quoted[];
  documents: Quoted[];
  deadlines: Quoted[];
  money: Quoted[];
  criterion: string;
}
export type Verdict = "merita" | "conditionat" | "nu" | "nu_stiu";
export interface TenderConclusion {
  verdict: Verdict;
  why: string[];
  missing: string[];
  steps: string[];
  /** Ciorna propunerii, ca text cu titluri. */
  draft: string;
}
export interface TenderDossier {
  id: string;
  tenderId?: string;
  title: string;
  buyer: string;
  url?: string;
  deadline?: string;
  value?: number;
  at: string;
  docs: string[];
  /** Ce nu s-a putut citi, pe înțelesul omului. */
  gaps: string[];
  facts: TenderFacts;
  conclusion: TenderConclusion;
}

export const VERDICT: Record<Verdict, string> = {
  merita: "Merită să participi",
  conditionat: "Merită doar dacă rezolvi câteva lucruri",
  nu: "Nu te califici",
  nu_stiu: "Nu pot spune încă dacă merită",
};
export const EMPTY_FACTS: TenderFacts = { object: "", requirements: [], documents: [], deadlines: [], money: [], criterion: "" };
export const dossiers = localList<TenderDossier>("ap_dossiers_v1", 20, (d) => typeof d?.id === "string" && Boolean(d.facts && d.conclusion));

const PART = 22_000;
export const MAX_PARTS = 7;
const KEY = /cerin[tț]|calific|documente|formular|termen|garan[tț]|criteri|depune|experien[tț]|capacitate|declara|DUAE|valoare|rezervat|protejat/gi;

/** Bucăți de citit cu modelul. Dacă sunt prea multe, rămân cele cu cele mai multe cuvinte despre cerințe, în ordinea lor. */
export function dossierParts(docs: DocText[]): { parts: DocText[]; dropped: number } {
  const all: DocText[] = [];
  for (const d of docs) {
    const paras = d.text.split(/\n+/).flatMap((p) => p.match(/[\s\S]{1,8000}/g) || []);
    let cur = "";
    for (const p of paras) {
      if (cur && cur.length + p.length > PART) {
        all.push({ name: d.name, text: cur });
        cur = "";
      }
      cur += `${p}\n`;
    }
    if (cur.trim()) all.push({ name: d.name, text: cur });
  }
  if (all.length <= MAX_PARTS) return { parts: all, dropped: 0 };
  const keep = new Set(all.map((p, i) => ({ i, n: (p.text.match(KEY) || []).length / Math.sqrt(p.text.length) })).sort((a, b) => b.n - a.n).slice(0, MAX_PARTS).map((x) => x.i));
  return { parts: all.filter((_, i) => keep.has(i)), dropped: all.length - MAX_PARTS };
}

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Fragmentul citat există în text? Comparăm fără diacritice, spații și punctuație. */
export function quoteInText(quote: string | undefined, text: string): boolean {
  const q = plain(quote || "");
  return q.length >= 12 && plain(text).includes(q.slice(0, 160).trim());
}

/** Adună ce s-a găsit în bucăți, fără repetări. */
export function mergeFacts(list: TenderFacts[]): TenderFacts {
  const uniq = (k: "requirements" | "documents" | "deadlines" | "money", max: number) => {
    const seen = new Map<string, Quoted>();
    for (const q of list.flatMap((f) => f[k])) {
      const key = plain(q.text).slice(0, 80);
      const old = seen.get(key);
      if (key && (!old || (!old.checked && q.checked))) seen.set(key, q);
    }
    return [...seen.values()].sort((a, b) => Number(Boolean(b.checked)) - Number(Boolean(a.checked))).slice(0, max);
  };
  const first = (k: "object" | "criterion") => list.map((f) => f[k]).filter(Boolean).sort((a, b) => b.length - a.length)[0] || "";
  return { object: first("object"), criterion: first("criterion"), requirements: uniq("requirements", 40), documents: uniq("documents", 40), deadlines: uniq("deadlines", 12), money: uniq("money", 12) };
}

const list = (title: string, items: Quoted[]) =>
  items.length ? [`## ${title}`, ...items.map((q) => `- ${q.text}${q.checked ? "" : " (de verificat: nu am regăsit textul exact în documente)"}`), ""] : [];
const plainList = (title: string, items: string[]) => (items.length ? [`## ${title}`, ...items.map((x) => `- ${x}`), ""] : []);

export function dossierMarkdown(d: TenderDossier): string {
  return [
    `Autoritatea: ${d.buyer || "necunoscută"}`,
    ...(d.deadline ? [`Termen din anunț: ${d.deadline.slice(0, 16).replace("T", ", ora ")}`] : []),
    ...(d.value ? [`Valoare estimată: ${Math.round(d.value).toLocaleString("ro-RO")} lei`] : []),
    ...(d.url ? [`Anunț: ${d.url}`] : []),
    "",
    `**${VERDICT[d.conclusion.verdict]}**`,
    ...d.conclusion.why.map((w) => `- ${w}`),
    "",
    ...(d.facts.object ? ["## Ce se cere", d.facts.object, ""] : []),
    ...list("Termene", d.facts.deadlines),
    ...list("Condiții de îndeplinit", d.facts.requirements),
    ...list("Acte de pregătit", d.facts.documents),
    ...list("Bani și garanții", d.facts.money),
    ...(d.facts.criterion ? ["## Cum se alege câștigătorul", d.facts.criterion, ""] : []),
    ...plainList("Ce trebuie lămurit", d.conclusion.missing),
    ...plainList("Pașii următori", d.conclusion.steps),
    ...(d.conclusion.draft ? ["## Ciorna propunerii", d.conclusion.draft, ""] : []),
    "## Din ce am citit",
    ...(d.docs.length ? d.docs.map((x) => `- ${x}`) : ["- doar anunțul"]),
    ...(d.gaps.length ? ["", "Ce nu am putut citi:", ...d.gaps.map((x) => `- ${x}`)] : []),
    "",
    "Dosarul e făcut automat. Înainte de depunere, verifică fiecare cerință în documentele oficiale.",
  ].join("\n");
}
