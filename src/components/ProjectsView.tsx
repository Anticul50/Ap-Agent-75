import React, { useEffect, useState } from "react";
import { FolderPlus, Trash2 } from "lucide-react";
import { getSharedKnowledgeWorkspaceStore } from "../modules/ap-knowledge-workspace/crdt-workspace-store";

const store = getSharedKnowledgeWorkspaceStore();
const read = () => ({ projects: store.getProjects(), tasks: store.getTasks() });

/** Meniu → Proiecte: proiectele tale adevărate, aceleași ca în Knowledge Workspace. */
export function ProjectsView({ onBack, onOpenWorkspace }: { onBack: () => void; onOpenWorkspace: () => void }) {
  const [{ projects, tasks }, setData] = useState(read);
  const [name, setName] = useState("");
  const [toDelete, setToDelete] = useState("");

  useEffect(() => {
    const refresh = () => setData(read());
    refresh();
    return store.subscribe(refresh);
  }, []);

  const button = "min-h-[44px] px-4 rounded-xl text-sm font-semibold";
  return (
    <div className="flex-1 w-full flex flex-col gap-4 py-4">
      <div className="flex items-center justify-between gap-3 border-b border-purple-900/30 pb-3">
        <div>
          <h2 className="text-xl font-bold text-white">Proiecte</h2>
          <p className="text-xs text-purple-300/85">Proiectele tale și sarcinile rămase în fiecare</p>
        </div>
        <button type="button" onClick={onBack} className="min-h-[44px] px-3 shrink-0 text-sm text-purple-300 hover:text-white">
          Înapoi
        </button>
      </div>

      <form
        className="flex flex-wrap items-end gap-2 max-w-2xl"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          store.createProject({ name: name.trim() });
          setName("");
        }}
      >
        <label className="flex-1 min-w-[12rem] flex flex-col gap-1 text-xs text-purple-100">
          Proiect nou
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="min-h-[44px] rounded-xl bg-[#0b0818] border border-purple-800 px-3 text-base text-white"
          />
        </label>
        <button type="submit" className={`${button} bg-purple-600 hover:bg-purple-500 text-white flex items-center gap-2`}>
          <FolderPlus className="w-4 h-4" aria-hidden="true" /> Adaugă
        </button>
      </form>

      {projects.length === 0 ? (
        <p role="status" className="p-5 bg-[#120f24] border border-purple-900/40 rounded-2xl text-sm text-purple-100">
          Nu ai încă niciun proiect. Scrie numele primului și apasă „Adaugă”.
        </p>
      ) : (
        <ul className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
          {projects.map((p) => {
            const open = tasks.filter((t) => t.projectId === p.id && t.status !== "finalizat");
            return (
              <li key={p.id} className="p-4 bg-[#120f24] border border-purple-900/40 rounded-2xl flex flex-col gap-2">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-bold text-white text-base">{p.name}</h3>
                  <span className="text-xs px-2.5 py-1 rounded-full bg-purple-950/80 text-purple-200 border border-purple-800/50">{p.status}</span>
                </div>
                {p.description && <p className="text-sm text-purple-200/85">{p.description}</p>}
                <p className="text-sm text-purple-100">
                  {open.length === 0 ? "Nicio sarcină deschisă" : open.length === 1 ? "O sarcină deschisă" : `${open.length} sarcini deschise`}
                </p>
                {toDelete === p.id ? (
                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`Ștergi proiectul ${p.name}?`}>
                    <span className="text-sm text-amber-200">Ștergi proiectul?</span>
                    <button type="button" className={`${button} bg-rose-700 text-white`} onClick={() => { store.deleteProject(p.id); setToDelete(""); }}>
                      Da, șterge
                    </button>
                    <button type="button" className={`${button} border border-purple-700/60 text-purple-100`} onClick={() => setToDelete("")}>
                      Nu
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    aria-label={`Șterge proiectul ${p.name}`}
                    className={`${button} self-start border border-purple-700/60 text-purple-100 flex items-center gap-2`}
                    onClick={() => setToDelete(p.id)}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" /> Șterge
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <button type="button" onClick={onOpenWorkspace} className={`${button} self-start border border-purple-700/60 text-purple-100`}>
        Deschide sarcinile și notițele
      </button>
    </div>
  );
}
