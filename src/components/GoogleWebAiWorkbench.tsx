import React, { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  Camera,
  CameraOff,
  Cpu,
  Languages,
  Loader2,
  Mic,
  MicOff,
  Sparkles,
} from "lucide-react";
import {
  classifyYamnetBuffer,
  detectMediaPipeFaceFrame,
  detectMediaPipeGestureFrame,
  detectMediaPipeObjectFrame,
  detectMediaPipePoseFrame,
  getMediaPipeFaceLandmarker,
  getMediaPipeGestureRecognizer,
  getMediaPipeObjectDetector,
  getMediaPipePoseLandmarker,
  getYamnetClassifier,
  runChromeGeminiNanoPrompt,
  runChromeOfflineTranslation,
  runTensorFlowJsLocal,
  type MediaPipeFaceSummary,
  type MediaPipeGestureHit,
  type MediaPipeObjectHit,
  type MediaPipePoseSummary,
  type MediaPipeVisionMode,
  type TensorFlowRunResult,
  type YamnetCategoryHit,
} from "../lib/google-web-ai-engines";

export function GoogleWebAiWorkbench() {
  // #05 MediaPipe Full Vision (Gestures, Objects, Face Expressions, Pose)
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mpStreamRef = useRef<MediaStream | null>(null);
  const mpRafRef = useRef<number | null>(null);
  const [mpMode, setMpMode] = useState<MediaPipeVisionMode>("gestures");
  const [mpLoading, setMpLoading] = useState(false);
  const [mpActive, setMpActive] = useState(false);
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpGestures, setMpGestures] = useState<MediaPipeGestureHit[]>([]);
  const [mpObjects, setMpObjects] = useState<MediaPipeObjectHit[]>([]);
  const [mpFace, setMpFace] = useState<MediaPipeFaceSummary | null>(null);
  const [mpPose, setMpPose] = useState<MediaPipePoseSummary | null>(null);

  // #13 YAMNet Audio Classifier
  const yamStreamRef = useRef<MediaStream | null>(null);
  const yamCtxRef = useRef<AudioContext | null>(null);
  const yamProcRef = useRef<ScriptProcessorNode | null>(null);
  const [yamLoading, setYamLoading] = useState(false);
  const [yamActive, setYamActive] = useState(false);
  const [yamError, setYamError] = useState<string | null>(null);
  const [yamHits, setYamHits] = useState<YamnetCategoryHit[]>([]);

  // #28 TensorFlow.js
  const [tfSeries, setTfSeries] = useState("10, 14, 19, 23, 29, 34");
  const [tfBusy, setTfBusy] = useState(false);
  const [tfResult, setTfResult] = useState<TensorFlowRunResult | null>(null);
  const [tfError, setTfError] = useState<string | null>(null);

  // #03 Chrome Gemini Nano & #20 Chrome Offline Translator
  const [nanoPrompt, setNanoPrompt] = useState("Rezumă în 2 propoziții de ce AI local e util pentru confidențialitate.");
  const [nanoBusy, setNanoBusy] = useState(false);
  const [nanoDownloadPct, setNanoDownloadPct] = useState<number | null>(null);
  const [nanoOutput, setNanoOutput] = useState<string | null>(null);
  const [nanoError, setNanoError] = useState<string | null>(null);

  const [trSource, setTrSource] = useState("ro");
  const [trTarget, setTrTarget] = useState("en");
  const [trText, setTrText] = useState("Bună ziua, pregătim oferta tehnică pentru mâine.");
  const [trBusy, setTrBusy] = useState(false);
  const [trOutput, setTrOutput] = useState<string | null>(null);
  const [trError, setTrError] = useState<string | null>(null);

  const stopMediaPipe = () => {
    if (mpRafRef.current) cancelAnimationFrame(mpRafRef.current);
    mpRafRef.current = null;
    mpStreamRef.current?.getTracks().forEach((t) => t.stop());
    mpStreamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setMpActive(false);
    setMpGestures([]);
    setMpObjects([]);
    setMpFace(null);
    setMpPose(null);
  };

  const stopYamnet = () => {
    try {
      yamProcRef.current?.disconnect();
    } catch {}
    yamProcRef.current = null;
    yamStreamRef.current?.getTracks().forEach((t) => t.stop());
    yamStreamRef.current = null;
    if (yamCtxRef.current) {
      void yamCtxRef.current.close().catch(() => {});
      yamCtxRef.current = null;
    }
    setYamActive(false);
  };

  useEffect(() => {
    return () => {
      stopMediaPipe();
      stopYamnet();
    };
  }, []);

  const startMediaPipe = async (requestedMode: MediaPipeVisionMode = mpMode) => {
    stopMediaPipe();
    setMpMode(requestedMode);
    setMpLoading(true);
    setMpError(null);
    try {
      const loader =
        requestedMode === "objects"
          ? getMediaPipeObjectDetector()
          : requestedMode === "face"
            ? getMediaPipeFaceLandmarker()
            : requestedMode === "pose"
              ? getMediaPipePoseLandmarker()
              : getMediaPipeGestureRecognizer();

      const [detector, stream] = await Promise.all([
        loader,
        navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240 } }),
      ]);
      mpStreamRef.current = stream;
      setMpActive(true);

      requestAnimationFrame(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        void video.play().catch(() => {});

        let lastVideoTime = -1;
        const loop = () => {
          if (!mpStreamRef.current) return;
          if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
            lastVideoTime = video.currentTime;
            const nowMs = performance.now();
            try {
              if (requestedMode === "objects") {
                setMpObjects(detectMediaPipeObjectFrame(detector, video, nowMs));
              } else if (requestedMode === "face") {
                setMpFace(detectMediaPipeFaceFrame(detector, video, nowMs));
              } else if (requestedMode === "pose") {
                setMpPose(detectMediaPipePoseFrame(detector, video, nowMs));
              } else {
                setMpGestures(detectMediaPipeGestureFrame(detector, video, nowMs));
              }
            } catch {}
          }
          mpRafRef.current = requestAnimationFrame(loop);
        };
        mpRafRef.current = requestAnimationFrame(loop);
      });
    } catch (err: any) {
      stopMediaPipe();
      setMpError(err?.message || "Nu am putut porni MediaPipe Vision (verifică permisiunea camerei).");
    } finally {
      setMpLoading(false);
    }
  };

  const startYamnet = async () => {
    stopYamnet();
    setYamLoading(true);
    setYamError(null);
    try {
      const [classifier, stream] = await Promise.all([
        getYamnetClassifier(),
        navigator.mediaDevices.getUserMedia({ audio: true }),
      ]);
      yamStreamRef.current = stream;
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx({ sampleRate: 16000 });
      yamCtxRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(16384, 1, 1);
      yamProcRef.current = processor;

      processor.onaudioprocess = (ev) => {
        const input = ev.inputBuffer.getChannelData(0);
        try {
          const hits = classifyYamnetBuffer(classifier, new Float32Array(input), ctx.sampleRate);
          setYamHits(hits);
        } catch {}
      };

      source.connect(processor);
      processor.connect(ctx.destination);
      setYamActive(true);
    } catch (err: any) {
      stopYamnet();
      setYamError(err?.message || "Nu am putut porni YAMNet AudioClassifier (verifică permisiunea microfonului).");
    } finally {
      setYamLoading(false);
    }
  };

  const handleRunTensorFlow = async () => {
    setTfBusy(true);
    setTfError(null);
    try {
      const nums = tfSeries
        .split(/[,;\s]+/)
        .map((s) => Number(s.replace(",", ".")))
        .filter((n) => Number.isFinite(n));
      const res = await runTensorFlowJsLocal(nums);
      setTfResult(res);
    } catch (err: any) {
      setTfError(err?.message || "Eroare la execuția TensorFlow.js.");
    } finally {
      setTfBusy(false);
    }
  };

  const handleRunNano = async () => {
    setNanoBusy(true);
    setNanoError(null);
    setNanoOutput(null);
    setNanoDownloadPct(null);
    try {
      const out = await runChromeGeminiNanoPrompt(nanoPrompt, (pct) => setNanoDownloadPct(pct));
      setNanoOutput(out);
    } catch (err: any) {
      setNanoError(err?.message || "Gemini Nano nu este disponibil în acest browser.");
    } finally {
      setNanoBusy(false);
    }
  };

  const handleTranslateOffline = async () => {
    setTrBusy(true);
    setTrError(null);
    setTrOutput(null);
    try {
      const out = await runChromeOfflineTranslation(trText, trSource, trTarget);
      setTrOutput(out);
    } catch (err: any) {
      setTrError(err?.message || "Traducerea offline nativă nu este suportată în acest browser.");
    } finally {
      setTrBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* #05 MediaPipe Full Vision Suite */}
      <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
        <h4 className="text-sm font-bold text-white flex items-center gap-2">
          <Camera className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          <span>#05 MediaPipe Full Vision (live)</span>
        </h4>
        <p className="text-[11px] text-purple-200/75">
          Rulează oficial Google <code className="text-purple-200">@mediapipe/tasks-vision</code> (WASM + GPU) direct
          în browser: gesturi, obiecte, expresii faciale și postură.
        </p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Mod MediaPipe Vision">
          {(
            [
              ["gestures", "Gesturi"],
              ["objects", "Obiecte"],
              ["face", "Expresii faciale"],
              ["pose", "Postură"],
            ] as const
          ).map(([modeId, label]) => (
            <button
              key={modeId}
              type="button"
              onClick={() => {
                if (mpActive) void startMediaPipe(modeId);
                else setMpMode(modeId);
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                mpMode === modeId
                  ? "bg-emerald-600/80 border-emerald-400 text-white"
                  : "bg-[#120f24] border-purple-900/50 text-purple-200 hover:bg-purple-950/60"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          {!mpActive ? (
            <button
              type="button"
              disabled={mpLoading}
              onClick={() => void startMediaPipe(mpMode)}
              className="min-h-[38px] px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              {mpLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
              <span>{mpLoading ? "Încarc modelul MediaPipe…" : "Pornește camera MediaPipe"}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopMediaPipe}
              className="min-h-[38px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <CameraOff className="w-3.5 h-3.5" />
              <span>Oprește camera</span>
            </button>
          )}
        </div>
        {mpActive && (
          <div className="space-y-2">
            <video
              ref={videoRef}
              muted
              playsInline
              className="w-full max-h-40 rounded-lg bg-black object-cover border border-purple-900/50"
            />
            <div className="p-2.5 rounded-lg bg-[#120f24] border border-purple-900/40 text-xs">
              {mpMode === "gestures" &&
                (mpGestures.length === 0 ? (
                  <span className="text-purple-300/75">Arată o mână în fața camerei (Thumbs Up, Open Palm, Victory…)</span>
                ) : (
                  mpGestures.map((g, idx) => (
                    <div key={idx} className="text-emerald-300 font-semibold">
                      Gest: {g.name} ({Math.round(g.score * 100)}%) {g.handedness ? `· ${g.handedness}` : ""}
                    </div>
                  ))
                ))}

              {mpMode === "objects" &&
                (mpObjects.length === 0 ? (
                  <span className="text-purple-300/75">Arată obiecte în fața camerei (telefon, cană, laptop, carte…)</span>
                ) : (
                  mpObjects.map((o, idx) => (
                    <div key={idx} className="text-emerald-300 font-semibold">
                      Obiect: {o.label} ({Math.round(o.score * 100)}%)
                    </div>
                  ))
                ))}

              {mpMode === "face" &&
                (!mpFace || mpFace.faceCount === 0 ? (
                  <span className="text-purple-300/75">Privește spre cameră pentru analiza expresiilor faciale…</span>
                ) : (
                  <div className="space-y-1">
                    <div className="text-purple-200 font-semibold">Fețe detectate: {mpFace.faceCount}</div>
                    {mpFace.expressions.length === 0 ? (
                      <div className="text-purple-300/80">Expresie neutră</div>
                    ) : (
                      mpFace.expressions.map((ex) => (
                        <div key={ex.name} className="text-emerald-300">
                          {ex.name}: {Math.round(ex.score * 100)}%
                        </div>
                      ))
                    )}
                  </div>
                ))}

              {mpMode === "pose" &&
                (!mpPose ? (
                  <span className="text-purple-300/75">Încadrează partea superioară a corpului…</span>
                ) : (
                  <div className="space-y-0.5 text-emerald-300 font-semibold">
                    <div>{mpPose.postureHint}</div>
                    <div className="text-[11px] text-purple-300 font-normal">
                      Puncte corporale vizibile: {mpPose.visibleKeypoints} / 33
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}
        {mpError && <p className="text-xs text-rose-300">{mpError}</p>}
      </div>

      {/* #13 YAMNet Audio Classifier */}
      <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
        <h4 className="text-sm font-bold text-white flex items-center gap-2">
          <AudioLines className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          <span>#13 YAMNet — Clasificare sunete ambientale (live)</span>
        </h4>
        <p className="text-[11px] text-purple-200/75">
          Rulează oficial Google <code className="text-purple-200">yamnet.tflite</code> prin{" "}
          <code className="text-purple-200">@mediapipe/tasks-audio</code> (521 clase de sunete: voce, muzică, aplauze,
          tastare, alarme…).
        </p>
        <div className="flex gap-2">
          {!yamActive ? (
            <button
              type="button"
              disabled={yamLoading}
              onClick={startYamnet}
              className="min-h-[38px] px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              {yamLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mic className="w-3.5 h-3.5" />}
              <span>{yamLoading ? "Încarc YAMNet…" : "Pornește recunoaștere sunete"}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopYamnet}
              className="min-h-[38px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <MicOff className="w-3.5 h-3.5" />
              <span>Oprește YAMNet</span>
            </button>
          )}
        </div>
        {yamActive && (
          <div className="p-2.5 rounded-lg bg-[#120f24] border border-purple-900/40 space-y-1.5">
            {yamHits.length === 0 ? (
              <p className="text-xs text-purple-300/75">Ascult sunetele din jur…</p>
            ) : (
              yamHits.map((h) => (
                <div key={h.label} className="text-xs space-y-0.5">
                  <div className="flex justify-between text-purple-100">
                    <span>{h.label}</span>
                    <span className="font-mono text-emerald-300">{Math.round(h.score * 100)}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-purple-950 overflow-hidden">
                    <div
                      className="h-full bg-emerald-400"
                      style={{ width: `${Math.min(100, Math.round(h.score * 100))}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        )}
        {yamError && <p className="text-xs text-rose-300">{yamError}</p>}
      </div>

      {/* #28 TensorFlow.js */}
      <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
        <h4 className="text-sm font-bold text-white flex items-center gap-2">
          <Cpu className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          <span>#28 TensorFlow.js — Motor neural live în browser</span>
        </h4>
        <p className="text-[11px] text-purple-200/75">
          Rulează real <code className="text-purple-200">@tensorflow/tfjs</code> pe GPU/CPU: benchmark matriceal 256×256
          + antrenare regresie Adam (80 pași) pe seria ta.
        </p>
        <div className="flex gap-2">
          <input
            type="text"
            value={tfSeries}
            onChange={(e) => setTfSeries(e.target.value)}
            placeholder="Seria numerică (ex: 10, 14, 19, 23)"
            className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
          />
          <button
            type="button"
            disabled={tfBusy}
            onClick={handleRunTensorFlow}
            className="min-h-[38px] px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            {tfBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Rulează TF.js</span>
          </button>
        </div>
        {tfResult && (
          <div className="p-3 rounded-lg bg-[#120f24] border border-emerald-500/30 text-xs text-purple-100 space-y-1">
            <p className="text-emerald-300 font-semibold">
              Backend activ: {tfResult.backend.toUpperCase()} · TF.js v{tfResult.tfVersion}
            </p>
            <p>Benchmark MatMul 256×256: {tfResult.matmulMs} ms</p>
            <p>
              Predicție pas următor: <strong className="text-white">{tfResult.predictedNext}</strong> (pantă{" "}
              {tfResult.slope}, intercept {tfResult.intercept})
            </p>
            <p className="text-[11px] text-purple-300/75">Tensori rămași în memorie: {tfResult.activeTensors}</p>
          </div>
        )}
        {tfError && <p className="text-xs text-rose-300">{tfError}</p>}
      </div>

      {/* #03 Gemini Nano (Chrome Built-in AI) & #20 Offline Translator */}
      <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
        <h4 className="text-sm font-bold text-white flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-indigo-400" aria-hidden="true" />
          <span>#03 Gemini Nano (Chrome AI) &amp; #20 Traducere Offline</span>
        </h4>
        <div className="flex flex-col gap-2">
          <textarea
            rows={2}
            value={nanoPrompt}
            onChange={(e) => setNanoPrompt(e.target.value)}
            placeholder="Prompt local pentru Gemini Nano..."
            className="bg-[#120f24] border border-purple-900/60 rounded-lg p-2 text-xs text-white resize-none"
          />
          <button
            type="button"
            disabled={nanoBusy}
            onClick={handleRunNano}
            className="min-h-[36px] self-start px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            {nanoBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Rulează Gemini Nano local</span>
          </button>
          {nanoDownloadPct !== null && nanoBusy && (
            <p className="text-[11px] text-amber-300">Se descarcă modelul local: {nanoDownloadPct}%</p>
          )}
          {nanoOutput && (
            <div className="p-2.5 rounded-lg bg-[#120f24] border border-emerald-500/30 text-xs text-purple-100 whitespace-pre-wrap">
              {nanoOutput}
            </div>
          )}
          {nanoError && <p className="text-[11px] text-amber-300">{nanoError}</p>}
        </div>

        <div className="border-t border-purple-900/40 pt-2.5 flex flex-col gap-2">
          <div className="flex items-center gap-2 text-xs text-purple-200 font-semibold">
            <Languages className="w-3.5 h-3.5 text-indigo-400" aria-hidden="true" />
            <span>#20 Traducere offline (Chrome Translator API)</span>
          </div>
          <div className="flex gap-2">
            <select
              value={trSource}
              onChange={(e) => setTrSource(e.target.value)}
              aria-label="Limbă sursă"
              className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2 py-1 text-xs text-white"
            >
              <option value="ro">RO</option>
              <option value="en">EN</option>
              <option value="de">DE</option>
              <option value="fr">FR</option>
            </select>
            <select
              value={trTarget}
              onChange={(e) => setTrTarget(e.target.value)}
              aria-label="Limbă țintă"
              className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2 py-1 text-xs text-white"
            >
              <option value="en">EN</option>
              <option value="ro">RO</option>
              <option value="de">DE</option>
              <option value="fr">FR</option>
            </select>
            <input
              type="text"
              value={trText}
              aria-label="Text de tradus"
              onChange={(e) => setTrText(e.target.value)}
              className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-2 py-1 text-xs text-white"
            />
            <button
              type="button"
              disabled={trBusy}
              onClick={handleTranslateOffline}
              className="min-h-[34px] px-2.5 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 disabled:opacity-50"
            >
              Tradu
            </button>
          </div>
          {trOutput && (
            <p className="text-xs text-emerald-200 bg-[#120f24] p-2 rounded-lg border border-emerald-500/30">
              {trOutput}
            </p>
          )}
          {trError && <p className="text-[11px] text-amber-300">{trError}</p>}
        </div>
      </div>
    </div>
  );
}
