import React, { useEffect, useMemo, useRef, useState } from "react";
import type { CountryCode } from "libphonenumber-js";
import {
  AudioWaveform,
  CheckCircle2,
  Download,
  Layers,
  Mic,
  MicOff,
  Phone,
  QrCode,
  RefreshCw,
  Search,
  Server,
  Sparkles,
} from "lucide-react";
import {
  GOOGLE_40_CATEGORIES,
  GOOGLE_40_TECHNOLOGIES,
  probeGoogle40BrowserCapabilities,
  validatePhoneLibphonenumber,
  type Google40BrowserCapabilities,
  type Google40CategoryId,
  type GoogleWorkbenchTab,
} from "../lib/google-40-technologies";
import { GoogleWebAiWorkbench } from "./GoogleWebAiWorkbench";
import {
  GoogleAdkAndApisWorkbench,
  GoogleGenAiAnd3dWorkbench,
  GoogleTextAndEmbeddingWorkbench,
} from "./GoogleOfficialExtrasWorkbench";
import { GoogleChartsPanel } from "./GoogleChartsPanel";

interface Google40TechHubProps {
  onNavigateView?: (view: string) => void;
}

export function Google40TechHub(_props: Google40TechHubProps) {
  const [workbenchTab, setWorkbenchTab] = useState<GoogleWorkbenchTab>("adk_apis");
  const [categoryFilter, setCategoryFilter] = useState<Google40CategoryId | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [capabilities, setCapabilities] = useState<Google40BrowserCapabilities | null>(null);

  // libphonenumber
  const [phoneInput, setPhoneInput] = useState("+40 721 234 567");
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>("RO");
  const phoneResult = useMemo(
    () => validatePhoneLibphonenumber(phoneInput, phoneCountry),
    [phoneInput, phoneCountry]
  );

  // Web Audio DSP Live Check (AEC, NS, AGC)
  const [dspAec, setDspAec] = useState(true);
  const [dspNs, setDspNs] = useState(true);
  const [dspAgc, setDspAgc] = useState(true);
  const [dspActive, setDspActive] = useState(false);
  const [dspLevel, setDspLevel] = useState(0);
  const [dspSettings, setDspSettings] = useState<Record<string, unknown> | null>(null);
  const [dspError, setDspError] = useState<string | null>(null);
  const dspStreamRef = useRef<MediaStream | null>(null);
  const dspCtxRef = useRef<AudioContext | null>(null);
  const dspRafRef = useRef<number | null>(null);

  // BarcodeDetector (QR / barcode over uploaded image)
  const [barcodeResults, setBarcodeResults] = useState<Array<{ format: string; rawValue: string }>>([]);
  const [barcodeStatus, setBarcodeStatus] = useState<string | null>(null);

  const workbenchRef = useRef<HTMLDivElement | null>(null);

  const runProbe = async () => {
    const res = await probeGoogle40BrowserCapabilities();
    setCapabilities(res);
  };

  useEffect(() => {
    void runProbe();
  }, []);

  const stopDspTest = () => {
    if (dspRafRef.current) cancelAnimationFrame(dspRafRef.current);
    dspRafRef.current = null;
    dspStreamRef.current?.getTracks().forEach((t) => t.stop());
    dspStreamRef.current = null;
    if (dspCtxRef.current) {
      void dspCtxRef.current.close().catch(() => {});
      dspCtxRef.current = null;
    }
    setDspActive(false);
    setDspLevel(0);
  };

  useEffect(() => {
    return () => stopDspTest();
  }, []);

  const startDspTest = async () => {
    stopDspTest();
    setDspError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: dspAec,
          noiseSuppression: dspNs,
          autoGainControl: dspAgc,
        },
      });
      dspStreamRef.current = stream;
      const track = stream.getAudioTracks()[0];
      setDspSettings(track ? (track.getSettings() as Record<string, unknown>) : null);

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      dspCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      setDspActive(true);

      const tick = () => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.min(100, Math.round(Math.sqrt(sum / data.length) * 260));
        setDspLevel(rms);
        dspRafRef.current = requestAnimationFrame(tick);
      };
      dspRafRef.current = requestAnimationFrame(tick);
    } catch (err: any) {
      setDspError(err?.message || "Nu am putut accesa microfonul pentru testul DSP.");
    }
  };

  const handleBarcodeImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBarcodeResults([]);
    setBarcodeStatus(null);
    const Detector = (window as any).BarcodeDetector;
    if (!Detector) {
      setBarcodeStatus(
        "Acest browser nu expune API-ul nativ BarcodeDetector (disponibil în Chrome/Edge/Android WebView)."
      );
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const detector = new Detector();
      const found = await detector.detect(bitmap);
      bitmap.close?.();
      if (!found || found.length === 0) {
        setBarcodeStatus("Nu a fost detectat niciun cod QR sau cod de bare în imagine.");
      } else {
        setBarcodeResults(
          found.map((item: any) => ({
            format: String(item.format || "unknown"),
            rawValue: String(item.rawValue || ""),
          }))
        );
      }
    } catch (err: any) {
      setBarcodeStatus(err?.message || "Nu am putut procesa imaginea pentru scanare.");
    }
  };

  const filteredTechs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return GOOGLE_40_TECHNOLOGIES.filter((t) => {
      if (categoryFilter !== "all" && t.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        t.nr.includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.functionality.toLowerCase().includes(q) ||
        t.auraNotes.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, searchQuery]);

  const jumpToWorkbench = (tab: GoogleWorkbenchTab) => {
    setWorkbenchTab(tab);
    workbenchRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header & Summary */}
      <section className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-purple-300">
              <Layers className="w-4 h-4 text-purple-400" aria-hidden="true" />
              <span>AP Agent · {GOOGLE_40_TECHNOLOGIES.length} tehnologii Google integrate real</span>
            </div>
            <h3 className="text-base font-bold text-white mt-1">
              Exclusiv pachete oficiale Google sau API-uri native — zero înlocuitori
            </h3>
            <p className="text-xs text-purple-200/80 mt-1">
              Google ADK (@google/adk), MediaPipe Vision/Audio/Text/GenAI, EmbeddingGemma 300M (ONNX q8), TensorFlow.js,
              libphonenumber, BarcodeDetector, Audio DSP, Model Viewer, Workbox, Google Maps Platform și Google Charts.
            </p>
          </div>
          <button
            type="button"
            onClick={runProbe}
            className="min-h-[44px] px-3.5 rounded-xl border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 flex items-center gap-1.5 shrink-0 self-start"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Verifică dispozitivul</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
          <div className="p-3 rounded-xl bg-[#16122d] border border-emerald-500/30">
            <p className="text-lg font-bold text-emerald-300">{GOOGLE_40_TECHNOLOGIES.length}</p>
            <p className="text-xs text-purple-200/80">Integrate real</p>
          </div>
          {capabilities && (
            <>
              <div className="p-3 rounded-xl bg-[#16122d] border border-purple-900/40">
                <p className={`text-sm font-bold ${capabilities.webAudioDsp ? "text-emerald-300" : "text-rose-300"}`}>
                  {capabilities.webAudioDsp ? "Activ" : "Indisponibil"}
                </p>
                <p className="text-xs text-purple-200/80">Web Audio DSP</p>
              </div>
              <div className="p-3 rounded-xl bg-[#16122d] border border-purple-900/40">
                <p className={`text-sm font-bold ${capabilities.barcodeDetector ? "text-emerald-300" : "text-amber-300"}`}>
                  {capabilities.barcodeDetector ? "Activ" : "Nesuportat"}
                </p>
                <p className="text-xs text-purple-200/80">BarcodeDetector</p>
              </div>
              <div className="p-3 rounded-xl bg-[#16122d] border border-purple-900/40">
                <p className={`text-sm font-bold ${capabilities.webAssembly ? "text-emerald-300" : "text-rose-300"}`}>
                  {capabilities.webAssembly ? "Activ" : "Indisponibil"}
                </p>
                <p className="text-xs text-purple-200/80">WASM · {capabilities.webGpu ? "WebGPU" : "WebGL"}</p>
              </div>
              <div className="p-3 rounded-xl bg-[#16122d] border border-purple-900/40 col-span-2 sm:col-span-1">
                <p className={`text-sm font-bold ${capabilities.serviceWorker ? "text-emerald-300" : "text-amber-300"}`}>
                  {capabilities.serviceWorker ? "Activ" : "Indisponibil"}
                </p>
                <p className="text-xs text-purple-200/80">Workbox PWA</p>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Interactive Workbench */}
      <section
        ref={workbenchRef}
        aria-label="Atelier tehnologii oficiale Google"
        className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4"
      >
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-purple-400" aria-hidden="true" />
            <span>Atelier Live (Doar instrumente oficiale Google)</span>
          </h3>
          <p className="text-xs text-purple-300/75">
            Fiecare panou folosește exact pachetul oficial sau API-ul oficial Google, fără date simulate.
          </p>
        </div>

        <div role="tablist" aria-label="Module atelier Google" className="flex gap-2 flex-wrap">
          {(
            [
              ["adk_apis", "ADK (@google/adk) & API-uri"],
              ["charts", "Google Charts"],
              ["text_embedding", "MediaPipe Text & EmbeddingGemma"],
              ["genai_3d", "MediaPipe GenAI & Model Viewer"],
              ["vision_audio_ai", "MediaPipe Vision, YAMNet & TF.js"],
              ["phone", "libphonenumber"],
              ["voice_media", "Audio DSP & BarcodeDetector"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={workbenchTab === id}
              onClick={() => setWorkbenchTab(id)}
              className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                workbenchTab === id
                  ? "bg-purple-600 border-purple-400 text-white"
                  : "bg-[#16122d] border-purple-900/50 text-purple-200 hover:bg-purple-950/60"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {workbenchTab === "adk_apis" && <GoogleAdkAndApisWorkbench />}
        {workbenchTab === "charts" && <GoogleChartsPanel />}
        {workbenchTab === "text_embedding" && <GoogleTextAndEmbeddingWorkbench />}
        {workbenchTab === "genai_3d" && <GoogleGenAiAnd3dWorkbench />}
        {workbenchTab === "vision_audio_ai" && <GoogleWebAiWorkbench />}

        {workbenchTab === "phone" && (
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3 max-w-xl">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Phone className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span>libphonenumber — Validare numere</span>
            </h4>
            <div className="flex gap-2">
              <select
                value={phoneCountry}
                onChange={(e) => setPhoneCountry(e.target.value as CountryCode)}
                aria-label="Țară implicită"
                className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
              >
                {["RO", "MD", "DE", "FR", "IT", "ES", "GB", "US"].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="Ex: 0721 234 567"
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-3 py-2 text-xs text-white"
              />
            </div>
            <div className="p-3 rounded-lg bg-[#120f24] border border-purple-900/40 text-xs space-y-1">
              <p className={phoneResult.valid ? "text-emerald-300 font-semibold" : "text-amber-300 font-semibold"}>
                {phoneResult.valid ? "Număr valid" : phoneResult.error || "Număr invalid"}
              </p>
              {phoneResult.country && <p className="text-purple-200">Țară detectată: {phoneResult.country}</p>}
              {phoneResult.e164 && <p className="text-purple-200">E.164: {phoneResult.e164}</p>}
              {phoneResult.international && (
                <p className="text-purple-200">Internațional: {phoneResult.international}</p>
              )}
              {phoneResult.national && <p className="text-purple-200">Național: {phoneResult.national}</p>}
            </div>
          </div>
        )}

        {workbenchTab === "voice_media" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <AudioWaveform className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>AEC · NoiseSuppressor · AGC</span>
              </h4>
              <div className="flex flex-wrap gap-3 text-xs text-purple-100">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={dspAec} onChange={(e) => setDspAec(e.target.checked)} />
                  <span>Echo Canceler</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={dspNs} onChange={(e) => setDspNs(e.target.checked)} />
                  <span>Noise Suppressor</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={dspAgc} onChange={(e) => setDspAgc(e.target.checked)} />
                  <span>Auto Gain</span>
                </label>
              </div>
              <div className="flex items-center gap-2">
                {!dspActive ? (
                  <button
                    type="button"
                    onClick={startDspTest}
                    className="min-h-[44px] px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Pornește test microfon DSP</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopDspTest}
                    className="min-h-[44px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Oprește testul</span>
                  </button>
                )}
              </div>
              {dspActive && (
                <div className="space-y-1.5">
                  <div className="h-2.5 w-full rounded-full bg-[#120f24] overflow-hidden border border-purple-900/50">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-400 to-purple-500 transition-all duration-75"
                      style={{ width: `${dspLevel}%` }}
                    />
                  </div>
                  {dspSettings && (
                    <p className="text-xs text-purple-200/80">
                      Hardware raportat: AEC={String(dspSettings.echoCancellation ?? "?")} · NS=
                      {String(dspSettings.noiseSuppression ?? "?")} · AGC=
                      {String(dspSettings.autoGainControl ?? "?")}
                    </p>
                  )}
                </div>
              )}
              {dspError && <p className="text-xs text-rose-300">{dspError}</p>}
            </div>

            <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <QrCode className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>BarcodeDetector — QR &amp; Coduri de bare</span>
              </h4>
              <input
                type="file"
                accept="image/*"
                onChange={handleBarcodeImage}
                className="text-xs text-purple-200 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-purple-600 file:text-white file:text-xs file:font-semibold"
              />
              {barcodeStatus && <p className="text-xs text-amber-300">{barcodeStatus}</p>}
              {barcodeResults.length > 0 && (
                <ul className="space-y-1 text-xs text-emerald-200 bg-[#120f24] p-2.5 rounded-lg border border-emerald-500/30">
                  {barcodeResults.map((r, i) => (
                    <li key={i} className="break-all">
                      • [{r.format}] {r.rawValue}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Catalog of the 14 Real Integrated Google Technologies */}
      <section className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-purple-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Caută în cele ${GOOGLE_40_TECHNOLOGIES.length} tehnologii integrate...`}
              className="w-full bg-[#16122d] border border-purple-900/60 rounded-xl pl-9 pr-3 py-2 text-xs text-white"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as Google40CategoryId | "all")}
            aria-label="Filtrează după categorie"
            className="bg-[#16122d] border border-purple-900/60 rounded-xl px-3 py-2 text-xs text-white"
          >
            <option value="all">Toate categoriile ({GOOGLE_40_TECHNOLOGIES.length})</option>
            {GOOGLE_40_CATEGORIES.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.code}. {cat.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-5">
          {GOOGLE_40_CATEGORIES.map((cat) => {
            const items = filteredTechs.filter((t) => t.category === cat.id);
            if (items.length === 0) return null;
            return (
              <div key={cat.id} className="flex flex-col gap-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-purple-300 border-b border-purple-900/40 pb-1.5">
                  {cat.code}. {cat.title} ({items.length})
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {items.map((tech) => (
                    <div
                      key={tech.id}
                      className="p-3.5 rounded-xl bg-[#16122d] border border-purple-900/40 flex flex-col gap-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-mono font-bold px-1.5 py-0.5 rounded bg-purple-950 text-purple-300 border border-purple-800/50 shrink-0">
                            {tech.nr}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-white truncate">{tech.name}</p>
                            <p className="text-xs text-purple-300/90">{tech.functionality}</p>
                          </div>
                        </div>
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full border shrink-0 bg-emerald-950/70 text-emerald-300 border-emerald-500/40">
                          {tech.runtimeStatus === "active_server" ? "Server oficial" : "Integrat real"}
                        </span>
                      </div>

                      <p className="text-xs text-purple-200/75 leading-relaxed">{tech.auraNotes}</p>

                      <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                        <div className="flex items-center gap-2 text-xs text-purple-300/80">
                          {tech.localExecution ? (
                            <span className="inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                              Local
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1">
                              <Server className="w-3 h-3 text-indigo-300" aria-hidden="true" />
                              Server Node
                            </span>
                          )}
                          {tech.requiresDownload && (
                            <span className="inline-flex items-center gap-1">
                              <Download className="w-3 h-3 text-amber-300" aria-hidden="true" />
                              Descărcare model
                            </span>
                          )}
                        </div>

                        {tech.workbenchTab && (
                          <button
                            type="button"
                            onClick={() => jumpToWorkbench(tech.workbenchTab!)}
                            className="text-xs font-semibold text-purple-300 hover:text-white underline"
                          >
                            Deschide în atelier
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
