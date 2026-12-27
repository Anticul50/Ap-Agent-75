import { useEffect, useState } from "react";
import {
  deleteButtonName,
  formatDeveloperReport,
  groupButtonNamesByApp,
  loadButtonNames,
  updateButtonName,
  type SavedButtonName,
} from "../lib/button-names";
import { card, field, ghost, label, primary } from "./ui-kit";

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/** Instrumente: pornirea lucrului în alte aplicații + lista butoanelor fără nume recunoscute. */
export function HandsPanel() {
  const n = typeof window !== "undefined" ? window.APNative : undefined;
  const [ready, setReady] = useState(() => Boolean(n?.handsReady?.()));
  const [msg, setMsg] = useState("");
  const [savedButtons, setSavedButtons] = useState<SavedButtonName[]>(() => loadButtonNames());
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");

  useEffect(() => {
    // Pornirea se face în setările telefonului: ne uităm din nou când te întorci.
    const look = () => {
      setReady(Boolean(window.APNative?.handsReady?.()));
      setSavedButtons(loadButtonNames());
    };
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    return () => {
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("focus", look);
    };
  }, []);

  const groups = groupButtonNamesByApp(savedButtons);

  const startEdit = (item: SavedButtonName) => {
    setEditingKey(item.key);
    setEditValue(item.name);
    setMsg("");
  };

  const saveEdit = (item: SavedButtonName) => {
    const trimmed = editValue.trim();
    if (!trimmed) {
      setMsg("Scrie un nume pentru buton înainte să salvezi.");
      return;
    }
    const next = updateButtonName(item.pkg, item.id, trimmed);
    setSavedButtons(next);
    setEditingKey(null);
    setEditValue("");
    setMsg(`Am salvat numele „${trimmed}” pentru butonul ${item.id}.`);
  };

  const removeItem = (item: SavedButtonName) => {
    const next = deleteButtonName(item.pkg, item.id);
    setSavedButtons(next);
    if (editingKey === item.key) {
      setEditingKey(null);
      setEditValue("");
    }
    setMsg(`Am șters numele „${item.name}” (${item.id}).`);
  };

  const handleCopyReport = async (pkg?: string, appName?: string) => {
    const report = formatDeveloperReport(savedButtons, pkg);
    if (!report) {
      setMsg("Nu există încă butoane salvate pentru raport.");
      return;
    }
    const ok = await copyText(report);
    setMsg(
      ok
        ? appName
          ? `Raportul pentru ${appName} a fost copiat. Îl poți trimite firmei care a făcut aplicația.`
          : "Raportul complet a fost copiat. Îl poți trimite firmelor care au făcut aplicațiile."
        : "Nu am putut copia raportul în clipboard."
    );
  };

  return (
    <section aria-labelledby="ma-titlu" className={card}>
      <h3 id="ma-titlu" className="font-semibold text-white text-base">Aura folosește alte aplicații</h3>
      <p className="text-sm text-purple-100">Îi spui, de exemplu, „intră în YouTube și caută rețete de post”. Apasă, derulează și scrie singură. Înainte să trimită, să plătească sau să șteargă ceva, te întreabă pe ecran.</p>
      {!n ? (
        <p className="text-sm text-purple-100">Merge doar pe telefon, în aplicația Android.</p>
      ) : !n.handsReady ? (
        <p className="text-sm text-amber-100">Instalează versiunea nouă a aplicației Android.</p>
      ) : ready ? (
        <>
          <p className="text-base text-emerald-200">Pornit.</p>
          <button type="button" onClick={() => setMsg(n.openHandsSettings?.() || "")} className={`${ghost} self-start`}>Oprește din setările telefonului</button>
        </>
      ) : (
        <>
          <button type="button" onClick={() => setMsg(n.openHandsSettings?.() || "Alege „Aura lucrează în aplicații” și pornește-l.")} className={`${primary} self-start`}>Pornește din setările telefonului</button>
          <details className="text-sm text-purple-100">
            <summary className="min-h-[44px] flex items-center cursor-pointer">Telefonul nu mă lasă să-l pornesc</summary>
            <p>Android blochează întâi aplicațiile instalate din fișier. Încearcă o dată să-l pornești, apoi deschide pagina aplicației, apasă pe cele trei puncte din colț și alege „Permite setările restricționate”. După aceea se poate porni.</p>
            <button type="button" onClick={() => setMsg(n.openAppInfo?.() || "")} className={`${ghost} mt-2`}>Deschide pagina aplicației</button>
          </details>
        </>
      )}
      <details className="text-sm text-purple-100">
        <summary className="min-h-[44px] flex items-center cursor-pointer">Ce vede și unde nu umblă</summary>
        <p>Citește ecranul doar cât lucrează la ce i-ai cerut, iar textul de pe el merge la modelul AI ca să aleagă pasul următor. Pentru butoanele fără text poate decupa o imagine mică a butonului ca să-i ghicească numele, dar niciodată în aplicații de bancă, plăți sau parole și niciodată pe câmpuri de parolă. Bara de sus are mereu „Oprește”.</p>
      </details>

      <div className="border-t border-purple-900/50 pt-3 flex flex-col gap-3" aria-labelledby="butoane-titlu">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 id="butoane-titlu" className="font-semibold text-white text-sm">Butoane fără nume recunoscute</h4>
          {groups.length > 1 && (
            <button
              type="button"
              onClick={() => void handleCopyReport()}
              className={ghost}
              aria-label="Copiază raportul pentru toate aplicațiile"
            >
              Copiază raportul
            </button>
          )}
        </div>

        {groups.length === 0 ? (
          <p className="text-sm text-purple-200/80">
            Nu sunt încă butoane recunoscute din imagine. Când Aura întâlnește un buton fără nume cu ID stabil într-o aplicație, îi păstrează aici numele ca să-l poți corecta, șterge sau trimite dezvoltatorului.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {groups.map((g) => (
              <div key={g.pkg} className="rounded-xl bg-[#0b0914] border border-purple-900/50 p-3 flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-white text-sm">{g.app}</p>
                    <p className="text-xs text-purple-300/80">{g.pkg}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyReport(g.pkg, g.app)}
                    className={ghost}
                    aria-label={`Copiază raportul pentru ${g.app}`}
                  >
                    Copiază raportul
                  </button>
                </div>

                <ul className="flex flex-col gap-2" aria-label={`Butoane recunoscute în ${g.app}`}>
                  {g.items.map((item) => {
                    const isEditing = editingKey === item.key;
                    const inputId = `btn-name-${item.key.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
                    return (
                      <li key={item.key} className="rounded-xl border border-purple-900/40 bg-[#120f24] p-2.5 flex flex-col gap-2">
                        {isEditing ? (
                          <div className="flex flex-col gap-2">
                            <label htmlFor={inputId} className={label}>
                              Nume nou pentru butonul {item.id}
                              <input
                                id={inputId}
                                type="text"
                                value={editValue}
                                onChange={(e) => setEditValue(e.target.value)}
                                maxLength={60}
                                className={field}
                              />
                            </label>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => saveEdit(item)}
                                className={primary}
                                aria-label={`Salvează numele pentru ${item.id}`}
                              >
                                Salvează
                              </button>
                              <button
                                type="button"
                                onClick={() => { setEditingKey(null); setEditValue(""); }}
                                className={ghost}
                              >
                                Renunță
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-white">{item.name}</p>
                              <p className="text-xs text-purple-300/80">
                                ID: {item.id} · {item.manual ? "Corectat de tine" : item.sure ? "Recunoscut din imagine" : "Probabil din imagine"}
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => startEdit(item)}
                                className={ghost}
                                aria-label={`Corectează numele butonului ${item.name} (${item.id})`}
                              >
                                Corectează
                              </button>
                              <button
                                type="button"
                                onClick={() => removeItem(item)}
                                className={ghost}
                                aria-label={`Șterge butonul ${item.name} (${item.id})`}
                              >
                                Șterge
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>

      <p role="status" className="text-sm text-amber-100 empty:hidden">{msg}</p>
    </section>
  );
}
