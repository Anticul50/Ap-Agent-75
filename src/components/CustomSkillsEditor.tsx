import React, { useState } from "react";
import { getCustomSkills, MAX_CUSTOM_SKILLS, setCustomSkills, type CustomSkill } from "../sdk/custom-skills-prefs";

/** Competențele mele: le creezi, le editezi, le pornești sau le oprești. */
export function CustomSkillsEditor({
  disabledSkills,
  onToggle,
}: {
  disabledSkills: string[];
  onToggle: (id: string) => void;
}) {
  const [list, setList] = useState<CustomSkill[]>(() => getCustomSkills());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [l0, setL0] = useState("");
  const [body, setBody] = useState("");
  const [triggers, setTriggers] = useState("");
  const [notice, setNotice] = useState("");

  const save = (next: CustomSkill[]) => {
    setList(next);
    setCustomSkills(next);
  };

  const open = (s?: CustomSkill) => {
    setEditingId(s ? s.id : "new");
    setName(s?.name || "");
    setL0(s?.l0 || "");
    setBody(s?.body || "");
    setTriggers(s ? s.triggers.join(", ") : "");
    setNotice("");
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = name.trim().slice(0, 60);
    const b = body.trim().slice(0, 2000);
    if (!n || !b) {
      setNotice("Completează numele și regulile competenței.");
      return;
    }
    const item: CustomSkill = {
      id: editingId === "new" || !editingId ? `custom-${Date.now().toString(36)}` : editingId,
      name: n,
      l0: l0.trim().slice(0, 200) || n,
      body: b,
      triggers: triggers
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter((t) => t.length >= 3)
        .slice(0, 12),
    };
    if (editingId === "new") {
      if (list.length >= MAX_CUSTOM_SKILLS) {
        setNotice(`Poți avea cel mult ${MAX_CUSTOM_SKILLS} competențe personale.`);
        return;
      }
      save([...list, item]);
      setNotice(`Competența „${n}” a fost creată și e pornită.`);
    } else {
      save(list.map((s) => (s.id === item.id ? item : s)));
      setNotice(`Competența „${n}” a fost salvată.`);
    }
    setEditingId(null);
  };

  const remove = (s: CustomSkill) => {
    if (!window.confirm(`Ștergi competența „${s.name}”?`)) return;
    save(list.filter((x) => x.id !== s.id));
    setNotice(`Competența „${s.name}” a fost ștearsă.`);
  };

  const field = "rounded-lg bg-[#0b0918] border border-purple-900 px-3 text-sm text-white";

  return (
    <div className="flex flex-col gap-2 border border-purple-800/60 rounded-xl p-3">
      <h3 className="text-sm font-semibold text-white">Competențele mele</h3>
      <p className="text-xs text-purple-300/70">
        Îi spui agentului cum să lucreze într-un domeniu al tău. O alege singur când cererea se potrivește (după sens sau după cuvintele-cheie).
      </p>
      <p role="status" aria-live="polite" className="text-xs text-emerald-300 min-h-[1rem]">{notice}</p>

      {editingId ? (
        <form onSubmit={submit} className="flex flex-col gap-2">
          <label className="text-xs text-purple-200 flex flex-col gap-1">
            Nume
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required className={`min-h-[44px] ${field}`} />
          </label>
          <label className="text-xs text-purple-200 flex flex-col gap-1">
            Ce face (un rând)
            <input value={l0} onChange={(e) => setL0(e.target.value)} maxLength={200} placeholder="Ex.: Pregătește ofertele pentru clienții de accesibilitate." className={`min-h-[44px] ${field}`} />
          </label>
          <label className="text-xs text-purple-200 flex flex-col gap-1">
            Reguli (cum să lucreze)
            <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={7} required placeholder={"- Pornește de la...\n- Verifică...\n- La final dă..."} className={`p-3 ${field}`} />
            <span className="text-[11px] text-slate-400">{body.length} / 2000 caractere</span>
          </label>
          <label className="text-xs text-purple-200 flex flex-col gap-1">
            Cuvinte-cheie (despărțite prin virgulă, opțional)
            <input value={triggers} onChange={(e) => setTriggers(e.target.value)} placeholder="ofertă, accesibilitate, client" className={`min-h-[44px] ${field}`} />
          </label>
          <div className="flex gap-2">
            <button type="submit" className="min-h-[44px] px-4 rounded-lg bg-purple-600 text-white text-sm font-semibold">Salvează</button>
            <button type="button" onClick={() => setEditingId(null)} className="min-h-[44px] px-4 rounded-lg border border-purple-800 text-purple-200 text-sm">Renunță</button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => open()} className="min-h-[44px] px-4 rounded-xl border border-purple-500 text-purple-100 text-sm font-semibold self-start">
          + Creează o competență
        </button>
      )}

      {list.length > 0 && (
        <ul className="flex flex-col gap-2">
          {list.map((s) => {
            const on = !disabledSkills.includes(s.id);
            return (
              <li key={s.id} className="border border-purple-900/40 rounded-xl p-3 flex flex-col gap-1">
                <label className="flex items-start justify-between gap-3 min-h-[44px]">
                  <span>
                    <span className="text-sm font-semibold text-white block">{s.name}</span>
                    <span className="text-xs text-purple-200/80 block">{s.l0}</span>
                  </span>
                  <input
                    type="checkbox"
                    aria-label={`${s.name}: ${on ? "pornită" : "oprită"}`}
                    checked={on}
                    onChange={() => onToggle(s.id)}
                    className="accent-purple-600 w-5 h-5 shrink-0 mt-1"
                  />
                </label>
                <div className="flex gap-2">
                  <button type="button" onClick={() => open(s)} className="min-h-[44px] px-3 text-xs rounded-lg border border-purple-800 text-purple-200">
                    Editează<span className="sr-only"> {s.name}</span>
                  </button>
                  <button type="button" onClick={() => remove(s)} className="min-h-[44px] px-3 text-xs rounded-lg border border-red-900 text-red-300">
                    Șterge<span className="sr-only"> {s.name}</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
