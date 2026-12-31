import React from "react";
import {
  Volume2,
  Mic,
  MicOff,
  Radio,
  Sliders,
  Moon,
  BatteryCharging,
  CheckCircle2,
  Headphones,
  Sparkles,
  Zap
} from "lucide-react";
import { VoiceDiagnostics } from "./VoiceDiagnostics";
import type { VoiceEngineMode } from "../voice-hybrid/voice-mode";

export interface VoiceSettingsPanelProps {
  voiceEngine?: VoiceEngineMode;
  onVoiceEngineChange?: (engine: VoiceEngineMode) => void;
  voiceName: string;
  onVoiceChange: (voice: string) => void;
  voiceSpeed: number;
  onVoiceSpeedChange: (speed: number) => void;
  autoSpeak: boolean;
  onAutoSpeakChange: (val: boolean) => void;
  bargeIn: boolean;
  onBargeInChange: (val: boolean) => void;
  continuousConversation: boolean;
  onContinuousConversationToggle: () => void;
  wakeWordEnabled: boolean;
  onWakeWordToggle: () => void;
  voiceLiveOnly?: boolean;
  bgListen: {
    enabled: boolean;
    quietFrom: string;
    quietTo: string;
  };
  onBgListenChange: (val: { enabled: boolean; quietFrom: string; quietTo: string }) => void;
  bgState?: "listening" | "paused" | "quiet" | "starting" | "error" | "off" | string;
  platform?: "android" | "desktop" | "web";
  onOpenBatterySettings?: () => void;
}

const VOICE_PROFILES = [
  {
    id: "Charon",
    name: "Charon",
    tone: "Calm & Profund",
    desc: "Timbru sobru și autoritar, ideal pentru sinteze executive și rapoarte de afaceri.",
    badge: "Executiv",
  },
  {
    id: "Fenrir",
    name: "Fenrir",
    tone: "Ferm & Analitic",
    desc: "Dicție precisă și calculată, excelent pentru audituri, date financiare și licitații.",
    badge: "Analitic",
  },
  {
    id: "Puck",
    name: "Puck",
    tone: "Energic & Direct",
    desc: "Cadenta dinamică pentru sarcini rapide, alerte operative și promptitudine decizională.",
    badge: "Agil",
  },
  {
    id: "Kore",
    name: "Kore",
    tone: "Clar & Melodic",
    desc: "Voce feminină limpede și prietenoasă, echilibrată pentru asistență zilnică.",
    badge: "Echilibrat",
  },
  {
    id: "Zephyr",
    name: "Zephyr",
    tone: "Cald & Profesional",
    desc: "Tonalitate naturală, recomandată pentru conversații lungi și sesiuni strategice.",
    badge: "Natural",
  },
];

export function VoiceSettingsPanel({
  voiceEngine = "local",
  onVoiceEngineChange,
  voiceName,
  onVoiceChange,
  voiceSpeed,
  onVoiceSpeedChange,
  autoSpeak,
  onAutoSpeakChange,
  bargeIn,
  onBargeInChange,
  continuousConversation,
  onContinuousConversationToggle,
  wakeWordEnabled,
  onWakeWordToggle,
  voiceLiveOnly = false,
  bgListen,
  onBgListenChange,
  bgState = "off",
  platform = "web",
  onOpenBatterySettings,
}: VoiceSettingsPanelProps) {
  return (
    <div className="flex flex-col gap-6">
      {/* 0. Selector motor vocal principal: Vocea locală vs Gemini Live */}
      {!voiceLiveOnly && onVoiceEngineChange && (
        <div className="bg-[#120f24] border border-purple-900/40 p-5 rounded-2xl flex flex-col gap-3">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Mic className="w-5 h-5 text-emerald-400" />
              <span>Motor vocal principal (butonul central de microfon)</span>
            </h3>
            <p className="text-xs text-purple-200 mt-0.5">
              Alege ce motor pornește când apeși cercul de vorbire. Poți comuta oricând între vocea locală și Gemini Live.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Motor vocal principal">
            <button
              type="button"
              role="radio"
              aria-checked={voiceEngine === "local"}
              onClick={() => onVoiceEngineChange("local")}
              className={`min-h-[68px] p-4 rounded-xl border text-left flex items-start justify-between gap-3 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 ${
                voiceEngine === "local"
                  ? "bg-emerald-950/50 border-emerald-400 ring-2 ring-emerald-500/30"
                  : "bg-[#181330] border-purple-900/40 hover:border-purple-700/60"
              }`}
            >
              <div>
                <span className="text-sm font-bold text-white block">Vocea locală (Mihai + Whisper)</span>
                <span className="text-xs text-purple-200 block mt-1">
                  Gratuită, nu consumă cota zilnică Gemini Live. Cu rezervă pe browser dacă modelul se descarcă.
                </span>
              </div>
              {voiceEngine === "local" ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <div className="w-5 h-5 rounded-full border border-purple-600 shrink-0 mt-0.5" />
              )}
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={voiceEngine === "live"}
              onClick={() => onVoiceEngineChange("live")}
              className={`min-h-[68px] p-4 rounded-xl border text-left flex items-start justify-between gap-3 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 ${
                voiceEngine === "live"
                  ? "bg-purple-950/60 border-purple-400 ring-2 ring-purple-500/40"
                  : "bg-[#181330] border-purple-900/40 hover:border-purple-700/60"
              }`}
            >
              <div>
                <span className="text-sm font-bold text-white block">Gemini Live (cloud)</span>
                <span className="text-xs text-purple-200 block mt-1">
                  Dialog bidirecțional în cloud (limitat la 10 minute/zi din cota zilnică).
                </span>
              </div>
              {voiceEngine === "live" ? (
                <CheckCircle2 className="w-5 h-5 text-purple-300 shrink-0 mt-0.5" />
              ) : (
                <div className="w-5 h-5 rounded-full border border-purple-600 shrink-0 mt-0.5" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* 1. Casete de selecție profil voce (TTS) */}
      <div className="bg-[#120f24] border border-purple-900/40 p-5 rounded-2xl flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Headphones className="w-5 h-5 text-purple-400" />
              <span>Profil voce sinteză vocală (TTS)</span>
            </h3>
            <p className="text-xs text-purple-200">
              Alege timbrul și personalitatea asistentului pentru redarea răspunsurilor și a briefingurilor audio.
            </p>
          </div>
          <span className="hidden sm:inline-block px-2.5 py-1 text-xs font-semibold rounded-lg bg-purple-900/40 text-purple-200 border border-purple-800/50">
            {voiceName} activ
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
          {VOICE_PROFILES.map((voice) => {
            const isSelected = voiceName === voice.id;
            return (
              <button
                key={voice.id}
                type="button"
                onClick={() => onVoiceChange(voice.id)}
                className={`p-3 sm:p-4 rounded-xl border text-left flex flex-col justify-between transition-all min-h-[96px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 ${
                  isSelected
                    ? "bg-purple-950/60 border-purple-400 ring-2 ring-purple-500/40 shadow-lg shadow-purple-900/20"
                    : "bg-[#181330] border-purple-900/40 hover:border-purple-700/60 hover:bg-[#1f183d]"
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs sm:text-sm font-bold text-white truncate">{voice.name}</span>
                      <span className="text-xs font-semibold uppercase tracking-wider text-purple-200 px-1.5 py-0.5 rounded bg-purple-900/50 border border-purple-800/40">
                        {voice.badge}
                      </span>
                    </div>
                    <span className="text-xs font-medium text-purple-200 block mt-0.5 truncate">{voice.tone}</span>
                  </div>
                  {isSelected ? (
                    <CheckCircle2 className="w-4 h-4 text-purple-200 shrink-0 mt-0.5" />
                  ) : (
                    <div className="w-4 h-4 rounded-full border border-purple-600 shrink-0 mt-0.5" />
                  )}
                </div>
                <p className="text-xs text-purple-100 mt-1.5 sm:mt-2 line-clamp-2 leading-relaxed">
                  {voice.desc}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Casetă de viteză redare vocală */}
      <div className="bg-[#120f24] border border-purple-900/40 p-5 rounded-2xl flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-purple-400" />
            <h3 className="text-sm font-bold text-white">Viteză de redare vocală</h3>
          </div>
          <span className="text-sm font-bold text-purple-300 font-mono tabular-nums bg-purple-950/60 px-3 py-1 rounded-lg border border-purple-800/50">
            {voiceSpeed.toFixed(1)}x
          </span>
        </div>

        <div className="flex flex-col gap-3">
          <input
            type="range"
            aria-label="Viteză redare vocală"
            min="0.7"
            max="1.6"
            step="0.1"
            value={voiceSpeed}
            onChange={(e) => onVoiceSpeedChange(parseFloat(e.target.value))}
            className="accent-purple-500 h-2 bg-[#1a1533] rounded-lg cursor-pointer w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
          />

          {/* Preset buttons */}
          <div className="grid grid-cols-4 gap-2">
            {[
              { val: 0.8, label: "0.8x Lent" },
              { val: 1.0, label: "1.0x Normal" },
              { val: 1.2, label: "1.2x Rapid" },
              { val: 1.4, label: "1.4x Turbo" },
            ].map((preset) => (
              <button
                key={preset.val}
                type="button"
                onClick={() => onVoiceSpeedChange(preset.val)}
                className={`py-2 px-3 text-xs rounded-xl font-medium border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 ${
                  Math.abs(voiceSpeed - preset.val) < 0.05
                    ? "bg-purple-600 border-purple-400 text-white shadow-sm"
                    : "bg-[#181330] border-purple-900/40 text-purple-100 hover:border-purple-700"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 3. Diagnostic audio server */}
      <div className="bg-[#120f24] border border-purple-900/40 p-5 rounded-2xl">
        <VoiceDiagnostics />
      </div>

      {/* Notificare Gemini Live Only dacă e cazul */}
      {voiceLiveOnly && (
        <div className="p-4 bg-amber-950/40 border border-amber-500/40 rounded-2xl text-xs text-amber-200 flex items-start gap-3">
          <Sparkles className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold block text-sm mb-1">Mod Gemini Live activ exclusiv</span>
            Comunicați direct prin canalul bidirecțional Gemini Live. Ascultarea în fundal, sinteza Piper Mihai și trezirea fără mâini sunt comutate în mod Live audio.
          </div>
        </div>
      )}

      {/* 4. Casete de control comportament vocal (2x2 grid) */}
      {!voiceLiveOnly && (
        <div className="bg-[#120f24] border border-purple-900/40 p-5 rounded-2xl flex flex-col gap-4">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Zap className="w-5 h-5 text-purple-400" />
              <span>Interacțiune vocală & flux de conversație</span>
            </h3>
            <p className="text-xs text-purple-200">
              Personalizează modul în care agentul ascultă, răspunde și permite întreruperi spontane.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
            {/* Casetă 1: Răspuns vocal automat */}
            <div className="p-3 sm:p-4 rounded-xl border bg-[#181330] border-purple-900/40 flex flex-col justify-between gap-2.5">
              <div className="flex items-start justify-between gap-1.5">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 sm:p-2 rounded-lg bg-purple-900/40 text-purple-200 shrink-0">
                    <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs sm:text-sm font-semibold text-white leading-tight">Răspuns vocal</h4>
                    <span className="text-xs text-purple-200">TTS automat</span>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    aria-label="Răspuns vocal automat"
                    checked={autoSpeak}
                    onChange={(e) => onAutoSpeakChange(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-9 sm:w-11 h-5 sm:h-6 bg-[#0e0b1c] peer-focus-visible:ring-2 peer-focus-visible:ring-purple-300 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[#181330] rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 sm:after:h-5 after:w-4 sm:after:w-5 after:transition-all peer-checked:bg-purple-600 border border-purple-800"></div>
                </label>
              </div>
              <p className="text-xs text-purple-100 leading-relaxed line-clamp-3 sm:line-clamp-none">
                Asistentul rostește automat fiecare răspuns generat în chat fără să fie nevoie de click manual.
              </p>
            </div>

            {/* Casetă 2: Întrerupere vocală (Barge-in) */}
            <div className="p-3 sm:p-4 rounded-xl border bg-[#181330] border-purple-900/40 flex flex-col justify-between gap-2.5">
              <div className="flex items-start justify-between gap-1.5">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 sm:p-2 rounded-lg bg-purple-900/40 text-purple-200 shrink-0">
                    <Radio className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs sm:text-sm font-semibold text-white leading-tight">Întrerupere</h4>
                    <span className="text-xs text-purple-200">Barge-in</span>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    aria-label="Întrerupere vocală (Barge-in)"
                    checked={bargeIn}
                    onChange={(e) => onBargeInChange(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-9 sm:w-11 h-5 sm:h-6 bg-[#0e0b1c] peer-focus-visible:ring-2 peer-focus-visible:ring-purple-300 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[#181330] rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 sm:after:h-5 after:w-4 sm:after:w-5 after:transition-all peer-checked:bg-purple-600 border border-purple-800"></div>
                </label>
              </div>
              <p className="text-xs text-purple-100 leading-relaxed line-clamp-3 sm:line-clamp-none">
                Când începi să vorbești peste asistent, acesta se oprește instant și te ascultă.
              </p>
            </div>

            {/* Casetă 3: Conversație continuă */}
            <div className="p-3 sm:p-4 rounded-xl border bg-[#181330] border-purple-900/40 flex flex-col justify-between gap-2.5">
              <div className="flex items-start justify-between gap-1.5">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 sm:p-2 rounded-lg bg-purple-900/40 text-purple-200 shrink-0">
                    <Mic className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs sm:text-sm font-semibold text-white leading-tight">Continuu</h4>
                    <span className="text-xs text-purple-200">Reascultare</span>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    aria-label="Conversație continuă"
                    checked={continuousConversation}
                    onChange={onContinuousConversationToggle}
                    className="sr-only peer"
                  />
                  <div className="w-9 sm:w-11 h-5 sm:h-6 bg-[#0e0b1c] peer-focus-visible:ring-2 peer-focus-visible:ring-purple-300 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[#181330] rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 sm:after:h-5 after:w-4 sm:after:w-5 after:transition-all peer-checked:bg-purple-600 border border-purple-800"></div>
                </label>
              </div>
              <p className="text-xs text-purple-100 leading-relaxed line-clamp-3 sm:line-clamp-none">
                Deschide automat microfonul după fiecare replică finalizată de asistent pentru dialog cursiv.
              </p>
            </div>

            {/* Casetă 4: Activare vocală hands-free */}
            <div className="p-3 sm:p-4 rounded-xl border bg-[#181330] border-purple-900/40 flex flex-col justify-between gap-2.5">
              <div className="flex items-start justify-between gap-1.5">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 sm:p-2 rounded-lg bg-purple-900/40 text-purple-200 shrink-0">
                    <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs sm:text-sm font-semibold text-white leading-tight">Hands-free</h4>
                    <span className="text-xs text-purple-200">Wake-word</span>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    aria-label="Activare vocală hands-free"
                    checked={wakeWordEnabled}
                    onChange={onWakeWordToggle}
                    className="sr-only peer"
                  />
                  <div className="w-9 sm:w-11 h-5 sm:h-6 bg-[#0e0b1c] peer-focus-visible:ring-2 peer-focus-visible:ring-purple-300 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[#181330] rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 sm:after:h-5 after:w-4 sm:after:w-5 after:transition-all peer-checked:bg-purple-600 border border-purple-800"></div>
                </label>
              </div>
              <p className="text-xs text-purple-100 leading-relaxed line-clamp-3 sm:line-clamp-none">
                Pornire automată prin comandă vocală directă fără atingerea ecranului.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 5. Casetă ascultare în fundal */}
      {!voiceLiveOnly && (
        <div className="bg-[#120f24] border border-purple-900/40 p-4 sm:p-5 rounded-2xl flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <Radio className="w-4 h-4 sm:w-5 sm:h-5 text-purple-300" />
                <span>Ascultare permanentă în fundal: „Agent, …”</span>
              </h3>
              <p className="text-xs text-purple-200 mt-0.5">
                Răspunde când spui formula „Agent” urmată de comanda ta (de ex. „Agent, ce am programat azi?”).
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                aria-label="Ascultare permanentă în fundal"
                checked={bgListen.enabled}
                onChange={(e) => onBgListenChange({ ...bgListen, enabled: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-9 sm:w-11 h-5 sm:h-6 bg-[#0e0b1c] peer-focus-visible:ring-2 peer-focus-visible:ring-purple-300 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[#120f24] rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 sm:after:h-5 after:w-4 sm:after:w-5 after:transition-all peer-checked:bg-purple-600 border border-purple-800"></div>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
            {/* Interval de liniște */}
            <div className="p-3.5 rounded-xl border bg-[#181330] border-purple-900/40 flex flex-col gap-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <Moon className="w-4 h-4 text-indigo-300" />
                <span>Interval de liniște (nu ascultă noaptea)</span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <div className="flex-1 flex flex-col gap-1">
                  <span className="text-xs text-purple-200">De la ora</span>
                  <input
                    type="time"
                    aria-label="Începutul intervalului de liniște"
                    value={bgListen.quietFrom}
                    onChange={(e) => onBgListenChange({ ...bgListen, quietFrom: e.target.value })}
                    className="bg-[#0e0b1c] border border-purple-800/60 rounded-lg px-3 py-2 text-sm text-white font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
                  />
                </div>
                <div className="flex-1 flex flex-col gap-1">
                  <span className="text-xs text-purple-200">Până la ora</span>
                  <input
                    type="time"
                    aria-label="Sfârșitul intervalului de liniște"
                    value={bgListen.quietTo}
                    onChange={(e) => onBgListenChange({ ...bgListen, quietTo: e.target.value })}
                    className="bg-[#0e0b1c] border border-purple-800/60 rounded-lg px-3 py-2 text-sm text-white font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
                  />
                </div>
              </div>
            </div>

            {/* Stare curentă */}
            <div className="p-3.5 rounded-xl border bg-[#181330] border-purple-900/40 flex flex-col justify-between gap-2">
              <span className="text-xs font-semibold text-white">Stare serviciu fundal</span>
              <div className="flex items-center gap-2">
                <div className={`w-2.5 h-2.5 rounded-full ${
                  bgState === "listening" ? "bg-emerald-400 ring-2 ring-emerald-500/30" :
                  bgState === "paused" ? "bg-amber-400" :
                  bgState === "quiet" ? "bg-indigo-400" :
                  bgState === "starting" ? "bg-purple-400 animate-pulse" :
                  bgState === "error" ? "bg-red-400" : "bg-slate-600"
                }`} />
                <span className="text-xs font-medium text-purple-100">
                  {bgState === "listening"
                    ? "Activ · Ascultă apelarea «Agent»"
                    : bgState === "paused"
                    ? "În pauză · Conversație activă"
                    : bgState === "quiet"
                    ? "Interval de liniște activ"
                    : bgState === "starting"
                    ? "Pornire serviciu..."
                    : bgState === "error"
                    ? "Eroare inițializare"
                    : "Serviciu oprit"}
                </span>
              </div>
              <p className="text-xs text-purple-200 leading-relaxed">
                {platform === "android"
                  ? "Rulează și cu ecranul stins sau în background. Afișează notificare discretă."
                  : platform === "desktop"
                  ? "Rulează cât timp aplicația de desktop este deschisă în bară."
                  : "În browser rulează cât timp fila este deschisă în fundal."}
              </p>
            </div>
          </div>

          {platform === "android" && onOpenBatterySettings && (
            <button
              type="button"
              onClick={onOpenBatterySettings}
              className="self-start flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#181330] border border-purple-800/60 text-xs font-medium text-purple-100 hover:border-purple-500 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
            >
              <BatteryCharging className="w-4 h-4 text-purple-400" />
              <span>Configurează rularea fără restricții de baterie (Android)</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
