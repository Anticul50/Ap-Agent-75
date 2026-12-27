import { useState } from "react";
import { runUiAction, saveUi, useUi, type MenuName, type UiPrefs } from "../lib/ui-prefs";
import { card, field, ghost, label } from "./ui-kit";

const TOGGLES: Array<[keyof UiPrefs, string]> = [
  ["contrast", "Contrast mare"],
  ["light", "Temă deschisă"],
  ["big", "Butoane mai mari"],
  ["spacing", "Text mai rar, cu spațiu între rânduri"],
  ["calm", "Fără animații"],
  ["avatar", "Chipul Aurei în locul microfonului de pe Acasă"],
];

/** Setări → Aspect. Toate se pot cere și prin vorbă. */
export function AppearancePanel({ menu }: { menu: MenuName[] }) {
  const p = useUi();
  const [msg, setMsg] = useState("");
  const act = (title: string, value: string) => setMsg(`${runUiAction({ type: "ui_set", title, value }, menu).slice(2)}.`);
  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="as-text" className={card}>
        <h3 id="as-text" className="text-base font-bold text-white">Mărimea textului</h3>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => act("text", "down")} className={ghost}><span aria-hidden="true">A−</span><span className="sr-only">Text mai mic</span></button>
          <output className="text-base font-bold text-white tabular-nums">{p.scale}%</output>
          <button type="button" onClick={() => act("text", "up")} className={ghost}><span aria-hidden="true">A+</span><span className="sr-only">Text mai mare</span></button>
        </div>
        <p role="status" className="text-sm text-amber-100 empty:hidden">{msg}</p>
      </section>
      <section aria-labelledby="as-look" className={card}>
        <h3 id="as-look" className="text-base font-bold text-white">Cum arată</h3>
        {TOGGLES.map(([k, name]) => (
          <label key={k} className="min-h-[44px] flex items-center gap-3 text-base text-purple-100">
            <input type="checkbox" checked={Boolean(p[k])} onChange={(e) => saveUi({ [k]: e.target.checked })} className="w-6 h-6 shrink-0" />
            {name}
          </label>
        ))}
        <button type="button" onClick={() => act("reset", "on")} className={`${ghost} self-start`}>Revino la aspectul de la început</button>
      </section>
      <section aria-labelledby="as-menu" className={card}>
        <h3 id="as-menu" className="text-base font-bold text-white">Meniul</h3>
        <label className={label}>
          La deschidere arată
          <select value={p.start} onChange={(e) => saveUi({ start: e.target.value })} className={field}>
            {menu.map((m) => <option key={m.view} value={m.view}>{m.label}</option>)}
          </select>
        </label>
        <fieldset className="flex flex-col">
          <legend className="text-sm text-purple-100">Secțiunile din meniu</legend>
          {menu.filter((m) => m.view !== "home").map((m) => (
            <label key={m.view} className="min-h-[44px] flex items-center gap-3 text-base text-purple-100">
              <input type="checkbox" checked={!p.hidden.includes(m.view)} onChange={(e) => saveUi({ hidden: e.target.checked ? p.hidden.filter((v) => v !== m.view) : [...p.hidden, m.view] })} className="w-6 h-6 shrink-0" />
              {m.label}
            </label>
          ))}
        </fieldset>
      </section>
      <p className="text-sm text-purple-200/90">Poți spune: „fă textul mai mare”, „contrast mare”, „tema deschisă”, „oprește animațiile”, „arată avatarul”, „ascunde Proiecte din meniu”, „pornește cu Întâlniri”.</p>
    </div>
  );
}
