import React, { useEffect, useState } from "react";
import {
  Bell,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  Clock,
  Edit2,
  MapPin,
  Mic,
  Play,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import type { CalendarEvent, Reminder, Routine } from "../lib/agent-types";

export interface RoutinesRemindersViewProps {
  routines: Routine[];
  reminders: Reminder[];
  calendarEvents?: CalendarEvent[];
  onAddRoutine: (routine: Omit<Routine, "id">) => void;
  onToggleRoutine: (id: string) => void;
  onDeleteRoutine: (id: string) => void;
  onRunRoutine: (routine: Routine) => void;
  onAddReminder: (reminder: Omit<Reminder, "id" | "fired">) => void;
  onUpdateReminder?: (id: string, patch: Partial<Reminder>) => void;
  onToggleReminder: (id: string) => void;
  onDeleteReminder: (id: string) => void;
  onAddCalendarEvent?: (event: Omit<CalendarEvent, "id">) => void;
  onUpdateCalendarEvent?: (id: string, patch: Partial<CalendarEvent>) => void;
  onDeleteCalendarEvent?: (id: string) => void;
  onOpenCustomCommands?: () => void;
  onBackHome: () => void;
  background?: {
    enabled: boolean;
    accessKeyConfigured: boolean;
    busy: boolean;
    error: string;
    lastTickAt: string | null;
    lastSummary: { executate: number; esuate: number; ratate: number } | null;
    lastErrors: string[];
    missingConfig: string[];
    unreadResults: Array<{
      id: string;
      kind: string;
      title: string;
      status: string;
      summary: string;
      error?: string;
      at: string;
      telegramStatus?: "sent" | "failed" | "not_configured";
      telegramError?: string;
      pendingConfirm?: boolean;
      pendingActionPrompt?: string;
    }>;
    pendingConfirm: Array<{
      id: string;
      title: string;
      summary: string;
      at: string;
      pendingActionPrompt?: string;
    }>;
    focusResultId?: string | null;
    onClearFocusResult?: () => void;
    approvingIds?: Record<string, boolean>;
    notice?: string;
    onToggleEnabled: () => void;
    onRunNow: () => void;
    onMarkAllRead: () => void;
    onApprovePending: (id: string, prompt?: string) => void;
    onDismissPending: (id: string) => void;
  };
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
  calendarEvents = [],
  onAddRoutine,
  onToggleRoutine,
  onDeleteRoutine,
  onRunRoutine,
  onAddReminder,
  onUpdateReminder,
  onToggleReminder,
  onDeleteReminder,
  onAddCalendarEvent,
  onUpdateCalendarEvent,
  onDeleteCalendarEvent,
  onOpenCustomCommands,
  onBackHome,
  background,
}: RoutinesRemindersViewProps) {
  const [activeTab, setActiveTab] = useState<"calendar" | "reminders" | "routines">(() =>
    background?.focusResultId ? "routines" : "calendar"
  );

  useEffect(() => {
    const targetId = background?.focusResultId;
    if (!targetId) return;
    setActiveTab("routines");
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`bg-result-${targetId}`);
      if (el && typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 80);
    return () => window.clearTimeout(timer);
  }, [background?.focusResultId]);

  // Routine form
  const [routineTitle, setRoutineTitle] = useState("");
  const [routineTime, setRoutineTime] = useState("08:30");
  const [routineDays, setRoutineDays] = useState("Zilnic");
  const [routinePrompt, setRoutinePrompt] = useState("");

  // Reminder form
  const [remTitle, setRemTitle] = useState("");
  const [remTime, setRemTime] = useState(() => {
    const d = new Date(Date.now() + 30 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [remRepeat, setRemRepeat] = useState<"once" | "daily" | "weekdays">("once");

  // Reminder inline editing
  const [editingReminderId, setEditingReminderId] = useState<string | null>(null);
  const [editRemTitle, setEditRemTitle] = useState("");
  const [editRemTime, setEditRemTime] = useState("");

  // Calendar Event form
  const [calTitle, setCalTitle] = useState("");
  const [calStart, setCalStart] = useState(() => {
    const d = new Date(Date.now() + 60 * 60 * 1000);
    d.setMinutes(0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [calEnd, setCalEnd] = useState(() => {
    const d = new Date(Date.now() + 120 * 60 * 1000);
    d.setMinutes(0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [calLocation, setCalLocation] = useState("");
  const [calDescription, setCalDescription] = useState("");

  // Calendar inline editing
  const [editingCalId, setEditingCalId] = useState<string | null>(null);
  const [editCalTitle, setEditCalTitle] = useState("");
  const [editCalStart, setEditCalStart] = useState("");
  const [editCalEnd, setEditCalEnd] = useState("");
  const [editCalLocation, setEditCalLocation] = useState("");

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

  const submitCalendarEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!calTitle.trim() || !calStart) return;
    if (onAddCalendarEvent) {
      onAddCalendarEvent({
        title: calTitle.trim(),
        startIso: calStart,
        endIso: calEnd || undefined,
        location: calLocation.trim() || undefined,
        description: calDescription.trim() || undefined,
      });
    }
    setCalTitle("");
    setCalLocation("");
    setCalDescription("");
  };

  const applyRemTimePreset = (minutesAhead: number) => {
    const d = new Date(Date.now() + minutesAhead * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    setRemTime(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`);
  };

  const setRemSpecificHourToday = (hour: number, minute = 0) => {
    const d = new Date();
    d.setHours(hour, minute, 0, 0);
    if (d.getTime() <= Date.now()) {
      d.setDate(d.getDate() + 1);
    }
    const pad = (n: number) => String(n).padStart(2, "0");
    setRemTime(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`);
  };

  const applyCalPreset = (daysAhead: number, startHour = 10, durationHours = 1) => {
    const d = new Date();
    d.setDate(d.getDate() + daysAhead);
    d.setHours(startHour, 0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, "0");
    const startStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(startHour)}:00`;
    d.setHours(startHour + durationHours);
    const endStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(startHour + durationHours)}:00`;
    setCalStart(startStr);
    setCalEnd(endStr);
  };

  const handlePostponeReminder = (reminder: Reminder, minutes: number) => {
    if (!onUpdateReminder) return;
    const base = new Date(reminder.remindAt).getTime() || Date.now();
    const nextDate = new Date(base + minutes * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    const nextIso = `${nextDate.getFullYear()}-${pad(nextDate.getMonth() + 1)}-${pad(nextDate.getDate())}T${pad(nextDate.getHours())}:${pad(nextDate.getMinutes())}`;
    onUpdateReminder(reminder.id, { remindAt: nextIso, fired: false });
  };

  const startEditReminder = (rem: Reminder) => {
    setEditingReminderId(rem.id);
    setEditRemTitle(rem.title);
    setEditRemTime(rem.remindAt);
  };

  const saveEditReminder = (id: string) => {
    if (onUpdateReminder && editRemTitle.trim()) {
      onUpdateReminder(id, {
        title: editRemTitle.trim(),
        remindAt: editRemTime,
        fired: false,
      });
    }
    setEditingReminderId(null);
  };

  const startEditCalendar = (ev: CalendarEvent) => {
    setEditingCalId(ev.id);
    setEditCalTitle(ev.title);
    setEditCalStart(ev.startIso);
    setEditCalEnd(ev.endIso || "");
    setEditCalLocation(ev.location || "");
  };

  const saveEditCalendar = (id: string) => {
    if (onUpdateCalendarEvent && editCalTitle.trim()) {
      onUpdateCalendarEvent(id, {
        title: editCalTitle.trim(),
        startIso: editCalStart,
        endIso: editCalEnd || undefined,
        location: editCalLocation.trim() || undefined,
      });
    }
    setEditingCalId(null);
  };

  return (
    <div className="flex-1 w-full flex flex-col gap-6 py-4">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-purple-900/40 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-white">Calendar, Mementouri & Rutine</h2>
            <span className="text-xs uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
              Control Vocal & UI
            </span>
          </div>
          <p className="text-xs text-purple-300/70 mt-1">
            Creează, modifică și consultă prin comenzi vocale sau direct din interfață.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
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
                  : "Activează alerte"}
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
            Înapoi
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-purple-900/30 pb-1 flex-wrap">
        <button
          type="button"
          onClick={() => setActiveTab("calendar")}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${
            activeTab === "calendar"
              ? "bg-purple-600 text-white shadow-md shadow-purple-950/50"
              : "text-purple-300 hover:text-white hover:bg-purple-950/50"
          }`}
        >
          <CalendarIcon className="w-4 h-4" />
          <span>Calendar</span>
          <span className="text-xs px-1.5 py-0.5 rounded-full bg-black/20 font-semibold">
            {calendarEvents.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("reminders")}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${
            activeTab === "reminders"
              ? "bg-purple-600 text-white shadow-md shadow-purple-950/50"
              : "text-purple-300 hover:text-white hover:bg-purple-950/50"
          }`}
        >
          <Bell className="w-4 h-4" />
          <span>Mementouri</span>
          <span className="text-xs px-1.5 py-0.5 rounded-full bg-black/20 font-semibold">
            {reminders.filter((r) => r.active && !r.fired).length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("routines")}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${
            activeTab === "routines"
              ? "bg-purple-600 text-white shadow-md shadow-purple-950/50"
              : "text-purple-300 hover:text-white hover:bg-purple-950/50"
          }`}
        >
          <Repeat className="w-4 h-4" />
          <span>Rutine Automate</span>
          <span className="text-xs px-1.5 py-0.5 rounded-full bg-black/20 font-semibold">
            {routines.length}
          </span>
        </button>
      </div>

      {/* TAB 1: CALENDAR */}
      {activeTab === "calendar" && (
        <section className="flex flex-col gap-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-purple-200 flex items-center gap-2">
                <CalendarIcon className="w-4 h-4 text-purple-400" />
                <span>Evenimente din Calendar</span>
              </h3>
              <p className="text-xs text-purple-300/70 mt-0.5">
                Spune vocal: „Adaugă în calendar Întâlnire Proiect mâine la 10:00” sau „Ce am în calendar azi?”
              </p>
            </div>
          </div>

          {/* Quick presets for calendar */}
          <div className="flex items-center gap-2 flex-wrap text-xs text-purple-300">
            <span className="text-purple-300/85 font-medium flex items-center gap-1">
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              Intervale rapide:
            </span>
            <button
              type="button"
              onClick={() => applyCalPreset(0, 15, 1)}
              className="px-2.5 py-1 rounded-lg bg-purple-950/60 border border-purple-900/60 hover:bg-purple-900/60 text-purple-200 text-xs"
            >
              Azi la 15:00
            </button>
            <button
              type="button"
              onClick={() => applyCalPreset(1, 10, 1)}
              className="px-2.5 py-1 rounded-lg bg-purple-950/60 border border-purple-900/60 hover:bg-purple-900/60 text-purple-200 text-xs"
            >
              Mâine la 10:00
            </button>
            <button
              type="button"
              onClick={() => applyCalPreset(2, 11, 2)}
              className="px-2.5 py-1 rounded-lg bg-purple-950/60 border border-purple-900/60 hover:bg-purple-900/60 text-purple-200 text-xs"
            >
              Peste 2 zile la 11:00
            </button>
          </div>

          {/* Calendar form */}
          <form
            onSubmit={submitCalendarEvent}
            className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3 shadow-md"
          >
            <div className="flex flex-col md:flex-row gap-3">
              <input
                type="text"
                value={calTitle}
                onChange={(e) => setCalTitle(e.target.value)}
                placeholder="Titlu eveniment (ex: Ședință Buget Q1)"
                className="flex-1 bg-[#1a1533] border border-purple-900/60 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-hidden"
              />
              <input
                type="text"
                value={calLocation}
                onChange={(e) => setCalLocation(e.target.value)}
                placeholder="Locație / Link (ex: Google Meet)"
                className="md:w-60 bg-[#1a1533] border border-purple-900/60 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-hidden"
              />
            </div>
            <div className="flex flex-col lg:flex-row lg:flex-wrap gap-3 lg:items-center">
              <div className="flex items-center gap-2 w-full lg:w-auto">
                <span className="text-xs text-purple-300 shrink-0">De la:</span>
                <input aria-label="Începutul evenimentului"
                  type="datetime-local"
                  value={calStart}
                  onChange={(e) => setCalStart(e.target.value)}
                  className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 py-2 text-sm text-white flex-1"
                />
              </div>
              <div className="flex items-center gap-2 w-full lg:w-auto">
                <span className="text-xs text-purple-300 shrink-0">Până la:</span>
                <input aria-label="Sfârșitul evenimentului"
                  type="datetime-local"
                  value={calEnd}
                  onChange={(e) => setCalEnd(e.target.value)}
                  className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 py-2 text-sm text-white flex-1"
                />
              </div>
              <button
                type="submit"
                className="w-full lg:w-auto lg:ml-auto bg-purple-600 hover:bg-purple-500 text-white px-5 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 shadow-md transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Adaugă în calendar</span>
              </button>
            </div>
          </form>

          {/* Calendar List */}
          <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl overflow-hidden divide-y divide-purple-950 shadow-md">
            {calendarEvents.length === 0 ? (
              <div className="p-8 text-center text-purple-300/80 text-xs">
                Niciun eveniment programat în calendar. Spune vocal „Adaugă în calendar…” sau folosește formularul de mai sus.
              </div>
            ) : (
              calendarEvents.map((ev) => {
                const isEditing = editingCalId === ev.id;
                return (
                  <div key={ev.id} className="p-4 flex flex-col gap-3">
                    {isEditing ? (
                      <div className="flex flex-col gap-3 bg-[#17132e] p-3 rounded-xl border border-purple-800/40">
                        <input
                          type="text"
                          value={editCalTitle}
                          onChange={(e) => setEditCalTitle(e.target.value)}
                          className="bg-[#120f24] border border-purple-700/60 rounded-lg px-3 py-1.5 text-sm text-white"
                          placeholder="Titlu nou"
                        />
                        <div className="flex flex-wrap gap-2 items-center">
                          <input aria-label="Noul început al evenimentului"
                            type="datetime-local"
                            value={editCalStart}
                            onChange={(e) => setEditCalStart(e.target.value)}
                            className="bg-[#120f24] border border-purple-700/60 rounded-lg px-3 py-1.5 text-xs text-white"
                          />
                          <input
                            type="text"
                            value={editCalLocation}
                            onChange={(e) => setEditCalLocation(e.target.value)}
                            placeholder="Locație"
                            className="bg-[#120f24] border border-purple-700/60 rounded-lg px-3 py-1.5 text-xs text-white flex-1"
                          />
                          <button
                            type="button"
                            onClick={() => saveEditCalendar(ev.id)}
                            className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Salvează</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCalId(null)}
                            className="px-3 py-1.5 bg-purple-950 text-purple-300 rounded-lg text-xs"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div className="p-2 rounded-xl bg-purple-950/80 border border-purple-800/40 text-purple-300 shrink-0 mt-0.5">
                            <CalendarIcon className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-sm font-semibold text-white">{ev.title}</p>
                              {ev.googleEventId && (
                                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-900/40 text-blue-300 border border-blue-800/40">
                                  Google Calendar
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-3 text-xs text-purple-300/80 mt-1 flex-wrap">
                              <span className="flex items-center gap-1">
                                <Clock className="w-3 h-3 text-purple-400" />
                                <span>{ev.startIso ? ev.startIso.replace("T", " ") : "Fără oră"}</span>
                                {ev.endIso && <span> – {ev.endIso.includes("T") ? ev.endIso.split("T")[1] : ev.endIso}</span>}
                              </span>
                              {ev.location && (
                                <span className="flex items-center gap-1 text-purple-400">
                                  <MapPin className="w-3 h-3" />
                                  <span>{ev.location}</span>
                                </span>
                              )}
                            </div>
                            {ev.description && (
                              <p className="text-xs text-purple-300/85 mt-1">{ev.description}</p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {onUpdateCalendarEvent && (
                            <button
                              type="button"
                              onClick={() => startEditCalendar(ev)}
                              className="text-purple-400 hover:text-white p-2 rounded-lg hover:bg-purple-900/40 transition-colors"
                              title="Modifică evenimentul"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onDeleteCalendarEvent && (
                            <button
                              type="button"
                              onClick={() => onDeleteCalendarEvent(ev.id)}
                              className="text-purple-500 hover:text-rose-400 p-2 rounded-lg hover:bg-rose-950/30 transition-colors"
                              title="Șterge din calendar"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* TAB 2: REMINDERS */}
      {activeTab === "reminders" && (
        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-purple-200 flex items-center gap-2">
                <Bell className="w-4 h-4 text-purple-400" />
                <span>Memento-uri Vocale Programate</span>
              </h3>
              <p className="text-xs text-purple-300/70 mt-0.5">
                Spune vocal: „Amintește-mi să trimit raportul la ora 16:00” sau „Amână mementoul raport cu 15 minute”.
              </p>
            </div>
            <span className="text-xs text-purple-300/80">Alerte vocale automate</span>
          </div>

          {/* Quick presets for reminders */}
          <div className="flex items-center gap-2 flex-wrap text-xs text-purple-300">
            <span className="text-purple-300/85 font-medium flex items-center gap-1">
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              Setare rapidă:
            </span>
            <button
              type="button"
              onClick={() => applyRemTimePreset(15)}
              className="px-2.5 py-1 rounded-lg bg-purple-950/60 border border-purple-900/60 hover:bg-purple-900/60 text-purple-200 text-xs"
            >
              +15 minute
            </button>
            <button
              type="button"
              onClick={() => applyRemTimePreset(60)}
              className="px-2.5 py-1 rounded-lg bg-purple-950/60 border border-purple-900/60 hover:bg-purple-900/60 text-purple-200 text-xs"
            >
              +1 oră
            </button>
            <button
              type="button"
              onClick={() => setRemSpecificHourToday(18, 0)}
              className="px-2.5 py-1 rounded-lg bg-purple-950/60 border border-purple-900/60 hover:bg-purple-900/60 text-purple-200 text-xs"
            >
              Azi la 18:00
            </button>
            <button
              type="button"
              onClick={() => setRemSpecificHourToday(9, 0)}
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
            <input aria-label="Data și ora mementoului"
              type="datetime-local"
              value={remTime}
              onChange={(e) => setRemTime(e.target.value)}
              className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 py-2.5 text-sm text-white"
            />
            <select aria-label="Repetarea mementoului"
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
              <div className="p-8 text-center text-purple-300/80 text-xs">
                Niciun memento programat. Spune vocal „Amintește-mi să...” sau configurează unul mai sus.
              </div>
            ) : (
              reminders.map((r) => {
                const isEditing = editingReminderId === r.id;
                return (
                  <div key={r.id} className="p-4 flex flex-col gap-2">
                    {isEditing ? (
                      <div className="flex flex-col sm:flex-row gap-2 items-center bg-[#17132e] p-3 rounded-xl border border-purple-800/40">
                        <input
                          type="text"
                          value={editRemTitle}
                          onChange={(e) => setEditRemTitle(e.target.value)}
                          className="flex-1 bg-[#120f24] border border-purple-700/60 rounded-lg px-3 py-1.5 text-sm text-white"
                        />
                        <input aria-label="Noua dată și oră a mementoului"
                          type="datetime-local"
                          value={editRemTime}
                          onChange={(e) => setEditRemTime(e.target.value)}
                          className="bg-[#120f24] border border-purple-700/60 rounded-lg px-3 py-1.5 text-xs text-white"
                        />
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => saveEditReminder(r.id)}
                            className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Salvează</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingReminderId(null)}
                            className="px-3 py-1.5 bg-purple-950 text-purple-300 rounded-lg text-xs"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-4">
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
                                r.fired && r.repeat === "once" ? "text-purple-300/80 line-through" : "text-white"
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

                        <div className="flex items-center gap-1 shrink-0">
                          {onUpdateReminder && (
                            <>
                              <button
                                type="button"
                                onClick={() => handlePostponeReminder(r, 15)}
                                className="px-2 py-1 bg-purple-950/80 border border-purple-800/40 hover:bg-purple-900/60 text-purple-300 text-xs rounded-lg"
                                title="Amână cu 15 minute"
                              >
                                +15m
                              </button>
                              <button
                                type="button"
                                onClick={() => startEditReminder(r)}
                                className="text-purple-400 hover:text-white p-2 rounded-lg hover:bg-purple-900/40 transition-colors"
                                title="Editează memento"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteReminder(r.id)}
                            aria-label={`Șterge memento ${r.title}`}
                            className="text-purple-500 hover:text-rose-400 p-2 rounded-lg hover:bg-rose-950/30 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* TAB 3: ROUTINES */}
      {activeTab === "routines" && (
        <section className="flex flex-col gap-6">
          {background && (
            <div
              className="bg-[#120f24] border border-purple-700/50 rounded-2xl p-4 flex flex-col gap-4 shadow-md"
              role="region"
              aria-label="Execuție în fundal — Lucrează și cu aplicația închisă"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-white">Lucrează și cu aplicația închisă</h3>
                  <p className="text-xs text-purple-300/80 mt-0.5">
                    Când e pornit, serverul execută rutinele, memento-urile, briefing-ul și licitațiile (ora Europe/Bucharest).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={background.enabled}
                    aria-label="Comută modul Lucrează și cu aplicația închisă"
                    disabled={background.busy || !background.accessKeyConfigured}
                    onClick={background.onToggleEnabled}
                    className={`min-h-[44px] px-4 rounded-xl text-xs font-bold border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 disabled:opacity-50 ${
                      background.enabled
                        ? "bg-emerald-600/30 border-emerald-500/60 text-emerald-200 hover:bg-emerald-600/40"
                        : "bg-purple-950/60 border-purple-700/60 text-purple-200 hover:bg-purple-900/60"
                    }`}
                  >
                    {background.enabled ? "Pornit" : "Oprit"}
                  </button>
                  <button
                    type="button"
                    aria-label="Rulează acum tot ce este scadent"
                    disabled={background.busy || !background.accessKeyConfigured}
                    onClick={background.onRunNow}
                    className="min-h-[44px] px-4 rounded-xl text-xs font-bold bg-purple-600 hover:bg-purple-500 text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 disabled:opacity-50"
                  >
                    {background.busy ? "Se rulează..." : "Rulează acum ce e scadent"}
                  </button>
                </div>
              </div>

              {!background.accessKeyConfigured && (
                <div
                  role="alert"
                  className="text-xs text-amber-200 bg-amber-950/50 border border-amber-700/50 rounded-xl p-3"
                >
                  Configurează <span className="font-mono font-bold">AP_ACCESS_KEY</span> pe server înainte să sincronizezi rutinele și memento-urile sau să pornești lucrul cu aplicația închisă. Nu se trimit date fără cheia de acces.
                </div>
              )}

              {background.notice && !background.error && (
                <div
                  role="status"
                  className="text-xs text-amber-200 bg-amber-950/40 border border-amber-700/40 rounded-xl p-3"
                >
                  {background.notice}
                </div>
              )}

              {background.error && (
                <div
                  role="alert"
                  className="text-xs text-red-200 bg-red-950/50 border border-red-700/50 rounded-xl p-3"
                >
                  {background.error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="bg-purple-950/40 border border-purple-900/40 rounded-xl p-3 flex flex-col gap-1">
                  <span className="text-purple-300/80 font-semibold">Ultima trezire</span>
                  <span className="text-white font-medium">
                    {background.lastTickAt
                      ? new Date(background.lastTickAt).toLocaleString("ro-RO", { timeZone: "Europe/Bucharest" })
                      : "Încă nu a rulat"}
                  </span>
                  {background.lastSummary && (
                    <span className="text-purple-200/90 mt-1">
                      Executate: {background.lastSummary.executate} · Eșuate: {background.lastSummary.esuate} · Ratate: {background.lastSummary.ratate}
                    </span>
                  )}
                  {background.lastErrors.length > 0 && (
                    <ul className="mt-1 space-y-0.5 text-red-300">
                      {background.lastErrors.map((err, i) => (
                        <li key={i}>• {err}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="bg-purple-950/40 border border-purple-900/40 rounded-xl p-3 flex flex-col gap-1">
                  <span className="text-purple-300/80 font-semibold">Configurări lipsă</span>
                  {background.missingConfig.length === 0 ? (
                    <span className="text-emerald-300">Totul este configurat.</span>
                  ) : (
                    <ul className="space-y-0.5 text-amber-200">
                      {background.missingConfig.map((item) => (
                        <li key={item}>• {item}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {background.pendingConfirm.length > 0 && (
                <div className="bg-amber-950/35 border border-amber-700/50 rounded-xl p-3 flex flex-col gap-2">
                  <h4 className="text-xs font-bold text-amber-200">
                    În așteptarea confirmării tale ({background.pendingConfirm.length})
                  </h4>
                  {background.pendingConfirm.map((p) => {
                    const isFocused = background.focusResultId === p.id;
                    const isApproving = Boolean(background.approvingIds?.[p.id]);
                    return (
                    <div
                      key={p.id}
                      id={`bg-result-${p.id}`}
                      onClick={isFocused ? background.onClearFocusResult : undefined}
                      className={`bg-black/25 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 transition-shadow ${
                        isFocused ? "ring-2 ring-amber-400" : ""
                      }`}
                    >
                      <div className="text-xs">
                        <div className="font-bold text-white">{p.title}</div>
                        <div className="text-amber-100/85 mt-0.5">{p.summary}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isApproving}
                          onClick={() => background.onApprovePending(p.id, p.pendingActionPrompt)}
                          aria-label={`Confirmă și execută ${p.title}`}
                          className="min-h-[44px] px-3 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:opacity-50"
                        >
                          {isApproving ? "Se trimite..." : "Confirmă"}
                        </button>
                        <button
                          type="button"
                          disabled={isApproving}
                          onClick={() => background.onDismissPending(p.id)}
                          aria-label={`Renunță la ${p.title}`}
                          className="min-h-[44px] px-3 rounded-xl text-xs font-bold bg-purple-900/70 hover:bg-purple-800 text-purple-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 disabled:opacity-50"
                        >
                          Renunță
                        </button>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}

              {background.unreadResults.length > 0 && (
                <div className="bg-purple-950/50 border border-purple-800/50 rounded-xl p-3 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-purple-100">
                      Cât ai lipsit ({background.unreadResults.length})
                    </h4>
                    <button
                      type="button"
                      onClick={background.onMarkAllRead}
                      aria-label="Marchează toate rezultatele ca citite"
                      className="min-h-[44px] px-3 rounded-xl text-xs font-semibold bg-purple-900/60 hover:bg-purple-800/70 text-purple-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
                    >
                      Marchează citite
                    </button>
                  </div>
                  <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
                    {background.unreadResults.map((item) => {
                      const isFocused = background.focusResultId === item.id;
                      return (
                      <div
                        key={item.id}
                        id={`bg-result-${item.id}`}
                        onClick={isFocused ? background.onClearFocusResult : undefined}
                        className={`bg-black/25 rounded-xl p-2.5 text-xs flex flex-col gap-1 transition-shadow ${
                          isFocused ? "ring-2 ring-amber-400" : ""
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-white">{item.title}</span>
                          <span className="text-[11px] text-purple-300/80">
                            {new Date(item.at).toLocaleString("ro-RO", { timeZone: "Europe/Bucharest" })}
                          </span>
                        </div>
                        <p className="text-purple-100/90 whitespace-pre-line">{item.summary}</p>
                        {item.telegramStatus === "sent" && (
                          <span className="text-[11px] text-emerald-300">Trimis pe Telegram</span>
                        )}
                        {item.telegramStatus === "failed" && (
                          <span className="text-[11px] text-red-300">
                            Telegram eșuat{item.telegramError ? `: ${item.telegramError}` : ""}
                          </span>
                        )}
                        {item.telegramStatus === "not_configured" && (
                          <span className="text-[11px] text-amber-200/90">
                            Telegram neconfigurat — afișat doar aici
                          </span>
                        )}
                      </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Routine Templates / Presets */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-purple-200 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span>Șabloane recomandate pentru AP Agent</span>
              </h3>
              <span className="text-xs text-purple-300/80">Activare instantanee cu 1 click</span>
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
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-purple-900/40 text-purple-300 border border-purple-800/40 shrink-0">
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
          </div>

          {/* Custom Routine Builder */}
          <div className="flex flex-col gap-4">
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
                <input aria-label="Ora rutinei"
                  type="time"
                  value={routineTime}
                  onChange={(e) => setRoutineTime(e.target.value)}
                  className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 py-2.5 text-sm text-white"
                />
                <select aria-label="Zilele rutinei"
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
                <div className="p-8 text-center text-purple-300/80 text-xs">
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
                          <p className={`text-sm font-semibold ${rt.active ? "text-white" : "text-purple-300/80"}`}>
                            {rt.title}
                          </p>
                          <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-purple-900/40 text-purple-300">
                            {rt.triggerTime}
                          </span>
                          <span className="text-xs text-purple-300/85">{rt.days}</span>
                          {rt.lastRun && (
                            <span className="text-xs text-emerald-400/90 font-medium">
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
          </div>
        </section>
      )}
    </div>
  );
}
