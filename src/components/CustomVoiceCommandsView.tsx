import React, { useState, useMemo } from "react";
import {
  Mic,
  Plus,
  Play,
  Trash2,
  Edit2,
  CheckCircle2,
  Zap,
  Sparkles,
  Search,
  Filter,
  Volume2,
  MessageSquare,
  Layers,
  ArrowRight,
  Clock,
  CheckSquare,
  HelpCircle,
  RotateCcw,
} from "lucide-react";
import type {
  CustomActionType,
  CustomVoiceCommand,
  VoiceTriggerMatchType,
} from "../lib/custom-voice-commands";
import {
  DEFAULT_CUSTOM_VOICE_COMMANDS,
} from "../lib/custom-voice-commands";
import {
  simulateVoiceCommandMatch,
} from "../sdk/custom-voice-matcher";

interface CustomVoiceCommandsViewProps {
  commands: CustomVoiceCommand[];
  onAddCommand: (command: Omit<CustomVoiceCommand, "id" | "createdAt" | "updatedAt" | "executionCount">) => void;
  onUpdateCommand: (command: CustomVoiceCommand) => void;
  onDeleteCommand: (id: string) => void;
  onToggleCommand: (id: string) => void;
  onTestExecute: (command: CustomVoiceCommand) => void;
  onResetToDefaults: () => void;
  onBackHome: () => void;
}

const CATEGORIES: Array<CustomVoiceCommand["category"]> = [
  "Productivitate",
  "Control Sistem",
  "Rutine",
  "Automatizare B2B",
  "Personal",
];

export function CustomVoiceCommandsView({
  commands,
  onAddCommand,
  onUpdateCommand,
  onDeleteCommand,
  onToggleCommand,
  onTestExecute,
  onResetToDefaults,
  onBackHome,
}: CustomVoiceCommandsViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [showSimulator, setShowSimulator] = useState(false);
  const [simulatedInput, setSimulatedInput] = useState("");
  const [editingCommand, setEditingCommand] = useState<CustomVoiceCommand | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  // Form State for Create/Edit
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    triggerPhrase: "",
    aliasesText: "",
    matchType: "contains" as VoiceTriggerMatchType,
    category: "Productivitate" as CustomVoiceCommand["category"],
    actionType: "composite" as CustomActionType,
    speakText: "",
    prompt: "",
    taskTitle: "",
    taskCategory: "Muncă" as "Muncă" | "Personal" | "Sănătate" | "Sistem",
    taskPriority: "medie" as "ridicată" | "medie" | "scăzută",
    reminderMinutes: 15,
    reminderTitle: "",
    targetView: "chat",
  });

  const openCreateModal = () => {
    setFormData({
      title: "",
      description: "",
      triggerPhrase: "",
      aliasesText: "",
      matchType: "contains",
      category: "Productivitate",
      actionType: "composite",
      speakText: "",
      prompt: "",
      taskTitle: "",
      taskCategory: "Muncă",
      taskPriority: "medie",
      reminderMinutes: 15,
      reminderTitle: "",
      targetView: "chat",
    });
    setEditingCommand(null);
    setIsCreating(true);
  };

  const openEditModal = (cmd: CustomVoiceCommand) => {
    setFormData({
      title: cmd.title,
      description: cmd.description || "",
      triggerPhrase: cmd.triggerPhrase,
      aliasesText: (cmd.aliases || []).join(", "),
      matchType: cmd.matchType,
      category: cmd.category,
      actionType: cmd.action.type,
      speakText: cmd.action.payload.speakText || "",
      prompt: cmd.action.payload.prompt || "",
      taskTitle: cmd.action.payload.taskTitle || "",
      taskCategory: cmd.action.payload.taskCategory || "Muncă",
      taskPriority: cmd.action.payload.taskPriority || "medie",
      reminderMinutes: cmd.action.payload.reminderMinutes || 15,
      reminderTitle: cmd.action.payload.reminderTitle || "",
      targetView: cmd.action.payload.targetView || "chat",
    });
    setEditingCommand(cmd);
    setIsCreating(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title.trim() || !formData.triggerPhrase.trim()) return;

    const aliases = formData.aliasesText
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    const actionPayload: CustomVoiceCommand["action"]["payload"] = {};
    if (formData.speakText.trim()) actionPayload.speakText = formData.speakText.trim();
    if (formData.prompt.trim()) actionPayload.prompt = formData.prompt.trim();
    if (formData.taskTitle.trim()) {
      actionPayload.taskTitle = formData.taskTitle.trim();
      actionPayload.taskCategory = formData.taskCategory;
      actionPayload.taskPriority = formData.taskPriority;
    }
    if (formData.reminderTitle.trim() || formData.reminderMinutes > 0) {
      actionPayload.reminderMinutes = Number(formData.reminderMinutes) || 15;
      actionPayload.reminderTitle = formData.reminderTitle.trim() || `Memento: ${formData.title}`;
    }
    if (formData.targetView) actionPayload.targetView = formData.targetView;

    if (editingCommand) {
      onUpdateCommand({
        ...editingCommand,
        title: formData.title.trim(),
        description: formData.description.trim() || undefined,
        triggerPhrase: formData.triggerPhrase.trim(),
        aliases,
        matchType: formData.matchType,
        category: formData.category,
        action: {
          type: formData.actionType,
          payload: actionPayload,
        },
        updatedAt: new Date().toISOString(),
      });
    } else {
      onAddCommand({
        title: formData.title.trim(),
        description: formData.description.trim() || undefined,
        triggerPhrase: formData.triggerPhrase.trim(),
        aliases,
        matchType: formData.matchType,
        category: formData.category,
        action: {
          type: formData.actionType,
          payload: actionPayload,
        },
        active: true,
      });
    }

    setIsCreating(false);
    setEditingCommand(null);
  };

  // Filtered commands list
  const filteredCommands = useMemo(() => {
    return commands.filter((cmd) => {
      const matchesCategory = selectedCategory === "all" || cmd.category === selectedCategory;
      const q = searchQuery.toLowerCase().trim();
      if (!q) return matchesCategory;

      const inTitle = cmd.title.toLowerCase().includes(q);
      const inTrigger = cmd.triggerPhrase.toLowerCase().includes(q);
      const inAliases = (cmd.aliases || []).some((a) => a.toLowerCase().includes(q));
      const inDesc = (cmd.description || "").toLowerCase().includes(q);
      return matchesCategory && (inTitle || inTrigger || inAliases || inDesc);
    });
  }, [commands, searchQuery, selectedCategory]);

  // Total executions across all commands
  const totalExecutions = useMemo(() => {
    return commands.reduce((acc, c) => acc + (c.executionCount || 0), 0);
  }, [commands]);

  // Simulator Diagnostics
  const simulationDiagnostics = useMemo(() => {
    if (!simulatedInput.trim()) return null;
    return simulateVoiceCommandMatch(simulatedInput, commands);
  }, [simulatedInput, commands]);

  return (
    <div className="flex-1 w-full flex flex-col gap-6 py-4">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-purple-900/40 pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-500 flex items-center justify-center text-white shadow-md">
              <Mic className="w-4 h-4 text-white" />
            </div>
            <h2 className="text-xl font-bold text-white">Comenzi Vocale Personalizate</h2>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
              Active
            </span>
          </div>
          <p className="text-xs text-purple-300/70 mt-1">
            Creează propriile declanșatoare vocale în limba română și leagă-le direct de replici vocale, comenzi AI sau acțiuni operaționale.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowSimulator(!showSimulator)}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border flex items-center gap-1.5 transition-colors ${
              showSimulator
                ? "bg-purple-600 border-purple-500 text-white"
                : "bg-purple-950/60 border-purple-800/40 text-purple-200 hover:bg-purple-900/50"
            }`}
          >
            <Zap className="w-3.5 h-3.5 text-amber-300" />
            <span>{showSimulator ? "Ascunde simulatorul" : "Simulator vocal"}</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Adaugă comandă</span>
          </button>

          <button
            type="button"
            onClick={onBackHome}
            className="px-3 py-1.5 rounded-xl bg-purple-950/60 border border-purple-900/60 text-xs text-purple-300 hover:text-white hover:bg-purple-900/50 transition-colors"
          >
            Acasă
          </button>
        </div>
      </div>

      {/* KPI Stats Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-[#120f24] border border-purple-900/40 p-3.5 rounded-2xl flex items-center justify-between">
          <div>
            <p className="text-xs text-purple-300/70">Total comenzi</p>
            <p className="text-lg font-bold text-white mt-0.5">{commands.length}</p>
          </div>
          <div className="w-8 h-8 rounded-xl bg-purple-900/30 flex items-center justify-center text-purple-400">
            <Mic className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-[#120f24] border border-purple-900/40 p-3.5 rounded-2xl flex items-center justify-between">
          <div>
            <p className="text-xs text-purple-300/70">Comenzi active</p>
            <p className="text-lg font-bold text-emerald-400 mt-0.5">
              {commands.filter((c) => c.active).length}
            </p>
          </div>
          <div className="w-8 h-8 rounded-xl bg-emerald-950/30 flex items-center justify-center text-emerald-400">
            <CheckCircle2 className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-[#120f24] border border-purple-900/40 p-3.5 rounded-2xl flex items-center justify-between">
          <div>
            <p className="text-xs text-purple-300/70">Declanșări totale</p>
            <p className="text-lg font-bold text-purple-300 mt-0.5">{totalExecutions}</p>
          </div>
          <div className="w-8 h-8 rounded-xl bg-indigo-950/30 flex items-center justify-center text-indigo-400">
            <Zap className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-[#120f24] border border-purple-900/40 p-3.5 rounded-2xl flex items-center justify-between">
          <div>
            <p className="text-xs text-purple-300/70">Latență de răspuns</p>
            <p className="text-lg font-bold text-amber-300 mt-0.5">0 ms (Local)</p>
          </div>
          <div className="w-8 h-8 rounded-xl bg-amber-950/30 flex items-center justify-center text-amber-400">
            <Clock className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Real-time Voice Simulator Panel */}
      {showSimulator && (
        <section className="bg-gradient-to-br from-[#171233] to-[#120f28] border border-purple-600/40 p-5 rounded-2xl shadow-xl flex flex-col gap-4 animate-fadeIn">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-bold text-white">Simulator de Recunoaștere în Timp Real</h3>
            </div>
            <span className="text-xs text-purple-300/70">
              Scrie sau rostește o frază pentru a verifica ce comandă se declanșează
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <input
                type="text"
                aria-label="Frază de test pentru simulatorul vocal"
                value={simulatedInput}
                onChange={(e) => setSimulatedInput(e.target.value)}
                placeholder="Introdu o frază de test (ex: sunt la birou, pauză de cafea, scanează companii)..."
                className="w-full bg-[#0d0a1c] border border-purple-800/60 rounded-xl px-4 py-2.5 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 focus-visible:border-purple-400"
              />
              {simulatedInput && (
                <button
                  type="button"
                  onClick={() => setSimulatedInput("")}
                  className="absolute right-3 top-2.5 text-purple-400 hover:text-white text-xs"
                >
                  Golește
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSimulatedInput("sunt la birou")}
                className="px-2.5 py-1 rounded-lg bg-purple-950/60 border border-purple-800/40 text-xs text-purple-300 hover:text-white"
              >
                „sunt la birou”
              </button>
              <button
                type="button"
                onClick={() => setSimulatedInput("mod conferință")}
                className="px-2.5 py-1 rounded-lg bg-purple-950/60 border border-purple-800/40 text-xs text-purple-300 hover:text-white"
              >
                „mod conferință”
              </button>
              <button
                type="button"
                onClick={() => setSimulatedInput("iau o pauză")}
                className="px-2.5 py-1 rounded-lg bg-purple-950/60 border border-purple-800/40 text-xs text-purple-300 hover:text-white"
              >
                „iau o pauză”
              </button>
            </div>
          </div>

          {/* Simulation Output Card */}
          {simulationDiagnostics && (
            <div className="bg-[#0b0818] border border-purple-900/60 rounded-xl p-4 flex flex-col gap-3">
              {simulationDiagnostics.matchResult ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-emerald-950/30 border border-emerald-500/40 p-3.5 rounded-xl">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-emerald-700/30 border border-emerald-500/50 flex items-center justify-center shrink-0 text-emerald-300">
                      <CheckCircle2 className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white">
                          Potrivire identificată: {simulationDiagnostics.matchResult.command.title}
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-purple-900/60 text-purple-300">
                          {simulationDiagnostics.matchResult.matchType}
                        </span>
                      </div>
                      <p className="text-xs text-purple-300/80 mt-0.5">
                        Declanșator recunoscut: „<strong className="text-emerald-300">{simulationDiagnostics.matchResult.matchedPhrase}</strong>”
                      </p>
                      {simulationDiagnostics.matchResult.resolvedAction.payload.speakText && (
                        <p className="text-xs text-purple-200 mt-1 italic flex items-center gap-1.5">
                          <Volume2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                          <span>„{simulationDiagnostics.matchResult.resolvedAction.payload.speakText}”</span>
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onTestExecute(simulationDiagnostics.matchResult!.command)}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 self-end sm:self-center shrink-0 shadow-md transition-colors"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Lansează acum</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-amber-300/90 bg-amber-950/20 border border-amber-600/30 p-3 rounded-xl">
                  <HelpCircle className="w-4 h-4 shrink-0 text-amber-400" />
                  <span>
                    Nicio comandă personalizată nu a recunoscut fraza „{simulatedInput}”. Poți adăuga această frază ca declanșator sau alias mai jos.
                  </span>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Controls: Search, Category Filters, Reset Presets */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="flex items-center gap-2 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-purple-400" />
            <input
              type="text"
              aria-label="Caută comenzi vocale după nume, declanșator sau alias"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Caută după nume, declanșator sau alias..."
              className="w-full bg-[#120f24] border border-purple-900/60 rounded-xl pl-9 pr-4 py-2 text-xs text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-md">
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                selectedCategory === "all"
                  ? "bg-purple-600 text-white"
                  : "bg-purple-950/40 text-purple-300 hover:bg-purple-900/40"
              }`}
            >
              Toate ({commands.length})
            </button>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  selectedCategory === cat
                    ? "bg-purple-600 text-white"
                    : "bg-purple-950/40 text-purple-300 hover:bg-purple-900/40"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={onResetToDefaults}
          title="Reîncarcă șabloanele implicite de comenzi"
          className="px-3 py-1.5 rounded-xl bg-purple-950/40 border border-purple-900/50 hover:bg-purple-900/40 text-purple-300 hover:text-white text-xs flex items-center gap-1.5 self-start sm:self-auto shrink-0 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Șabloane recomandate</span>
        </button>
      </div>

      {/* Commands List Cards */}
      <div className="flex flex-col gap-3">
        {filteredCommands.length === 0 ? (
          <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-8 text-center flex flex-col items-center gap-2">
            <Mic className="w-8 h-8 text-purple-500/50" />
            <p className="text-sm font-semibold text-white">Nicio comandă găsită</p>
            <p className="text-xs text-purple-300/70 max-w-md">
              Nu există comenzi care să corespundă criteriilor de căutare. Creează una nouă sau reîncarcă șabloanele implicite.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-2 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Adaugă prima ta comandă</span>
            </button>
          </div>
        ) : (
          filteredCommands.map((cmd) => (
            <div
              key={cmd.id}
              className={`bg-[#120f24] border rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all ${
                cmd.active ? "border-purple-900/40 hover:border-purple-700/60" : "border-purple-950/30 opacity-60"
              }`}
            >
              <div className="flex items-start gap-3 flex-1 min-w-0">
                {/* Active Toggle Switch */}
                <button
                  type="button"
                  onClick={() => onToggleCommand(cmd.id)}
                  aria-label={`Comută comanda ${cmd.title}`}
                  aria-pressed={cmd.active}
                  className={`mt-1 w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 ${
                    cmd.active ? "bg-purple-600" : "bg-purple-950 border border-purple-800/40"
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white transition-transform ${
                      cmd.active ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>

                <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-sm font-bold text-white">{cmd.title}</h4>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-purple-900/40 text-purple-300 border border-purple-800/40">
                      {cmd.category}
                    </span>
                    <span className="text-xs font-mono px-1.5 py-0.5 rounded-md bg-[#1a1533] text-purple-400">
                      {cmd.matchType === "exact" ? "Exact" : cmd.matchType === "regex" ? "Regex" : "Conține"}
                    </span>
                    {cmd.executionCount > 0 && (
                      <span className="text-xs text-emerald-400 font-medium">
                        · Rulată de {cmd.executionCount} {cmd.executionCount === 1 ? "dată" : "ori"}
                      </span>
                    )}
                  </div>

                  {/* Trigger & Aliases */}
                  <div className="flex items-center gap-2 flex-wrap text-xs">
                    <span className="flex items-center gap-1 font-semibold text-purple-200 bg-purple-950/70 border border-purple-800/50 px-2.5 py-1 rounded-lg">
                      <Mic className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                      <span>„{cmd.triggerPhrase}”</span>
                    </span>

                    {cmd.aliases && cmd.aliases.length > 0 && (
                      <span className="text-purple-300/85 text-xs flex items-center gap-1">
                        sau {cmd.aliases.map((a) => `„${a}”`).join(", ")}
                      </span>
                    )}
                  </div>

                  {/* Action Description */}
                  <div className="text-xs text-purple-300/80 mt-1 flex flex-col gap-1">
                    {cmd.action.payload.speakText && (
                      <p className="flex items-center gap-1.5 text-purple-200">
                        <Volume2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                        <span>Răspuns: „{cmd.action.payload.speakText}”</span>
                      </p>
                    )}
                    {cmd.action.payload.prompt && (
                      <p className="flex items-center gap-1.5 text-purple-300/90 italic">
                        <MessageSquare className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                        <span>Prompt AI: „{cmd.action.payload.prompt}”</span>
                      </p>
                    )}
                    {cmd.action.payload.taskTitle && (
                      <p className="flex items-center gap-1.5 text-emerald-300/90">
                        <CheckSquare className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>Creează task: „{cmd.action.payload.taskTitle}”</span>
                      </p>
                    )}
                    {cmd.action.payload.reminderMinutes && (
                      <p className="flex items-center gap-1.5 text-amber-300/90">
                        <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>
                          Memento peste {cmd.action.payload.reminderMinutes} min: „{cmd.action.payload.reminderTitle}”
                        </span>
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2 self-end md:self-center shrink-0">
                <button
                  type="button"
                  onClick={() => onTestExecute(cmd)}
                  title="Execută comanda acum"
                  className="px-3 py-1.5 rounded-xl bg-purple-950/80 border border-purple-600/40 text-purple-200 hover:bg-purple-700 hover:text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors"
                >
                  <Play className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Testează</span>
                </button>

                <button
                  type="button"
                  onClick={() => openEditModal(cmd)}
                  title="Editează comanda"
                  className="p-2 rounded-xl text-purple-400 hover:text-white hover:bg-purple-900/50 transition-colors"
                >
                  <Edit2 className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => onDeleteCommand(cmd.id)}
                  title="Șterge comanda"
                  className="p-2 rounded-xl text-purple-500 hover:text-rose-400 hover:bg-rose-950/30 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Create / Edit Command Modal */}
      {isCreating && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="custom-voice-cmd-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-fadeIn"
        >
          <div className="bg-[#120f24] border border-purple-800/60 rounded-3xl p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl flex flex-col gap-5">
            <div className="flex items-center justify-between border-b border-purple-900/40 pb-3">
              <h3 id="custom-voice-cmd-modal-title" className="text-base font-bold text-white flex items-center gap-2">
                <Mic className="w-5 h-5 text-purple-300" />
                <span>{editingCommand ? "Editează Comanda Vocală" : "Creează Comandă Vocală Nouă"}</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsCreating(false)}
                className="text-purple-200 hover:text-white text-sm rounded-lg px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
              >
                Închide
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="flex flex-col gap-4">
              {/* Row 1: Title and Category */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="cvc-title" className="text-xs font-semibold text-purple-200">Nume Comandă *</label>
                  <input
                    id="cvc-title"
                    type="text"
                    required
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    placeholder="Ex: Mod Ședință, Sosire Birou"
                    className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 focus-visible:border-purple-400"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="cvc-category" className="text-xs font-semibold text-purple-200">Categorie</label>
                  <select
                    id="cvc-category"
                    aria-label="Categoria comenzii"
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value as any })}
                    className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Row 2: Trigger phrase & Match Type */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 flex flex-col gap-1.5">
                  <label htmlFor="cvc-trigger" className="text-xs font-semibold text-purple-200 flex items-center justify-between">
                    <span>Declanșator Vocal Principal *</span>
                    <span className="text-xs text-purple-200">Ce îi spui asistentului</span>
                  </label>
                  <input
                    id="cvc-trigger"
                    type="text"
                    required
                    value={formData.triggerPhrase}
                    onChange={(e) => setFormData({ ...formData, triggerPhrase: e.target.value })}
                    placeholder="Ex: sunt la birou (sau notă rapidă $1)"
                    className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 focus-visible:border-purple-400"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="cvc-match-type" className="text-xs font-semibold text-purple-200">Mod Potrivire</label>
                  <select
                    id="cvc-match-type"
                    aria-label="Tipul potrivirii"
                    value={formData.matchType}
                    onChange={(e) => setFormData({ ...formData, matchType: e.target.value as any })}
                    className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 py-2 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
                  >
                    <option value="contains">Conține fraza (Flexibil)</option>
                    <option value="exact">Potrivire exactă</option>
                    <option value="regex">Expresie regulată (Regex)</option>
                  </select>
                </div>
              </div>

              {/* Row 3: Aliases */}
              <div className="flex flex-col gap-1.5">
                <label htmlFor="cvc-aliases" className="text-xs font-semibold text-purple-200 flex items-center justify-between">
                  <span>Aliasuri alternative (opțional)</span>
                  <span className="text-xs text-purple-200">Separate prin virgulă</span>
                </label>
                <input
                  id="cvc-aliases"
                  type="text"
                  value={formData.aliasesText}
                  onChange={(e) => setFormData({ ...formData, aliasesText: e.target.value })}
                  placeholder="Ex: am ajuns la birou, intru la birou, gata de treabă"
                  className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
                />
              </div>

              {/* Action Configuration Card */}
              <div className="bg-[#181335] border border-purple-850/60 p-4 rounded-2xl flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-amber-300" />
                    Acțiuni Asociate Declanșatorului
                  </span>
                  <span className="text-xs text-purple-200">Poți combina răspuns vocal și prompt AI</span>
                </div>

                {/* Speak Text (TTS) */}
                <div className="flex flex-col gap-1">
                  <label htmlFor="cvc-speak-text" className="text-xs font-semibold text-purple-200 flex items-center gap-1">
                    <Volume2 className="w-3.5 h-3.5 text-purple-300" />
                    <span>Răspuns vocal imediat (TTS)</span>
                  </label>
                  <input
                    id="cvc-speak-text"
                    type="text"
                    value={formData.speakText}
                    onChange={(e) => setFormData({ ...formData, speakText: e.target.value })}
                    placeholder="Ex: Bună dimineața! Am activat modul birou."
                    className="bg-[#120f24] border border-purple-900/60 rounded-xl px-3.5 py-2 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
                  />
                </div>

                {/* AI Prompt to dispatch */}
                <div className="flex flex-col gap-1">
                  <label htmlFor="cvc-prompt" className="text-xs font-semibold text-purple-200 flex items-center gap-1">
                    <MessageSquare className="w-3.5 h-3.5 text-indigo-300" />
                    <span>Comandă AI către agent (Prompt executat automat)</span>
                  </label>
                  <textarea
                    id="cvc-prompt"
                    rows={2}
                    value={formData.prompt}
                    onChange={(e) => setFormData({ ...formData, prompt: e.target.value })}
                    placeholder="Ex: Fă-mi briefingul zilei și verifică sarcinile blocate."
                    className="bg-[#120f24] border border-purple-900/60 rounded-xl px-3.5 py-2 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 resize-none"
                  />
                </div>

                {/* Direct Task or Reminder */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-purple-900/30">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="cvc-task-title" className="text-xs font-semibold text-purple-200 flex items-center gap-1">
                      <CheckSquare className="w-3.5 h-3.5 text-emerald-300" />
                      <span>Creare automată sarcină</span>
                    </label>
                    <input
                      id="cvc-task-title"
                      type="text"
                      value={formData.taskTitle}
                      onChange={(e) => setFormData({ ...formData, taskTitle: e.target.value })}
                      placeholder="Titlu sarcină (ex: Urmărire partener)"
                      className="bg-[#120f24] border border-purple-900/60 rounded-xl px-3 py-1.5 text-xs text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="cvc-reminder-minutes" className="text-xs font-semibold text-purple-200 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-amber-300" />
                      <span>Memento automat (minute)</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="cvc-reminder-minutes"
                        aria-label="Peste câte minute"
                        type="number"
                        min={1}
                        max={1440}
                        value={formData.reminderMinutes}
                        onChange={(e) => setFormData({ ...formData, reminderMinutes: Number(e.target.value) })}
                        className="w-20 bg-[#120f24] border border-purple-900/60 rounded-xl px-3 py-1.5 text-xs text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
                      />
                      <input
                        id="cvc-reminder-title"
                        aria-label="Titlu memento"
                        type="text"
                        value={formData.reminderTitle}
                        onChange={(e) => setFormData({ ...formData, reminderTitle: e.target.value })}
                        placeholder="Titlu memento..."
                        className="flex-1 bg-[#120f24] border border-purple-900/60 rounded-xl px-3 py-1.5 text-xs text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
                      />
                    </div>
                  </div>
                </div>

                {/* Target Navigation View */}
                <div className="flex flex-col gap-1 pt-2 border-t border-purple-900/30">
                  <label htmlFor="cvc-target-view" className="text-xs font-semibold text-purple-200">
                    Navigare pe ecran (opțional)
                  </label>
                  <select
                    id="cvc-target-view"
                    aria-label="Ecranul care se deschide"
                    value={formData.targetView}
                    onChange={(e) => setFormData({ ...formData, targetView: e.target.value })}
                    className="bg-[#120f24] border border-purple-900/60 rounded-xl px-3 py-1.5 text-xs text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
                  >
                    <option value="chat">Tastatură opțională (Acasă)</option>
                    <option value="home">Acasă</option>
                    <option value="tasks">Sarcini</option>
                    <option value="routines">Rutine & Memento-uri</option>
                    <option value="hunter">AP Hunter (Companii Legea 448)</option>
                    <option value="memory">Memorie</option>
                  </select>
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-purple-900/40">
                <button
                  type="button"
                  onClick={() => setIsCreating(false)}
                  className="px-4 py-2 rounded-xl text-xs text-purple-300 hover:text-white"
                >
                  Anulează
                </button>

                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs shadow-md transition-colors"
                >
                  {editingCommand ? "Salvează modificările" : "Salvează comanda"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
