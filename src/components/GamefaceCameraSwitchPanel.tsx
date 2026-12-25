import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Camera, MousePointer2, OctagonX } from "lucide-react";
import { getMediaPipeFaceLandmarker } from "../lib/google-web-ai-engines";

type ClickGesture = "smile" | "mouth_open" | "blink_left" | "blink_right" | "brow_raise";

const GESTURE_LABELS: Record<ClickGesture, string> = {
  smile: "Zâmbet",
  mouth_open: "Deschiderea gurii",
  blink_left: "Clipește cu ochiul stâng",
  blink_right: "Clipește cu ochiul drept",
  brow_raise: "Ridicarea sprâncenelor",
};

function readGestureScore(blendshapes: Array<{ categoryName: string; score: number }>, gesture: ClickGesture): number {
  const byName = (name: string) => Number(blendshapes.find((b) => b.categoryName === name)?.score || 0);
  if (gesture === "smile") return Math.max(byName("mouthSmileLeft"), byName("mouthSmileRight"));
  if (gesture === "mouth_open") return byName("jawOpen");
  if (gesture === "blink_left") return byName("eyeBlinkLeft");
  if (gesture === "blink_right") return byName("eyeBlinkRight");
  return byName("browInnerUp");
}

export function GamefaceCameraSwitchPanel() {
  const [active, setActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gesture, setGesture] = useState<ClickGesture>("mouth_open");
  const [sensitivity, setSensitivity] = useState("2.4");
  const [threshold, setThreshold] = useState("0.55");
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [clicksCount, setClicksCount] = useState(0);
  const [lastGestureScore, setLastGestureScore] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const landmarkerRef = useRef<any>(null);
  const lastClickAtRef = useRef(0);
  const gestureRef = useRef<ClickGesture>(gesture);
  const sensitivityRef = useRef(Number(sensitivity) || 2.4);
  const thresholdRef = useRef(Number(threshold) || 0.55);

  useEffect(() => {
    gestureRef.current = gesture;
  }, [gesture]);
  useEffect(() => {
    sensitivityRef.current = Math.max(0.8, Math.min(6, Number(sensitivity) || 2.4));
  }, [sensitivity]);
  useEffect(() => {
    thresholdRef.current = Math.max(0.25, Math.min(0.95, Number(threshold) || 0.55));
  }, [threshold]);

  const stopGameface = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setActive(false);
    setStarting(false);
    setCursor(null);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && active) {
        stopGameface();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      stopGameface();
    };
  }, [active, stopGameface]);

  const startGameface = async () => {
    setError(null);
    setStarting(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Browserul nu permite accesul la cameră.");
      }
      const landmarker = await getMediaPipeFaceLandmarker();
      landmarkerRef.current = landmarker;

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;

      const video = videoRef.current;
      if (!video) throw new Error("Elementul video lipsește.");
      video.srcObject = stream;
      await video.play();

      setActive(true);
      setStarting(false);

      const loop = () => {
        const v = videoRef.current;
        const lm = landmarkerRef.current;
        if (!v || !lm || v.readyState < 2) {
          rafRef.current = requestAnimationFrame(loop);
          return;
        }
        try {
          const result = lm.detectForVideo(v, performance.now());
          const nose = result?.faceLandmarks?.[0]?.[1];
          if (nose) {
            const dx = (0.5 - nose.x) * sensitivityRef.current;
            const dy = (nose.y - 0.5) * sensitivityRef.current;
            const cx = Math.round(Math.max(8, Math.min(window.innerWidth - 8, window.innerWidth * (0.5 + dx))));
            const cy = Math.round(Math.max(8, Math.min(window.innerHeight - 8, window.innerHeight * (0.5 + dy))));
            setCursor({ x: cx, y: cy });

            const cats = result?.faceBlendshapes?.[0]?.categories || [];
            const score = readGestureScore(cats, gestureRef.current);
            setLastGestureScore(Number(score.toFixed(2)));

            const now = Date.now();
            if (score >= thresholdRef.current && now - lastClickAtRef.current > 950) {
              lastClickAtRef.current = now;
              const target = document.elementFromPoint(cx, cy) as HTMLElement | null;
              if (target && !target.dataset.gamefaceIgnore) {
                target.click();
                setClicksCount((prev) => prev + 1);
              }
            }
          }
        } catch {
          // frame read error ignored cleanly
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (err: any) {
      stopGameface();
      setError(err?.message || "Nu am putut porni camera și modelul local FaceLandmarker.");
    }
  };

  return (
    <section
      aria-label="Control local prin mișcarea capului și gest facial (Gameface)"
      className="p-4 sm:p-5 bg-[#0f0b1e] border border-purple-900/50 rounded-2xl flex flex-col gap-4 text-white text-sm overflow-x-hidden"
    >
      <div className="flex items-start gap-3 border-b border-purple-900/40 pb-4">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-600 to-cyan-600 flex items-center justify-center shrink-0">
          <MousePointer2 className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h3 className="text-base font-bold text-white">Gameface (cursor cu capul, local)</h3>
          <p className="text-sm text-purple-100">
            Totul rulează 100% local în browser cu <code>FaceLandmarker</code> (<code>@mediapipe/tasks-vision</code>). Pornește doar când apeși tu și se oprește instant cu butonul roșu sau tasta Escape.
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-sm flex items-start gap-2">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="break-words">{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="gameface-gesture" className="text-sm font-semibold text-purple-100">
            Gest pentru clic
          </label>
          <select
            id="gameface-gesture"
            value={gesture}
            onChange={(e) => setGesture(e.target.value as ClickGesture)}
            className="min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
          >
            {(Object.keys(GESTURE_LABELS) as ClickGesture[]).map((g) => (
              <option key={g} value={g}>
                {GESTURE_LABELS[g]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="gameface-sensitivity" className="text-sm font-semibold text-purple-100">
            Sensibilitate mișcare ({sensitivity}x)
          </label>
          <input
            id="gameface-sensitivity"
            type="range"
            min="1.0"
            max="5.0"
            step="0.2"
            value={sensitivity}
            onChange={(e) => setSensitivity(e.target.value)}
            className="min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="gameface-threshold" className="text-sm font-semibold text-purple-100">
            Prag gest ({threshold})
          </label>
          <input
            id="gameface-threshold"
            type="range"
            min="0.3"
            max="0.9"
            step="0.05"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
            className="min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
          />
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        {!active ? (
          <button
            type="button"
            disabled={starting}
            onClick={() => void startGameface()}
            className="min-h-[52px] px-6 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-base font-bold flex items-center justify-center gap-2 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-emerald-300"
          >
            <Camera className="w-5 h-5" aria-hidden="true" />
            <span>{starting ? "Se încarcă modelul local..." : "Pornește camera și cursorul"}</span>
          </button>
        ) : (
          <button
            type="button"
            data-gameface-ignore="true"
            onClick={stopGameface}
            className="min-h-[56px] w-full sm:w-auto px-8 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-base font-bold flex items-center justify-center gap-2 shadow-lg focus-visible:outline-2 focus-visible:outline-white"
          >
            <OctagonX className="w-6 h-6" aria-hidden="true" />
            <span>OPREȘTE CAMERA ȘI CURSORUL</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
        <div className="rounded-xl overflow-hidden bg-black border border-purple-900/50 aspect-video flex items-center justify-center">
          <video
            ref={videoRef}
            muted
            playsInline
            aria-label="Previzualizare cameră locală Gameface"
            className="w-full h-full object-cover scale-x-[-1]"
          />
        </div>

        <div className="p-4 rounded-xl bg-[#141029] border border-purple-900/40 flex flex-col gap-2 text-sm">
          <div>Stare: <strong>{active ? "Activ (100% local)" : "Oprit"}</strong></div>
          <div>Gest ales: <strong>{GESTURE_LABELS[gesture]}</strong></div>
          <div>Intensitate gest curent: <strong>{lastGestureScore}</strong> / prag {threshold}</div>
          <div>Clicuri executate: <strong>{clicksCount}</strong></div>
          <p className="text-purple-100 pt-1">
            Nicio imagine nu părăsește dispozitivul. Poți apăsa oricând tasta <strong>Escape</strong> pentru oprire imediată.
          </p>
        </div>
      </div>

      {active && cursor && (
        <div
          aria-hidden="true"
          style={{ left: cursor.x, top: cursor.y }}
          className="fixed z-[9999] w-6 h-6 -ml-3 -mt-3 rounded-full border-4 border-emerald-400 bg-emerald-400/20 pointer-events-none shadow-lg"
        />
      )}
    </section>
  );
}
