import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useProfile } from "../lib/business-profile";
import { makeDossier, readDossierFile } from "../lib/dossier-run";
import { VERDICT, dossierMarkdown, dossiers, type DocText, type Quoted, type TenderDossier } from "../lib/tender-dossier";
import type { TenderItem } from "../lib/tenders";
import { BusinessProfileForm } from "./BusinessProfileForm";
import { ExportButtons } from "./ExportButtons";
import { card, field, ghost, label, primary } from "./ui-kit";

const COLOR = { merita: "text-emerald-200", conditionat: "text-amber-200", nu: "text-rose-200", nu_stiu: "text-purple-100" } as const;

/** Dosarul unei licitații găsite sau al uneia pe care o aduci tu, din fișiere. */
export function TenderDossierView({ tender, onBack }: { tender: TenderItem | null; onBack: () => void }) {
  const all = useSyncExternalStore(dossiers.subscribe, dossiers.get);
  const profile = useProfile();
  const [title, setTitle] = useState(tender?.title || "");
  const [files, setFiles] = useState<DocText[]>([]);
  const [step, setStep] = useState("");
  const [msg, setMsg] = useState("");
  const [freshId, setFreshId] = useState("");
  const work = useRef<AbortController | null>(null);
  const pick = useRef<HTMLInputElement>(null);
  useEffect(() => () => work.current?.abort(), []);
  const d = all.find((x) => (tender ? x.tenderId === tender.id : x.id === freshId));

  const addFiles = async (list: File[]) => {
    setMsg("");
    for (const f of list) {
      setStep(`Citesc ${f.name}…`);
      try {
        const docs = await readDossierFile(f);
        setFiles((prev) => [...prev, ...docs]);
      } catch (e: any) {
        setMsg(e?.message || `${f.name}: nu am putut citi fișierul.`);
      }
    }
    setStep("");
  };
  const start = async () => {
    const ctrl = new AbortController();
    work.current = ctrl;
    setMsg("");
    try {
      const made = await makeDossier({ tenderId: tender?.id, title: title.trim() || files[0]?.name || "Licitație", buyer: tender?.buyer || "", url: tender?.url, deadline: tender?.deadline, value: tender?.value, about: profile.about, files }, setStep, ctrl.signal);
      setFreshId(made.id);
      setMsg("Dosarul e gata.");
    } catch (e: any) {
      if (!ctrl.signal.aborted) setMsg(e?.message === "Failed to fetch" ? "Nu am internet sau serverul nu răspunde." : e?.message || "Nu am putut face dosarul.");
    } finally {
      setStep("");
      work.current = null;
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-bold text-white min-w-0 break-words">{tender ? tender.title : "Dosar din fișierele tale"}</h3>
        <button type="button" onClick={onBack} className="min-h-[44px] px-2 text-sm text-purple-300 hover:text-white shrink-0">La licitații</button>
      </div>
      <p role="status" className="text-sm text-amber-100 empty:hidden">{step || msg}</p>

      <section aria-label="Pregătirea dosarului" className={card}>
        {!tender && <label className={label}>Numele licitației<input value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} className={field} /></label>}
        <p className="text-sm text-purple-200/90">
          {tender ? "Iau singură documentele anunțului. Dacă ai fișa de date sau caietul de sarcini, adaugă-le: dosarul iese mai complet." : "Adaugă fișa de date și caietul de sarcini (PDF, Word sau arhivă ZIP)."}
        </p>
        <input ref={pick} type="file" multiple accept=".pdf,.docx,.zip,.p7s,.p7m,.txt" aria-label="Documentele licitației" className="hidden" onChange={(e) => { const l = [...(e.target.files || [])]; e.target.value = ""; void addFiles(l); }} />
        <button type="button" disabled={Boolean(step)} onClick={() => pick.current?.click()} className={`${ghost} self-start`}>Adaugă documente</button>
        {files.length > 0 && (
          <ul className="flex flex-col gap-1 text-sm text-purple-100">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2">
                <span className="min-w-0 break-words">{f.name}</span>
                <button type="button" aria-label={`Scoate ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))} className="min-h-[44px] px-3 text-purple-300 underline">Scoate</button>
              </li>
            ))}
          </ul>
        )}
        <details open={profile.about.trim().length < 40}>
          <summary className="min-h-[44px] flex items-center underline underline-offset-4 text-sm text-purple-100 cursor-pointer">Firma ta (din asta aflu dacă te califici)</summary>
          <BusinessProfileForm />
        </details>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={Boolean(step) || (!tender && !files.length)} onClick={start} className={primary}>{step ? "Lucrez…" : d ? "Refă dosarul" : "Fă dosarul"}</button>
          {step && work.current && <button type="button" onClick={() => work.current?.abort()} className={ghost}>Oprește</button>}
        </div>
      </section>
      {d && <Dossier d={d} />}
    </div>
  );
}

function Dossier({ d }: { d: TenderDossier }) {
  return (
    <section aria-label="Dosarul" className={`${card} text-sm text-purple-100`}>
      <h4 className={`text-lg font-bold ${COLOR[d.conclusion.verdict]}`}>{VERDICT[d.conclusion.verdict]}</h4>
      <Plain items={d.conclusion.why} />
      {d.facts.object && <><h5 className="font-bold text-white">Ce se cere</h5><p>{d.facts.object}</p></>}
      <Facts title="Termene" items={d.facts.deadlines} />
      <Facts title="Condiții de îndeplinit" items={d.facts.requirements} />
      <Facts title="Acte de pregătit" items={d.facts.documents} />
      <Facts title="Bani și garanții" items={d.facts.money} />
      {d.facts.criterion && <><h5 className="font-bold text-white">Cum se alege câștigătorul</h5><p>{d.facts.criterion}</p></>}
      <Plain title="Ce trebuie lămurit" items={d.conclusion.missing} />
      <Plain title="Pașii următori" items={d.conclusion.steps} />
      {d.conclusion.draft && (
        <details>
          <summary className="min-h-[44px] flex items-center underline underline-offset-4 font-bold text-white cursor-pointer">Ciorna propunerii</summary>
          <pre className="whitespace-pre-wrap font-sans">{d.conclusion.draft.replace(/\*\*/g, "").replace(/^#+ /gm, "")}</pre>
        </details>
      )}
      <Plain title="Ce nu am putut citi" items={d.gaps} />
      <p className="text-purple-300">Am citit: {d.docs.join(", ") || "doar anunțul"}. Înainte de depunere, verifică fiecare cerință în documentele oficiale.</p>
      <ExportButtons title={`Dosar: ${d.title}`.slice(0, 90)} text={dossierMarkdown(d)} />
      <button type="button" onClick={() => dossiers.set(dossiers.get().filter((x) => x.id !== d.id))} className="min-h-[44px] px-4 rounded-xl border border-rose-500/70 text-rose-100 font-semibold self-start">Șterge dosarul</button>
    </section>
  );
}

const Plain = ({ title, items }: { title?: string; items: string[] }) =>
  items.length ? <>{title && <h5 className="font-bold text-white">{title}</h5>}<ul className="list-disc pl-5 flex flex-col gap-1">{items.map((x) => <li key={x}>{x}</li>)}</ul></> : null;

const Facts = ({ title, items }: { title: string; items: Quoted[] }) =>
  items.length ? (
    <>
      <h5 className="font-bold text-white">{title}</h5>
      <ul className="list-disc pl-5 flex flex-col gap-2">
        {items.map((q, i) => (
          <li key={i}>
            {q.text}
            <span className="block text-purple-300">{q.checked ? `„${q.quote}” (${q.doc})` : "De verificat: nu am regăsit textul exact în documente."}</span>
          </li>
        ))}
      </ul>
    </>
  ) : null;
