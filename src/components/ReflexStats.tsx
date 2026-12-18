import { useEffect, useState } from "react";
import { reflexSummary } from "../lib/reflex-stats";

/** Setări → Asistent: câte răspunsuri au fost gratuite (fără model / pe telefon) și câte în cloud. */
export function ReflexStats() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const on = () => setTick((n) => n + 1);
    window.addEventListener("ap-reflex-stats", on);
    return () => window.removeEventListener("ap-reflex-stats", on);
  }, []);
  const d = reflexSummary(1);
  const w = reflexSummary(7);
  const line = (x: ReturnType<typeof reflexSummary>) =>
    x.total
      ? `${x.gratuit + x.local} gratuite din ${x.total} (${x.freePct}%) · ${x.cloud} în cloud${x.local ? ` · ${x.local} pe modelul de pe telefon` : ""}`
      : "încă niciun răspuns";
  return (
    <section aria-label="Răspunsuri gratuite și în cloud" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-2 text-sm text-purple-100">
      <h3 className="font-semibold text-white">Cât depinzi de cloud</h3>
      <p className="text-xs text-purple-300/80">
        Răspunsurile „gratuite” vin din comenzile fără model (ora, data, calcule, memento-uri, notițe, calendar) sau din modelul de pe
        telefon. Restul merg la un model în cloud, cu cost.
      </p>
      <dl className="flex flex-col gap-1">
        <div>
          <dt className="font-semibold text-white">Azi</dt>
          <dd>{line(d)}</dd>
        </div>
        <div>
          <dt className="font-semibold text-white">Ultimele 7 zile</dt>
          <dd>{line(w)}</dd>
        </div>
      </dl>
    </section>
  );
}
