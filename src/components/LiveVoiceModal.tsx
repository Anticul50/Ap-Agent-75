import React from "react";
import { Mic, MicOff, Radio, Volume2, X, Sparkles, Sliders } from "lucide-react";

interface LiveVoiceModalProps {
  assistantName: string;
  voiceName: string;
  onVoiceChange: (voice: string) => void;
  liveActive: boolean;
  liveSpeaking: boolean;
  liveReply: string;
  micLevel: number;
  onStartLive: () => void;
  onStopLive: () => void;
  onClose: () => void;
}

const AVAILABLE_VOICES = [
  { id: "Charon", label: "Charon (Baritonal Calm)" },
  { id: "Puck", label: "Puck (Dinamic & Clar)" },
  { id: "Kore", label: "Kore (Sopran Cald)" },
  { id: "Fenrir", label: "Fenrir (Autoritar & Profund)" },
  { id: "Aoede", label: "Aoede (Serafici & Melodios)" },
];

export function LiveVoiceModal({
  assistantName,
  voiceName,
  onVoiceChange,
  liveActive,
  liveSpeaking,
  liveReply,
  micLevel,
  onStartLive,
  onStopLive,
  onClose,
}: LiveVoiceModalProps) {
  return (
    <div className="fixed inset-0 z-50 bg-[#07050f]/92 backdrop-blur-xl flex flex-col items-center justify-between p-6 animate-fadeIn">
      {/* Top Bar */}
      <div className="w-full max-w-2xl flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-3 h-3 rounded-full bg-emerald-500 animate-ping"></div>
          <span className="text-sm font-bold tracking-wider text-purple-200 uppercase">
            {assistantName} · Sesiune Live Real-Time (Gemini 4)
          </span>
        </div>
        <button
          onClick={() => {
            onStopLive();
            onClose();
          }}
          className="p-2.5 rounded-full bg-purple-950/60 border border-purple-500/30 text-purple-300 hover:text-white transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Voice Selector Bar */}
      <div className="w-full max-w-xl flex flex-col items-center gap-2 my-2">
        <span className="text-[11px] text-purple-300/80 flex items-center gap-1 font-medium">
          <Sliders className="w-3.5 h-3.5 text-purple-400" />
          <span>Profil vocal activ (Gemini Live)</span>
        </span>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {AVAILABLE_VOICES.map((v) => (
            <button
              key={v.id}
              onClick={() => {
                if (liveActive) {
                  onStopLive();
                }
                onVoiceChange(v.id);
              }}
              className={`text-xs px-3 py-1.5 rounded-full border transition-all ${
                voiceName === v.id
                  ? "bg-purple-600 border-purple-400 text-white font-semibold shadow-md shadow-purple-600/30"
                  : "bg-[#15102a]/80 border-purple-900/50 text-purple-300 hover:text-white"
              }`}
            >
              {v.id}
            </button>
          ))}
        </div>
      </div>

      {/* Center Visualizer Orb */}
      <div className="flex flex-col items-center justify-center gap-6 my-auto">
        <div className="relative flex items-center justify-center">
          {/* Outer Pulse Rings */}
          <div
            className="absolute rounded-full transition-all duration-150 border border-purple-500/40"
            style={{
              width: `${180 + micLevel * 180 + (liveSpeaking ? 60 : 0)}px`,
              height: `${180 + micLevel * 180 + (liveSpeaking ? 60 : 0)}px`,
              opacity: 0.4 + micLevel * 0.6,
            }}
          ></div>
          <div
            className="absolute rounded-full transition-all duration-200 bg-purple-600/20 blur-xl"
            style={{
              width: `${220 + micLevel * 120}px`,
              height: `${220 + micLevel * 120}px`,
            }}
          ></div>

          {/* Core Orb Button */}
          <button
            onClick={liveActive ? onStopLive : onStartLive}
            className={`relative z-10 w-36 h-36 rounded-full flex flex-col items-center justify-center gap-2 shadow-2xl transition-all transform hover:scale-105 active:scale-95 ${
              liveActive
                ? "bg-gradient-to-tr from-purple-700 via-indigo-600 to-emerald-600 text-white border-2 border-emerald-400 shadow-purple-500/50 animate-pulse"
                : "bg-gradient-to-tr from-purple-900 to-indigo-900 text-purple-200 border border-purple-500/30"
            }`}
          >
            {liveActive ? (
              <>
                <Radio className="w-10 h-10 animate-bounce text-emerald-300" />
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-200">
                  {liveSpeaking ? "Vorbește..." : "Ascultă..."}
                </span>
              </>
            ) : (
              <>
                <Mic className="w-10 h-10 text-purple-300" />
                <span className="text-xs font-bold uppercase tracking-wider">Porniți Live</span>
              </>
            )}
          </button>
        </div>

        {/* Live Status / Transcript Text */}
        <div className="max-w-md text-center flex flex-col gap-2">
          <p className="text-sm font-medium text-purple-300">
            {liveActive
              ? liveSpeaking
                ? `${assistantName} (${voiceName}) vă răspunde în timp real...`
                : "Microfon activ. Vorbiți natural, asistentul vă ascultă și vă răspunde instantaneu."
              : "Apăsați butonul central pentru a iniția o conversație vocală fluidă, în regim de directori operațional."}
          </p>
          {liveReply && (
            <div className="bg-[#15102a]/80 border border-purple-900/50 p-4 rounded-2xl text-sm text-purple-100 leading-relaxed backdrop-blur-md shadow-lg">
              {liveReply}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Controls */}
      <div className="w-full max-w-md flex items-center justify-center gap-4">
        {liveActive ? (
          <button
            onClick={onStopLive}
            className="flex-1 py-3.5 px-6 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-rose-900/40 transition-all"
          >
            <MicOff className="w-4 h-4" />
            <span>Încheie Sesiunea Live</span>
          </button>
        ) : (
          <button
            onClick={onStartLive}
            className="flex-1 py-3.5 px-6 rounded-2xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-purple-900/40 transition-all"
          >
            <Sparkles className="w-4 h-4" />
            <span>Porniți Asistentul Live</span>
          </button>
        )}
      </div>
    </div>
  );
}
