import React, { useEffect, useState } from "react";
import {
  BookOpen,
  Bot,
  Brain,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Languages,
  Loader2,
  Search,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import {
  classifyTextMediaPipe,
  compareTextsMediaPipe,
  detectLanguageMediaPipe,
  disposeMediaPipeGenAi,
  runMediaPipeGenAiFromModel,
  searchEmbeddingGemmaLocal,
  type EmbeddingGemmaSearchResult,
  type MediaPipeLanguageHit,
  type MediaPipeTextClassHit,
  type MediaPipeTextSimilarityHit,
} from "../lib/google-web-ai-engines";
import { GoogleModelViewerPanel } from "./GoogleModelViewerPanel";

const OFFICIAL_API_BASE = "/api/integrations/google-official";

interface OfficialStatus {
  adk: { package: string; model: string; configured: boolean; tools: string[] };
  books: { api: string; keyConfigured: boolean };
  safeBrowsing: { api: string; configured: boolean; envVar: string };
  knowledgeGraph: { api: string; configured: boolean; envVar: string };
  factCheck: { api: string; configured: boolean; envVar: string };
}

export function GoogleTextAndEmbeddingWorkbench() {
  // MediaPipe Text
  const [mpText, setMpText] = useState("Aceasta este o propoziție în limba română pentru testul MediaPipe.");
  const [mpLangBusy, setMpLangBusy] = useState(false);
  const [mpLangHits, setMpLangHits] = useState<MediaPipeLanguageHit[] | null>(null);
  const [mpClassBusy, setMpClassBusy] = useState(false);
  const [mpClassHits, setMpClassHits] = useState<MediaPipeTextClassHit[] | null>(null);
  const [mpTextError, setMpTextError] = useState<string | null>(null);

  const [useQuery, setUseQuery] = useState("public procurement medical equipment");
  const [useCorpus, setUseCorpus] = useState(
    "SEAP tender for hospital scanners and medical devices\nMonthly electricity bill and office rent\nAI neural embeddings for semantic search"
  );
  const [useBusy, setUseBusy] = useState(false);
  const [useHits, setUseHits] = useState<MediaPipeTextSimilarityHit[] | null>(null);

  // Real Google EmbeddingGemma 300M (ONNX q8)
  const [egQuery, setEgQuery] = useState("licitație echipamente medicale și buget");
  const [egCorpus, setEgCorpus] = useState(
    "Ședință buget Q2 cu echipa financiară marți la 10:00\nOfertă SEAP pentru echipamente medicale\nListă cumpărături: cafea, baterii, hârtie imprimantă"
  );
  const [egBusy, setEgBusy] = useState(false);
  const [egPct, setEgPct] = useState<number | null>(null);
  const [egResult, setEgResult] = useState<EmbeddingGemmaSearchResult | null>(null);
  const [egError, setEgError] = useState<string | null>(null);

  const handleLangDetect = async () => {
    setMpLangBusy(true);
    setMpTextError(null);
    try {
      setMpLangHits(await detectLanguageMediaPipe(mpText));
    } catch (err: any) {
      setMpTextError(err?.message || "Nu am putut rula MediaPipe LanguageDetector.");
    } finally {
      setMpLangBusy(false);
    }
  };

  const handleTextClassify = async () => {
    setMpClassBusy(true);
    setMpTextError(null);
    try {
      setMpClassHits(await classifyTextMediaPipe(mpText));
    } catch (err: any) {
      setMpTextError(err?.message || "Nu am putut rula MediaPipe TextClassifier.");
    } finally {
      setMpClassBusy(false);
    }
  };

  const handleUseEmbed = async () => {
    setUseBusy(true);
    setMpTextError(null);
    try {
      setUseHits(await compareTextsMediaPipe(useQuery, useCorpus.split("\n")));
    } catch (err: any) {
      setMpTextError(err?.message || "Nu am putut rula MediaPipe TextEmbedder.");
    } finally {
      setUseBusy(false);
    }
  };

  const handleEmbeddingGemma = async () => {
    setEgBusy(true);
    setEgError(null);
    setEgPct(0);
    try {
      const res = await searchEmbeddingGemmaLocal(egQuery, egCorpus.split("\n"), (p) => setEgPct(p));
      setEgResult(res);
    } catch (err: any) {
      setEgError(err?.message || "Nu am putut încărca modelul EmbeddingGemma 300M ONNX.");
    } finally {
      setEgBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* MediaPipe Text */}
      <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
        <h4 className="text-sm font-bold text-white flex items-center gap-2">
          <Languages className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          <span>MediaPipe Text (@mediapipe/tasks-text)</span>
        </h4>
        <p className="text-xs text-purple-200/75">
          Modele oficiale Google <code className="text-purple-200">.tflite</code> în browser (WASM): detecție limbă
          (110+ limbi), clasificare BERT (EN) și similaritate Universal Sentence Encoder.
        </p>
        <textarea
          rows={2}
          value={mpText}
          aria-label="Text de analizat"
          onChange={(e) => setMpText(e.target.value)}
          className="bg-[#120f24] border border-purple-900/60 rounded-lg p-2 text-xs text-white resize-none"
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={mpLangBusy}
            onClick={handleLangDetect}
            className="min-h-[44px] px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {mpLangBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Detectează limba</span>
          </button>
          <button
            type="button"
            disabled={mpClassBusy}
            onClick={handleTextClassify}
            className="min-h-[44px] px-3 rounded-lg border border-purple-700/60 text-purple-100 hover:bg-purple-950/60 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {mpClassBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Clasifică BERT (EN)</span>
          </button>
        </div>
        {mpLangHits && (
          <div className="p-2.5 rounded-lg bg-[#120f24] border border-emerald-500/30 text-xs text-emerald-200 space-y-0.5">
            {mpLangHits.map((h) => (
              <div key={h.languageCode} className="flex justify-between">
                <span>Limbă: {h.languageCode}</span>
                <span className="font-mono">{Math.round(h.probability * 100)}%</span>
              </div>
            ))}
          </div>
        )}
        {mpClassHits && (
          <div className="p-2.5 rounded-lg bg-[#120f24] border border-indigo-500/30 text-xs text-indigo-200 space-y-0.5">
            {mpClassHits.map((c) => (
              <div key={c.categoryName} className="flex justify-between">
                <span>{c.categoryName}</span>
                <span className="font-mono">{Math.round(c.score * 100)}%</span>
              </div>
            ))}
          </div>
        )}

        <div className="border-t border-purple-900/40 pt-3 flex flex-col gap-2">
          <p className="text-xs font-semibold text-purple-200">
            TextEmbedder — Universal Sentence Encoder (cosinus real)
          </p>
          <input
            type="text"
            value={useQuery}
            aria-label="Text de comparat"
            onChange={(e) => setUseQuery(e.target.value)}
            className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-1.5 text-xs text-white"
          />
          <textarea
            rows={3}
            value={useCorpus}
            aria-label="Texte cu care se compară, câte unul pe linie"
            onChange={(e) => setUseCorpus(e.target.value)}
            className="bg-[#120f24] border border-purple-900/60 rounded-lg p-2 text-xs text-white resize-none"
          />
          <button
            type="button"
            disabled={useBusy}
            onClick={handleUseEmbed}
            className="min-h-[44px] self-start px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {useBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Compară semantic (USE)</span>
          </button>
          {useHits && (
            <div className="space-y-1">
              {useHits.map((h) => (
                <div
                  key={`${h.index}-${h.text.slice(0, 8)}`}
                  className="p-2 rounded-lg bg-[#120f24] border border-purple-900/40 text-xs flex justify-between gap-2"
                >
                  <span className="text-purple-100 truncate">{h.text}</span>
                  <span className="font-mono text-emerald-300 shrink-0">{h.score.toFixed(3)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        {mpTextError && <p className="text-xs text-rose-300">{mpTextError}</p>}
      </div>

      {/* Real Google EmbeddingGemma 300M */}
      <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
        <h4 className="text-sm font-bold text-white flex items-center gap-2">
          <Brain className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          <span>Google EmbeddingGemma 300M (ONNX q8)</span>
        </h4>
        <p className="text-xs text-purple-200/75">
          Rulează modelul real <code className="text-purple-200">onnx-community/embeddinggemma-300m-ONNX</code> ({" "}
          <strong>dtype: q8</strong>, WebGPU cu fallback WASM) prin{" "}
          <code className="text-purple-200">@huggingface/transformers</code>, cu prefixele oficiale Google. Prima
          încărcare descarcă modelul (~300 MB).
        </p>
        <input
          type="text"
          value={egQuery}
          onChange={(e) => setEgQuery(e.target.value)}
          placeholder="Întrebare / căutare semantică..."
          className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
        />
        <textarea
          rows={4}
          value={egCorpus}
          onChange={(e) => setEgCorpus(e.target.value)}
          placeholder="Un document pe linie..."
          className="bg-[#120f24] border border-purple-900/60 rounded-lg p-2 text-xs text-white resize-none"
        />
        <button
          type="button"
          disabled={egBusy}
          onClick={handleEmbeddingGemma}
          className="min-h-[44px] self-start px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          {egBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          <span>{egBusy ? "Se încarcă EmbeddingGemma…" : "Rulează EmbeddingGemma 300M"}</span>
        </button>
        {egBusy && egPct !== null && (
          <p className="text-xs text-amber-300">Descărcare model ONNX: {egPct}%</p>
        )}
        {egError && <p className="text-xs text-rose-300">{egError}</p>}
        {egResult && (
          <div className="space-y-1.5">
            <p className="text-xs text-emerald-300">
              Model real activ: {egResult.model} · {egResult.dimensions}D
            </p>
            {egResult.hits.map((h) => (
              <div
                key={`${h.index}-${h.text.slice(0, 8)}`}
                className="p-2 rounded-lg bg-[#120f24] border border-emerald-500/30 text-xs flex justify-between gap-2"
              >
                <span className="text-purple-100 truncate">{h.text}</span>
                <span className="font-mono text-emerald-300 shrink-0">{h.score.toFixed(4)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function GoogleGenAiAnd3dWorkbench() {
  const [modelFile, setModelFile] = useState<File | null>(null);
  const [modelUrl, setModelUrl] = useState("");
  const [prompt, setPrompt] = useState("Explică în două propoziții cum funcționează AI local pe dispozitiv.");
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      disposeMediaPipeGenAi();
    };
  }, []);

  const handleRun = async () => {
    setBusy(true);
    setError(null);
    setOutput(null);
    try {
      const res = await runMediaPipeGenAiFromModel(
        { file: modelFile || undefined, url: modelFile ? undefined : modelUrl },
        prompt
      );
      setOutput(res);
    } catch (err: any) {
      setError(err?.message || "Nu am putut rula @mediapipe/tasks-genai.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
        <h4 className="text-sm font-bold text-white flex items-center gap-2">
          <Cpu className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          <span>MediaPipe GenAI (@mediapipe/tasks-genai)</span>
        </h4>
        <p className="text-xs text-purple-200/75">
          Runtime oficial Google (WebGPU/WASM) pentru modele <strong>Gemma / LiteRT</strong> locale. Încarcă un fișier{" "}
          <code className="text-purple-200">.task</code> sau <code className="text-purple-200">.litertlm</code> real de
          pe dispozitiv (sau un URL HTTPS). Nu trimite date în cloud.
        </p>

        <label className="min-h-[44px] self-start px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{modelFile ? modelFile.name : "Alege fișier .task / .litertlm"}</span>
          <input
            type="file"
            accept=".task,.litertlm,.bin"
            onChange={(e) => setModelFile(e.target.files?.[0] || null)}
            className="hidden"
          />
        </label>

        {!modelFile && (
          <input
            type="url"
            value={modelUrl}
            onChange={(e) => setModelUrl(e.target.value)}
            placeholder="...sau URL HTTPS al modelului web Gemma/LiteRT"
            className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
          />
        )}

        <textarea
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          className="bg-[#120f24] border border-purple-900/60 rounded-lg p-2 text-xs text-white resize-none"
        />

        <button
          type="button"
          disabled={busy || (!modelFile && !modelUrl.trim())}
          onClick={handleRun}
          className="min-h-[44px] self-start px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          <span>{busy ? "Se încarcă și generează…" : "Rulează modelul local"}</span>
        </button>

        {output && (
          <div className="p-3 rounded-lg bg-[#120f24] border border-emerald-500/30 text-xs text-purple-100 whitespace-pre-wrap">
            {output}
          </div>
        )}
        {error && <p className="text-xs text-rose-300">{error}</p>}
      </div>

      <GoogleModelViewerPanel />
    </div>
  );
}

export function GoogleAdkAndApisWorkbench() {
  const [status, setStatus] = useState<OfficialStatus | null>(null);
  const [adkPrompt, setAdkPrompt] = useState("Cât este ceasul acum pe server și ce servicii Google sunt configurate?");
  const [adkBusy, setAdkBusy] = useState(false);
  const [adkResult, setAdkResult] = useState<{ model: string; toolCalls: string[]; reply: string } | null>(null);
  const [adkError, setAdkError] = useState<string | null>(null);

  const [booksQuery, setBooksQuery] = useState("Clean Architecture");
  const [booksBusy, setBooksBusy] = useState(false);
  const [books, setBooks] = useState<Array<{ id: string; title: string; authors: string[]; infoLink: string }>>([]);
  const [booksError, setBooksError] = useState<string | null>(null);

  const [safeUrl, setSafeUrl] = useState("https://example.com");
  const [safeBusy, setSafeBusy] = useState(false);
  const [safeOut, setSafeOut] = useState<string | null>(null);
  const [safeError, setSafeError] = useState<string | null>(null);

  const [kgQuery, setKgQuery] = useState("Google");
  const [kgOut, setKgOut] = useState<Array<{ name: string; description: string }>>([]);
  const [kgError, setKgError] = useState<string | null>(null);

  const [fcQuery, setFcQuery] = useState("vaccine");
  const [fcOut, setFcOut] = useState<Array<{ text: string; rating: string; publisher: string }>>([]);
  const [fcError, setFcError] = useState<string | null>(null);

  useEffect(() => {
    void fetch(`${OFFICIAL_API_BASE}/status`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setStatus(d))
      .catch(() => {});
  }, []);

  const runAdk = async () => {
    setAdkBusy(true);
    setAdkError(null);
    setAdkResult(null);
    try {
      const resp = await fetch(`${OFFICIAL_API_BASE}/adk/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: adkPrompt }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setAdkError(data?.error || `HTTP ${resp.status}`);
        return;
      }
      setAdkResult({ model: data.model, toolCalls: data.toolCalls || [], reply: data.reply || "" });
    } catch (err: any) {
      setAdkError(err?.message || "Eroare la apelarea @google/adk.");
    } finally {
      setAdkBusy(false);
    }
  };

  const searchBooks = async () => {
    setBooksBusy(true);
    setBooksError(null);
    setBooks([]);
    try {
      const resp = await fetch(`${OFFICIAL_API_BASE}/books?q=${encodeURIComponent(booksQuery)}`);
      const data = await resp.json();
      if (!resp.ok) {
        setBooksError(data?.error || `HTTP ${resp.status}`);
        return;
      }
      setBooks(data.items || []);
    } catch (err: any) {
      setBooksError(err?.message || "Eroare la căutarea în Google Books.");
    } finally {
      setBooksBusy(false);
    }
  };

  const checkSafeBrowsing = async () => {
    setSafeBusy(true);
    setSafeOut(null);
    setSafeError(null);
    try {
      const resp = await fetch(`${OFFICIAL_API_BASE}/safe-browsing`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: safeUrl }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setSafeError(data?.error || `HTTP ${resp.status}`);
        return;
      }
      setSafeOut(
        data.safe
          ? `URL sigur (0 amenințări găsite pentru ${data.url}).`
          : `ATENȚIE: ${data.matches?.length || 1} potriviri de risc detectate!`
      );
    } catch (err: any) {
      setSafeError(err?.message || "Eroare la verificarea Safe Browsing.");
    } finally {
      setSafeBusy(false);
    }
  };

  const searchKg = async () => {
    setKgError(null);
    setKgOut([]);
    const resp = await fetch(`${OFFICIAL_API_BASE}/knowledge-graph?q=${encodeURIComponent(kgQuery)}`);
    const data = await resp.json();
    if (!resp.ok) {
      setKgError(data?.error || `HTTP ${resp.status}`);
      return;
    }
    setKgOut((data.items || []).map((i: any) => ({ name: i.name, description: i.description || "" })));
  };

  const searchFc = async () => {
    setFcError(null);
    setFcOut([]);
    const resp = await fetch(`${OFFICIAL_API_BASE}/fact-check?q=${encodeURIComponent(fcQuery)}`);
    const data = await resp.json();
    if (!resp.ok) {
      setFcError(data?.error || `HTTP ${resp.status}`);
      return;
    }
    setFcOut(
      (data.claims || []).map((c: any) => ({
        text: c.text,
        rating: c.review?.rating || "—",
        publisher: c.review?.publisher || "",
      }))
    );
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* Real @google/adk server runner */}
      <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-white flex items-center gap-2">
            <Bot className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <span>Google ADK (@google/adk) — Server</span>
          </h4>
          {status && (
            <span
              className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${
                status.adk.configured
                  ? "bg-emerald-950/70 text-emerald-300 border-emerald-500/40"
                  : "bg-amber-950/70 text-amber-300 border-amber-500/40"
              }`}
            >
              {status.adk.configured ? "Activ" : "Lipsește GEMINI_API_KEY"}
            </span>
          )}
        </div>
        <p className="text-xs text-purple-200/75">
          Rulează oficial <code className="text-purple-200">LlmAgent</code> +{" "}
          <code className="text-purple-200">FunctionTool</code> +{" "}
          <code className="text-purple-200">InMemoryRunner</code> pe server (unelte:{" "}
          <code className="text-purple-200">get_server_time_ro</code>,{" "}
          <code className="text-purple-200">check_official_google_status</code>,{" "}
          <code className="text-purple-200">search_google_books</code>). Protejat prin AP Cost Guard.
        </p>
        <textarea
          rows={3}
          value={adkPrompt}
          aria-label="Întrebare pentru agentul ADK"
          onChange={(e) => setAdkPrompt(e.target.value)}
          className="bg-[#120f24] border border-purple-900/60 rounded-lg p-2 text-xs text-white resize-none"
        />
        <button
          type="button"
          disabled={adkBusy}
          onClick={runAdk}
          className="min-h-[44px] self-start px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          {adkBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          <span>{adkBusy ? "Rulez agentul ADK…" : "Execută agentul ADK"}</span>
        </button>
        {adkResult && (
          <div className="p-3 rounded-lg bg-[#120f24] border border-emerald-500/30 text-xs space-y-1.5">
            <p className="text-xs text-emerald-300 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              Model: {adkResult.model}
              {adkResult.toolCalls.length > 0 ? ` · Unelte apelate: ${adkResult.toolCalls.join(", ")}` : ""}
            </p>
            <p className="text-purple-100 whitespace-pre-wrap">{adkResult.reply}</p>
          </div>
        )}
        {adkError && <p className="text-xs text-amber-300">{adkError}</p>}
      </div>

      {/* Official Google REST APIs */}
      <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
        <h4 className="text-sm font-bold text-white flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          <span>API-uri oficiale Google (fără date simulate)</span>
        </h4>

        {/* Books */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-purple-100 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              Google Books API
            </span>
            <span className="text-xs text-purple-300/80">
              {status?.books.keyConfigured ? "Cheie dedicată activă" : "Cotă partajată / opțional cheie"}
            </span>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={booksQuery}
              aria-label="Caută o carte"
              onChange={(e) => setBooksQuery(e.target.value)}
              className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-1.5 text-xs text-white"
            />
            <button
              type="button"
              disabled={booksBusy}
              onClick={searchBooks}
              className="min-h-[44px] px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
            >
              <Search className="w-3 h-3" aria-hidden="true" />
              <span>Caută</span>
            </button>
          </div>
          {booksError && <p className="text-xs text-amber-300">{booksError}</p>}
          {books.length > 0 && (
            <ul className="space-y-1 max-h-28 overflow-y-auto text-xs">
              {books.slice(0, 5).map((b) => (
                <li key={b.id} className="p-1.5 rounded bg-[#120f24] flex items-center justify-between gap-2">
                  <span className="text-purple-100 truncate">
                    {b.title} {b.authors.length ? `— ${b.authors[0]}` : ""}
                  </span>
                  {b.infoLink && (
                    <a
                      href={b.infoLink}
                      target="_blank"
                      rel="noreferrer"
                      className="text-indigo-300 shrink-0"
                      aria-label={`Deschide ${b.title}`}
                    >
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Safe Browsing */}
        <div className="border-t border-purple-900/40 pt-2 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-purple-100 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-indigo-400" aria-hidden="true" />
              Safe Browsing API v4
            </span>
            <span className="text-xs text-amber-300/90">
              {status?.safeBrowsing.configured ? "Configurat" : "Opțional: GOOGLE_SAFE_BROWSING_API_KEY"}
            </span>
          </div>
          <div className="flex gap-2">
            <input
              type="url"
              value={safeUrl}
              aria-label="Adresa de verificat"
              onChange={(e) => setSafeUrl(e.target.value)}
              className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-1.5 text-xs text-white"
            />
            <button
              type="button"
              disabled={safeBusy}
              onClick={checkSafeBrowsing}
              className="min-h-[44px] px-3 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60"
            >
              Verifică
            </button>
          </div>
          {safeOut && <p className="text-xs text-emerald-300">{safeOut}</p>}
          {safeError && <p className="text-xs text-amber-300">{safeError}</p>}
        </div>

        {/* Knowledge Graph & Fact Check */}
        <div className="border-t border-purple-900/40 pt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="space-y-1">
            <p className="text-xs text-purple-200 font-semibold">
              Knowledge Graph{" "}
              <span className="text-xs font-normal text-amber-300/80">
                ({status?.knowledgeGraph.configured ? "Activ" : "fără cheie"})
              </span>
            </p>
            <div className="flex gap-1">
              <input
                type="text"
                value={kgQuery}
                aria-label="Caută în Knowledge Graph"
                onChange={(e) => setKgQuery(e.target.value)}
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-2 py-1 text-xs text-white"
              />
              <button
                type="button"
                onClick={searchKg}
                className="px-2 rounded-lg border border-purple-700/60 text-xs text-purple-100"
              >
                OK
              </button>
            </div>
            {kgError && <p className="text-xs text-amber-300">{kgError}</p>}
            {kgOut.map((k, idx) => (
              <p key={idx} className="text-xs text-emerald-200 truncate">
                • {k.name} {k.description ? `(${k.description})` : ""}
              </p>
            ))}
          </div>
          <div className="space-y-1">
            <p className="text-xs text-purple-200 font-semibold">
              Fact Check Tools{" "}
              <span className="text-xs font-normal text-amber-300/80">
                ({status?.factCheck.configured ? "Activ" : "fără cheie"})
              </span>
            </p>
            <div className="flex gap-1">
              <input
                type="text"
                value={fcQuery}
                aria-label="Afirmația de verificat"
                onChange={(e) => setFcQuery(e.target.value)}
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-2 py-1 text-xs text-white"
              />
              <button
                type="button"
                onClick={searchFc}
                className="px-2 rounded-lg border border-purple-700/60 text-xs text-purple-100"
              >
                OK
              </button>
            </div>
            {fcError && <p className="text-xs text-amber-300">{fcError}</p>}
            {fcOut.map((f, idx) => (
              <p key={idx} className="text-xs text-emerald-200 truncate">
                • [{f.rating}] {f.text}
              </p>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
