import React, { useEffect, useMemo, useRef, useState } from "react";
import type { CountryCode } from "libphonenumber-js";
import {
  Activity,
  AudioWaveform,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  FileSearch,
  Layers,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  PenTool,
  Phone,
  QrCode,
  RefreshCw,
  ScanText,
  Search,
  Server,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  TrendingUp,
} from "lucide-react";
import {
  GOOGLE_40_CATEGORIES,
  GOOGLE_40_TECHNOLOGIES,
  extractStructuredInfo,
  forecastTimeSeries,
  getAddressRuleMeta,
  optimizeScheduleAndTasks,
  probeGoogle40BrowserCapabilities,
  semanticVectorSearch,
  validatePhoneLibphonenumber,
  validatePostalAddress,
  type Google40BrowserCapabilities,
  type Google40CategoryId,
  type Google40RuntimeStatus,
  type ScheduleCandidate,
  type SupportedAddressCountry,
} from "../lib/google-40-technologies";
import {
  addLocalDbNote,
  deleteLocalDbNote,
  listLocalDbNotes,
  semanticNeuralSearchLocal,
  type LocalDbNote,
  type NeuralSearchHit,
} from "../lib/google-web-ai-engines";
import { recognizeImageLocally } from "../lib/local-ocr";
import { GoogleWebAiWorkbench } from "./GoogleWebAiWorkbench";
import { WebGlAvatarCanvas } from "./WebGlAvatarCanvas";

interface Google40TechHubProps {
  onNavigateView: (view: string) => void;
}

type WorkbenchTab =
  | "vision_audio_ai"
  | "phone_address"
  | "extract_vector"
  | "optimize_forecast"
  | "voice_media";

const STATUS_META: Record<
  Google40RuntimeStatus,
  { label: string; badgeClass: string }
> = {
  active_web: {
    label: "Activ în browser",
    badgeClass: "bg-emerald-950/70 text-emerald-300 border-emerald-500/40",
  },
  web_equivalent: {
    label: "Web / Hibrid",
    badgeClass: "bg-indigo-950/70 text-indigo-300 border-indigo-500/40",
  },
  local_server: {
    label: "Server / PC local",
    badgeClass: "bg-amber-950/70 text-amber-300 border-amber-500/40",
  },
  android_native: {
    label: "Android nativ",
    badgeClass: "bg-purple-950/70 text-purple-200 border-purple-500/40",
  },
  android_toolchain: {
    label: "Toolchain Android",
    badgeClass: "bg-slate-900/80 text-slate-300 border-slate-600/40",
  },
};

export function Google40TechHub({ onNavigateView }: Google40TechHubProps) {
  const [workbenchTab, setWorkbenchTab] = useState<WorkbenchTab>("vision_audio_ai");
  const [categoryFilter, setCategoryFilter] = useState<Google40CategoryId | "all">("all");
  const [statusFilter, setStatusFilter] = useState<Google40RuntimeStatus | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [capabilities, setCapabilities] = useState<Google40BrowserCapabilities | null>(null);

  // #11 libphonenumber
  const [phoneInput, setPhoneInput] = useState("+40 721 234 567");
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>("RO");
  const phoneResult = useMemo(
    () => validatePhoneLibphonenumber(phoneInput, phoneCountry),
    [phoneInput, phoneCountry]
  );

  // #30 libaddressinput
  const [addrCountry, setAddrCountry] = useState<SupportedAddressCountry>("RO");
  const [addrRecipient, setAddrRecipient] = useState("");
  const [addrStreet, setAddrStreet] = useState("Bd. Aviatorilor nr. 12");
  const [addrCity, setAddrCity] = useState("București");
  const [addrAdmin, setAddrAdmin] = useState("Sector 1");
  const [addrZip, setAddrZip] = useState("011861");
  const addrMeta = getAddressRuleMeta(addrCountry);
  const addrResult = useMemo(
    () =>
      validatePostalAddress({
        country: addrCountry,
        recipient: addrRecipient,
        street: addrStreet,
        city: addrCity,
        adminArea: addrAdmin,
        postalCode: addrZip,
      }),
    [addrCountry, addrRecipient, addrStreet, addrCity, addrAdmin, addrZip]
  );

  // #10 LangExtract + #17 Local OCR Document Scanner
  const [extractInput, setExtractInput] = useState(
    "Contract SC Exemplu SRL, CUI RO12345678, contact office@exemplu.ro, tel +40 722 111 222, IBAN RO49AAAA1B31007593840000, valoare 4.500 EUR, termen 15.05.2026."
  );
  const extracted = useMemo(() => extractStructuredInfo(extractInput), [extractInput]);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrPct, setOcrPct] = useState(0);
  const [ocrInfo, setOcrInfo] = useState<string | null>(null);

  // #02 EmbeddingGemma / #06 ScaNN (Instant + Real ONNX Neural Embeddings)
  const [vectorCorpusText, setVectorCorpusText] = useState(
    "Ședință buget Q2 cu echipa financiară marți la 10:00\nVerificare ofertă SEAP pentru echipamente medicale\nListă cumpărături: cafea, baterii, hârtie imprimantă\nDocumentație tehnică Google ADK și senzori Android"
  );
  const [vectorQuery, setVectorQuery] = useState("licitație echipamente și buget");
  const vectorHits = useMemo(
    () => semanticVectorSearch(vectorQuery, vectorCorpusText.split("\n")),
    [vectorQuery, vectorCorpusText]
  );
  const [neuralBusy, setNeuralBusy] = useState(false);
  const [neuralPct, setNeuralPct] = useState<number | null>(null);
  const [neuralHits, setNeuralHits] = useState<NeuralSearchHit[] | null>(null);
  const [neuralError, setNeuralError] = useState<string | null>(null);

  // #15 / #21 / #22 Real Local Persistent IndexedDB Knowledge Store
  const [dbNotes, setDbNotes] = useState<LocalDbNote[]>([]);
  const [dbTitle, setDbTitle] = useState("");
  const [dbContent, setDbContent] = useState("");
  const [dbQuery, setDbQuery] = useState("");

  // #08 Google OR-Tools local interval optimizer
  const [scheduleItems, setScheduleItems] = useState<ScheduleCandidate[]>([
    { id: "1", title: "Apel client strategic", startHour: 9, endHour: 10.5, priority: 9 },
    { id: "2", title: "Revizie ofertă licitație", startHour: 10, endHour: 12, priority: 10 },
    { id: "3", title: "Sincronizare echipă", startHour: 10.5, endHour: 11.5, priority: 6 },
    { id: "4", title: "Pregătire prezentare", startHour: 12, endHour: 14, priority: 8 },
  ]);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskStart, setNewTaskStart] = useState("14");
  const [newTaskEnd, setNewTaskEnd] = useState("15.5");
  const [newTaskPriority, setNewTaskPriority] = useState("7");
  const optimizedSchedule = useMemo(() => optimizeScheduleAndTasks(scheduleItems), [scheduleItems]);

  // #09 TimesFM local forecast
  const [seriesInput, setSeriesInput] = useState("120, 134, 141, 158, 165, 182");
  const [forecastHorizon, setForecastHorizon] = useState(4);
  const forecastResult = useMemo(() => {
    const nums = seriesInput
      .split(/[,;\s]+/)
      .map((s) => Number(s.replace(",", ".")))
      .filter((n) => Number.isFinite(n));
    return forecastTimeSeries(nums, forecastHorizon);
  }, [seriesInput, forecastHorizon]);

  // #25/#26/#27 Web Audio DSP Live Check (AEC, NS, AGC)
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

  // #23 Digital Ink Canvas
  const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const inkDrawingRef = useRef(false);
  const [inkStrokes, setInkStrokes] = useState<Array<Array<{ x: number; y: number; t: number }>>>([]);
  const [inkCopied, setInkCopied] = useState(false);

  // #24 Google Code Scanner (BarcodeDetector over uploaded image)
  const [barcodeResults, setBarcodeResults] = useState<Array<{ format: string; rawValue: string }>>([]);
  const [barcodeStatus, setBarcodeStatus] = useState<string | null>(null);

  const workbenchRef = useRef<HTMLDivElement | null>(null);

  const runProbe = async () => {
    const res = await probeGoogle40BrowserCapabilities();
    setCapabilities(res);
  };

  useEffect(() => {
    void runProbe();
    void listLocalDbNotes()
      .then(setDbNotes)
      .catch(() => {});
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

  const handleOcrFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOcrBusy(true);
    setOcrPct(0);
    setOcrInfo(null);
    try {
      const res = await recognizeImageLocally(file, (p) => setOcrPct(p.percent ?? 100));
      if (res.text) {
        setExtractInput(res.text);
        setOcrInfo(`OCR completat offline (încredere ${res.confidence}%). Textul a fost trimis în LangExtract.`);
      } else {
        setOcrInfo("Nu a fost detectat text lizibil în imagine.");
      }
    } catch (err: any) {
      setOcrInfo(err?.message || "Eroare la scanarea OCR locală.");
    } finally {
      setOcrBusy(false);
    }
  };

  const handleRunNeuralSearch = async () => {
    setNeuralBusy(true);
    setNeuralError(null);
    setNeuralPct(0);
    try {
      const hits = await semanticNeuralSearchLocal(
        vectorQuery,
        vectorCorpusText.split("\n"),
        (pct) => setNeuralPct(pct)
      );
      setNeuralHits(hits);
    } catch (err: any) {
      setNeuralError(err?.message || "Nu am putut încărca modelul neural ONNX în browser.");
    } finally {
      setNeuralBusy(false);
    }
  };

  const handleAddDbNote = async () => {
    if (!dbTitle.trim() && !dbContent.trim()) return;
    const saved = await addLocalDbNote(dbTitle, dbContent);
    setDbNotes((prev) => [saved, ...prev]);
    setDbTitle("");
    setDbContent("");
  };

  const handleDeleteDbNote = async (id: string) => {
    await deleteLocalDbNote(id);
    setDbNotes((prev) => prev.filter((n) => n.id !== id));
  };

  const filteredDbNotes = useMemo(() => {
    const q = dbQuery.trim().toLowerCase();
    if (!q) return dbNotes;
    return dbNotes.filter(
      (n) => n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)
    );
  }, [dbNotes, dbQuery]);

  // Digital Ink canvas helpers
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.round(e.clientX - rect.left),
      y: Math.round(e.clientY - rect.top),
      t: Date.now(),
    };
  };

  const handleInkDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    inkDrawingRef.current = true;
    const pt = getCanvasPoint(e);
    setInkStrokes((prev) => [...prev, [pt]]);
    const ctx = inkCanvasRef.current?.getContext("2d");
    if (ctx) {
      ctx.strokeStyle = "#c084fc";
      ctx.lineWidth = 2.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
    }
  };

  const handleInkMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!inkDrawingRef.current) return;
    const pt = getCanvasPoint(e);
    setInkStrokes((prev) => {
      if (!prev.length) return [[pt]];
      const next = [...prev];
      next[next.length - 1] = [...next[next.length - 1], pt];
      return next;
    });
    const ctx = inkCanvasRef.current?.getContext("2d");
    if (ctx) {
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    }
  };

  const handleInkUp = () => {
    inkDrawingRef.current = false;
  };

  const clearInkCanvas = () => {
    const canvas = inkCanvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setInkStrokes([]);
    setInkCopied(false);
  };

  const copyInkJson = async () => {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify({ format: "digital-ink-strokes-v1", strokes: inkStrokes }, null, 2)
      );
      setInkCopied(true);
      setTimeout(() => setInkCopied(false), 2000);
    } catch {}
  };

  // Barcode / QR image scanner (#24)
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

  const addScheduleCandidate = () => {
    const start = Number(newTaskStart);
    const end = Number(newTaskEnd);
    const prio = Number(newTaskPriority);
    if (!newTaskTitle.trim() || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) return;
    setScheduleItems((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        title: newTaskTitle.trim(),
        startHour: start,
        endHour: end,
        priority: Number.isFinite(prio) ? Math.max(1, Math.min(10, prio)) : 5,
      },
    ]);
    setNewTaskTitle("");
  };

  const counts = useMemo(() => {
    const map: Record<Google40RuntimeStatus, number> = {
      active_web: 0,
      web_equivalent: 0,
      local_server: 0,
      android_native: 0,
      android_toolchain: 0,
    };
    GOOGLE_40_TECHNOLOGIES.forEach((t) => {
      map[t.runtimeStatus] += 1;
    });
    return map;
  }, []);

  const filteredTechs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return GOOGLE_40_TECHNOLOGIES.filter((t) => {
      if (categoryFilter !== "all" && t.category !== categoryFilter) return false;
      if (statusFilter !== "all" && t.runtimeStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        t.nr.includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.functionality.toLowerCase().includes(q) ||
        t.auraNotes.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, statusFilter, searchQuery]);

  const jumpToWorkbench = (tab: WorkbenchTab) => {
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
              <span>AP Agent – AURA · Primele 40 de tehnologii Google</span>
            </div>
            <h3 className="text-base font-bold text-white mt-1">
              Execuție locală posibilă · Fără API comercial obligatoriu
            </h3>
            <p className="text-xs text-purple-200/80 mt-1">
              MediaPipe, YAMNet, TensorFlow.js, libphonenumber, libaddressinput, ONNX Embeddings, OCR offline, IndexedDB,
              WebGL2 3D, DSP microfon, Digital Ink și Code Scanner rulează live local (0 €) chiar în această arhitectură.
            </p>
          </div>
          <button
            type="button"
            onClick={runProbe}
            className="min-h-[40px] px-3.5 rounded-xl border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 flex items-center gap-1.5 shrink-0 self-start"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Verifică dispozitivul</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
          <div className="p-3 rounded-xl bg-[#16122d] border border-emerald-500/30">
            <p className="text-lg font-bold text-emerald-300">{counts.active_web}</p>
            <p className="text-[11px] text-purple-200/80">Active acum în browser</p>
          </div>
          <div className="p-3 rounded-xl bg-[#16122d] border border-indigo-500/30">
            <p className="text-lg font-bold text-indigo-300">{counts.web_equivalent}</p>
            <p className="text-[11px] text-purple-200/80">Web / Hibrid</p>
          </div>
          <div className="p-3 rounded-xl bg-[#16122d] border border-amber-500/30">
            <p className="text-lg font-bold text-amber-300">{counts.local_server}</p>
            <p className="text-[11px] text-purple-200/80">Server / PC local</p>
          </div>
          <div className="p-3 rounded-xl bg-[#16122d] border border-purple-500/30">
            <p className="text-lg font-bold text-purple-200">{counts.android_native}</p>
            <p className="text-[11px] text-purple-200/80">Android nativ</p>
          </div>
          <div className="p-3 rounded-xl bg-[#16122d] border border-slate-600/40 col-span-2 sm:col-span-1">
            <p className="text-lg font-bold text-slate-200">{counts.android_toolchain}</p>
            <p className="text-[11px] text-purple-200/80">Toolchain Android</p>
          </div>
        </div>
      </section>

      {/* Interactive Local Workbench */}
      <section
        ref={workbenchRef}
        aria-label="Atelier local tehnologii Google"
        className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4"
      >
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-purple-400" aria-hidden="true" />
            <span>Atelier Live Local (0 € · Execuție direct în browser)</span>
          </h3>
          <p className="text-xs text-purple-300/75">
            Toate motoarele compatibile cu browserul din lista celor 40 de tehnologii Google, pregătite de rulare live.
          </p>
        </div>

        <div role="tablist" aria-label="Module atelier local" className="flex gap-2 flex-wrap">
          {(
            [
              ["vision_audio_ai", "#05 MediaPipe, #13 YAMNet, #28 TF.js & Nano"],
              ["extract_vector", "#17 OCR, #10 LangExtract, #02/#06 Vector & DB"],
              ["phone_address", "#11 Telefon & #30 Adrese"],
              ["optimize_forecast", "#08 OR-Tools & #09 TimesFM"],
              ["voice_media", "#25-#27 DSP, #23 Ink, #24 QR & #29 3D"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={workbenchTab === id}
              onClick={() => setWorkbenchTab(id)}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                workbenchTab === id
                  ? "bg-purple-600 border-purple-400 text-white"
                  : "bg-[#16122d] border-purple-900/50 text-purple-200 hover:bg-purple-950/60"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* WORKBENCH TAB 0: #05 MediaPipe, #13 YAMNet, #28 TensorFlow.js, #03 Nano, #20 Translator */}
        {workbenchTab === "vision_audio_ai" && <GoogleWebAiWorkbench />}

        {/* WORKBENCH TAB 1: #11 libphonenumber & #30 libaddressinput */}
        {workbenchTab === "phone_address" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <Phone className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>#11 libphonenumber — Validare numere</span>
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

            <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <MapPin className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>#30 libaddressinput — Validare adrese</span>
              </h4>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={addrCountry}
                  onChange={(e) => setAddrCountry(e.target.value as SupportedAddressCountry)}
                  aria-label="Țară adresă"
                  className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
                >
                  {(["RO", "DE", "FR", "IT", "ES", "GB", "US"] as const).map((c) => (
                    <option key={c} value={c}>
                      {c} — {getAddressRuleMeta(c).countryName}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={addrZip}
                  onChange={(e) => setAddrZip(e.target.value)}
                  placeholder={`Cod poștal (${addrMeta.zipExample})`}
                  className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  value={addrStreet}
                  onChange={(e) => setAddrStreet(e.target.value)}
                  placeholder="Stradă și număr"
                  className="col-span-2 bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  value={addrCity}
                  onChange={(e) => setAddrCity(e.target.value)}
                  placeholder="Localitate"
                  className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  value={addrAdmin}
                  onChange={(e) => setAddrAdmin(e.target.value)}
                  placeholder={addrMeta.adminAreaLabel}
                  className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
                />
              </div>
              <div className="p-3 rounded-lg bg-[#120f24] border border-purple-900/40 text-xs space-y-1">
                {addrResult.valid ? (
                  <>
                    <p className="text-emerald-300 font-semibold">Adresă validă ({addrMeta.countryName})</p>
                    <pre className="text-purple-100 whitespace-pre-wrap font-sans">{addrResult.formatted}</pre>
                  </>
                ) : (
                  addrResult.errors.map((err, i) => (
                    <p key={i} className="text-amber-300">
                      • {err}
                    </p>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* WORKBENCH TAB 2: #17 OCR + #10 LangExtract + #02/#06 Neural/Local Vector + #15/#21 IndexedDB */}
        {workbenchTab === "extract_vector" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <ScanText className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>#17 OCR Documente Offline → #10 LangExtract</span>
              </h4>
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] text-purple-300">
                  Încarcă fotografie document/factură (citită pe dispozitiv cu PaddleOCR):
                </label>
                <input
                  type="file"
                  accept="image/*"
                  disabled={ocrBusy}
                  onChange={handleOcrFile}
                  className="text-xs text-purple-200 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-purple-600 file:text-white file:text-xs file:font-semibold"
                />
                {ocrBusy && (
                  <p className="text-[11px] text-amber-300 flex items-center gap-1.5">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Recunoaștere OCR offline… {ocrPct}%
                  </p>
                )}
                {ocrInfo && <p className="text-[11px] text-emerald-300">{ocrInfo}</p>}
              </div>

              <textarea
                rows={4}
                value={extractInput}
                onChange={(e) => setExtractInput(e.target.value)}
                placeholder="Lipește text, contract, e-mail sau scanează o imagine mai sus..."
                className="bg-[#120f24] border border-purple-900/60 rounded-lg p-2.5 text-xs text-white resize-none"
              />
              <div className="p-3 rounded-lg bg-[#120f24] border border-purple-900/40 text-xs space-y-1 text-purple-100">
                <p className="text-[11px] font-semibold text-purple-300 flex items-center gap-1.5">
                  <FileSearch className="w-3.5 h-3.5" /> Entități extrase automat:
                </p>
                <p>E-mailuri: {extracted.emails.join(", ") || "—"}</p>
                <p>Telefoane: {extracted.phones.join(", ") || "—"}</p>
                <p>CUI/CIF: {extracted.cuis.join(", ") || "—"}</p>
                <p>IBAN: {extracted.ibans.join(", ") || "—"}</p>
                <p>Sume: {extracted.amounts.join(", ") || "—"}</p>
                <p>Date: {extracted.dates.join(", ") || "—"}</p>
              </div>
            </div>

            <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <Search className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>#02 / #06 Memorie Semantică (Instant + ONNX Neural)</span>
              </h4>
              <textarea
                rows={4}
                value={vectorCorpusText}
                onChange={(e) => setVectorCorpusText(e.target.value)}
                placeholder="Un document / notiță pe fiecare linie..."
                className="bg-[#120f24] border border-purple-900/60 rounded-lg p-2.5 text-xs text-white resize-none"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={vectorQuery}
                  onChange={(e) => setVectorQuery(e.target.value)}
                  placeholder="Caută semantic..."
                  className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-3 py-2 text-xs text-white"
                />
                <button
                  type="button"
                  disabled={neuralBusy}
                  onClick={handleRunNeuralSearch}
                  className="min-h-[36px] px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 shrink-0"
                >
                  {neuralBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>ONNX Neural</span>
                </button>
              </div>
              {neuralBusy && neuralPct !== null && (
                <p className="text-[11px] text-amber-300">Se încarcă modelul neural ONNX (~23 MB prima dată): {neuralPct}%</p>
              )}
              {neuralError && <p className="text-[11px] text-rose-300">{neuralError}</p>}

              <div className="space-y-1.5">
                <p className="text-[11px] text-purple-300/80">
                  {neuralHits ? "Rezultate Embeddings Neuronale ONNX (384D):" : "Rezultate vectoriale instant (0 MB):"}
                </p>
                {(neuralHits || vectorHits).length === 0 ? (
                  <p className="text-xs text-purple-300/70">Niciun rezultat cu scor de similaritate relevant.</p>
                ) : (
                  (neuralHits || vectorHits).slice(0, 4).map((hit) => (
                    <div
                      key={`${hit.index}-${hit.text.slice(0, 10)}`}
                      className="p-2 rounded-lg bg-[#120f24] border border-purple-900/40 text-xs flex items-center justify-between gap-2"
                    >
                      <span className="text-purple-100 truncate">{hit.text}</span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-950 text-indigo-300 shrink-0">
                        {hit.score.toFixed(2)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* #15 AppSearch / #21 Room / #22 DataStore Web Persistent IndexedDB */}
            <div className="md:col-span-2 p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <Database className="w-4 h-4 text-indigo-400" aria-hidden="true" />
                  <span>#15 / #21 / #22 Bază de date locală persistentă (IndexedDB · {dbNotes.length} înregistrări)</span>
                </h4>
                <input
                  type="text"
                  value={dbQuery}
                  onChange={(e) => setDbQuery(e.target.value)}
                  placeholder="Caută în baza locală..."
                  className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-1.5 text-xs text-white sm:w-56"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={dbTitle}
                  onChange={(e) => setDbTitle(e.target.value)}
                  placeholder="Titlu notiță / document..."
                  className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  value={dbContent}
                  onChange={(e) => setDbContent(e.target.value)}
                  placeholder="Conținut salvat local (persistă offline)..."
                  className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={handleAddDbNote}
                  className="min-h-[38px] px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold"
                >
                  Salvează în IndexedDB
                </button>
              </div>
              {filteredDbNotes.length > 0 && (
                <ul className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                  {filteredDbNotes.map((n) => (
                    <li
                      key={n.id}
                      className="p-2.5 rounded-lg bg-[#120f24] border border-purple-900/40 text-xs flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-white truncate">{n.title}</p>
                        {n.content && <p className="text-purple-300/80 truncate">{n.content}</p>}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteDbNote(n.id)}
                        aria-label={`Șterge ${n.title}`}
                        className="text-rose-300 hover:text-rose-200 p-1 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* WORKBENCH TAB 3: #08 Google OR-Tools & #09 TimesFM */}
        {workbenchTab === "optimize_forecast" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <Sliders className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>#08 Google OR-Tools — Optimizare program fără suprapuneri</span>
              </h4>
              <div className="grid grid-cols-4 gap-1.5">
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Activitate..."
                  className="col-span-2 bg-[#120f24] border border-purple-900/60 rounded-lg px-2 py-1.5 text-xs text-white"
                />
                <input
                  type="number"
                  step="0.5"
                  value={newTaskStart}
                  onChange={(e) => setNewTaskStart(e.target.value)}
                  placeholder="Start"
                  aria-label="Ora start"
                  className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2 py-1.5 text-xs text-white"
                />
                <input
                  type="number"
                  step="0.5"
                  value={newTaskEnd}
                  onChange={(e) => setNewTaskEnd(e.target.value)}
                  placeholder="Final"
                  aria-label="Ora final"
                  className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2 py-1.5 text-xs text-white"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={newTaskPriority}
                  onChange={(e) => setNewTaskPriority(e.target.value)}
                  aria-label="Prioritate 1-10"
                  className="w-24 bg-[#120f24] border border-purple-900/60 rounded-lg px-2 py-1.5 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={addScheduleCandidate}
                  className="flex-1 min-h-[34px] rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white"
                >
                  Adaugă în optimizator
                </button>
              </div>
              <div className="p-3 rounded-lg bg-[#120f24] border border-purple-900/40 text-xs space-y-1.5">
                <p className="text-emerald-300 font-semibold">
                  Soluție optimă: {optimizedSchedule.selected.length} activități · Prioritate totală{" "}
                  {optimizedSchedule.totalPriority} ({optimizedSchedule.totalHours}h)
                </p>
                {optimizedSchedule.selected.map((s) => (
                  <div key={s.id} className="text-purple-100">
                    ✓ {s.startHour}:00–{s.endHour}:00 · {s.title} (P{s.priority})
                  </div>
                ))}
                {optimizedSchedule.dropped.length > 0 && (
                  <p className="text-[11px] text-amber-300/90 pt-1">
                    Conflict evitat: {optimizedSchedule.dropped.map((d) => d.title).join(", ")}
                  </p>
                )}
              </div>
            </div>

            <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>#09 TimesFM — Prognoză locală serii de timp</span>
              </h4>
              <input
                type="text"
                value={seriesInput}
                onChange={(e) => setSeriesInput(e.target.value)}
                placeholder="Valori istorice separate prin virgulă..."
                className="bg-[#120f24] border border-purple-900/60 rounded-lg px-3 py-2 text-xs text-white"
              />
              <div className="flex items-center gap-2 text-xs text-purple-200">
                <span>Pași prognozați:</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={forecastHorizon}
                  onChange={(e) => setForecastHorizon(Number(e.target.value) || 4)}
                  className="w-16 bg-[#120f24] border border-purple-900/60 rounded-lg px-2 py-1 text-xs text-white"
                />
              </div>
              <div className="p-3 rounded-lg bg-[#120f24] border border-purple-900/40 text-xs space-y-1">
                {forecastResult.error ? (
                  <p className="text-amber-300">{forecastResult.error}</p>
                ) : (
                  <>
                    <p className="text-emerald-300 font-semibold">
                      Trend {forecastResult.trendDirection} (pantă {forecastResult.slope > 0 ? "+" : ""}
                      {forecastResult.slope}/pas)
                    </p>
                    {forecastResult.points.map((pt) => (
                      <div key={pt.step} className="flex items-center justify-between text-purple-100">
                        <span>Pasul #{pt.step}</span>
                        <span className="font-semibold text-white">{pt.predicted}</span>
                        <span className="text-[11px] text-purple-300/75">
                          [{pt.low} .. {pt.high}]
                        </span>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* WORKBENCH TAB 4: #25-#27 Audio DSP, #23 Digital Ink, #24 QR/Barcode & #29 WebGL2 3D */}
        {workbenchTab === "voice_media" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* #25 #26 #27 Live Audio DSP */}
            <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <AudioWaveform className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>#25 AEC · #26 NoiseSuppressor · #27 AGC</span>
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
                    className="min-h-[38px] px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Pornește test microfon DSP</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopDspTest}
                    className="min-h-[38px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5"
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
                    <p className="text-[11px] text-purple-200/80">
                      Hardware raportat: AEC={String(dspSettings.echoCancellation ?? "?")} · NS=
                      {String(dspSettings.noiseSuppression ?? "?")} · AGC=
                      {String(dspSettings.autoGainControl ?? "?")}
                    </p>
                  )}
                </div>
              )}
              {dspError && <p className="text-xs text-rose-300">{dspError}</p>}
            </div>

            {/* #23 Digital Ink Pad */}
            <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <PenTool className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                  <span>#23 Digital Ink — Captură scris de mână</span>
                </h4>
                <span className="text-[11px] text-purple-300/80">{inkStrokes.length} trasee</span>
              </div>
              <canvas
                ref={inkCanvasRef}
                width={340}
                height={110}
                onPointerDown={handleInkDown}
                onPointerMove={handleInkMove}
                onPointerUp={handleInkUp}
                onPointerLeave={handleInkUp}
                className="w-full h-[110px] rounded-lg bg-[#120f24] border border-purple-900/60 touch-none cursor-crosshair"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={clearInkCanvas}
                  className="min-h-[34px] px-3 rounded-lg border border-purple-700/60 text-xs text-purple-200 hover:bg-purple-950/60"
                >
                  Șterge
                </button>
                <button
                  type="button"
                  disabled={inkStrokes.length === 0}
                  onClick={copyInkJson}
                  className="min-h-[34px] px-3 rounded-lg bg-purple-600/80 hover:bg-purple-500 text-xs text-white font-semibold disabled:opacity-40"
                >
                  {inkCopied ? "Copiat JSON!" : "Copiază trasee JSON"}
                </button>
              </div>
            </div>

            {/* #24 Google Code Scanner (BarcodeDetector) */}
            <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <QrCode className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>#24 Google Code Scanner — QR &amp; Coduri de bare</span>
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

            {/* #29 Google Filament WebGL2 Live 3D Avatar + Device Hardware Probe */}
            <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-2.5">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-indigo-400" aria-hidden="true" />
                <span>#29 Avatar 3D WebGL2 &amp; Diagnostic Dispozitiv</span>
              </h4>
              <WebGlAvatarCanvas />
              {capabilities && (
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <div className="p-1.5 rounded-lg bg-[#120f24] text-purple-100">
                    WebGL2:{" "}
                    <strong className={capabilities.webGl2 ? "text-emerald-300" : "text-rose-300"}>
                      {capabilities.webGl2 ? "Activ" : "Indisponibil"}
                    </strong>
                  </div>
                  <div className="p-1.5 rounded-lg bg-[#120f24] text-purple-100">
                    WebGPU:{" "}
                    <strong className={capabilities.webGpu ? "text-emerald-300" : "text-amber-300"}>
                      {capabilities.webGpu ? "Activ" : "Fallback WebGL"}
                    </strong>
                  </div>
                  <div className="p-1.5 rounded-lg bg-[#120f24] text-purple-200 col-span-2 truncate">
                    GPU: {capabilities.gpuRenderer}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Complete 40-Technology Searchable Catalog */}
      <section className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-purple-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Caută după număr (01–40), nume sau funcționalitate..."
              className="w-full bg-[#16122d] border border-purple-900/60 rounded-xl pl-9 pr-3 py-2 text-xs text-white"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as Google40CategoryId | "all")}
            aria-label="Filtrează după categorie"
            className="bg-[#16122d] border border-purple-900/60 rounded-xl px-3 py-2 text-xs text-white"
          >
            <option value="all">Toate categoriile (01–40)</option>
            {GOOGLE_40_CATEGORIES.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.code}. {cat.title}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as Google40RuntimeStatus | "all")}
            aria-label="Filtrează după stare rulare"
            className="bg-[#16122d] border border-purple-900/60 rounded-xl px-3 py-2 text-xs text-white"
          >
            <option value="all">Toate stările</option>
            {(Object.keys(STATUS_META) as Google40RuntimeStatus[]).map((k) => (
              <option key={k} value={k}>
                {STATUS_META[k].label}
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
                  {items.map((tech) => {
                    const meta = STATUS_META[tech.runtimeStatus];
                    return (
                      <div
                        key={tech.id}
                        className="p-3.5 rounded-xl bg-[#16122d] border border-purple-900/40 flex flex-col gap-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded bg-purple-950 text-purple-300 border border-purple-800/50 shrink-0">
                              {tech.nr}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-white truncate">{tech.name}</p>
                              <p className="text-xs text-purple-300/90">{tech.functionality}</p>
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </div>

                        <p className="text-[11px] text-purple-200/75 leading-relaxed">{tech.auraNotes}</p>

                        <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                          <div className="flex items-center gap-2 text-[10px] text-purple-300/80">
                            <span className="inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                              Local
                            </span>
                            {tech.requiresDownload && (
                              <span className="inline-flex items-center gap-1">
                                <Download className="w-3 h-3 text-amber-300" aria-hidden="true" />
                                Descărcare
                              </span>
                            )}
                            {tech.requiresLocalServer && (
                              <span className="inline-flex items-center gap-1">
                                <Server className="w-3 h-3 text-indigo-300" aria-hidden="true" />
                                PC / Server
                              </span>
                            )}
                            {tech.runtimeStatus === "android_native" && (
                              <span className="inline-flex items-center gap-1">
                                <Smartphone className="w-3 h-3 text-purple-300" aria-hidden="true" />
                                Android
                              </span>
                            )}
                            {tech.runtimeStatus === "android_toolchain" && (
                              <span className="inline-flex items-center gap-1">
                                <Cpu className="w-3 h-3 text-slate-300" aria-hidden="true" />
                                Dev Tools
                              </span>
                            )}
                          </div>

                          {tech.workbenchTab && (
                            <button
                              type="button"
                              onClick={() => jumpToWorkbench(tech.workbenchTab!)}
                              className="text-[11px] font-semibold text-purple-300 hover:text-white underline"
                            >
                              Deschide în atelier
                            </button>
                          )}
                          {tech.navigateView && (
                            <button
                              type="button"
                              onClick={() => onNavigateView(tech.navigateView!)}
                              className="text-[11px] font-semibold text-purple-300 hover:text-white underline"
                            >
                              Deschide modulul
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
