import React, { useState } from "react";
import {
  Bell,
  CheckCircle2,
  Clock,
  Mic,
  Play,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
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
  onOpenCustomCommands?: () => void;
  onBackHome: () => void;
}

interface RoutinePreset {
  title: string;
  triggerTime: string;
  days: string;
  prompt: string;
  iconTag: string;
  badge: string;
}

const ROUTINE_PRESETS: RoutinePreset[] = [
  {
    title: "Briefing operațional de dimineață",
    triggerTime: "08:30",
    days: "Luni-Vineri",
    prompt: "Fă-mi briefingul: rezumatul sarcinilor prioritare, mementourilor și alertelor pentru azi.",
    iconTag: "☀️",
    badge: "Esențial",
  },
  {
    title: "Radar Hunter Companii Legea 448",
    triggerTime: "13:00",
    days: "Zilnic",
    prompt: "Rulează scanarea companiilor cu peste 50 de salariați eligibile pentru Legea 448/2006 și prezintă oportunitățile UPA.",
    iconTag: "🎯",
    badge: "Hunter B2B",
  },
  {
    title: "Audit taskuri blocate & follow-up",
    triggerTime: "16:30",
    days: "Luni-Vineri",
    prompt: "Verifică sarcinile blocate sau întârziate și propune pașii concreți de deblocare.",
    iconTag: "⚡",
    badge: "Productivitate",
  },
  {
    title: "Închidere & Sinteză de seară",
    triggerTime: "19:30",
    days: "Zilnic",
    prompt: "Verifică progresul zilei, arhivează sarcinile finalizate și propune primele 3 priorități pentru mâine.",
    iconTag: "🌙",
    badge: "Sinteză",
  },
];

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
  onOpenCustomCommands,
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

  const [notifPermission, setNotifPermission] = useState<NotificationPermission>(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      return Notification.permission;
    }
    return "default";
  });

  const requestNotificationPermission = async () => {
    if (typeof window !== "undefined" && "Notification" in window) {
      try {
        const res = await Notification.requestPermission();
        setNotifPermission(res);
      } catch {}
    }
  };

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

  const applyTimePreset = (minutesAhead: number) => {
    const d = new Date(Date.now() + minutesAhead * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    setRemTime(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`);
  };

  const setSpecificHourToday = (hour: number, minute = 0) => {
    const d = new Date();
    d.setHours(hour, minute, 0, 0);
    if (d.getTime() <= Date.now()) {
      d.setDate(d.getDate() + 1);
    }
    const pad = (n: number) => String(n).padStart(2, "0");
    setRemTime(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`);
  };

  return (
    <div className="flex-1 w-full flex flex-col gap-8 py-4 max-w-4xl mx-auto px-2">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-purple-900/40 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-white">Rutine & Automatizări</h2>
            <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
              Auto-Execuție
            </span>
          </div>
          <p className="text-xs text-purple-300/70 mt-1">
            Programări inteligente, briefinguri vocale la oră fixă și memento-uri proactive sincronizate.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {typeof window !== "undefined" && "Notification" in window && (
            <button
              type="button"
              onClick={requestNotificationPermission}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border flex items-center gap-1.5 transition-colors ${
                notifPermission === "granted"
                  ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-300"
                  : "bg-purple-950/60 border-purple-600/40 text-purple-200 hover:bg-purple-800/60"
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              <span>
                {notifPermission === "granted"
                  ? "Notificări active"
                  : notifPermission === "denied"
                  ? "Notificări blocate"
                  : "Activează alerte browser"}
              </span>
            </button>
          )}

          {onOpenCustomCommands && (
            <button
              type="button"
              onClick={onOpenCustomCommands}
              className="px-3 py-1.5 rounded-xl bg-purple-950/60 border border-purple-800/50 hover:bg-purple-900/60 text-xs text-purple-200 flex items-center gap-1.5 transition-colors"
            >
              <Mic className="w-3.5 h-3.5 text-purple-400" />
              <span>Comenzi vocale</span>
            </button>
          )}

          <button
            type="button"
            onClick={onBackHome}
            className="px-3 py-1.5 rounded-xl bg-purple-950/60 border border-purple-900/60 text-xs text-purple-300 hover:text-white hover:bg-purple-900/50 transition-colors"
          >
            Înapoi la Acasă
          </button>
        </div>
      </div>

      {/* Routine Templates / Presets */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-purple-200 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span>Șabloane recomandate pentru AP Agent</span>
          </h3>
          <span className="text-xs text-purple-400/60">Activare instantanee cu 1 click</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {ROUTINE_PRESETS.map((preset) => {
            const alreadyExists = routines.some(
              (r) => r.title.toLowerCase() === preset.title.toLowerCase()
            );

            return (
              <div
                key={preset.title}
                className="bg-[#120f24] border border-purple-900/40 hover:border-purple-600/50 p-4 rounded-2xl flex flex-col justify-between gap-3 transition-colors shadow-md"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="text-xl shrink-0" aria-hidden="true">
                      {preset.iconTag}
                    </span>
                    <div>
                      <h4 className="text-sm font-bold text-white">{preset.title}</h4>
                      <p className="text-xs text-purple-300/70 mt-0.5">
                        {preset.triggerTime} · {preset.days}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-purple-900/40 text-purple-300 border border-purple-800/40 shrink-0">
                    {preset.badge}
                  </span>
                </div>

                <p className="text-xs text-purple-200/80 bg-purple-950/40 p-2 rounded-xl italic">
                  „{preset.prompt}”
                </p>

                <div className="flex items-center justify-end gap-2 pt-1 border-t border-purple-950/60">
                  {alreadyExists ? (
                    <span className="text-xs text-emerald-400 font-medium flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Configurată</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        onAddRoutine({
                          title: preset.title,
                          triggerTime: preset.triggerTime,
                          days: preset.days,
                          prompt: preset.prompt,
                          active: true,
                        })
                      }
                      className="px-3 py-1.5 rounded-xl bg-purple-600/80 hover:bg-purple-600 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Adaugă șablon</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Custom Routine Builder */}
      <section className="flex flex-col gap-4">
        <h3 className="text-sm font-bold text-purple-200 flex items-center gap-2">
          <Repeat className="w-4 h-4 text-purple-400" />
          <span>Rutine operaționale programate</span>
        </h3>

        <form
          onSubmit={submitRoutine}
          className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3 shadow-md"
        >
          <div className="flex flex-col md:flex-row gap-3">
            <input
              type="text"
              value={routineTitle}
              onChange={(e) => setRoutineTitle(e.target.value)}
              placeholder="Nume rutină (ex: Verificare comenzi B2B)"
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
              placeholder="Comanda executată de agent (ex: Fă-mi rezumatul task-urilor urgente)"
              className="flex-1 bg-[#1a1533] border border-purple-900/60 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-hidden"
            />
            <button
              type="submit"
              className="bg-purple-600 hover:bg-purple-500 text-white px-5 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 shadow-md transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Creează rutină</span>
            </button>
          </div>
        </form>

        {/* Existing Routines List */}
        <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl overflow-hidden divide-y divide-purple-950 shadow-md">
          {routines.length === 0 ? (
            <div className="p-6 text-center text-purple-400/60 text-xs">
              Nicio rutină configurată. Alege un șablon de mai sus sau adaugă o rutină personalizată.
            </div>
          ) : (
            routines.map((rt) => (
              <div key={rt.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => onToggleRoutine(rt.id)}
                    aria-label={`Comută rutina ${rt.title}`}
                    className={`mt-1 w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                      rt.active ? "bg-purple-600" : "bg-purple-950 border border-purple-800/40"
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded-full bg-white transition-transform ${
                        rt.active ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className={`text-sm font-semibold ${rt.active ? "text-white" : "text-purple-400/60"}`}>
                        {rt.title}
                      </p>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-purple-900/40 text-purple-300">
                        {rt.triggerTime}
                      </span>
                      <span className="text-[10px] text-purple-400/70">{rt.days}</span>
                      {rt.lastRun && (
                        <span className="text-[10px] text-emerald-400/90 font-medium">
                          · Rulat recent ({rt.lastRun.replace("T", " ")})
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-purple-300/80 mt-1 italic">
                      „{rt.prompt}”
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => onRunRoutine(rt)}
                    className="px-3 py-1.5 rounded-xl bg-purple-950/80 border border-purple-600/40 text-purple-200 hover:bg-purple-700 text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm"
                  >
                    <Play className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Lansează acum</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteRoutine(rt.id)}
                    aria-label={`Șterge rutina ${rt.title}`}
                    className="text-purple-500 hover:text-rose-400 p-2 rounded-lg hover:bg-rose-950/30 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Reminders Section with Quick Presets */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-purple-200 flex items-center gap-2">
            <Bell className="w-4 h-4 text-purple-400" />
            <span>Memento-uri vocale programate</span>
          </h3>
          <span className="text-xs text-purple-400/60">Alerte vocale și banner de acțiune</span>
        </div>

        {/* Quick presets for reminders */}
        <div className="flex items-center gap-2 flex-wrap text-xs text-purple-300">
          <span className="text-purple-400/70 font-medium flex items-center gap-1">
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            Setare rapidă:
          </span>
          <button
            type="button"
            onClick={() => applyTimePreset(15)}
            className="px-2.5 py-1 rounded-lg bg-purple-950/60 border border-purple-900/60 hover:bg-purple-900/60 text-purple-200 text-xs"
          >
            +15 minute
          </button>
          <button
            type="button"
            onClick={() => applyTimePreset(60)}
            className="px-2.5 py-1 rounded-lg bg-purple-950/60 border border-purple-900/60 hover:bg-purple-900/60 text-purple-200 text-xs"
          >
            +1 oră
          </button>
          <button
            type="button"
            onClick={() => setSpecificHourToday(18, 0)}
            className="px-2.5 py-1 rounded-lg bg-purple-950/60 border border-purple-900/60 hover:bg-purple-900/60 text-purple-200 text-xs"
          >
            Azi la 18:00
          </button>
          <button
            type="button"
            onClick={() => setSpecificHourToday(9, 0)}
            className="px-2.5 py-1 rounded-lg bg-purple-950/60 border border-purple-900/60 hover:bg-purple-900/60 text-purple-200 text-xs"
          >
            Mâine la 09:00
          </button>
        </div>

        <form
          onSubmit={submitReminder}
          className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col md:flex-row gap-3 shadow-md"
        >
          <input
            type="text"
            value={remTitle}
            onChange={(e) => setRemTitle(e.target.value)}
            placeholder="Ce să îți amintesc? (ex: Apel partener UPA)"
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
            className="bg-purple-600 hover:bg-purple-500 text-white px-5 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 shadow-md transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Setează</span>
          </button>
        </form>

        <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl overflow-hidden divide-y divide-purple-950 shadow-md">
          {reminders.length === 0 ? (
            <div className="p-6 text-center text-purple-400/60 text-xs">
              Niciun memento programat. Spune-i asistentului „Amintește-mi să...” sau adaugă unul mai sus.
            </div>
          ) : (
            reminders.map((r) => (
              <div key={r.id} className="p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onToggleReminder(r.id)}
                    aria-label={`Comută memento ${r.title}`}
                    className={`w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                      r.active ? "bg-purple-600" : "bg-purple-950 border border-purple-800/40"
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded-full bg-white transition-transform ${
                        r.active ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                  <div>
                    <p
                      className={`text-sm font-medium ${
                        r.fired && r.repeat === "once" ? "text-purple-400/60 line-through" : "text-white"
                      }`}
                    >
                      {r.title}
                    </p>
                    <p className="text-xs text-purple-300/70 flex items-center gap-2 mt-0.5 flex-wrap">
                      <Clock className="w-3 h-3 text-purple-400" />
                      <span>{r.remindAt.replace("T", " ")}</span>
                      <span>·</span>
                      <span>{r.repeat === "once" ? "O dată" : r.repeat === "daily" ? "Zilnic" : "Luni–Vineri"}</span>
                      {r.fired && <span className="text-emerald-400 font-semibold">· Declanșat</span>}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteReminder(r.id)}
                  aria-label={`Șterge memento ${r.title}`}
                  className="text-purple-500 hover:text-rose-400 p-2 rounded-lg hover:bg-rose-950/30 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
