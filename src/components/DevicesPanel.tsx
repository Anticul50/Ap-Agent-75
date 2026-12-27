import { useEffect, useState } from "react";
import { devicesNow, joinWithCode, linked, newPairCode, renameDevice, sendJob, thisDevice, unlinkDevice, type Device } from "../lib/devices";
import { btn, card, field, ghost, label, primary } from "./ui-kit";

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60_000);
  return m < 15 ? "folosit acum" : m < 90 ? `folosit acum ${m} de minute` : m < 2880 ? `folosit acum ${Math.round(m / 60)} ore` : `folosit acum ${Math.round(m / 1440)} zile`;
};

/** Dispozitivele tale legate: începi o treabă pe unul și o termini pe altul. */
export function DevicesPanel() {
  const [, redraw] = useState(0);
  const [code, setCode] = useState("");
  const [typed, setTyped] = useState("");
  const [to, setTo] = useState("");
  const [job, setJob] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const me = thisDevice();
  const [name, setName] = useState(me.name);
  useEffect(() => {
    const on = () => redraw((n) => n + 1);
    window.addEventListener("ap-devices", on);
    return () => window.removeEventListener("ap-devices", on);
  }, []);
  const others = devicesNow().devices.filter((d) => d.id !== me.id);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setMsg("");
    try {
      await fn();
      setMsg(ok);
    } catch (e: any) {
      setMsg(e?.message === "Failed to fetch" ? "Nu am internet acum." : e?.message || "Nu a mers. Încearcă din nou.");
    } finally {
      setBusy(false);
      redraw((n) => n + 1);
    }
  };
  const target: Device | undefined = others.find((d) => d.id === to) || others[0];
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
      <section aria-labelledby="dv-lista" className={card}>
        <h3 id="dv-lista" className="text-base font-bold text-white">Dispozitivele tale</h3>
        <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void run(() => renameDevice(name), "Am schimbat numele."); }}>
          <label className={label}>Dispozitivul acesta se numește
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className={field} />
          </label>
          {name.trim() && name !== me.name && <button type="submit" disabled={busy} className={`${ghost} self-start`}>Salvează numele</button>}
        </form>
        {others.length ? (
          <ul className="flex flex-col gap-2">
            {others.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-purple-900/50">
                <span className="text-base text-white">{d.name}<span className="block text-sm text-purple-100">{ago(d.seen)}</span></span>
                <button type="button" disabled={busy} onClick={() => void run(() => unlinkDevice(d.id), `Am scos „${d.name}”.`)} className={ghost} aria-label={`Scoate ${d.name}`}>Scoate</button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-purple-100">{linked() ? "Aștept al doilea dispozitiv." : "Încă nu e legat niciun alt dispozitiv."}</p>
        )}
        <p role="status" className="text-sm text-amber-100 empty:hidden">{msg}</p>
      </section>

      <section aria-labelledby="dv-leaga" className={card}>
        <h3 id="dv-leaga" className="text-base font-bold text-white">Leagă un dispozitiv</h3>
        <p className="text-sm text-purple-100">Pe unul apeși „Arată codul”. Pe celălalt scrii codul. O faci o singură dată.</p>
        <button type="button" disabled={busy} onClick={() => void run(async () => setCode(await newPairCode()), "Codul ține 10 minute.")} className={`${primary} self-start`}>Arată codul</button>
        {code && <p className="text-3xl font-bold tracking-[0.2em] text-white" aria-label={`Codul este ${code.split("").join(" ")}`}>{code.slice(0, 4)} {code.slice(4)}</p>}
        <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void run(() => joinWithCode(typed).then(() => setTyped("")), "Sunt legate."); }}>
          <label className={label}>Codul de pe celălalt dispozitiv
            <input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={12} className={field} />
          </label>
          <button type="submit" disabled={busy || typed.trim().length < 8} className={`${ghost} self-start`}>Leagă</button>
        </form>
      </section>

      {target && (
        <section aria-labelledby="dv-treaba" className={card}>
          <h3 id="dv-treaba" className="text-base font-bold text-white">Trimite o treabă</h3>
          <p className="text-sm text-purple-100">Sau spui „continuă pe calculator” ori „fă pe calculator: raportul lunii”. Pornește când Aura e deschisă acolo.</p>
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void run(() => sendJob(target, job.trim()).then(() => setJob("")), `Am trimis pe ${target.name}.`); }}>
            {others.length > 1 && (
              <label className={label}>Pe
                <select value={target.id} onChange={(e) => setTo(e.target.value)} className={field}>
                  {others.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </label>
            )}
            <label className={label}>Ce are de făcut
              <textarea value={job} onChange={(e) => setJob(e.target.value)} rows={3} maxLength={6000} className={field} />
            </label>
            <button type="submit" disabled={busy || !job.trim()} className={`${primary} self-start`}>Trimite pe {target.name}</button>
          </form>
        </section>
      )}
      {linked() && <button type="button" disabled={busy} onClick={() => void run(() => unlinkDevice(me.id).then(() => setCode("")), "Dispozitivul acesta nu mai e legat.")} className={`${btn} text-purple-100 underline self-start`}>Dezleagă dispozitivul acesta</button>}
    </div>
  );
}
