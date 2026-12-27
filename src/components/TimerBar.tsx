import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { clock } from "../lib/meeting-notes";
import { stopTimers, takeDueTimers, timerName, timers, timerSeconds } from "../lib/timers";

/** Trei semnale scurte. Fără sunet permis (telefon blocat), rămân vocea și notificarea. */
function beep() {
  try {
    const ctx = new AudioContext();
    [0, 0.35, 0.7].forEach((at) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.25, ctx.currentTime + at);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + at + 0.25);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + at);
      o.stop(ctx.currentTime + at + 0.26);
    });
    window.setTimeout(() => void ctx.close(), 1500);
  } catch {}
}

/** Cronometrele pornite, vizibile în orice secțiune; sună o singură dată la final. */
export function TimerBar({ onRing }: { onRing: (text: string) => void }) {
  const list = useSyncExternalStore(timers.subscribe, timers.get);
  const [now, setNow] = useState(Date.now());
  const ring = useRef(onRing);
  ring.current = onRing;
  useEffect(() => {
    if (!list.length) return;
    const tick = () => {
      setNow(Date.now());
      for (const t of takeDueTimers()) {
        beep();
        ring.current(`A trecut timpul${t.label ? ` pentru ${t.label}` : ""}.`);
      }
    };
    tick();
    const h = window.setInterval(tick, 500);
    return () => window.clearInterval(h);
  }, [list]);

  if (!list.length) return null;
  return (
    <ul aria-label="Cronometre" className="bg-indigo-950 border-b border-indigo-500 text-white">
      {list.map((t) => (
        <li key={t.id} className="px-4 py-1.5 flex items-center justify-between gap-2">
          <span className="text-sm min-w-0 break-words">
            {timerName(t)}: {t.rang ? <strong>a trecut timpul</strong> : <span className="tabular-nums font-semibold">{clock(timerSeconds(t, now))}</span>}
          </span>
          <button type="button" aria-label={`${t.rang ? "Închide" : "Oprește"}: ${timerName(t)}`} onClick={() => stopTimers(t.id)} className="min-h-[44px] px-3 rounded-xl text-sm font-semibold bg-white text-indigo-950 shrink-0">
            {t.rang ? "Închide" : "Oprește"}
          </button>
        </li>
      ))}
    </ul>
  );
}
