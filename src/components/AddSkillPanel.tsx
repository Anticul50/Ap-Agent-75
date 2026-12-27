import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../lib/access-key";
import { getEnabledSkills, setEnabledSkills } from "../sdk/skills-prefs";
import { card, field, ghost, label, primary } from "./ui-kit";

interface Added { id: string; name: string; title: string; summary: string; origin: string; triggers: string[] }
interface Preview { name: string; title: string; summary: string; when: string; rules: string; triggers: string[]; origin: string; notices: string[] }

async function call(path: string, method = "GET", body?: unknown): Promise<any> {
  const r = await apiFetch(`/api/user-skills${path}`, { method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) }).catch(() => null);
  const d = await r?.json().catch(() => null);
  if (!r?.ok || !d) throw new Error(d?.error || "Nu pot vorbi cu serverul. Verifică internetul.");
  return d;
}

/** Setări → Competențe: adaugi abilități făcute de alții. Întâi vezi ce conțin, apoi hotărăști. */
export function AddSkillPanel({ onChange }: { onChange: () => void }) {
  const [list, setList] = useState<Added[]>([]);
  const [link, setLink] = useState("");
  const [text, setText] = useState("");
  const [found, setFound] = useState<Array<{ name: string; url: string }>>([]);
  const [filter, setFilter] = useState("");
  const [view, setView] = useState<{ token: string; skill: Preview; replaces: boolean } | null>(null);
  const [words, setWords] = useState("");
  const [sure, setSure] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const refresh = () => call("").then((d) => setList(d.skills || []), () => {});
  useEffect(() => void refresh(), []);
  useEffect(() => void (view && heading.current?.focus()), [view]);

  const run = async (what: string, job: () => Promise<void>) => {
    setBusy(what);
    setMsg("");
    try {
      await job();
    } catch (e: any) {
      setMsg(`✗ ${e?.message || "Nu a mers."}`);
    } finally {
      setBusy("");
    }
  };
  const look = (body: { link?: string; text?: string }) =>
    run("Citesc abilitatea…", async () => {
      const d = await call("/look", "POST", body);
      if (d.found) {
        setFound(d.found);
        setView(null);
        return setMsg(`Am găsit ${d.found.length} abilități. Alege una ca să vezi ce conține.`);
      }
      setView(d);
      setWords(d.skill.triggers.join(", "));
    });
  const shown = found.filter((f) => f.name.includes(filter.trim().toLowerCase().replace(/\s+/g, "-"))).slice(0, 40);

  return (
    <section aria-labelledby="as-title" className={card}>
      <h3 id="as-title" className="text-base font-bold text-white">Adaugă abilități făcute de alții</h3>
      <p className="text-sm text-purple-100">Pune un link de GitHub sau de skills.sh. Aura ia doar textul, niciodată programe, iar trimiterile și plățile cer în continuare „da”-ul tău.</p>

      {!view && (
        <>
          <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); setFound([]); void look({ link }); }}>
            <label className={label}>Linkul abilității sau al proiectului<input type="text" inputMode="url" autoCapitalize="off" autoCorrect="off" value={link} onChange={(e) => setLink(e.target.value)} placeholder="github.com/…" className={field} /></label>
            <button type="submit" disabled={Boolean(busy) || !link.trim()} className={`${primary} self-start`}>Vezi ce conține</button>
          </form>
          <details>
            <summary className="min-h-[44px] flex items-center text-sm text-purple-100 underline cursor-pointer">Am textul sau fișierul SKILL.md</summary>
            <div className="flex flex-col gap-2 pt-1">
              <label className={label}>Fișierul SKILL.md<input type="file" accept=".md,.txt,text/markdown,text/plain" className={field} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void f.text().then((t) => look({ text: t })); }} /></label>
              <label className={label}>Sau lipește textul<textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} className={field} /></label>
              <button type="button" disabled={Boolean(busy) || !text.trim()} onClick={() => void look({ text })} className={`${ghost} self-start`}>Citește textul</button>
            </div>
          </details>
          {found.length > 0 && (
            <div className="flex flex-col gap-2">
              {found.length > 8 && <label className={label}>Caută în cele {found.length}<input type="text" value={filter} onChange={(e) => setFilter(e.target.value)} className={field} /></label>}
              <ul aria-label="Abilități găsite" className="flex flex-col gap-2">
                {shown.map((f) => <li key={f.url}><button type="button" disabled={Boolean(busy)} onClick={() => void look({ link: f.url })} className={`${ghost} w-full text-left`}>{f.name.replace(/-/g, " ")}</button></li>)}
              </ul>
              {!shown.length && <p className="text-sm text-purple-200">Niciuna nu are acest nume.</p>}
            </div>
          )}
        </>
      )}

      {view && (
        <div className="border border-purple-700/60 rounded-xl p-3 flex flex-col gap-3 text-sm text-purple-100">
          <h4 ref={heading} tabIndex={-1} className="font-bold text-white text-base outline-none">{view.skill.title}</h4>
          <p>{view.skill.summary}</p>
          <p>Când se folosește: {view.skill.when}</p>
          {view.skill.notices.length > 0 && <ul className="list-disc pl-5 text-amber-100">{view.skill.notices.map((n) => <li key={n}>{n}</li>)}</ul>}
          {view.replaces && <p className="text-amber-100">O ai deja. Dacă o adaugi, o înlocuiește pe cea veche.</p>}
          <label className={label}>Cuvintele la care pornește, cu virgulă între ele<input type="text" value={words} onChange={(e) => setWords(e.target.value)} className={field} /></label>
          <details>
            <summary className="min-h-[44px] flex items-center underline cursor-pointer">Vezi tot textul ei</summary>
            <pre tabIndex={0} aria-label="Textul abilității" className="max-h-72 overflow-auto p-3 rounded-xl bg-black/40 whitespace-pre-wrap break-words font-sans">{view.skill.rules}</pre>
          </details>
          <p className="break-all text-purple-200">Sursa: {view.skill.origin}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={Boolean(busy)} className={primary} onClick={() => void run("Adaug…", async () => {
              const d = await call("", "POST", { token: view.token, triggers: words });
              setEnabledSkills([...getEnabledSkills(), d.id]);
              setView(null);
              setText("");
              await refresh();
              onChange();
              setMsg(`✓ Am adăugat și am pornit „${d.title}”.`);
            })}>Adaugă și pornește</button>
            <button type="button" disabled={Boolean(busy)} onClick={() => { setView(null); setMsg(""); }} className={ghost}>Renunță</button>
          </div>
        </div>
      )}
      <p role="status" className="text-sm text-amber-100 empty:hidden">{busy || msg}</p>

      {list.length > 0 && (
        <ul aria-label="Abilitățile adăugate de tine" className="flex flex-col gap-2">
          {list.map((s) => (
            <li key={s.id} className="border border-purple-900/60 rounded-xl p-3 flex flex-col gap-2 text-sm text-purple-100">
              <h4 className="font-bold text-white">{s.title}</h4>
              <p>{s.summary}</p>
              <p className="text-purple-200">Pornește la: {s.triggers.join(", ")}</p>
              {sure === s.id ? (
                <div role="group" aria-label={`Confirmă ștergerea: ${s.title}`} className="flex flex-wrap gap-2">
                  <button type="button" className="min-h-[44px] px-4 rounded-xl text-sm font-semibold bg-red-700 text-white" onClick={() => void run("Șterg…", async () => { await call(`/${encodeURIComponent(s.name)}`, "DELETE"); setEnabledSkills(getEnabledSkills().filter((x) => x !== s.id)); setSure(""); await refresh(); onChange(); setMsg(`Am șters „${s.title}”.`); })}>Da, șterge</button>
                  <button type="button" onClick={() => setSure("")} className={ghost}>Nu</button>
                </div>
              ) : (
                <button type="button" onClick={() => setSure(s.id)} aria-label={`Șterge: ${s.title}`} className={`${ghost} self-start`}>Șterge</button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
