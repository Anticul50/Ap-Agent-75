import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Check, ListPlus, Mic, Square, Trash2, Upload, Volume2 } from "lucide-react";
import { clock, meetingTranscript, notesToMarkdown, taskLine, type Meeting, type MeetingTask } from "../lib/meeting-notes";
import { canRecordMeetings, getRecorderState, importRecording, processMeeting, recoverMeetings, removeMeeting, startMeeting, stopMeeting, subscribeRecorder } from "../lib/meeting-recorder";
import { listMeetings, saveMeeting } from "../lib/meeting-store";
import { ExportButtons } from "./ExportButtons";

const card = "bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3";
const btn = "min-h-[44px] px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60";
const ghost = `${btn} border border-purple-700/60 text-purple-100 hover:bg-purple-900/40`;

interface Props {
  onBack: () => void;
  /** Eliberează microfonul (vocea live, ascultarea „Agent…”). */
  onBeforeRecord: () => Promise<void> | void;
  onAddTask: (title: string, due?: string) => void;
  onRemember: (key: string, value: string) => void;
  onSpeak: (text: string) => void;
}

/** Secțiunea „Întâlniri”: înregistrezi, iar la final primești rezumatul, deciziile și ce e de făcut. */
export function MeetingNotesView({ onBack, onBeforeRecord, onAddTask, onRemember, onSpeak }: Props) {
  const rec = useSyncExternalStore(subscribeRecorder, getRecorderState);
  const [meetings, setMeetings] = useState<Meeting[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const reload = () => listMeetings().then(setMeetings).catch(() => { setMeetings([]); setError("Nu pot citi întâlnirile de pe telefon."); });
  useEffect(() => void recoverMeetings().catch(() => {}).then(reload), []);
  // Fiecare pas al transcrierii schimbă datele salvate; secundele înregistrării nu.
  useEffect(() => {
    void reload();
    if (!rec.workingId) return;
    setOpenId(rec.workingId);
    const t = window.setInterval(reload, 1500);
    return () => window.clearInterval(t);
  }, [rec.activeId, rec.workingId]);

  const attempt = async (label: string, fn: () => Promise<unknown>) => {
    setError("");
    setBusy(label);
    try {
      await fn();
    } catch (e: any) {
      setError(e?.message || "Ceva nu a mers. Încearcă din nou.");
    } finally {
      setBusy("");
      void reload();
    }
  };

  return (
    <div className="flex-1 w-full flex flex-col gap-4 py-4 self-start">
      <div className="flex items-center justify-between border-b border-purple-900/30 pb-3 gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Întâlniri</h2>
          <p className="text-sm text-purple-200/90">Înregistrezi întâlnirea, iar la final primești rezumatul și ce e de făcut.</p>
        </div>
        <button type="button" onClick={onBack} className="min-h-[44px] px-2 text-sm text-purple-300 hover:text-white">Înapoi</button>
      </div>

      <section aria-label="Înregistrare" className={card}>
        {rec.activeId ? (
          <>
            <p className="text-base text-white font-semibold">Înregistrez: <span className="tabular-nums">{clock(rec.seconds)}</span></p>
            <p className="text-sm text-purple-200/90">Ține aplicația deschisă. Poți trece la altă secțiune, înregistrarea continuă.</p>
            <button type="button" disabled={busy === "stop"} onClick={() => attempt("stop", async () => setOpenId(await stopMeeting()))} className={`${btn} bg-rose-700 text-white`}>
              <Square aria-hidden="true" className="w-4 h-4" /> {busy === "stop" ? "Opresc…" : "Oprește și fă notițele"}
            </button>
          </>
        ) : (
          <>
            <label className="text-sm text-purple-100 flex flex-col gap-1">
              Titlu (opțional)
              <input value={title} maxLength={90} onChange={(e) => setTitle(e.target.value)} className="min-h-[44px] px-3 rounded-xl bg-[#0b0914] border border-purple-500/70 text-white text-base" />
            </label>
            <p className="text-sm text-purple-200/90">Anunță participanții că înregistrezi. Sunetul pleacă la AI doar ca să devină text, apoi se șterge de pe telefon.</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={Boolean(busy) || !canRecordMeetings()}
                onClick={() => attempt("start", async () => { await onBeforeRecord(); await startMeeting(title); setTitle(""); })}
                className={`${btn} bg-purple-600 text-white`}
              >
                <Mic aria-hidden="true" className="w-4 h-4" /> {busy === "start" ? "Pornesc…" : "Începe înregistrarea"}
              </button>
              <button type="button" disabled={Boolean(busy)} onClick={() => fileRef.current?.click()} className={ghost}>
                <Upload aria-hidden="true" className="w-4 h-4" /> {busy === "file" ? "Citesc fișierul…" : "Alege o înregistrare"}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="audio/*,.m4a,.mp3,.wav,.ogg,.webm"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void attempt("file", async () => { const id = await importRecording(f); setOpenId(id); void processMeeting(id); });
                }}
              />
            </div>
          </>
        )}
        <p role="status" className="text-sm text-amber-200 empty:hidden">{rec.notice}</p>
        {error && <p role="alert" className="text-sm text-rose-200">{error}</p>}
      </section>

      {meetings === null ? (
        <p className="text-sm text-purple-200">Se încarcă…</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {meetings.filter((m) => m.id !== rec.activeId).map((m) => (
            <MeetingCard
              key={m.id}
              m={m}
              open={openId === m.id}
              working={rec.workingId === m.id}
              onToggle={() => setOpenId(openId === m.id ? null : m.id)}
              onChange={(next) => void saveMeeting(next).then(reload)}
              onDelete={() => void removeMeeting(m.id).then(reload)}
              onAddTask={onAddTask}
              onRemember={onRemember}
              onSpeak={onSpeak}
            />
          ))}
        </ul>
      )}
      {meetings?.length === 0 && !rec.activeId && <p className="text-sm text-purple-200">Nu ai încă nicio întâlnire.</p>}
    </div>
  );
}

function statusText(m: Meeting, working: boolean): string {
  const done = m.segments.filter((s) => s.state === "done" || s.state === "silent").length;
  if (working) return done < m.segments.length ? `Transcriu partea ${done + 1} din ${m.segments.length}…` : "Scriu rezumatul…";
  if (m.status === "ready") return m.notes ? "Gata" : "Fără vorbire";
  return "De terminat";
}

function MeetingCard({ m, open, working, onToggle, onChange, onDelete, onAddTask, onRemember, onSpeak }: { m: Meeting; open: boolean; working: boolean; onToggle: () => void; onChange: (m: Meeting) => void; onDelete: () => void } & Pick<Props, "onAddTask" | "onRemember" | "onSpeak">) {
  const [confirm, setConfirm] = useState(false);
  const [remembered, setRemembered] = useState(false);
  const n = m.notes;
  const name = m.title || "Întâlnire";
  const status = statusText(m, working);
  const date = new Date(m.startedAt).toLocaleString("ro-RO", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  const add = (picked: MeetingTask[]) => {
    picked.forEach((t) => onAddTask(t.owner ? `${t.title} (${t.owner})` : t.title, t.due));
    onChange({ ...m, notes: { ...n!, tasks: n!.tasks.map((t) => (picked.includes(t) ? { ...t, added: true } : t)) } });
  };
  const spoken = m.segments.some((s) => s.state === "done");
  const left = n?.tasks.filter((t) => !t.added) || [];
  return (
    <li className={card}>
      <h3>
        <button type="button" aria-expanded={open} onClick={onToggle} className="w-full min-h-[44px] flex items-center justify-between gap-3 text-left">
          <span className="flex flex-col">
            <span className="text-base font-bold text-white">{name}</span>
            <span className="text-sm font-normal text-purple-200/90">{date} · {clock(m.seconds)}</span>
          </span>
          <span className={`text-sm shrink-0 ${m.status === "ready" ? "text-emerald-300" : "text-amber-200"}`}>{status}</span>
        </button>
      </h3>
      <span role="status" className="sr-only">{working ? `${name}: ${status}` : ""}</span>
      {m.error && !working && <p className="text-sm text-amber-200">{m.error}</p>}
      {m.interrupted && open && <p className="text-sm text-amber-200">Înregistrarea s-a oprit înainte de final. Am păstrat ce s-a auzit până atunci.</p>}
      {m.status === "pending" && !working && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void processMeeting(m.id)} className={`${btn} bg-purple-600 text-white`}>Termină notițele</button>
          {m.segments.some((s) => s.state === "failed") && m.segments.some((s) => s.state === "done") && (
            <button type="button" onClick={() => void processMeeting(m.id, true)} className={ghost}>Fă rezumatul cu ce ai</button>
          )}
        </div>
      )}
      {open && (
        <>
          {n && (
            <>
              <Part title="Rezumat"><p className="text-sm text-purple-50 whitespace-pre-line leading-relaxed">{n.summary}</p></Part>
              {n.decisions.length > 0 && <Part title="Decizii"><Bullets rows={n.decisions} /></Part>}
              <Part title="De făcut">
                {n.tasks.length === 0 ? (
                  <p className="text-sm text-purple-200">Nu s-a stabilit nicio sarcină.</p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {n.tasks.map((t, i) => (
                      <li key={i} className="flex items-center justify-between gap-3 text-sm text-purple-50">
                        <span>{taskLine(t)}</span>
                        {t.added ? (
                          <span className="flex items-center gap-1 text-emerald-300 shrink-0"><Check aria-hidden="true" className="w-4 h-4" /> Adăugată</span>
                        ) : (
                          <button type="button" aria-label={`Adaugă la sarcini: ${t.title}`} onClick={() => add([t])} className={`${ghost} shrink-0 px-3`}>Adaugă</button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {left.length > 1 && (
                  <button type="button" onClick={() => add(left)} className={`${btn} bg-purple-600 text-white self-start`}>
                    <ListPlus aria-hidden="true" className="w-4 h-4" /> Adaugă-le pe toate ({left.length})
                  </button>
                )}
              </Part>
              {n.questions.length > 0 && <Part title="Întrebări rămase"><Bullets rows={n.questions} /></Part>}
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => onSpeak(n.summary)} className={ghost}><Volume2 aria-hidden="true" className="w-4 h-4" /> Citește rezumatul</button>
                <button type="button" disabled={remembered} onClick={() => { onRemember(`Întâlnire: ${name} (${date})`, [n.summary, n.decisions.length ? `Decizii: ${n.decisions.join("; ")}` : ""].filter(Boolean).join(" ").slice(0, 1500)); setRemembered(true); }} className={ghost}>
                  {remembered ? "Aura a ținut minte" : "Ține minte"}
                </button>
              </div>
            </>
          )}
          {spoken && (
            <details>
              <summary className="min-h-[44px] flex items-center cursor-pointer text-sm font-semibold text-purple-100">Textul întâlnirii</summary>
              <p className="text-sm text-purple-100 whitespace-pre-line leading-relaxed max-h-96 overflow-y-auto" tabIndex={0} role="region" aria-label="Textul întâlnirii">{meetingTranscript(m)}</p>
            </details>
          )}
          {spoken && <ExportButtons title={name} text={notesToMarkdown(m)} />}
          {confirm ? (
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Confirmă ștergerea">
              <p role="alert" className="text-sm text-rose-200">Ștergi întâlnirea definitiv?</p>
              <button type="button" onClick={onDelete} className={`${btn} bg-rose-700 text-white`}>Da, șterge</button>
              <button type="button" onClick={() => setConfirm(false)} className={ghost}>Nu</button>
            </div>
          ) : (
            <button type="button" disabled={working} onClick={() => setConfirm(true)} className={`${btn} text-rose-200 self-start px-2`}>
              <Trash2 aria-hidden="true" className="w-4 h-4" /> Șterge întâlnirea
            </button>
          )}
        </>
      )}
    </li>
  );
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title} className="flex flex-col gap-2">
    <h4 className="text-sm font-bold text-white">{title}</h4>
    {children}
  </section>
);
const Bullets = ({ rows }: { rows: string[] }) => (
  <ul className="list-disc pl-5 text-sm text-purple-50 flex flex-col gap-1">{rows.map((r, i) => <li key={i}>{r}</li>)}</ul>
);
