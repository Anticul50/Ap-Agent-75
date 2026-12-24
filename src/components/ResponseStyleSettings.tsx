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
import {
  MessageSquare,
  Sparkles,
  CheckCircle2,
  Plus,
  Edit2,
  Trash2,
  Copy,
  ChevronDown,
  ChevronUp,
  Sliders,
} from "lucide-react";

/**
 * Setări → Stil: alegi cum îți răspunde agentul (în scris și vocal) și îți creezi stiluri proprii.
 * Prezentat sub formă de casete interactive într-un grid modern.
 */
export function ResponseStyleSettings() {
  const [activeId, setActiveIdState] = useState<string>(() => getActiveStyleId());
  const [custom, setCustomState] = useState<ResponseStyle[]>(() => getCustomStyles());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftText, setDraftText] = useState("");
  const [notice, setNotice] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const choose = (id: string) => {
    setActiveIdState(id);
    setActiveStyleId(id);
    const s = [...PRESET_STYLES, ...custom].find((x) => x.id === id);
    setNotice(`Stil aplicat: „${s?.name || "Normal"}”. Se aplică imediat la următoarele mesaje.`);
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
      setNotice(`Stilul „${name}” a fost creat și selectat.`);
    } else {
      saveCustom(
        custom.map((s) =>
          s.id === editingId
            ? { ...s, name, instructions, summary: instructions.split(/[.\n]/)[0].slice(0, 90) }
            : s
        )
      );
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

  const toggleExpand = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedId((prev) => (prev === id ? null : id));
  };

  const renderCard = (s: ResponseStyle) => {
    const isSelected = activeId === s.id;
    const isExpanded = expandedId === s.id;

    return (
      <div
        key={s.id}
        onClick={() => choose(s.id)}
        className={`p-3 sm:p-4 rounded-xl border flex flex-col justify-between transition-all cursor-pointer relative group ${
          isSelected
            ? "bg-purple-950/60 border-purple-400 ring-2 ring-purple-500/40 shadow-lg shadow-purple-900/20"
            : "bg-[#181330] border-purple-900/40 hover:border-purple-700/70 hover:bg-[#1e173d]"
        }`}
      >
        <div className="flex flex-col gap-1.5 sm:gap-2">
          {/* Top row */}
          <div className="flex items-start justify-between gap-1.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs sm:text-sm font-bold text-white truncate">{s.name}</span>
                <span className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-wider text-purple-300 px-1 py-0.5 rounded bg-purple-900/50 border border-purple-800/40 shrink-0">
                  {s.group === "personal" ? "Personal" : s.group === "baza" ? "De bază" : "Specializat"}
                </span>
              </div>
            </div>
            {isSelected ? (
              <CheckCircle2 className="w-4 h-4 text-purple-300 shrink-0 mt-0.5" />
            ) : (
              <div className="w-4 h-4 rounded-full border border-purple-700/60 shrink-0 mt-0.5 group-hover:border-purple-400" />
            )}
          </div>

          {/* Summary */}
          <p className="text-[11px] sm:text-xs text-purple-200/80 leading-relaxed line-clamp-2 sm:line-clamp-3">
            {s.summary || "Fără rezumat scurt."}
          </p>

          {/* Collapsible full instructions */}
          {s.instructions && (
            <div className="mt-1">
              <button
                type="button"
                onClick={(e) => toggleExpand(s.id, e)}
                className="flex items-center gap-1 text-[11px] font-medium text-purple-300 hover:text-white transition-colors"
              >
                <span>{isExpanded ? "Ascunde detalii instrucțiuni" : "Vezi instrucțiuni complete"}</span>
                {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
              {isExpanded && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="mt-2 p-2.5 rounded-lg bg-[#0e0b1c] border border-purple-900/60 text-[11px] text-purple-100 whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto font-sans"
                >
                  {s.instructions}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Card footer actions */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="mt-4 pt-3 border-t border-purple-900/30 flex items-center justify-between gap-2"
        >
          <span className="text-[11px] font-semibold text-purple-300">
            {isSelected ? "Activ în prezent" : "Apasă pentru selectare"}
          </span>

          <div className="flex items-center gap-1.5">
            {s.group === "personal" ? (
              <>
                <button
                  type="button"
                  onClick={() => startEdit(s)}
                  className="p-1.5 rounded-lg bg-purple-900/40 hover:bg-purple-800 text-purple-200 hover:text-white transition-colors border border-purple-800/40 text-xs flex items-center gap-1"
                  title="Editează stilul"
                >
                  <Edit2 className="w-3 h-3" />
                  <span className="sr-only sm:not-sr-only sm:text-[11px]">Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => remove(s)}
                  className="p-1.5 rounded-lg bg-red-950/40 hover:bg-red-900/60 text-red-300 hover:text-red-100 transition-colors border border-red-800/40 text-xs flex items-center gap-1"
                  title="Șterge stilul"
                >
                  <Trash2 className="w-3 h-3" />
                  <span className="sr-only sm:not-sr-only sm:text-[11px]">Șterge</span>
                </button>
              </>
            ) : (
              s.instructions && (
                <button
                  type="button"
                  onClick={() => startNew(s)}
                  className="px-2.5 py-1 rounded-lg bg-purple-900/40 hover:bg-purple-800/80 text-purple-200 hover:text-white transition-colors border border-purple-800/40 text-[11px] font-medium flex items-center gap-1"
                  title="Clonează și personalizează acest stil"
                >
                  <Copy className="w-3 h-3" />
                  <span>Personalizează</span>
                </button>
              )
            )}
          </div>
        </div>
      </div>
    );
  };

  const groups: Array<[ResponseStyle["group"], string, string, ResponseStyle[]]> = [
    ["baza", "Stiluri fundamentale", "Opțiuni clasice pentru tonul și lungimea răspunsurilor", PRESET_STYLES.filter((s) => s.group === "baza")],
    ["personal", "Stilurile mele personalizate", "Stiluri configurate manual de tine", custom],
    ["extra", "Stiluri specializate", "Tonuri avansate adaptate contextelor de afaceri și analiză", PRESET_STYLES.filter((s) => s.group === "extra")],
  ];

  return (
    <section aria-label="Stil de răspuns" className="bg-[#120f24] border border-purple-900/40 p-5 rounded-2xl flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-purple-400" />
            <span>Stil de răspuns (scris & vocal)</span>
          </h2>
          <p className="text-xs text-purple-300/70 mt-0.5">
            Alege forma în care asistentul își formulează răspunsurile: concis, executiv, metodic sau personalizat.
          </p>
        </div>

        {!editingId && (
          <button
            type="button"
            onClick={() => startNew()}
            className="self-start sm:self-auto flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-md shadow-purple-900/30 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Creează stil nou</span>
          </button>
        )}
      </div>

      {notice && (
        <div className="p-3 bg-purple-950/50 border border-purple-500/40 rounded-xl text-xs text-emerald-300 flex items-center gap-2">
          <Sparkles className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>{notice}</span>
        </div>
      )}

      {/* Editor stil nou / editat */}
      {editingId && (
        <form
          onSubmit={submit}
          className="bg-[#181330] border border-purple-500/50 rounded-2xl p-4 flex flex-col gap-3 shadow-xl shadow-purple-950/40"
        >
          <div className="flex items-center justify-between border-b border-purple-800/40 pb-2">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-purple-400" />
              <span>{editingId === "new" ? "Configurare stil nou" : "Editare stil personalizat"}</span>
            </h3>
            <span className="text-xs text-purple-300/60">Salvează local pe dispozitiv</span>
          </div>

          <label className="text-xs text-purple-200 flex flex-col gap-1.5 font-medium">
            <span>Nume stil</span>
            <input
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              maxLength={MAX_STYLE_NAME}
              placeholder="Ex: Executiv pe scurt, Audit tehnic, Direct..."
              required
              className="min-h-[44px] rounded-xl bg-[#0e0b1c] border border-purple-800/60 px-3 text-sm text-white focus:outline-hidden focus:border-purple-400"
            />
          </label>

          <label className="text-xs text-purple-200 flex flex-col gap-1.5 font-medium">
            <div className="flex items-center justify-between">
              <span>Instrucțiuni pentru agent (cum să structureze răspunsurile)</span>
              <span className="text-[11px] text-purple-400 font-mono">
                {draftText.length} / {MAX_STYLE_INSTRUCTIONS}
              </span>
            </div>
            <textarea
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              maxLength={MAX_STYLE_INSTRUCTIONS}
              required
              rows={4}
              placeholder="Ex: Răspunde direct cu concluzia pe primul rând, oferă 2 argumente cifrice și propune următorul pas concret."
              className="rounded-xl bg-[#0e0b1c] border border-purple-800/60 p-3 text-sm text-white focus:outline-hidden focus:border-purple-400 leading-relaxed font-sans"
            />
          </label>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              className="min-h-[40px] px-5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold transition-colors"
            >
              Salvează stilul
            </button>
            <button
              type="button"
              onClick={() => setEditingId(null)}
              className="min-h-[40px] px-4 rounded-xl border border-purple-800/60 text-purple-200 hover:text-white text-xs transition-colors"
            >
              Renunță
            </button>
          </div>
        </form>
      )}

      {/* Grupuri de casete */}
      <div className="flex flex-col gap-6">
        {groups.map(([g, title, desc, list]) =>
          list.length === 0 ? null : (
            <div key={g} className="flex flex-col gap-3">
              <div className="border-b border-purple-900/30 pb-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-purple-300">
                  {title} <span className="text-purple-400 font-mono font-normal">({list.length})</span>
                </h3>
                <p className="text-[11px] text-purple-300/60 mt-0.5">{desc}</p>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3.5">
                {list.map(renderCard)}
              </div>
            </div>
          )
        )}
      </div>
    </section>
  );
}
