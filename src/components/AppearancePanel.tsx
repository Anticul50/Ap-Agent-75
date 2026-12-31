import { useState } from "react";
import {
  HAPTIC_MODELS,
  INTENSITY_OPTIONS,
  MAX_VIP_PEOPLE,
  VIP_PATTERNS,
  addVipPerson,
  hapticsSupported,
  previewHaptic,
  previewVipPattern,
  removeVipPerson,
  saveHaptics,
  updateVipPerson,
  useHaptics,
  type HapticIntensity,
  type VipPatternId,
} from "../lib/haptics";
import { runUiAction, saveUi, useUi, type MenuName, type UiPrefs } from "../lib/ui-prefs";
import { card, field, ghost, label, primary } from "./ui-kit";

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
  const h = useHaptics();
  const [msg, setMsg] = useState("");
  const [hapticMsg, setHapticMsg] = useState("");
  const [personName, setPersonName] = useState("");
  const [personPattern, setPersonPattern] = useState<VipPatternId>("p1");
  const supported = hapticsSupported();

  const act = (title: string, value: string) => setMsg(`${runUiAction({ type: "ui_set", title, value }, menu).slice(2)}.`);

  const tryModel = (kind: (typeof HAPTIC_MODELS)[number]["kind"], title: string) => {
    const res = previewHaptic(kind, h.intensity);
    setHapticMsg(res.ok ? `Am vibrat modelul „${title}”.` : res.reason);
  };

  const tryVip = (patternId: VipPatternId, title: string) => {
    const res = previewVipPattern(patternId, h.intensity);
    setHapticMsg(res.ok ? `Am vibrat modelul pentru „${title}”.` : res.reason);
  };

  const handleAddPerson = () => {
    const res = addVipPerson(personName, personPattern);
    if (!res.ok) {
      setHapticMsg(res.error || "Nu am putut adăuga persoana.");
      return;
    }
    setPersonName("");
    const used = new Set([...h.people.map((x) => x.patternId), res.person!.patternId]);
    const nextFree = VIP_PATTERNS.find((v) => !used.has(v.id));
    if (nextFree) setPersonPattern(nextFree.id);
    setHapticMsg(`Am adăugat „${res.person!.name}” în lista de vibrații personale.`);
  };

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
      <section aria-labelledby="as-haptics" className={card}>
        <h3 id="as-haptics" className="text-base font-bold text-white">Răspuns prin vibrații</h3>
        <p className="text-sm text-purple-200/90">
          Aura îți poate da semne prin vibrații, fără sunet și fără ecran. Vibrația însoțește mereu textul și notificările.
          Respectă orele de liniște, cu excepția semnalului „Urgent”.
        </p>
        {!supported && (
          <p className="text-sm text-amber-200 bg-amber-950/40 border border-amber-700/50 rounded-xl px-3 py-2">
            Browserul sau dispozitivul acesta nu suportă vibrații.
          </p>
        )}
        <label className="min-h-[44px] flex items-center gap-3 text-base text-purple-100">
          <input
            type="checkbox"
            checked={h.enabled}
            onChange={(e) => {
              const on = e.target.checked;
              saveHaptics({ enabled: on });
              setHapticMsg(on ? "Răspunsul prin vibrații este pornit." : "Răspunsul prin vibrații este oprit.");
            }}
            className="w-6 h-6 shrink-0"
          />
          Pornește răspunsul prin vibrații
        </label>
        <label className={label}>
          Intensitatea vibrațiilor
          <select
            value={h.intensity}
            onChange={(e) => {
              const val = e.target.value as HapticIntensity;
              saveHaptics({ intensity: val });
              const found = INTENSITY_OPTIONS.find((o) => o.value === val);
              setHapticMsg(`Intensitatea vibrațiilor: ${found?.label || val}.`);
            }}
            className={field}
          >
            {INTENSITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>

        <div className="flex flex-col gap-2 pt-1">
          <h4 className="text-sm font-semibold text-purple-100">Modele de vibrație</h4>
          <ul className="flex flex-col gap-2">
            {HAPTIC_MODELS.map((m) => (
              <li key={m.kind} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#0b0914] border border-purple-900/40 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-white">{m.label}</div>
                  <div className="text-xs text-purple-200/80">{m.rhythm}</div>
                </div>
                <button
                  type="button"
                  onClick={() => tryModel(m.kind, m.label)}
                  aria-label={`Încearcă ${m.label}`}
                  className={ghost}
                >
                  Încearcă
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-col gap-3 pt-2 border-t border-purple-900/40">
          <div>
            <h4 className="text-sm font-semibold text-white">Persoane alese ({h.people.length}/{MAX_VIP_PEOPLE})</h4>
            <p className="text-xs text-purple-200/80">
              Când îți scrie cineva din listă (cel mult {MAX_VIP_PEOPLE} persoane), telefonul vibrează cu modelul ei personal.
            </p>
          </div>
          {h.people.length > 0 && (
            <ul className="flex flex-col gap-2">
              {h.people.map((person) => (
                <li key={person.id} className="flex flex-col gap-2 rounded-xl bg-[#0b0914] border border-purple-900/40 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">{person.name}</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => tryVip(person.patternId, person.name)}
                        aria-label={`Încearcă pentru ${person.name}`}
                        className={ghost}
                      >
                        Încearcă
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          removeVipPerson(person.id);
                          setHapticMsg(`Am scos „${person.name}” din lista de vibrații personale.`);
                        }}
                        aria-label={`Șterge ${person.name}`}
                        className={ghost}
                      >
                        Șterge
                      </button>
                    </div>
                  </div>
                  <label className={label}>
                    Model pentru {person.name}
                    <select
                      value={person.patternId}
                      onChange={(e) => {
                        const patternId = e.target.value as VipPatternId;
                        updateVipPerson(person.id, { patternId });
                        setHapticMsg(`Am schimbat modelul de vibrație pentru „${person.name}”.`);
                      }}
                      className={field}
                    >
                      {VIP_PATTERNS.map((vp) => (
                        <option key={vp.id} value={vp.id}>{vp.label}</option>
                      ))}
                    </select>
                  </label>
                </li>
              ))}
            </ul>
          )}

          {h.people.length < MAX_VIP_PEOPLE ? (
            <div className="flex flex-col gap-2 rounded-xl bg-[#0b0914]/70 border border-purple-900/30 p-3">
              <label className={label}>
                Numele persoanei (așa cum apare la mesaje)
                <input
                  type="text"
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  placeholder="Ex.: Maria Pop"
                  maxLength={60}
                  className={field}
                />
              </label>
              <label className={label}>
                Model personal de vibrație
                <select
                  value={personPattern}
                  onChange={(e) => setPersonPattern(e.target.value as VipPatternId)}
                  className={field}
                >
                  {VIP_PATTERNS.map((vp) => (
                    <option key={vp.id} value={vp.id}>{vp.label}</option>
                  ))}
                </select>
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleAddPerson}
                  className={primary}
                >
                  Adaugă persoană
                </button>
                <button
                  type="button"
                  onClick={() => tryVip(personPattern, VIP_PATTERNS.find((v) => v.id === personPattern)?.label || "model ales")}
                  aria-label="Încearcă modelul personal ales"
                  className={ghost}
                >
                  Încearcă
                </button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-purple-200/80">Ai ajuns la limita de {MAX_VIP_PEOPLE} persoane. Șterge una dacă vrei să adaugi alta.</p>
          )}
        </div>
        <p role="status" className="text-sm text-amber-100 empty:hidden">{hapticMsg}</p>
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
