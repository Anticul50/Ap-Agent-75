import { useState, useSyncExternalStore } from "react";
import { prepareDrafts, replyDrafts, sendDraft, updateDraft, type ReplyDraft } from "../lib/reply-drafts";
import { undoStack } from "../lib/undo";
import { addWatch, endWatch, watches, watchSources } from "../lib/watches";

const card = "bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3";
const btn = "min-h-[44px] px-4 rounded-xl text-sm font-semibold disabled:opacity-60";
const ghost = `${btn} border border-purple-700/60 text-purple-100 hover:bg-purple-900/40`;
const field = "min-h-[44px] px-3 py-2 rounded-xl bg-[#0b0914] border border-purple-500/70 text-white text-base w-full";
const when = (at: number) => new Date(at).toLocaleString("ro-RO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const SOURCE = { email: "e-mail", whatsapp: "WhatsApp", telefon: "notificările telefonului" } as const;

/** „De urmărit”: răspunsurile așteptate, răspunsurile pregătite și ultimele acțiuni, care se pot anula. */
export function FollowUpsView({ onBack, onUndo, onAgents }: { onBack: () => void; onUndo: (id: string) => string; onAgents: () => void }) {
  const watched = useSyncExternalStore(watches.subscribe, watches.get);
  const drafts = useSyncExternalStore(replyDrafts.subscribe, replyDrafts.get).filter((d) => d.state === "ready");
  const done = useSyncExternalStore(undoStack.subscribe, undoStack.get);
  const [who, setWho] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const sources = watchSources();

  const attempt = async (id: string, fn: () => Promise<string> | string) => {
    setBusy(id);
    setMsg("");
    try {
      setMsg(await fn());
    } catch (e: any) {
      setMsg(e?.message || "Nu am reușit. Încearcă din nou.");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="flex-1 w-full flex flex-col gap-4 py-4 self-start">
      <div className="flex items-center justify-between border-b border-purple-900/30 pb-3 gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">De urmărit</h2>
          <p className="text-sm text-purple-200/90">Cine trebuie să-ți răspundă, ce răspunsuri sunt gata și ce poți anula.</p>
        </div>
        <button type="button" onClick={onBack} className="min-h-[44px] px-2 text-sm text-purple-300 hover:text-white">Înapoi</button>
      </div>
      <p role="status" className="text-sm text-amber-100 empty:hidden">{msg}</p>

      <section aria-labelledby="fu-watch" className={card}>
        <h3 id="fu-watch" className="text-base font-bold text-white">Spune-mi când răspunde</h3>
        <p className="text-sm text-purple-200/90">
          {sources.length ? `Mă uit în: ${sources.map((s) => SOURCE[s]).join(", ")}, cât timp aplicația e pornită.` : "Conectează Google sau WhatsApp Business, ori dă-mi acces la notificările telefonului. Fără ele nu am unde să văd răspunsul."}
        </p>
        <form
          className="flex flex-col sm:flex-row gap-2 sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            if (who.trim().length < 2) return setMsg("Scrie numele persoanei.");
            void attempt("watch", () => {
              const w = addWatch(who);
              setWho("");
              return `${w.existing ? "Urmăream deja" : "Urmăresc"}: ${w.watch.who}.`;
            });
          }}
        >
          <label className="text-sm text-purple-100 flex flex-col gap-1 flex-1">
            Numele sau adresa persoanei
            <input value={who} maxLength={80} onChange={(e) => setWho(e.target.value)} className={field} />
          </label>
          <button type="submit" disabled={!sources.length} className={`${btn} bg-purple-600 text-white`}>Urmărește</button>
        </form>
        {watched.length > 0 && (
          <ul className="flex flex-col gap-2">
            {watched.slice(0, 15).map((w) => (
              <li key={w.id} className="border border-purple-900/50 rounded-xl p-3 flex items-center justify-between gap-2">
                <div className="min-w-0 text-sm text-purple-100 break-words">
                  <strong className="text-white">{w.who}</strong>
                  <br />
                  {w.found ? `A scris ${when(w.found.at)} (${SOURCE[w.found.source]}): „${w.found.text.slice(0, 200)}”` : w.done ? "Oprit" : `Aștept din ${when(w.createdAt)}`}
                </div>
                <button type="button" aria-label={`${w.done ? "Șterge" : "Oprește urmărirea"}: ${w.who}`} onClick={() => (w.done ? watches.set(watches.get().filter((x) => x.id !== w.id)) : endWatch(w.id))} className={`${ghost} shrink-0`}>
                  {w.done ? "Șterge" : "Oprește"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="fu-drafts" className={card}>
        <h3 id="fu-drafts" className="text-base font-bold text-white">Răspunsuri pregătite</h3>
        <p className="text-sm text-purple-200/90">Le scrie Aura la mesajele fără răspuns. Citește-le, schimbă ce vrei și trimite tu.</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy === "prepare"}
            onClick={() => attempt("prepare", async () => ((await prepareDrafts()).length ? "Răspunsurile sunt gata." : "Nu te așteaptă niciun mesaj nou fără răspuns."))}
            className={`${btn} bg-purple-600 text-white`}
          >
            {busy === "prepare" ? "Scriu…" : "Pregătește acum"}
          </button>
          <button type="button" onClick={onAgents} className={ghost}>Cât de des se pregătesc</button>
        </div>
        {drafts.map((d) => <Draft key={d.id} d={d} busy={busy === d.id} attempt={attempt} />)}
      </section>

      <section aria-labelledby="fu-undo" className={card}>
        <h3 id="fu-undo" className="text-base font-bold text-white">Ultimele acțiuni</h3>
        <p className="text-sm text-purple-200/90">Poți spune oricând „anulează ultima acțiune”. Le țin minte 24 de ore.</p>
        {done.length === 0 && <p className="text-sm text-purple-200/90">Nicio acțiune de anulat.</p>}
        <ul className="flex flex-col gap-2">
          {done.map((e) => (
            <li key={e.id} className="border border-purple-900/50 rounded-xl p-3 flex items-center justify-between gap-2">
              <span className="min-w-0 text-sm text-purple-100 break-words">
                {e.label.charAt(0).toUpperCase() + e.label.slice(1)}
                <br />
                <span className="text-purple-300">{when(e.at)}{e.final ? ` · nu se poate anula: ${e.final}` : ""}</span>
              </span>
              {!e.final && (
                <button type="button" aria-label={`Anulează: ${e.label}`} onClick={() => attempt(e.id, () => `${onUndo(e.id).replace(/^[✓✗⏳]\s*/, "")}.`)} className={`${ghost} shrink-0`}>
                  Anulează
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Draft({ d, busy, attempt }: { d: ReplyDraft; busy: boolean; attempt: (id: string, fn: () => Promise<string> | string) => Promise<void> }) {
  const [text, setText] = useState(d.text);
  return (
    <article aria-label={`Răspuns pentru ${d.name}`} className="border border-purple-900/50 rounded-xl p-3 flex flex-col gap-2">
      <p className="text-sm text-purple-100 break-words">
        <strong className="text-white">{d.name}</strong> ({SOURCE[d.channel]}{d.subject ? `, „${d.subject}”` : ""}) a scris:
        <br />„{d.incoming.slice(0, 300)}{d.incoming.length > 300 ? "…" : ""}”
      </p>
      <label className="text-sm text-purple-100 flex flex-col gap-1">
        Răspunsul tău
        <textarea value={text} rows={5} onChange={(e) => setText(e.target.value)} onBlur={() => text !== d.text && updateDraft(d.id, { text })} className={field} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy || !text.trim()} onClick={() => attempt(d.id, async () => { await sendDraft({ ...d, text }); return `Trimis către ${d.name}.`; })} className={`${btn} bg-emerald-700 text-white`}>
          {busy ? "Trimit…" : `Trimite către ${d.name}`}
        </button>
        <button type="button" disabled={busy} onClick={() => updateDraft(d.id, { state: "dismissed" })} className={ghost}>Renunț</button>
      </div>
    </article>
  );
}
