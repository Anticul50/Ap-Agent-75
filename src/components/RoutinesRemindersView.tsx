import React, { useState } from "react";
import { Bell, Clock, Play, Plus, Repeat, Trash2 } from "lucide-react";
import type { Reminder, Routine } from "../lib/agent-types";

interface RoutinesRemindersViewProps {
  routines: Routine[];
  reminders: Reminder[];
  onAddRoutine: (routine: Omit<Routine, "id">) => void;
  onToggleRoutine: (id: string) => void;
  onDeleteRoutine: (id: string) => void;
  onRunRoutine: (routine: Routine) => void;
  onAddReminder: (reminder: Omit<Reminder, "id" | "fired">) => void;
  onToggleReminder: (id: string) => void;
  onDeleteReminder: (id: string) => void;
  onBackHome: () => void;
}

export function RoutinesRemindersView({
  routines,
  reminders,
  onAddRoutine,
  onToggleRoutine,
  onDeleteRoutine,
  onRunRoutine,
  onAddReminder,
  onToggleReminder,
  onDeleteReminder,
  onBackHome,
}: RoutinesRemindersViewProps) {
  const [routineTitle, setRoutineTitle] = useState("");
  const [routineTime, setRoutineTime] = useState("08:30");
  const [routineDays, setRoutineDays] = useState("Zilnic");
  const [routinePrompt, setRoutinePrompt] = useState("");

  const [remTitle, setRemTitle] = useState("");
  const [remTime, setRemTime] = useState(() => {
    const d = new Date(Date.now() + 30 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [remRepeat, setRemRepeat] = useState<"once" | "daily" | "weekdays">("once");

  const submitRoutine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!routineTitle.trim() || !routinePrompt.trim()) return;
    onAddRoutine({
      title: routineTitle.trim(),
      triggerTime: routineTime,
      days: routineDays,
      prompt: routinePrompt.trim(),
      active: true,
    });
    setRoutineTitle("");
    setRoutinePrompt("");
  };

  const submitReminder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim() || !remTime) return;
    onAddReminder({
      title: remTitle.trim(),
      remindAt: remTime,
      repeat: remRepeat,
      active: true,
    });
    setRemTitle("");
  };

  return (
    <div className="flex-1 w-full flex flex-col gap-8 py-4 max-w-3xl mx-auto">
      <div className="flex items-center justify-between border-b border-purple-900/30 pb-3">
        <div>
          <h2 className="text-xl font-bold text-white">Rutine & Memento-uri</h2>
          <p className="text-xs text-purple-300/70">
            Automatizări zilnice și alerte vocale programate (poți cere și vocal: „amintește-mi la...”).
          </p>
        </div>
        <button onClick={onBackHome} className="text-xs text-purple-400 hover:text-white">
          Înapoi la Acasă
        </button>
      </div>

      {/* Reminders Section */}
      <section className="flex flex-col gap-4">
        <h3 className="text-sm font-bold text-purple-200 flex items-center gap-2">
          <Bell className="w-4 h-4 text-purple-400" />
          <span>Memento-uri cu alertă vocală</span>
        </h3>

        <form onSubmit={submitReminder} className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col md:flex-row gap-3">
          <input
            type="text"
            value={remTitle}
            onChange={(e) => setRemTitle(e.target.value)}
            placeholder="Ce să îți amintesc? (ex: Apel parteneri)"
            className="flex-1 bg-[#1a1533] border border-purple-900/60 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-hidden"
          />
          <input
            type="datetime-local"
            value={remTime}
            onChange={(e) => setRemTime(e.target.value)}
            className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 py-2.5 text-sm text-white"
          />
          <select
            value={remRepeat}
            onChange={(e) => setRemRepeat(e.target.value as any)}
            className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 py-2.5 text-sm text-white"
          >
            <option value="once">O dată</option>
            <option value="daily">Zilnic</option>
            <option value="weekdays">Luni–Vineri</option>
          </select>
          <button
            type="submit"
            className="bg-purple-600 hover:bg-purple-500 text-white px-5 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Setează</span>
          </button>
        </form>

        <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl overflow-hidden divide-y divide-purple-950">
          {reminders.length === 0 ? (
            <div className="p-6 text-center text-purple-400/60 text-xs">
              Niciun memento programat. Spune-i asistentului „Amintește-mi să...” sau adaugă unul mai sus.
            </div>
          ) : (
            reminders.map((r) => (
              <div key={r.id} className="p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => onToggleReminder(r.id)}
                    className={`w-10 h-5 rounded-full p-0.5 transition-colors ${r.active ? "bg-purple-600" : "bg-purple-950"}`}
                  >
                    <div className={`w-4 h-4 rounded-full bg-white transition-transform ${r.active ? "translate-x-5" : "translate-x-0"}`} />
                  </button>
                  <div>
                    <p className={`text-sm font-medium ${r.fired && r.repeat === "once" ? "text-purple-400 line-through" : "text-white"}`}>
                      {r.title}
                    </p>
                    <p className="text-xs text-purple-300/70 flex items-center gap-2 mt-0.5">
                      <Clock className="w-3 h-3" />
                      <span>{r.remindAt.replace("T", " ")}</span>
                      <span>·</span>
                      <span>{r.repeat === "once" ? "O dată" : r.repeat === "daily" ? "Zilnic" : "Luni–Vineri"}</span>
                      {r.fired && <span className="text-emerald-400">· Declanșat</span>}
                    </p>
                  </div>
                </div>
                <button onClick={() => onDeleteReminder(r.id)} className="text-purple-500 hover:text-rose-500 p-2">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Routines Section */}
      <section className="flex flex-col gap-4">
        <h3 className="text-sm font-bold text-purple-200 flex items-center gap-2">
          <Repeat className="w-4 h-4 text-purple-400" />
          <span>Rutine operaționale</span>
        </h3>

        <form onSubmit={submitRoutine} className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3">
          <div className="flex flex-col md:flex-row gap-3">
            <input
              type="text"
              value={routineTitle}
              onChange={(e) => setRoutineTitle(e.target.value)}
              placeholder="Nume rutină (ex: Briefing de dimineață)"
              className="flex-1 bg-[#1a1533] border border-purple-900/60 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-hidden"
            />
            <input
              type="time"
              value={routineTime}
              onChange={(e) => setRoutineTime(e.target.value)}
              className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 py-2.5 text-sm text-white"
            />
            <select
              value={routineDays}
              onChange={(e) => setRoutineDays(e.target.value)}
              className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 py-2.5 text-sm text-white"
            >
              <option value="Zilnic">Zilnic</option>
              <option value="Luni-Vineri">Luni–Vineri</option>
              <option value="Weekend">Weekend</option>
            </select>
          </div>
          <div className="flex flex-col md:flex-row gap-3">
            <input
              type="text"
              value={routinePrompt}
              onChange={(e) => setRoutinePrompt(e.target.value)}
              placeholder="Comanda pe care asistentul o execută (ex: Fă-mi rezumatul task-urilor prioritare)"
              className="flex-1 bg-[#1a1533] border border-purple-900/60 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-hidden"
            />
            <button
              type="submit"
              className="bg-purple-600 hover:bg-purple-500 text-white px-5 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Adaugă rutină</span>
            </button>
          </div>
        </form>

        <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl overflow-hidden divide-y divide-purple-950">
          {routines.length === 0 ? (
            <div className="p-6 text-center text-purple-400/60 text-xs">Nicio rutină configurată.</div>
          ) : (
            routines.map((rt) => (
              <div key={rt.id} className="p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => onToggleRoutine(rt.id)}
                    className={`w-10 h-5 rounded-full p-0.5 transition-colors ${rt.active ? "bg-purple-600" : "bg-purple-950"}`}
                  >
                    <div className={`w-4 h-4 rounded-full bg-white transition-transform ${rt.active ? "translate-x-5" : "translate-x-0"}`} />
                  </button>
                  <div>
                    <p className="text-sm font-semibold text-white">{rt.title}</p>
                    <p className="text-xs text-purple-300/70 mt-0.5">
                      {rt.triggerTime} · {rt.days} · „{rt.prompt}”
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => onRunRoutine(rt)}
                    className="px-3 py-1.5 rounded-xl bg-purple-950/80 border border-purple-600/40 text-purple-200 hover:bg-purple-700 text-xs font-semibold flex items-center gap-1"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Execută</span>
                  </button>
                  <button onClick={() => onDeleteRoutine(rt.id)} className="text-purple-500 hover:text-rose-500 p-2">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
