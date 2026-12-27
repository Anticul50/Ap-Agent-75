import { useEffect, useState, useSyncExternalStore } from "react";
import { allAgents, isOn, loadTeamState, runAgent, saveTeamState, scheduleText, type Department } from "../sdk/agent-team";
import { addFinance, financeTotals, fmtLei, loadFinance, markInvoicePaid, removeFinance, type FinanceEntry } from "../lib/finance";
import { createAgent, customAgents, removeAgent } from "../sdk/custom-agents";

const DEPTS: Department[] = ["Vânzări", "Suport", "Operațiuni", "Financiar PFA", "Marketing"];

/** „Echipă agenți”: agenții pe departamente, pornit/oprit, rulare la cerere, ultimul raport; plus evidența PFA. */
export function TeamPanel({ onReport, onRemoveAgent = removeAgent, defaultOpen = false }: { onReport: (agentName: string, text: string) => void; onRemoveAgent?: (id: string, name: string) => void; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const [state, setState] = useState(loadTeamState());
  const [busy, setBusy] = useState<string>("");
  const [fin, setFin] = useState<FinanceEntry[]>(loadFinance());
  const [form, setForm] = useState({ kind: "incasare", amount: "", party: "", dueDate: "" });
  const [finMsg, setFinMsg] = useState("");
  const savingFinance = (change: () => void) => {
    try {
      change();
      setFinMsg("");
    } catch (err: any) {
      setFinMsg(err?.message || "Nu am putut salva.");
    }
  };
  const [bg, setBg] = useState(() => {
    try {
      return localStorage.getItem("ap_team_bg_v1") !== "0";
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const a = () => setState(loadTeamState());
    const b = () => setFin(loadFinance());
    window.addEventListener("ap-team-updated", a);
    window.addEventListener("ap-finance-updated", b);
    window.addEventListener("ap-state-synced", a);
    window.addEventListener("ap-state-synced", b);
    return () => {
      window.removeEventListener("ap-team-updated", a);
      window.removeEventListener("ap-finance-updated", b);
      window.removeEventListener("ap-state-synced", a);
      window.removeEventListener("ap-state-synced", b);
    };
  }, []);

  useSyncExternalStore(customAgents.subscribe, customAgents.get);
  const agents = allAgents();
  const onCount = agents.filter((a) => isOn(a, state)).length;
  const t = financeTotals(fin);

  return (
    <section aria-label="Echipa AP Agent" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3">
      {defaultOpen ? (
        <div className="min-h-[44px] flex items-center justify-between text-left border-b border-purple-900/30 pb-2">
          <span className="text-base font-bold text-white">Echipa AP Agent</span>
          <span className="text-sm text-purple-200">
            {onCount} agenți activi din {agents.length}
          </span>
        </div>
      ) : (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-[44px] flex items-center justify-between text-left">
          <span className="text-base font-bold text-white">Echipa AP Agent</span>
          <span className="text-sm text-purple-200">
            {onCount} agenți activi din {agents.length}
          </span>
        </button>
      )}
      {(defaultOpen || open) && (
        <div className="flex flex-col gap-5">
          <p className="text-xs text-purple-300/80">
            Lucrează singuri la orele de mai jos și îți scriu în chat (și ca notificare). Nu trimit nimic fără „da”-ul tău.
          </p>
          {typeof window !== "undefined" && window.APNative?.setTeamBackground && (
            <label className="flex items-center gap-2 min-h-[44px] text-sm text-purple-100">
              <input
                type="checkbox"
                checked={bg}
                onChange={(e) => {
                  setBg(e.target.checked);
                  try {
                    localStorage.setItem("ap_team_bg_v1", e.target.checked ? "1" : "0");
                  } catch {}
                  window.APNative?.setTeamBackground?.(e.target.checked);
                }}
                className=" w-6 h-6"
              />
              Lucrează și cu aplicația închisă (o dată pe oră, când Android permite)
            </label>
          )}
          <NewAgentForm />
          {DEPTS.map((d) => (
            <div key={d} className="grid grid-cols-1 lg:grid-cols-2 gap-2 lg:gap-3">
              <h3 className="col-span-full text-sm font-bold text-white">{d}</h3>
              {agents.filter((a) => a.department === d).map((a) => {
                const on = isOn(a, state);
                return (
                  <div key={a.id} className="border border-purple-900/50 rounded-xl p-3 flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-white">{a.name}</div>
                        <div className="text-xs text-purple-300/90">{a.role}</div>
                        <div className="text-xs text-purple-400 mt-0.5">
                          {scheduleText(a.schedule)}
                          {a.mode === "lucru" ? " · folosește modelul AI" : ""}
                          {state.lastRun[a.id] ? ` · ultima dată ${new Date(state.lastRun[a.id]).toLocaleString("ro-RO", { weekday: "short", hour: "2-digit", minute: "2-digit" })}` : ""}
                        </div>
                      </div>
                      <label className="flex items-center gap-2 min-h-[44px] text-xs text-purple-100 shrink-0">
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={(e) => {
                            const s = loadTeamState();
                            s.on[a.id] = e.target.checked;
                            saveTeamState(s);
                          }}
                          className=" w-6 h-6"
                          aria-label={`${a.name}: ${on ? "pornit" : "oprit"}`}
                        />
                        {on ? "Pornit" : "Oprit"}
                      </label>
                    </div>
                    {state.lastReport[a.id] && <p className="text-xs text-purple-100 whitespace-pre-wrap">{state.lastReport[a.id].slice(0, 400)}</p>}
                    <button
                      type="button"
                      disabled={busy === a.id}
                      onClick={async () => {
                        setBusy(a.id);
                        const text = await runAgent(a);
                        setBusy("");
                        if (text) onReport(a.name, text);
                      }}
                      className="min-h-[44px] px-3 rounded-xl border border-purple-600/60 text-purple-100 text-xs font-semibold self-start disabled:opacity-50"
                    >
                      {busy === a.id ? "Lucrează…" : "Rulează acum"}
                    </button>
                    {a.id.startsWith("al-meu-") && (
                      <button type="button" aria-label={`Șterge agentul ${a.name}`} onClick={() => onRemoveAgent(a.id, a.name)} className="min-h-[44px] px-3 rounded-xl border border-rose-500/70 text-rose-100 text-xs font-semibold self-start">
                        Șterge agentul
                      </button>
                    )}
                  </div>
                );
              })}

              {d === "Financiar PFA" && (
                <div className="col-span-full border border-emerald-800/50 rounded-xl p-3 flex flex-col gap-3">
                  <div className="text-sm text-emerald-100">
                    Luna aceasta: încasări <strong>{fmtLei(t.monthIncome)}</strong>, cheltuieli <strong>{fmtLei(t.monthExpense)}</strong>. Anul:{" "}
                    {fmtLei(t.yearIncome)} / {fmtLei(t.yearExpense)}.
                  </div>
                  <form
                    className="flex flex-col gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      try {
                        const r = addFinance(form);
                        setFinMsg(r ? "Adăugat." : "Suma nu e validă.");
                        if (r) setForm({ ...form, amount: "", party: "", dueDate: "" });
                      } catch (err: any) {
                        setFinMsg(err?.message || "Nu am putut salva.");
                      }
                    }}
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-xs text-purple-100 flex flex-col gap-1">
                        Tip
                        <select aria-label="Tipul intrării financiare" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className="min-h-[44px] rounded-xl bg-[#0b0818] border border-purple-800 px-2 text-white">
                          <option value="incasare">Încasare</option>
                          <option value="cheltuiala">Cheltuială</option>
                          <option value="factura">Factură de încasat</option>
                        </select>
                      </label>
                      <label className="text-xs text-purple-100 flex flex-col gap-1">
                        Sumă (lei)
                        <input inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="min-h-[44px] rounded-xl bg-[#0b0818] border border-purple-800 px-2 text-white" />
                      </label>
                    </div>
                    <label className="text-xs text-purple-100 flex flex-col gap-1">
                      {form.kind === "cheltuiala" ? "Pentru ce / furnizor" : "Client"}
                      <input value={form.party} onChange={(e) => setForm({ ...form, party: e.target.value })} className="min-h-[44px] rounded-xl bg-[#0b0818] border border-purple-800 px-2 text-white" />
                    </label>
                    {form.kind === "factura" && (
                      <label className="text-xs text-purple-100 flex flex-col gap-1">
                        Scadență
                        <input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className="min-h-[44px] rounded-xl bg-[#0b0818] border border-purple-800 px-2 text-white" />
                      </label>
                    )}
                    <button type="submit" className="min-h-[44px] px-4 rounded-xl bg-emerald-700 text-white text-sm font-semibold self-start">
                      Adaugă
                    </button>
                    {finMsg && <p role="status" className="text-xs text-emerald-200">{finMsg}</p>}
                    <p className="text-xs text-purple-300/80">Sau spune-i agentului: „am încasat 2.000 de lei de la firma X” / „am plătit 300 de lei la contabil”.</p>
                  </form>
                  {t.unpaid.length > 0 && (
                    <ul className="flex flex-col gap-2">
                      {t.unpaid.map((e) => (
                        <li key={e.id} className="flex items-center justify-between gap-2 text-sm text-purple-100">
                          <span>
                            {e.party}: {fmtLei(e.amount)}
                            {e.dueDate ? ` · scadentă ${e.dueDate}` : ""}
                            {t.overdue.includes(e) ? " · întârziată" : ""}
                          </span>
                          <span className="flex gap-2">
                            <button type="button" onClick={() => savingFinance(() => markInvoicePaid(e.id))} className="min-h-[44px] px-3 rounded-xl border border-emerald-600/60 text-xs">
                              Încasată
                            </button>
                            <button type="button" onClick={() => savingFinance(() => removeFinance(e.id))} className="min-h-[44px] px-3 rounded-xl border border-red-500/50 text-xs" aria-label={`Șterge factura ${e.party}`}>
                              Șterge
                            </button>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** Agent nou, făcut de tine. Același lucru îl poți cere și prin vorbă. */
function NewAgentForm() {
  const empty = { name: "", job: "", department: "Operațiuni", days: "Luni-Vineri", time: "09:00" };
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(empty);
  const [msg, setMsg] = useState("");
  const field = "min-h-[44px] px-3 py-2 rounded-xl bg-[#0b0914] border border-purple-500/70 text-white text-base w-full";
  const label = "text-sm text-purple-100 flex flex-col gap-1";
  return (
    <div className="border border-purple-900/50 rounded-xl p-3 flex flex-col gap-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-[44px] px-4 rounded-xl bg-purple-600 text-white text-sm font-semibold self-start">
        {open ? "Închide" : "Agent nou"}
      </button>
      <p role="status" className="text-sm text-amber-100 empty:hidden">{msg}</p>
      {open && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            try {
              const a = createAgent(f);
              setMsg(`Agentul „${a.name}” e gata: ${scheduleText(a.schedule)}.`);
              setF(empty);
              setOpen(false);
            } catch (err: any) {
              setMsg(err?.message || "Nu am putut crea agentul.");
            }
          }}
        >
          <label className={label}>Numele agentului<input required maxLength={60} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={field} /></label>
          <label className={label}>Ce are de făcut<textarea required rows={3} maxLength={1500} value={f.job} onChange={(e) => setF({ ...f, job: e.target.value })} className={field} /></label>
          <label className={label}>Departament<select value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })} className={field}>{DEPTS.map((d) => <option key={d}>{d}</option>)}</select></label>
          <label className={label}>Când lucrează<select value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })} className={field}>{["Luni-Vineri", "Zilnic", "Luni", "Marți", "Miercuri", "Joi", "Vineri", "Sâmbătă", "Duminică", "La 3 ore", "La 6 ore"].map((d) => <option key={d}>{d}</option>)}</select></label>
          {!/ore$/.test(f.days) && <label className={label}>Ora<input type="time" required value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} className={field} /></label>}
          <button type="submit" className="min-h-[44px] px-4 rounded-xl bg-purple-600 text-white text-sm font-semibold self-start">Creează agentul</button>
        </form>
      )}
    </div>
  );
}
