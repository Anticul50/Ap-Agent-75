/** Pașii unui dosar, porniți din aplicație: documente → cerințe → concluzie. Fiecare pas spune ce face. */
import { apiFetch } from "./access-key";
import { newId } from "./local-list";
import { dossierParts, dossiers, mergeFacts, type DocText, type TenderDossier, type TenderFacts } from "./tender-dossier";

async function post(path: string, body: object, signal: AbortSignal): Promise<any> {
  const r = await apiFetch(`/api/tender-dossier${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw Object.assign(new Error(j?.error || "Serverul nu a răspuns. Încearcă din nou."), { limit: Boolean(j?.limit) });
  return j;
}

export async function readDossierFile(file: File): Promise<DocText[]> {
  if (file.size > 15 * 1024 * 1024) throw new Error(`${file.name}: fișierul are peste 15 MB.`);
  const r = await apiFetch(`/api/tender-dossier/file?name=${encodeURIComponent(file.name)}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error || `${file.name}: nu am putut citi fișierul.`);
  if (!j.docs?.length) throw new Error(`${file.name}: nu are text de citit.`);
  return j.docs;
}

export interface DossierInput {
  tenderId?: string;
  title: string;
  buyer: string;
  url?: string;
  deadline?: string;
  value?: number;
  about: string;
  files: DocText[];
}

export async function makeDossier(d: DossierInput, onStep: (text: string) => void, signal: AbortSignal): Promise<TenderDossier> {
  const id = newId();
  let docs = [...d.files];
  const gaps: string[] = [];
  if (d.tenderId) {
    onStep("Iau documentele anunțului…");
    try {
      const c = await post("/collect", { id: d.tenderId }, signal);
      docs = [...docs, ...c.docs];
      gaps.push(...c.gaps);
    } catch (e: any) {
      if (signal.aborted || !docs.length) throw e;
      gaps.push(e.message);
    }
  }
  if (!docs.length) throw new Error(`Nu am niciun document de citit${gaps.length ? ` (${gaps.join("; ")})` : ""}. Adaugă tu fișierele: fișa de date și caietul de sarcini.`);
  const { parts, dropped } = dossierParts(docs);
  if (dropped) gaps.push(`${dropped} bucăți lungi cu puține cerințe, sărite ca să nu coste mult`);
  const facts: TenderFacts[] = [];
  for (const [i, p] of parts.entries()) {
    onStep(`Citesc cerințele: ${i + 1} din ${parts.length} (${p.name})`);
    try {
      facts.push((await post("/extract", { id, name: p.name, text: p.text }, signal)).facts);
    } catch (e: any) {
      if (signal.aborted) throw e;
      gaps.push(`${p.name}: ${e.message}`);
      if (e.limit) break;
    }
  }
  if (!facts.length) throw new Error(gaps.at(-1) || "Nu am putut citi documentele.");
  const all = mergeFacts(facts);
  onStep("Compar cu firma ta și scriu concluzia…");
  const { conclusion } = await post("/decide", { id, title: d.title, buyer: d.buyer, deadline: d.deadline, about: d.about, facts: all }, signal);
  const out: TenderDossier = { id, tenderId: d.tenderId, title: d.title, buyer: d.buyer, url: d.url, deadline: d.deadline, value: d.value, at: new Date().toISOString(), docs: [...new Set(docs.map((x) => x.name))], gaps: [...new Set(gaps)], facts: all, conclusion };
  dossiers.set([out, ...dossiers.get().filter((x) => !d.tenderId || x.tenderId !== d.tenderId)]);
  return out;
}
