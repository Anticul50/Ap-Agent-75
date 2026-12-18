import React, { useEffect, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  Check,
  XCircle,
  Hand,
  Mic,
  Sliders,
  Eye,
  EyeOff,
  Sparkles,
} from "lucide-react";
import {
  LocalVisionEngine,
  type AssistiveGestureType,
  type GestureEvent,
  type VisionMotionMetrics,
} from "../lib/vision-local";

interface AssistiveGestureControllerProps {
  enabled: boolean;
  onToggleEnabled: () => void;
  onGesture: (event: GestureEvent) => void;
  compact?: boolean;
}

const GESTURE_BADGE_META: Record<
  AssistiveGestureType,
  { short: string; actionDesc: string; colorClass: string }
> = {
  NOD_YES: {
    short: "Aprobare",
    actionDesc: "Confirmă / Citește răspuns",
    colorClass: "bg-emerald-950/60 border-emerald-500/40 text-emerald-300",
  },
  SHAKE_NO: {
    short: "Refuz",
    actionDesc: "Oprește vocea / ascultarea",
    colorClass: "bg-rose-950/60 border-rose-500/40 text-rose-300",
  },
  WAVE_NEXT: {
    short: "Următor",
    actionDesc: "Comută modulul activ",
    colorClass: "bg-indigo-950/60 border-indigo-500/40 text-indigo-300",
  },
  HOLD_ACTIVATE: {
    short: "Activează",
    actionDesc: "Pornește / oprește microfon",
    colorClass: "bg-purple-950/60 border-purple-500/40 text-purple-300",
  },
};

export function AssistiveGestureController({
  enabled,
  onToggleEnabled,
  onGesture,
  compact = false,
}: AssistiveGestureControllerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const engineRef = useRef<LocalVisionEngine | null>(null);
  const onGestureRef = useRef(onGesture);
  onGestureRef.current = onGesture;

  const [sensitivity, setSensitivity] = useState(1.1);
  const [showPreview, setShowPreview] = useState(true);
  const [cameraError, setCameraError] = useState("");
  const [metrics, setMetrics] = useState<VisionMotionMetrics>({
    dx: 0,
    dy: 0,
    energy: 0,
    peripheralEnergy: 0,
    fps: 0,
  });
  const [recentGestures, setRecentGestures] = useState<GestureEvent[]>([]);

  useEffect(() => {
    if (!enabled) {
      engineRef.current?.stop();
      engineRef.current = null;
      setCameraError("");
      return;
    }

    const engine = new LocalVisionEngine({
      sensitivity,
      cooldownMs: 1700,
      onGesture: (ev) => {
        setRecentGestures((prev) => [ev, ...prev.slice(0, 4)]);
        onGestureRef.current(ev);
      },
      onMetrics: (m) => setMetrics(m),
      onError: (msg) => setCameraError(msg),
    });
    engineRef.current = engine;

    if (videoRef.current) {
      void engine.start(videoRef.current);
    }

    return () => {
      engine.stop();
      if (engineRef.current === engine) {
        engineRef.current = null;
      }
    };
  }, [enabled]);

  useEffect(() => {
    engineRef.current?.setSensitivity(sensitivity);
  }, [sensitivity]);

  if (!enabled) return null;

  const latest = recentGestures[0];

  return (
    <div
      className={`w-full ${
        compact ? "max-w-xl" : "max-w-2xl"
      } bg-[#120f24]/95 border border-purple-700/50 rounded-2xl p-4 shadow-xl shadow-purple-950/40 flex flex-col gap-3`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-purple-600/25 border border-purple-500/40 flex items-center justify-center text-purple-300">
            <Camera className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
              <span>Viziune Locală — Gesturi Asistive</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-950/70 border border-emerald-500/30 text-emerald-300">
                Canvas 64×48
              </span>
            </h3>
            <p className="text-[11px] text-purple-300/70">
              Control fără atingere și fără voce (cap &amp; mână) · {metrics.fps || 0} FPS
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="px-2.5 py-1.5 rounded-xl bg-[#1a1533] border border-purple-900/50 text-purple-300 hover:text-white text-[11px] flex items-center gap-1"
            title={showPreview ? "Ascunde previzualizarea video" : "Arată previzualizarea video"}
          >
            {showPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showPreview ? "Ascunde" : "Cameră"}</span>
          </button>
          <button
            type="button"
            onClick={onToggleEnabled}
            className="px-2.5 py-1.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-300 hover:text-white text-[11px] font-semibold flex items-center gap-1"
          >
            <CameraOff className="w-3.5 h-3.5" />
            <span>Oprește</span>
          </button>
        </div>
      </div>

      {/* Camera preview + Live Motion Telemetry */}
      <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr] gap-3 items-center">
        <div
          className={`relative rounded-xl overflow-hidden border border-purple-800/50 bg-black aspect-4/3 flex items-center justify-center ${
            showPreview ? "" : "hidden"
          }`}
        >
          <video
            ref={videoRef}
            playsInline
            muted
            className="w-full h-full object-cover scale-x-[-1]"
          />
          <div className="absolute inset-2 border border-purple-400/35 rounded-lg pointer-events-none" />
          {latest && (
            <span className="absolute bottom-1 left-1 right-1 text-center text-[10px] font-semibold bg-black/75 text-emerald-300 px-1.5 py-0.5 rounded truncate">
              {GESTURE_BADGE_META[latest.type].short} ({Math.round(latest.confidence * 100)}%)
            </span>
          )}
        </div>

        <div className="flex flex-col gap-2.5">
          {cameraError ? (
            <div className="p-2.5 rounded-xl bg-amber-950/40 border border-amber-500/30 text-amber-200 text-[11px]">
              {cameraError} Poți folosi butoanele rapide de calibrare de mai jos.
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2 text-[11px]">
              <div className="bg-[#181433] border border-purple-900/40 rounded-xl p-2">
                <div className="flex justify-between text-purple-300/70 mb-1">
                  <span>Orizontal</span>
                  <span className="font-mono">{metrics.dx.toFixed(2)}</span>
                </div>
                <div className="h-1.5 rounded-full bg-purple-950 overflow-hidden">
                  <div
                    className="h-full bg-indigo-400 transition-all duration-100"
                    style={{ width: `${Math.min(100, Math.abs(metrics.dx) * 100)}%` }}
                  />
                </div>
              </div>

              <div className="bg-[#181433] border border-purple-900/40 rounded-xl p-2">
                <div className="flex justify-between text-purple-300/70 mb-1">
                  <span>Vertical</span>
                  <span className="font-mono">{metrics.dy.toFixed(2)}</span>
                </div>
                <div className="h-1.5 rounded-full bg-purple-950 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-100"
                    style={{ width: `${Math.min(100, Math.abs(metrics.dy) * 100)}%` }}
                  />
                </div>
              </div>

              <div className="bg-[#181433] border border-purple-900/40 rounded-xl p-2">
                <div className="flex justify-between text-purple-300/70 mb-1">
                  <span>Energie</span>
                  <span className="font-mono">{Math.round(metrics.energy * 100)}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-purple-950 overflow-hidden">
                  <div
                    className="h-full bg-purple-400 transition-all duration-100"
                    style={{ width: `${Math.min(100, metrics.energy * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Sensitivity Control */}
          <div className="flex items-center gap-3 bg-[#181433] border border-purple-900/40 rounded-xl px-3 py-1.5">
            <Sliders className="w-3.5 h-3.5 text-purple-400 shrink-0" />
            <span className="text-[11px] text-purple-200 whitespace-nowrap">Sensibilitate</span>
            <input aria-label="Sensibilitatea gesturilor"
              type="range"
              min="0.5"
              max="2.0"
              step="0.1"
              value={sensitivity}
              onChange={(e) => setSensitivity(parseFloat(e.target.value))}
              className="flex-1 accent-purple-500 h-1.5"
            />
            <span className="text-[11px] font-mono text-purple-300 w-8 text-right">
              {sensitivity.toFixed(1)}x
            </span>
          </div>
        </div>
      </div>

      {/* Calibration / Quick Trigger Gesture Controls */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => engineRef.current?.triggerGesture("NOD_YES")}
          className="p-2 rounded-xl bg-[#181433] hover:bg-emerald-950/40 border border-purple-900/50 hover:border-emerald-500/40 text-left transition-colors"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
            <Check className="w-3.5 h-3.5" />
            <span>Aprobare (Da)</span>
          </div>
          <p className="text-[10px] text-purple-300/70 mt-0.5">Citește ultimul răspuns</p>
        </button>

        <button
          type="button"
          onClick={() => engineRef.current?.triggerGesture("SHAKE_NO")}
          className="p-2 rounded-xl bg-[#181433] hover:bg-rose-950/40 border border-purple-900/50 hover:border-rose-500/40 text-left transition-colors"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-300">
            <XCircle className="w-3.5 h-3.5" />
            <span>Refuz (Nu)</span>
          </div>
          <p className="text-[10px] text-purple-300/70 mt-0.5">Oprește vocea / audio</p>
        </button>

        <button
          type="button"
          onClick={() => engineRef.current?.triggerGesture("WAVE_NEXT")}
          className="p-2 rounded-xl bg-[#181433] hover:bg-indigo-950/40 border border-purple-900/50 hover:border-indigo-500/40 text-left transition-colors"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-300">
            <Hand className="w-3.5 h-3.5" />
            <span>Gest Mână</span>
          </div>
          <p className="text-[10px] text-purple-300/70 mt-0.5">Următorul modul</p>
        </button>

        <button
          type="button"
          onClick={() => engineRef.current?.triggerGesture("HOLD_ACTIVATE")}
          className="p-2 rounded-xl bg-[#181433] hover:bg-purple-950/40 border border-purple-900/50 hover:border-purple-500/40 text-left transition-colors"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-purple-300">
            <Mic className="w-3.5 h-3.5" />
            <span>Focalizare</span>
          </div>
          <p className="text-[10px] text-purple-300/70 mt-0.5">Activează microfon</p>
        </button>
      </div>

      {/* Recent Gestures */}
      {recentGestures.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-purple-900/30">
          <Sparkles className="w-3 h-3 text-purple-400" />
          <span className="text-[10px] text-purple-300/70">Ultimele gesturi:</span>
          {recentGestures.slice(0, 3).map((g, i) => (
            <span
              key={`${g.timestamp}-${i}`}
              className={`text-[10px] px-2 py-0.5 rounded-full border ${
                GESTURE_BADGE_META[g.type].colorClass
              }`}
            >
              {GESTURE_BADGE_META[g.type].short} · {g.timestamp}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
