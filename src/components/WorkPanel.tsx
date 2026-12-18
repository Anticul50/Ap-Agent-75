import React, { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Circle, Loader2, Trash2, XCircle } from "lucide-react";
import type { WorkJob } from "../sdk/deep-work";
import { deleteWork, listWork, markWorkSeen, seenWork } from "../lib/work-client";
import { recordStrategyResult } from "../lib/strategies";
import { ExportButtons } from "./ExportButtons";

/**
 * „Lucru în fundal” pe Acasă: sarcinile mari, pas cu pas. Când una e gata, rezultatul intră în chat
 * (o singură dată) și, dacă aplicația e în fundal, apare o notificare.
 */
export function WorkPanel({ onDone }: { onDone: (job: WorkJob) => void }) {
  const [jobs, setJobs] = useState<WorkJob[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const refresh = useCallback(async () => {
    try {
      const list = await listWork();
      setJobs(list);
      const seen = new Set(seenWork());
      for (const j of list) {
        if ((j.state === "done" || j.state === "failed") && !seen.has(j.id)) {
          markWorkSeen(j.id);
          recordStrategyResult(j);
          onDoneRef.current(j);
          try {
            if (document.visibilityState === "hidden" && "Notification" in window && Notification.permission === "granted") {
              new Notification(j.state === "done" ? "AP Agent: gata" : "AP Agent: oprit", { body: j.title });
            }
          } catch {}
        }
      }
      return list.some((j) => j.state === "running");
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const loop = async () => {
      const running = await refresh();
      if (alive) timer = setTimeout(loop, running ? 4000 : 30000);
    };
    void loop();
    const kick = () => {
      if (timer) clearTimeout(timer);
      void loop();
    };
    window.addEventListener("ap-work-changed", kick);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      window.removeEventListener("ap-work-changed", kick);
    };
  }, [refresh]);

  const visible = jobs.filter((j) => j.state === "running" || Date.now() - Date.parse(j.updatedAt) < 3 * 86400000).slice(0, 5);
  if (visible.length === 0) return null;

  return (
    <section aria-label="Lucru în fundal" className="w-full max-w-xl flex flex-col gap-2">
      <h2 className="text-xs uppercase tracking-wide text-purple-400">Lucru în fundal</h2>
      <ul className="flex flex-col gap-2">
        {visible.map((j) => {
          const isOpen = open === j.id;
          const done = j.steps.filter((s) => s.status === "done").length;
          return (
            <li key={j.id} className="bg-[#120f24] border border-purple-900/50 rounded-2xl">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : j.id)}
                  className="flex-1 min-h-[44px] p-3 flex items-center gap-2 text-left text-sm text-purple-100"
                >
                  {j.state === "running" ? (
                    <Loader2 className="w-4 h-4 animate-spin text-purple-300 shrink-0" aria-hidden="true" />
                  ) : j.state === "done" ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <XCircle className="w-4 h-4 text-red-300 shrink-0" aria-hidden="true" />
                  )}
                  <span className="flex-1">
                    <span className="block font-medium">{j.title}</span>
                    <span className="block text-[11px] text-purple-300/80" aria-live="polite">
                      {j.state === "running" ? `${j.phase} · ${done}/${j.steps.length || "?"} pași` : j.state === "done" ? "Gata" : `Oprit: ${j.error || ""}`}
                    </span>
                  </span>
                </button>
                {j.state !== "running" && (
                  <button
                    type="button"
                    aria-label={`Șterge „${j.title}”`}
                    onClick={async () => {
                      await deleteWork(j.id);
                      void refresh();
                    }}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center text-purple-300 hover:text-red-300"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              {isOpen && (
                <div className="px-3 pb-3 flex flex-col gap-2 text-xs text-purple-200">
                  <ol className="flex flex-col gap-1">
                    {j.steps.map((s) => (
                      <li key={s.id} className="flex items-start gap-2">
                        {s.status === "done" ? (
                          <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 text-emerald-400 shrink-0" aria-hidden="true" />
                        ) : s.status === "running" ? (
                          <Loader2 className="w-3.5 h-3.5 mt-0.5 animate-spin shrink-0" aria-hidden="true" />
                        ) : s.status === "failed" ? (
                          <XCircle className="w-3.5 h-3.5 mt-0.5 text-red-300 shrink-0" aria-hidden="true" />
                        ) : (
                          <Circle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                        )}
                        <span>
                          {s.title}
                          {s.note ? <span className="text-purple-400"> · {s.note}</span> : null}
                        </span>
                      </li>
                    ))}
                  </ol>
                  {j.verification && <p className="text-emerald-300/90">{j.verification}</p>}
                  {j.result && <div className="whitespace-pre-wrap text-sm text-purple-100 border-t border-purple-900/40 pt-2">{j.result}</div>}
                  {j.result && (
                    <ExportButtons
                      title={j.title}
                      text={`${j.result}${j.sources.length ? `\n\n## Surse\n${j.sources.map((s, i) => `${i + 1}. ${s.title} — ${s.url}`).join("\n")}` : ""}`}
                    />
                  )}
                  {j.sources.length > 0 && (
                    <ol className="list-decimal pl-5 flex flex-col gap-0.5">
                      {j.sources.map((s, i) => (
                        <li key={i}>
                          <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline text-purple-300 break-all">
                            {s.title}
                          </a>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
