import React, { useEffect, useRef, useState } from "react";
import type { DynamicScreenSpec, ScreenComponent } from "../lib/dynamic-screen";
import { saveSavedScreens, loadSavedScreens } from "../lib/dynamic-screen";

interface DynamicScreenModalProps {
  spec: DynamicScreenSpec;
  onClose: () => void;
  onExecuteAction?: (action: any) => void;
}

export function DynamicScreenModal({ spec, onClose, onExecuteAction }: DynamicScreenModalProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [componentValues, setComponentValues] = useState<Record<string, any>>({});
  const [isKept, setIsKept] = useState(false);

  useEffect(() => {
    previousFocusRef.current = document.activeElement as HTMLElement;
    if (titleRef.current) {
      titleRef.current.focus();
    }
    return () => {
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === "function") {
        previousFocusRef.current.focus();
      }
    };
  }, []);

  const handleKeep = () => {
    const saved = loadSavedScreens();
    const next = [spec, ...saved.filter((s) => s.id !== spec.id)];
    saveSavedScreens(next);
    setIsKept(true);
    alert("Ecranul a fost păstrat (salvat pe dispozitiv și inclus în backupul criptat).");
  };

  const handleActionClick = (comp: ScreenComponent) => {
    if (spec.untrusted) {
      alert("Acest ecran provine dintr-o sursă externă și nu poate executa acțiuni sau butoane.");
      return;
    }
    if (!comp.action) return;
    if (onExecuteAction) {
      onExecuteAction(comp.action);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dynamic-screen-title"
      className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4 overflow-y-auto"
    >
      <div className="bg-[#120f24] border border-purple-900/60 rounded-3xl p-6 max-w-2xl w-full max-h-[90vh] overflow-y-auto space-y-6 text-purple-100 shadow-2xl">
        <div className="flex items-start justify-between border-b border-purple-900/40 pb-4">
          <div>
            <h2
              ref={titleRef}
              tabIndex={-1}
              id="dynamic-screen-title"
              className="text-xl sm:text-2xl font-bold text-white outline-none focus:ring-2 focus:ring-purple-400 rounded-lg p-1"
            >
              {spec.title}
            </h2>
            <div className="text-xs text-purple-300 mt-1 flex items-center gap-3">
              <span>Sursă: <strong>{spec.source}</strong></span>
              <span>•</span>
              <span>Generat la: {spec.timestamp}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Închide ecranul"
            className="min-h-[44px] min-w-[44px] px-3 py-2 bg-purple-950 hover:bg-purple-900 text-purple-200 rounded-xl text-sm font-semibold border border-purple-800 transition"
          >
            Închide
          </button>
        </div>

        {spec.untrusted && (
          <div className="p-3 bg-amber-950/60 border border-amber-800/80 rounded-xl text-xs text-amber-200">
            Atenție: Acest ecran a fost generat din conținut extern/mesaje și are butoanele dezactivate pentru siguranță.
          </div>
        )}

        <div className="space-y-4">
          {spec.components.map((comp, idx) => {
            switch (comp.type) {
              case "title":
                return (
                  <h3 key={idx} className="text-lg font-bold text-white mt-2">
                    {comp.label || comp.value}
                  </h3>
                );
              case "text":
                return (
                  <p key={idx} className="text-sm text-purple-200 leading-relaxed">
                    {comp.value}
                  </p>
                );
              case "big_number":
                return (
                  <div key={idx} className="p-4 bg-purple-950/50 border border-purple-900/50 rounded-2xl text-center">
                    <div className="text-xs text-purple-300 font-medium">{comp.label}</div>
                    <div className="text-3xl sm:text-4xl font-extrabold text-white mt-1">{comp.value}</div>
                  </div>
                );
              case "checklist":
                return (
                  <div key={idx} className="p-4 bg-purple-950/30 border border-purple-900/40 rounded-2xl space-y-2">
                    {comp.label && <div className="text-xs font-semibold text-purple-300">{comp.label}</div>}
                    <ul className="space-y-2">
                      {(comp.items || []).map((item, i) => {
                        const text = typeof item === "object" ? item.text : item;
                        const checked = typeof item === "object" ? Boolean(item.checked) : false;
                        return (
                          <li key={i} className="flex items-center gap-3 text-sm text-purple-100">
                            <input
                              type="checkbox"
                              defaultChecked={checked}
                              aria-label={text}
                              className="w-5 h-5 accent-purple-600 rounded"
                            />
                            <span>{text}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              case "table":
                return (
                  <div key={idx} className="overflow-x-auto w-full border border-purple-900/40 rounded-2xl bg-purple-950/20">
                    <table className="w-full text-left text-xs sm:text-sm text-purple-100">
                      {comp.headers && (
                        <thead className="bg-purple-900/50 text-purple-200 uppercase font-semibold">
                          <tr>
                            {comp.headers.map((h, i) => (
                              <th key={i} className="p-3">{h}</th>
                            ))}
                          </tr>
                        </thead>
                      )}
                      <tbody className="divide-y divide-purple-900/30">
                        {(comp.rows || []).map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-purple-900/20">
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="p-3 break-words">{cell}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              case "field":
                return (
                  <div key={idx} className="space-y-1">
                    {comp.label && <label className="block text-xs font-semibold text-purple-300">{comp.label}</label>}
                    <input
                      type="text"
                      defaultValue={String(comp.value || "")}
                      onChange={(e) => setComponentValues({ ...componentValues, [idx]: e.target.value })}
                      aria-label={comp.label || "Câmp text"}
                      className="min-h-[44px] w-full px-3 py-2 bg-purple-950 border border-purple-800 rounded-xl text-white text-sm focus:outline-none focus:border-purple-400"
                    />
                  </div>
                );
              case "choice":
                return (
                  <div key={idx} className="space-y-2">
                    {comp.label && <div className="text-xs font-semibold text-purple-300">{comp.label}</div>}
                    <div className="flex flex-wrap gap-2">
                      {(comp.options || []).map((opt, oIdx) => (
                        <button
                          key={oIdx}
                          type="button"
                          aria-label={opt}
                          className="min-h-[44px] px-4 py-2 bg-purple-950 hover:bg-purple-900 border border-purple-800 rounded-xl text-xs sm:text-sm font-medium text-purple-100 transition"
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              case "date":
                return (
                  <div key={idx} className="space-y-1">
                    {comp.label && <label className="block text-xs font-semibold text-purple-300">{comp.label}</label>}
                    <input
                      type="date"
                      defaultValue={String(comp.value || "")}
                      aria-label={comp.label || "Dată"}
                      className="min-h-[44px] w-full px-3 py-2 bg-purple-950 border border-purple-800 rounded-xl text-white text-sm"
                    />
                  </div>
                );
              case "slider":
                return (
                  <div key={idx} className="space-y-2">
                    {comp.label && <div className="text-xs font-semibold text-purple-300">{comp.label}</div>}
                    <input
                      type="range"
                      defaultValue={Number(comp.value || 0)}
                      aria-label={comp.label || "Glisor"}
                      className="w-full accent-purple-600 h-6"
                    />
                  </div>
                );
              case "chart":
                return (
                  <div key={idx} className="p-4 bg-purple-950/40 border border-purple-900/50 rounded-2xl space-y-3">
                    <div className="text-xs font-semibold text-purple-200">{comp.label || "Grafic simplu"}</div>
                    <div className="text-xs text-purple-300 italic">Reprezentare tabelară alternativă (accesibilă TalkBack):</div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs text-purple-100 border border-purple-900/40">
                        <tbody className="divide-y divide-purple-900/30">
                          {(comp.rows || []).map((row, rIdx) => (
                            <tr key={rIdx}>
                              {row.map((cell, cIdx) => (
                                <td key={cIdx} className="p-2 border-r border-purple-900/30">{cell}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              case "button":
                if (spec.untrusted) return null;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleActionClick(comp)}
                    aria-label={comp.label || "Buton acțiune"}
                    className="min-h-[44px] px-5 py-2.5 bg-purple-600 hover:bg-purple-500 text-white font-semibold rounded-xl text-sm transition shadow-md shadow-purple-900/30"
                  >
                    {comp.label || "Execută"}
                  </button>
                );
              default:
                return null;
            }
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-purple-900/40">
          <button
            type="button"
            onClick={handleKeep}
            aria-label="Păstrează acest ecran"
            className="min-h-[44px] px-4 py-2 bg-emerald-700 hover:bg-emerald-600 text-white font-semibold rounded-xl text-sm transition"
          >
            {isKept ? "Păstrat ✓" : "Păstrează"}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Închide ecranul"
            className="min-h-[44px] px-4 py-2 bg-purple-950 hover:bg-purple-900 text-purple-200 font-semibold rounded-xl text-sm border border-purple-800 transition"
          >
            Închide
          </button>
        </div>
      </div>
    </div>
  );
}
