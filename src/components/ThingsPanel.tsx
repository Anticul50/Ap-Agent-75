import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Reminder } from "../lib/agent-types";
import { foldText, newId } from "../lib/local-list";
import { qrSvg } from "../lib/qr";
import { dayOf, dayText, deleteThing, isReminderOf, itemText, recognizeDeps, recognizeThing, recognizedText, saveThing, things, thingReminders, thumbnail, type ThingRecord } from "../lib/things";
import { btn, card, field, ghost, label, primary } from "./ui-kit";

const empty = (): ThingRecord => ({ id: newId(), name: "", photos: [], history: [], updatedAt: "" });
const danger = `${btn} bg-red-700 text-white`;

/** Setări → Lucrurile mele: fișele, recunoașterea din poză, etichetele QR. */
export function ThingsPanel({ reminders, onAddReminders, onRemoveReminders }: { reminders: Reminder[]; onAddReminders: (id: string) => number; onRemoveReminders: (id: string) => void }) {
  const list = useSyncExternalStore(things.subscribe, things.get);
  const [search, setSearch] = useState("");
  const [edit, setEdit] = useState<ThingRecord | null>(null);
  const [open, setOpen] = useState("");
  const [ask, setAsk] = useState<{ id: string; what: "thing" | "reminders" } | null>(null);
  const [gone, setGone] = useState<{ id: string; name: string } | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const q = foldText(search);
  const shown = list.filter((t) => foldText(`${t.name} ${t.model || ""} ${t.serial || ""} ${t.location || ""}`).includes(q));

  const recognize = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    setMsg("Mă uit la poză…");
    try {
      const r = await recognizeThing(f, list, recognizeDeps);
      setMsg(recognizedText(r));
      if (r.thing) setOpen(r.thing.id);
    } catch (e: any) {
      setMsg(e?.message === "Failed to fetch" ? "Nu am internet. Fără el recunosc doar codul QR și seria." : e?.message || "Nu am putut recunoaște lucrul.");
    } finally {
      setBusy(false);
    }
  };
  const save = async (t: ThingRecord, remind: boolean) => {
    try {
      await saveThing(t);
      const n = remind ? onAddReminders(t.id) : 0;
      setEdit(null);
      setOpen(t.id);
      setMsg(`Am salvat „${t.name}”.${n ? ` Am pus ${n === 1 ? "un memento" : `${n} mementouri`}.` : ""}`);
    } catch (e: any) {
      setMsg(`Nu am putut salva. ${e?.message || ""}`);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="lm-titlu" className={card}>
        <h3 id="lm-titlu" className="text-base font-bold text-white">Lucrurile mele</h3>
        <p className="text-sm text-purple-100">Aparate, mașină, instalații: ce li s-a făcut, când și cât a costat. Poți spune și „ține minte centrala, revizie făcută azi de Mihai, 250 de lei” sau „când am schimbat ultima dată filtrul?”.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setEdit(empty())} className={primary}>Adaugă un lucru</button>
          {list.length > 0 && (
            <label className={`${ghost} inline-flex items-center cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-purple-300`}>
              Ce e asta? Fă o poză
              <input type="file" accept="image/*" capture="environment" disabled={busy} className="sr-only" onChange={(e) => { void recognize(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          )}
        </div>
        <p className="text-sm text-purple-100">Fișele stau pe dispozitiv. Caut întâi codul QR și seria, tot pe dispozitiv; doar dacă nu ajung, poza merge la modelul AI.</p>
        <p role="status" className="text-sm text-amber-100 empty:hidden">{msg}</p>
        {gone && (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-white">Mementourile puse pentru „{gone.name}” au rămas. Le șterg și pe ele?</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={danger} onClick={() => { onRemoveReminders(gone.id); setGone(null); setMsg("Am șters și mementourile."); }}>Șterge mementourile</button>
              <button type="button" className={ghost} onClick={() => setGone(null)}>Le păstrez</button>
            </div>
          </div>
        )}
        {list.length > 4 && <label className={label}>Caută<input type="search" value={search} onChange={(e) => setSearch(e.target.value)} className={field} /></label>}
      </section>

      {edit && <ThingForm key={edit.id} start={edit} onSave={save} onCancel={() => setEdit(null)} />}

      {shown.length === 0 && !edit && <p className="text-sm text-purple-100">{list.length ? "Nu găsesc nimic cu numele acesta." : "Încă nu ai notat niciun lucru."}</p>}
      <ul className="flex flex-col gap-3">
        {shown.map((t) => {
          const rem = reminders.filter((r) => isReminderOf(t.id, r));
          return (
            <li key={t.id} className={card}>
              <div className="flex items-start gap-3">
                {t.photos[0] && <img src={t.photos[0]} alt={t.name} className="w-16 h-16 object-cover rounded-xl shrink-0" />}
                <div className="min-w-0">
                  <h4 className="text-base font-bold text-white break-words">{t.name}</h4>
                  <p className="text-sm text-purple-100 break-words">{[t.model, t.serial && `seria ${t.serial}`, t.location].filter(Boolean).join(", ")}</p>
                </div>
              </div>
              {t.warranty && <p className="text-sm text-white">{t.warranty < dayOf(new Date()) ? "Garanția a expirat pe" : "Garanție până pe"} {dayText(t.warranty)}</p>}
              {t.nextCheck && <p className="text-sm text-white">Următoarea verificare: {dayText(t.nextCheck)}</p>}
              {t.history[0] && <p className="text-sm text-white">Ultima dată: {itemText(t.history[0])}</p>}
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? "" : t.id)} className={ghost}>Povestea lui<span className="sr-only">: {t.name}</span></button>
                <button type="button" onClick={() => setEdit(t)} className={ghost}>Schimbă<span className="sr-only"> {t.name}</span></button>
                {rem.length === 0 && thingReminders(t).length > 0 && <button type="button" onClick={() => setMsg(`Am pus ${onAddReminders(t.id) === 1 ? "un memento" : "mementourile"} pentru „${t.name}”.`)} className={ghost}>Pune memento<span className="sr-only"> pentru {t.name}</span></button>}
                <button type="button" onClick={() => setAsk({ id: t.id, what: "thing" })} className={ghost}>Șterge<span className="sr-only"> {t.name}</span></button>
              </div>
              {ask?.id === t.id && (
                <div className="flex flex-col gap-2">
                  <p className="text-sm text-white">Șterg „{t.name}” cu tot istoricul?</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" autoFocus className={danger} onClick={() => void deleteThing(t.id).then(() => { setAsk(null); setMsg(`Am șters „${t.name}”.`); if (rem.length) setGone({ id: t.id, name: t.name }); }, (e) => setMsg(`Nu am putut șterge. ${e?.message || ""}`))}>Da, șterge</button>
                    <button type="button" className={ghost} onClick={() => setAsk(null)}>Nu</button>
                  </div>
                </div>
              )}
              {open === t.id && <Story t={t} reminders={rem} onMsg={setMsg} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Story({ t, reminders, onMsg }: { t: ThingRecord; reminders: Reminder[]; onMsg: (s: string) => void }) {
  const [qr, setQr] = useState(false);
  const print = () => {
    const w = window.open("", "_blank");
    if (!w) return onMsg("Telefonul a blocat fereastra de tipărit.");
    w.document.title = "Etichetă";
    w.document.body.innerHTML = `<div style="width:5cm;text-align:center;font:14px sans-serif">${qrSvg(`ap-thing:${t.id}`)}</div>`;
    const name = w.document.createElement("p");
    name.textContent = t.name; // numele e text, nu cod
    w.document.body.firstElementChild!.append(name);
    w.print();
  };
  return (
    <div className="flex flex-col gap-3">
      {t.history.length ? <ol className="flex flex-col gap-1 text-sm text-white">{t.history.map((h, i) => <li key={i}>{itemText(h)}</li>)}</ol> : <p className="text-sm text-purple-100">Nu am nimic notat în istoric.</p>}
      {reminders.length > 0 && <p className="text-sm text-purple-100">Mementouri: {reminders.map((r) => dayText(r.remindAt)).join(", ")}</p>}
      {t.photos.length > 1 && <div className="flex gap-2">{t.photos.map((p, i) => <img key={i} src={p} alt={`${t.name}, poza ${i + 1}`} className="w-20 h-20 object-cover rounded-xl" />)}</div>}
      <button type="button" aria-expanded={qr} onClick={() => setQr(!qr)} className={`${ghost} self-start`}>Etichetă QR</button>
      {qr && (
        <>
          <p className="text-sm text-purple-100">Lipești eticheta pe lucru, iar Aura îl recunoaște sigur din poză. Codul nu conține datele tale.</p>
          <div role="img" aria-label={`Cod QR pentru ${t.name}`} className="bg-white p-3 rounded-xl w-40" dangerouslySetInnerHTML={{ __html: qrSvg(`ap-thing:${t.id}`) }} />
          <button type="button" onClick={print} className={`${ghost} self-start`}>Tipărește eticheta</button>
        </>
      )}
    </div>
  );
}

function ThingForm({ start, onSave, onCancel }: { start: ThingRecord; onSave: (t: ThingRecord, remind: boolean) => Promise<void>; onCancel: () => void }) {
  const [t, setT] = useState(start);
  const [h, setH] = useState({ date: dayOf(new Date()), action: "", actor: "", cost: "" });
  const [remind, setRemind] = useState(true);
  const [err, setErr] = useState("");
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), []);
  const set = (k: keyof ThingRecord) => (e: { target: { value: string } }) => setT((x) => ({ ...x, [k]: e.target.value || (k === "name" ? "" : undefined) }));
  const withItem = (): ThingRecord => (h.action.trim() ? { ...t, history: [{ date: h.date, action: h.action.trim(), actor: h.actor.trim() || undefined, cost: Number(h.cost.replace(",", ".")) || undefined, notedAt: dayOf(new Date()) }, ...t.history].sort((a, b) => b.date.localeCompare(a.date)) } : t);
  const text = (k: "name" | "model" | "serial" | "location", l: string) => <label className={label}>{l}<input ref={k === "name" ? first : undefined} value={t[k] || ""} maxLength={80} onChange={set(k)} className={field} /></label>;
  const date = (k: "warranty" | "nextCheck", l: string) => <label className={label}>{l}<input type="date" value={t[k] || ""} onChange={set(k)} className={field} /></label>;
  return (
    <form
      aria-label={start.name ? `Schimbă ${start.name}` : "Lucru nou"}
      className={card}
      onSubmit={(e) => {
        e.preventDefault();
        if (!t.name.trim()) return setErr("Scrie numele lucrului.");
        void onSave({ ...withItem(), name: t.name.trim() }, remind && Boolean(t.warranty || t.nextCheck));
      }}
    >
      {text("name", "Numele lucrului")}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {text("model", "Model")}
        {text("serial", "Seria")}
        {text("location", "Unde e")}
        {date("warranty", "Garanție până pe")}
        {date("nextCheck", "Următoarea verificare")}
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-semibold text-white mb-2">Ce i s-a făcut</legend>
        <label className={label}>Ce s-a făcut<input value={h.action} maxLength={200} onChange={(e) => setH({ ...h, action: e.target.value })} className={field} /></label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className={label}>Data<input type="date" value={h.date} onChange={(e) => setH({ ...h, date: e.target.value })} className={field} /></label>
          <label className={label}>Cine<input value={h.actor} maxLength={80} onChange={(e) => setH({ ...h, actor: e.target.value })} className={field} /></label>
          <label className={label}>Cost, în lei<input inputMode="decimal" value={h.cost} onChange={(e) => setH({ ...h, cost: e.target.value })} className={field} /></label>
        </div>
        {t.history.length > 0 && (
          <ul className="flex flex-col gap-1">
            {t.history.map((x, i) => (
              <li key={i} className="flex items-center justify-between gap-2 text-sm text-white">
                <span className="min-w-0 break-words">{itemText(x)}</span>
                <button type="button" onClick={() => setT({ ...t, history: t.history.filter((_, n) => n !== i) })} className={ghost}>Scoate<span className="sr-only">: {itemText(x)}</span></button>
              </li>
            ))}
          </ul>
        )}
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        {t.photos.map((p, i) => (
          <button key={i} type="button" onClick={() => setT({ ...t, photos: t.photos.filter((_, n) => n !== i) })} className={`${ghost} flex items-center gap-2 py-1`}><img src={p} alt="" className="w-10 h-10 object-cover rounded-lg" />Scoate poza {i + 1}</button>
        ))}
        {t.photos.length < 3 && (
          <label className={`${ghost} inline-flex items-center cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-purple-300`}>
            Adaugă o poză
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void thumbnail(f).then((p) => setT((x) => ({ ...x, photos: [...x.photos, p].slice(0, 3) })), () => setErr("Nu pot deschide poza. Încearcă alta.")); }} />
          </label>
        )}
      </div>
      {(t.warranty || t.nextCheck) && <label className="min-h-[44px] flex items-center gap-3 text-base text-white"><input type="checkbox" checked={remind} onChange={(e) => setRemind(e.target.checked)} className="w-6 h-6" />Pune mementouri pentru datele acestea</label>}
      <p role="alert" className="text-sm text-amber-100 empty:hidden">{err}</p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={primary}>Salvează</button>
        <button type="button" onClick={onCancel} className={ghost}>Renunță</button>
      </div>
    </form>
  );
}
