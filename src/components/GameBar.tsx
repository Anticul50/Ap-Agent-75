import { LETTERS, quitGame, shownWord, useGame } from "../lib/games";

/** Jocul început, vizibil sub antet: aceleași mutări și cu degetul, nu doar prin voce. */
export function GameBar({ onSay }: { onSay: (text: string) => void }) {
  const g = useGame();
  if (!g) return null;
  const b = "min-h-[44px] min-w-[44px] px-4 rounded-xl text-sm font-semibold border border-purple-500 text-white";
  const names = { numar: "Ghicește numărul", test: "Test de cultură generală", cuvant: "Spânzurătoarea", xsi0: "X și 0" };
  return (
    <section aria-label={`Joc: ${names[g.kind]}`} className="bg-[#17122e] border-b border-purple-700 px-4 py-3 text-white flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <strong className="text-sm">{names[g.kind]}</strong>
        <button type="button" onClick={quitGame} className={b}>Oprește jocul</button>
      </div>
      {g.kind === "numar" && <p className="text-sm">Un număr de la 1 la 100. Încercări: {g.tries}.</p>}
      {g.kind === "test" && (
        <>
          <p className="text-sm">{g.asked} din 10: {g.q.text}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {g.q.options.map((o, i) => <button key={o} type="button" onClick={() => onSay(LETTERS[i]!)} className={`${b} text-left`}>{LETTERS[i]}. {o}</button>)}
          </div>
        </>
      )}
      {g.kind === "cuvant" && (
        <>
          <p className="text-2xl font-mono tracking-wider"><span aria-hidden="true">{shownWord(g)}</span><span className="sr-only">{shownWord(g).replace(/_/g, "lipsă")}</span></p>
          <p className="text-sm">{g.hint}. Greșeli: {g.wrong} din 7.{g.letters.length > 0 && ` Litere spuse: ${g.letters.join(", ").toUpperCase()}.`}</p>
        </>
      )}
      {g.kind === "xsi0" && (
        <div role="group" aria-label="Tabla" className="grid grid-cols-3 gap-2 w-48 self-center">
          {g.board.map((c, i) => (
            <button key={i} type="button" disabled={Boolean(c) || g.over} onClick={() => onSay(String(i + 1))} aria-label={`Locul ${i + 1}: ${c || "liber"}`} className="h-14 rounded-xl border border-purple-500 text-2xl font-bold disabled:opacity-100">
              {c || <span aria-hidden="true" className="text-sm font-normal text-purple-200">{i + 1}</span>}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
