import React from "react";
import { MicOff, Radio, Sliders } from "lucide-react";

interface AmbientLiveBarProps {
  assistantName: string;
  voiceName: string;
  onVoiceChange: (voice: string) => void;
  liveActive: boolean;
  liveSpeaking: boolean;
  liveReply: string;
  micLevel: number;
  onStartLive: () => void;
  onStopLive: () => void;
}

const AVAILABLE_VOICES = [
  { id: "Charon", label: "Charon" },
  { id: "Puck", label: "Puck" },
  { id: "Kore", label: "Kore" },
  { id: "Fenrir", label: "Fenrir" },
  { id: "Aoede", label: "Aoede" },
];

export function AmbientLiveBar({
  assistantName,
  voiceName,
  onVoiceChange,
  liveActive,
  liveSpeaking,
  micLevel,
  onStopLive,
}: AmbientLiveBarProps) {
  // Keep Home and standby interface completely clean; render only when background Live session is active
  if (!liveActive) {
    return null;
  }

  return (
    <div className="w-full bg-[#120f24]/95 border-t border-purple-800/60 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-2xl backdrop-blur-xl sticky bottom-0 z-50">
      <div className="flex items-center gap-3">
        <div
          className="relative flex items-center justify-center w-9 h-9 rounded-full bg-gradient-to-tr from-purple-600 to-emerald-600 shadow-lg shadow-emerald-500/25 transition-transform duration-150"
          style={{ transform: `scale(${1 + Math.min(0.25, micLevel * 0.9)})` }}
        >
          <Radio className="w-4 h-4 text-white" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="font-bold text-white text-xs uppercase tracking-wide">
              {assistantName} Live ({voiceName})
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
              <span>{liveSpeaking ? "Răspunde..." : "Conversație activă"}</span>
            </span>
          </div>
        </div>
      </div>

      <div className="hidden md:flex items-center gap-1.5">
        <Sliders className="w-3.5 h-3.5 text-purple-400" />
        {AVAILABLE_VOICES.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => onVoiceChange(v.id)}
            className={`text-[11px] px-2.5 py-1 rounded-full border transition-all ${
              voiceName === v.id
                ? "bg-purple-600 border-purple-400 text-white font-semibold"
                : "bg-purple-950/40 border-purple-900 text-purple-300 hover:text-white"
            }`}
          >
            {v.label}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={onStopLive}
        className="px-3.5 py-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs flex items-center gap-1.5 shadow-md shadow-rose-900/40 transition-all"
      >
        <MicOff className="w-3.5 h-3.5" />
        <span>Oprește</span>
      </button>
    </div>
  );
}
