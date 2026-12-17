import React, { useState } from "react";
import {
  MAX_CUSTOM_STYLES,
  MAX_STYLE_INSTRUCTIONS,
  MAX_STYLE_NAME,
  PRESET_STYLES,
  type ResponseStyle,
} from "../sdk/response-styles";
import {
  getActiveStyleId,
  getCustomStyles,
  setActiveStyleId,
  setCustomStyles,
} from "../sdk/response-style-prefs";

/** Setări → Stil: alegi cum îți răspunde agentul (în scris și vocal) și îți faci stiluri proprii. */
export function ResponseStyleSettings() {
  const [activeId, setActiveIdState] = useState<string>(() => getActiveStyleId());
  const [custom, setCustomState] = useState<ResponseStyle[]>(() => getCustomStyles());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftText, setDraftText] = useState("");
  const [notice, setNotice] = useState("");

  const choose = (id: string) => {
    setActiveIdState(id);
    setActiveStyleId(id);
    const s = [...PRESET_STYLES, ...custom].find((x) => x.id === id);
    setNotice(`Stil ales: ${s?.name || "Normal"}. Se aplică de la următorul mesaj.`);
  };

  const saveCustom = (next: ResponseStyle[]) => {
    setCustomState(next);
    setCustomStyles(next);
  };

  const startNew = (from?: ResponseStyle) => {
    setEditingId("new");
    setDraftName(from ? `${from.name} (copie)`.slice(0, MAX_STYLE_NAME) : "");
    setDraftText(from?.instructions || "");
    setNotice("");
  };

  const startEdit = (s: ResponseStyle) => {
    setEditingId(s.id);
    setDraftName(s.name);
    setDraftText(s.instructions);
    setNotice("");
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = draftName.trim().slice(0, MAX_STYLE_NAME);
    const instructions = draftText.trim().slice(0, MAX_STYLE_INSTRUCTIONS);
    if (!name || !instructions) {
      setNotice("Completează numele și instrucțiunile stilului.");
      return;
    }
    if (editingId === "new") {
      if (custom.length >= MAX_CUSTOM_STYLES) {
        setNotice(`Poți avea cel mult ${MAX_CUSTOM_STYLES} stiluri personale.`);
        return;
      }
      const id = `custom-${Date.now().toString(36)}`;
      const firstLine = instructions.split(/[.\n]/)[0].slice(0, 90);
      saveCustom([...custom, { id, name, instructions, summary: firstLine, group: "personal" }]);
      setActiveIdState(id);
      setActiveStyleId(id);
      setNotice(`Stilul „${name}” a fost creat și ales.`);
    } else {
      saveCustom(custom.map((s) => (s.id === editingId ? { ...s, name, instructions, summary: instructions.split(/[.\n]/)[0].slice(0, 90) } : s)));
      setNotice(`Stilul „${name}” a fost salvat.`);
    }
    setEditingId(null);
  };

  const remove = (s: ResponseStyle) => {
    if (!window.confirm(`Ștergi stilul „${s.name}”?`)) return;
    saveCustom(custom.filter((x) => x.id !== s.id));
    if (activeId === s.id) choose("normal");
    setNotice(`Stilul „${s.name}” a fost șters.`);
  };

  const renderOption = (s: ResponseStyle) => {
    const on = activeId === s.id;
    return (
      <li key={s.id} className={`border rounded-xl p-3 flex flex-col gap-1 ${on ? "border-purple-400 bg-purple-900/20" : "border-purple-900/40"}`}>
        <label className="flex items-start justify-between gap-3 min-h-[44px] cursor-pointer">
          <span>
            <span className="text-sm font-semibold text-white block">{s.name}</span>
            <span className="text-xs text-purple-200/80 block">{s.summary}</span>
          </span>
          <input
            type="radio"
            name="response-style"
            checked={on}
            onChange={() => choose(s.id)}
            className="accent-purple-600 w-5 h-5 shrink-0 mt-1"
          />
        </label>
        {s.instructions && (
          <details>
            <summary className="cursor-pointer min-h-[44px] flex items-center text-xs text-purple-300">Instrucțiunile stilului</summary>
            <p className="text-xs text-slate-200 whitespace-pre-wrap">{s.instructions}</p>
          </details>
        )}
        <div className="flex gap-2 flex-wrap">
          {s.group === "personal" ? (
            <>
              <button type="button" onClick={() => startEdit(s)} className="min-h-[44px] px-3 text-xs rounded-lg border border-purple-800 text-purple-200">
                Editează<span className="sr-only"> {s.name}</span>
              </button>
              <button type="button" onClick={() => remove(s)} className="min-h-[44px] px-3 text-xs rounded-lg border border-red-900 text-red-300">
                Șterge<span className="sr-only"> {s.name}</span>
              </button>
            </>
          ) : (
            s.instructions && (
              <button type="button" onClick={() => startNew(s)} className="min-h-[44px] px-3 text-xs rounded-lg border border-purple-800 text-purple-200">
                Pornește de la el<span className="sr-only"> ({s.name})</span>
              </button>
            )
          )}
        </div>
      </li>
    );
  };

  const groups: Array<[ResponseStyle["group"], string, ResponseStyle[]]> = [
    ["baza", "De bază", PRESET_STYLES.filter((s) => s.group === "baza")],
    ["personal", "Stilurile mele", custom],
    ["extra", "Mai multe stiluri", PRESET_STYLES.filter((s) => s.group === "extra")],
  ];

  return (
    <section aria-label="Stil de răspuns" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3">
      <p className="text-xs text-purple-300/70">
        Stilul schimbă doar felul în care îți răspunde agentul (lungime, ton, structură), în chat și la voce. Rămâne pe acest dispozitiv.
      </p>
      <p role="status" aria-live="polite" className="text-xs text-emerald-300 min-h-[1rem]">{notice}</p>

      {editingId ? (
        <form onSubmit={submit} className="flex flex-col gap-2 border border-purple-700 rounded-xl p-3">
          <h3 className="text-sm font-semibold text-white">{editingId === "new" ? "Stil nou" : "Editează stilul"}</h3>
          <label className="text-xs text-purple-200 flex flex-col gap-1">
            Nume
            <input
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              maxLength={MAX_STYLE_NAME}
              required
              className="min-h-[44px] rounded-lg bg-[#0b0918] border border-purple-900 px-3 text-sm text-white"
            />
          </label>
          <label className="text-xs text-purple-200 flex flex-col gap-1">
            Cum vrei să-ți răspundă
            <textarea
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              maxLength={MAX_STYLE_INSTRUCTIONS}
              required
              rows={6}
              placeholder="Ex.: Răspunde scurt, cu un exemplu concret, și încheie cu următorul pas."
              className="rounded-lg bg-[#0b0918] border border-purple-900 p-3 text-sm text-white"
            />
            <span className="text-[11px] text-slate-400">{draftText.length} / {MAX_STYLE_INSTRUCTIONS} caractere</span>
          </label>
          <div className="flex gap-2">
            <button type="submit" className="min-h-[44px] px-4 rounded-lg bg-purple-600 text-white text-sm font-semibold">Salvează</button>
            <button type="button" onClick={() => setEditingId(null)} className="min-h-[44px] px-4 rounded-lg border border-purple-800 text-purple-200 text-sm">Renunță</button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => startNew()} className="min-h-[44px] px-4 rounded-xl border border-purple-500 text-purple-100 text-sm font-semibold self-start">
          + Creează un stil
        </button>
      )}

      {groups.map(([g, title, list]) =>
        list.length === 0 ? null : (
          <div key={g} className="flex flex-col gap-2">
            <h3 className="text-xs uppercase tracking-wide text-purple-300 mt-1">{title}</h3>
            <ul className="flex flex-col gap-2">{list.map(renderOption)}</ul>
          </div>
        )
      )}
    </section>
  );
}
