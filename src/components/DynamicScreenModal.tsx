import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { AgentAction } from "../lib/agent-types";
import { fillAction, findSaved, keepScreen, missingFields, rowsFor, savedScreens, SOURCES, type Piece, type ScreenPlan, type ScreenSources } from "../lib/dynamic-screen";
import { fmtLei } from "../lib/finance";
import { btn, card, field, ghost, label, primary } from "./ui-kit";

interface Props {
  query: string;
  plan: ScreenPlan;
  note: string;
  sources: ScreenSources;
  onClose: () => void;
  onAction: (a: AgentAction) => string[];
  /** Ce așteaptă „da”; confirmarea se face aici, peste ecran. */
  waiting: string[];
  onYes: () => string;
  onNo: () => string;
}

/** Ecranul făcut pe loc. Datele sunt cele de acum, din aplicație. */
export function DynamicScreenModal({ query, plan, note, sources, onClose, onAction, waiting, onYes, onNo }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  useSyncExternalStore(savedScreens.subscribe, savedScreens.get);
  const kept = findSaved(query);
  const [now] = useState(() => new Date());
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    title.current?.focus();
    return () => back?.focus?.();
  }, []);
  const set = (n: string, v: string) => setValues((x) => ({ ...x, [n]: v }));
  const press = (a: AgentAction) => {
    const miss = missingFields(a, values);
    if (miss.length) {
      const names = plan.pieces.filter((p) => "name" in p && miss.includes(p.name)).map((p) => (p as { label: string }).label);
      return setMsg(`Completează întâi: ${names.join(", ") || miss.join(", ")}.`);
    }
    setMsg(onAction(fillAction(a, values)).join(". "));
  };
  const piece = (p: Piece, i: number) => {
    switch (p.type) {
      case "heading":
        return <h3 className="text-base font-bold text-white">{p.text}</h3>;
      case "text":
        return <p className="text-base text-white">{p.text}</p>;
      case "checklist":
        return (
          <fieldset className={card}>
            <legend className="sr-only">{p.label}</legend>
            <h3 aria-hidden="true" className="text-base font-bold text-white">{p.label}</h3>
            {p.items.map((x, n) => <label key={n} className="min-h-[44px] flex items-center gap-3 text-base text-white"><input type="checkbox" className="w-6 h-6 shrink-0" />{x}</label>)}
          </fieldset>
        );
      case "data":
        return <Data p={p} sources={sources} now={now} id={`ep-${i}`} />;
      case "field":
        return <label className={label}>{p.label}<input value={values[p.name] || ""} maxLength={500} onChange={(e) => set(p.name, e.target.value)} className={field} /></label>;
      case "date":
        return <label className={label}>{p.label}<input type="date" value={values[p.name] || ""} onChange={(e) => set(p.name, e.target.value)} className={field} /></label>;
      case "choice":
        return (
          <label className={label}>{p.label}
            <select value={values[p.name] || ""} onChange={(e) => set(p.name, e.target.value)} className={field}>
              <option value="">Alege</option>
              {p.options.map((o) => <option key={o}>{o}</option>)}
            </select>
          </label>
        );
      case "slider":
        return <label className={label}>{p.label}: {values[p.name] || "nealeasă"}<input type="range" min={p.min} max={p.max} value={values[p.name] || p.min} onChange={(e) => set(p.name, e.target.value)} className="h-11 w-full accent-purple-500" /></label>;
      case "button":
        return <button type="button" onClick={() => press(p.action)} className={`${primary} self-start`}>{p.label}</button>;
    }
  };
  return (
    <div
      ref={box}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ep-titlu"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
        if (e.key !== "Tab") return;
        const all = [...(box.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input, select, summary") || [])];
        const edge = e.shiftKey ? all[0] : all.at(-1);
        if (document.activeElement === edge || (e.shiftKey && document.activeElement === title.current)) {
          e.preventDefault();
          (e.shiftKey ? all.at(-1) : all[0])?.focus();
        }
      }}
      className="fixed inset-0 z-[90] bg-[#0b0914] overflow-y-auto overflow-x-hidden p-4"
    >
      <div className="max-w-3xl mx-auto flex flex-col gap-4 pb-10">
        <div className="flex items-start justify-between gap-3">
          <h2 ref={title} tabIndex={-1} id="ep-titlu" className="text-xl font-bold text-white break-words min-w-0">{plan.title}</h2>
          <button type="button" onClick={onClose} className={ghost}>Închide</button>
        </div>
        <p className="text-sm text-purple-100">Datele sunt cele din aplicație, la {now.toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" })}.{note ? ` ${note}` : ""}</p>
        {plan.pieces.map((p, i) => <div key={i} className="flex flex-col">{piece(p, i)}</div>)}
        <p role="status" className="text-sm text-amber-100 empty:hidden">{msg}</p>
        {waiting.length > 0 && (
          <div role="group" aria-label="Aștept confirmarea ta" className={card}>
            <p className="text-base text-white break-words">Vrei să {waiting.join("; ")}?</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setMsg(onYes())} className={primary}>Da</button>
              <button type="button" onClick={() => setMsg(onNo())} className={ghost}>Nu</button>
            </div>
          </div>
        )}
        {kept ? (
          <button type="button" onClick={() => { savedScreens.set(savedScreens.get().filter((x) => x.id !== kept.id)); setMsg("Nu îl mai păstrez."); }} className={`${ghost} self-start`}>Nu-l mai păstra</button>
        ) : (
          <button type="button" onClick={() => { try { keepScreen(query, plan); setMsg("L-am păstrat. Îl găsești în Instrumente → Ecranele mele; se deschide cu datele din acel moment."); } catch { setMsg("Nu am putut păstra ecranul. Memoria telefonului e plină."); } }} className={`${ghost} self-start`}>Păstrează ecranul</button>
        )}
      </div>
    </div>
  );
}

function Data({ p, sources, now, id }: { p: Extract<Piece, { type: "data" }>; sources: ScreenSources; now: Date; id: string }) {
  const d = rowsFor(p, sources, now);
  const table = (
    <table className="w-full text-sm text-white">
      <caption className="sr-only">{p.label}</caption>
      <thead className="sr-only sm:not-sr-only"><tr>{d.columns.map((c) => <th key={c} scope="col" className="text-left p-2 text-purple-100">{c}</th>)}</tr></thead>
      <tbody>
        {d.rows.map((r, i) => (
          <tr key={i} className="block sm:table-row border-t border-purple-900/50 py-1">
            {r.map((c, n) => <td key={n} className="block sm:table-cell px-2 py-1 break-words"><span aria-hidden="true" className="sm:hidden text-purple-100">{d.columns[n]}: </span>{c}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
  // Graficul arată câte sunt pe fiecare valoare din a doua coloană; aceleași cifre stau scrise lângă bare.
  const groups = p.view === "chart" ? [...d.rows.reduce((m, r) => m.set(r[1] || "nu am", (m.get(r[1] || "nu am") || 0) + 1), new Map<string, number>())].slice(0, 10) : [];
  const most = Math.max(1, ...groups.map((g) => g[1]));
  return (
    <section aria-labelledby={id} className={card}>
      <h3 id={id} className="text-base font-bold text-white">{p.label}</h3>
      {p.view === "number" ? (
        <p className="text-3xl font-bold text-white">{d.total !== undefined ? fmtLei(d.total) : d.rows.length}</p>
      ) : !d.rows.length ? (
        <p className="text-base text-white">Nu am.</p>
      ) : p.view === "chart" ? (
        <>
          <ul className="flex flex-col gap-2">
            {groups.map(([g, n]) => <li key={g} className="text-sm text-white">{g}: {n}<span aria-hidden="true" className="block h-3 rounded bg-purple-500" style={{ width: `${(n / most) * 100}%` }} /></li>)}
          </ul>
          <details><summary className="min-h-[44px] flex items-center cursor-pointer text-sm text-purple-100">Vezi tabelul</summary>{table}</details>
        </>
      ) : p.view === "table" ? (
        table
      ) : (
        <ul className="flex flex-col gap-2">{d.rows.map((r, i) => <li key={i} className="text-base text-white break-words">{r[0]}<span className="block text-sm text-purple-100">{r.slice(1).filter((c) => c && c !== "nu am").join(", ")}</span></li>)}</ul>
      )}
      <p className="text-sm text-purple-100">Din: {SOURCES[p.source]}</p>
    </section>
  );
}

/** Instrumente: ecranele păstrate și unul nou. */
export function SavedScreensPanel({ onOpen }: { onOpen: (query: string) => Promise<void> }) {
  const list = useSyncExternalStore(savedScreens.subscribe, savedScreens.get);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const open = (query: string) => {
    setBusy(true);
    void onOpen(query).finally(() => setBusy(false));
  };
  return (
    <section aria-labelledby="em-titlu" className={card}>
      <h3 id="em-titlu" className="font-semibold text-white text-base">Ecranele mele</h3>
      <p className="text-sm text-purple-100">Spui „fă-mi un ecran pentru întâlnirea cu Maria”, iar Aura îl face din sarcinile, calendarul, lucrurile și facturile tale.</p>
      <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); if (q.trim()) open(q.trim()); }}>
        <label className={label}>Pentru ce e ecranul<input value={q} maxLength={160} onChange={(e) => setQ(e.target.value)} className={field} /></label>
        <button type="submit" disabled={busy || !q.trim()} className={`${primary} self-start`}>{busy ? "Fac ecranul…" : "Fă ecranul"}</button>
      </form>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => open("ziua de azi")} className={ghost}>Ziua de azi</button>
        {list.map((s) => <button key={s.id} type="button" disabled={busy} onClick={() => open(s.query)} className={`${btn} border border-purple-700/60 text-purple-100`}>{s.plan.title}</button>)}
      </div>
    </section>
  );
}
