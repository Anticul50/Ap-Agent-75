import React, { useEffect, useRef, useState } from "react";
import {
  Cpu,
  Download,
  Loader2,
  Play,
  RefreshCw,
  Send,
  Server,
  Square,
  Trash2,
  Zap,
} from "lucide-react";
import { webLLMEngine } from "../voice-hybrid/lib/llm/webllm-engine";
import type { LLMStatus, WebGPUHardwareReport } from "../voice-hybrid/lib/llm/llm-contract";

interface BridgeMessage {
  role: "user" | "assistant";
  content: string;
}

const DEFAULT_LOCAL_ENDPOINT = "http://localhost:11434";

function isAllowedLocalBridgeOrigin(raw: string): { ok: true; base: string } | { ok: false; error: string } {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { ok: false, error: "Folosește un URL http:// sau https:// (ex: http://localhost:11434)." };
    }
    const host = parsed.hostname.toLowerCase();
    const isLocalHost =
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "[::1]" ||
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host);
    if (!isLocalHost && parsed.protocol !== "https:") {
      return {
        ok: false,
        error: "Pentru servere din afara rețelei locale (localhost / LAN), este obligatoriu HTTPS.",
      };
    }
    return { ok: true, base: parsed.origin + parsed.pathname.replace(/\/+$/, "") };
  } catch {
    return { ok: false, error: "URL invalid. Exemplu: http://localhost:11434 (Ollama) sau http://localhost:1234 (LM Studio)." };
  }
}

export function LocalAiBridgePanel() {
  // === 1. WebLLM Offline Browser Engine ===
  const [hwProbe, setHwProbe] = useState<WebGPUHardwareReport | null>(null);
  const [llmStatus, setLlmStatus] = useState<LLMStatus>(() => webLLMEngine.getStatus().status);
  const [downloadPct, setDownloadPct] = useState<number>(0);
  const [downloadNote, setDownloadNote] = useState<string>("");
  const [llmError, setLlmError] = useState<string | null>(null);
  const [llmPrompt, setLlmPrompt] = useState("Explică în 2 propoziții cum funcționează AI-ul offline în browser.");
  const [llmMessages, setLlmMessages] = useState<BridgeMessage[]>([]);
  const [llmGenerating, setLlmGenerating] = useState(false);
  const llmAbortRef = useRef<AbortController | null>(null);

  // === 2. Local PC / Server Bridge (Ollama / LM Studio / Local Python AI) ===
  const [bridgePreset, setBridgePreset] = useState<"ollama" | "lmstudio" | "custom">("ollama");
  const [bridgeUrl, setBridgeUrl] = useState(DEFAULT_LOCAL_ENDPOINT);
  const [bridgeModels, setBridgeModels] = useState<string[]>([]);
  const [selectedModel, setSelectedModel] = useState("");
  const [bridgeConnecting, setBridgeConnecting] = useState(false);
  const [bridgeConnected, setBridgeConnected] = useState(false);
  const [bridgeError, setBridgeError] = useState<string | null>(null);
  const [bridgePrompt, setBridgePrompt] = useState("Salut! Ce model local rulezi acum pe PC-ul meu?");
  const [bridgeReply, setBridgeReply] = useState<string | null>(null);
  const [bridgeSending, setBridgeSending] = useState(false);

  useEffect(() => {
    let active = true;
    void webLLMEngine.probeHardware().then((probe) => {
      if (active) setHwProbe(probe);
    });
    return () => {
      active = false;
      llmAbortRef.current?.abort();
    };
  }, []);

  const handleInitWebLLM = async () => {
    setLlmError(null);
    setDownloadPct(0);
    setDownloadNote("Se pregătește descărcarea modelului WebGPU...");
    const ac = new AbortController();
    llmAbortRef.current = ac;
    try {
      setLlmStatus("loading");
      await webLLMEngine.initialize({
        allowDownload: true,
        signal: ac.signal,
        onProgress: (progress, message) => {
          setDownloadPct(Math.round(progress * 100));
          setDownloadNote(message || "Se încarcă...");
        },
      });
      setLlmStatus(webLLMEngine.getStatus().status);
      setDownloadNote("Model local încărcat și gata de utilizare offline.");
    } catch (err: any) {
      setLlmStatus(webLLMEngine.getStatus().status);
      setLlmError(err?.message || "Nu am putut inițializa WebLLM pe acest dispozitiv.");
    }
  };

  const handleUnloadWebLLM = async () => {
    llmAbortRef.current?.abort();
    await webLLMEngine.unload();
    setLlmStatus(webLLMEngine.getStatus().status);
    setDownloadPct(0);
    setDownloadNote("");
  };

  const handleSendWebLLM = async () => {
    const clean = llmPrompt.trim();
    if (!clean || llmGenerating) return;
    setLlmError(null);
    setLlmGenerating(true);
    const history = llmMessages.slice(-6);
    setLlmMessages((prev) => [...prev, { role: "user", content: clean }, { role: "assistant", content: "" }]);
    setLlmPrompt("");

    const ac = new AbortController();
    llmAbortRef.current = ac;
    try {
      const reply = await webLLMEngine.generate(clean, history, {
        signal: ac.signal,
        onPartial: (partial) => {
          setLlmMessages((prev) => {
            const copy = [...prev];
            if (copy.length > 0 && copy[copy.length - 1].role === "assistant") {
              copy[copy.length - 1] = { role: "assistant", content: partial };
            }
            return copy;
          });
        },
      });
      setLlmMessages((prev) => {
        const copy = [...prev];
        if (copy.length > 0 && copy[copy.length - 1].role === "assistant") {
          copy[copy.length - 1] = { role: "assistant", content: reply.text };
        }
        return copy;
      });
    } catch (err: any) {
      setLlmError(err?.message || "Eroare la generarea răspunsului offline.");
    } finally {
      setLlmGenerating(false);
    }
  };

  const handleSelectPreset = (preset: "ollama" | "lmstudio" | "custom") => {
    setBridgePreset(preset);
    setBridgeConnected(false);
    setBridgeError(null);
    if (preset === "ollama") setBridgeUrl("http://localhost:11434");
    else if (preset === "lmstudio") setBridgeUrl("http://localhost:1234");
  };

  const handleDiscoverLocalModels = async () => {
    setBridgeConnecting(true);
    setBridgeError(null);
    setBridgeConnected(false);
    setBridgeModels([]);

    const check = isAllowedLocalBridgeOrigin(bridgeUrl);
    if (!check.ok) {
      setBridgeConnecting(false);
      setBridgeError(check.error);
      return;
    }

    try {
      let models: string[] = [];
      if (bridgePreset === "ollama") {
        const res = await fetch(`${check.base}/api/tags`, { signal: AbortSignal.timeout(6000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { models?: Array<{ name?: string }> };
        models = (data.models || []).map((m) => String(m.name || "")).filter(Boolean);
      } else {
        const res = await fetch(`${check.base}/v1/models`, { signal: AbortSignal.timeout(6000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { data?: Array<{ id?: string }> };
        models = (data.data || []).map((m) => String(m.id || "")).filter(Boolean);
      }
      setBridgeModels(models);
      if (models.length > 0) setSelectedModel(models[0]);
      setBridgeConnected(true);
      if (models.length === 0) {
        setBridgeError("Serverul local a răspuns, dar nu are încă modele descărcate.");
      }
    } catch {
      setBridgeError(
        bridgePreset === "ollama"
          ? "Nu mă pot conecta la Ollama local. Pornește Ollama cu OLLAMA_ORIGINS=* pe PC-ul tău (http://localhost:11434)."
          : "Nu mă pot conecta la serverul local. Verifică portul și activează CORS în LM Studio / serverul tău local."
      );
    } finally {
      setBridgeConnecting(false);
    }
  };

  const handleSendLocalBridge = async () => {
    const clean = bridgePrompt.trim();
    if (!clean || !selectedModel || bridgeSending) return;
    const check = isAllowedLocalBridgeOrigin(bridgeUrl);
    if (!check.ok) {
      setBridgeError(check.error);
      return;
    }
    setBridgeSending(true);
    setBridgeError(null);
    setBridgeReply(null);

    try {
      const endpoint =
        bridgePreset === "ollama" ? `${check.base}/v1/chat/completions` : `${check.base}/v1/chat/completions`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: selectedModel,
          messages: [
            { role: "system", content: "Ești AURA, asistent personal în limba română. Răspunde clar și concis." },
            { role: "user", content: clean },
          ],
          temperature: 0.5,
          max_tokens: 400,
        }),
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data.choices?.[0]?.message?.content?.trim();
      setBridgeReply(text || "Modelul nu a returnat text.");
    } catch (err: any) {
      setBridgeError(err?.message || "Eroare la comunicarea cu modelul de pe PC-ul local.");
    } finally {
      setBridgeSending(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* 1. WebLLM Offline Browser Chat (WebGPU) */}
      <section className="p-5 bg-[#120f24] border border-purple-900/40 rounded-2xl flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Zap className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span>LLM Offline în Browser (WebGPU / WebLLM)</span>
            </h3>
            <p className="text-xs text-purple-200/75 mt-0.5">
              Rulează un model lingvistic direct pe placa video a dispozitivului, fără server și fără internet după
              descărcarea inițială.
            </p>
          </div>
          <span
            className={`text-[10px] font-semibold px-2.5 py-1 rounded-full border shrink-0 ${
              llmStatus === "ready"
                ? "bg-emerald-950/60 text-emerald-300 border-emerald-500/30"
                : llmStatus === "loading"
                  ? "bg-amber-950/60 text-amber-300 border-amber-500/30"
                  : "bg-purple-950/60 text-purple-300 border-purple-800/40"
            }`}
          >
            {llmStatus === "ready" ? "Activ offline" : llmStatus === "loading" ? "Se încarcă…" : "Pregătit"}
          </span>
        </div>

        {hwProbe && (
          <div className="p-3 rounded-xl bg-[#16122d] border border-purple-900/40 text-xs space-y-1">
            <div className="flex items-center justify-between text-purple-100">
              <span>WebGPU: {hwProbe.webgpuAvailable ? (hwProbe.compatible ? "Compatibil" : "Limitat") : "Indisponibil"}</span>
              <span className="font-mono text-[11px] text-purple-300">
                {hwProbe.deviceMemoryGB ? `RAM: ~${hwProbe.deviceMemoryGB} GB` : "RAM: N/A"}
                {hwProbe.estimatedVRAMMB ? ` · VRAM ~${hwProbe.estimatedVRAMMB} MB` : ""}
              </span>
            </div>
            <p className="text-[11px] text-purple-300/80">
              Model selectat: <strong className="text-white">{hwProbe.selectedModel}</strong>
              {hwProbe.incompatibilities.length > 0 ? ` — ${hwProbe.incompatibilities[0]}` : " — Pregătit pentru rulare locală"}
            </p>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {llmStatus !== "ready" ? (
            <button
              type="button"
              disabled={llmStatus === "loading" || !hwProbe?.compatible}
              onClick={() => void handleInitWebLLM()}
              className="min-h-[40px] px-3.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {llmStatus === "loading" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{llmStatus === "loading" ? `Descarc (${downloadPct}%)…` : "Descarcă și pornește LLM local"}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleUnloadWebLLM()}
              className="min-h-[40px] px-3.5 rounded-xl border border-rose-500/40 bg-rose-950/40 hover:bg-rose-950/70 text-rose-200 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Eliberează memoria GPU</span>
            </button>
          )}
        </div>

        {llmStatus === "loading" && (
          <div className="space-y-1">
            <div className="h-2 rounded-full bg-purple-950 overflow-hidden">
              <div className="h-full bg-emerald-400 transition-all" style={{ width: `${downloadPct}%` }} />
            </div>
            <p className="text-[11px] text-purple-300/80 truncate">{downloadNote}</p>
          </div>
        )}

        {llmStatus === "ready" && (
          <div className="flex flex-col gap-2">
            {llmMessages.length > 0 && (
              <div className="max-h-44 overflow-y-auto space-y-2 p-2.5 rounded-xl bg-[#0b0914] border border-purple-900/50">
                {llmMessages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`text-xs p-2 rounded-lg whitespace-pre-wrap ${
                      m.role === "user"
                        ? "bg-purple-950/60 text-purple-100 ml-6"
                        : "bg-[#16122d] text-emerald-100 mr-4"
                    }`}
                  >
                    <span className="font-semibold block text-[10px] uppercase text-purple-300/80 mb-0.5">
                      {m.role === "user" ? "Tu" : "LLM Local"}
                    </span>
                    {m.content || "…"}
                  </div>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <input
                type="text"
                value={llmPrompt}
                onChange={(e) => setLlmPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleSendWebLLM();
                }}
                placeholder="Întreabă modelul offline..."
                className="flex-1 min-w-0 bg-[#16122d] border border-purple-900/60 rounded-xl px-3 py-2 text-xs text-white"
              />
              {llmGenerating ? (
                <button
                  type="button"
                  onClick={() => llmAbortRef.current?.abort()}
                  className="min-h-[38px] px-3 rounded-xl bg-rose-600 text-white text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSendWebLLM()}
                  className="min-h-[38px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Trimite</span>
                </button>
              )}
            </div>
          </div>
        )}

        {llmError && <p className="text-xs text-rose-300">{llmError}</p>}
      </section>

      {/* 2. Local PC / Server AI Bridge (Ollama, LM Studio, Gemma 4, FunctionGemma, Local Python AI) */}
      <section className="p-5 bg-[#120f24] border border-purple-900/40 rounded-2xl flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Server className="w-4 h-4 text-indigo-400" aria-hidden="true" />
              <span>Bridge PC / Server Local (Ollama · LM Studio · Gemma 4)</span>
            </h3>
            <p className="text-xs text-purple-200/75 mt-0.5">
              Conectează browserul direct la PC-ul tău local (Gemma 4, FunctionGemma, Llama, Qwen sau server Python
              compatibil OpenAI). Traficul rămâne în rețeaua ta locală.
            </p>
          </div>
          <span
            className={`text-[10px] font-semibold px-2.5 py-1 rounded-full border shrink-0 ${
              bridgeConnected
                ? "bg-emerald-950/60 text-emerald-300 border-emerald-500/30"
                : "bg-purple-950/60 text-purple-300 border-purple-800/40"
            }`}
          >
            {bridgeConnected ? `${bridgeModels.length} modele` : "Neconectat"}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["ollama", "Ollama (:11434)"],
              ["lmstudio", "LM Studio (:1234)"],
              ["custom", "OpenAI-compatible"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => handleSelectPreset(id)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
                bridgePreset === id
                  ? "bg-indigo-600 border-indigo-400 text-white"
                  : "bg-[#16122d] border-purple-900/50 text-purple-200 hover:bg-purple-950/50"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            type="url"
            value={bridgeUrl}
            onChange={(e) => setBridgeUrl(e.target.value)}
            placeholder="http://localhost:11434"
            aria-label="Adresa serverului AI local"
            className="flex-1 min-w-0 bg-[#16122d] border border-purple-900/60 rounded-xl px-3 py-2 text-xs text-white font-mono"
          />
          <button
            type="button"
            disabled={bridgeConnecting}
            onClick={() => void handleDiscoverLocalModels()}
            className="min-h-[38px] px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {bridgeConnecting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>Scanează modele</span>
          </button>
        </div>

        {bridgeModels.length > 0 && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <Cpu className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                aria-label="Model local selectat"
                className="flex-1 min-w-0 bg-[#16122d] border border-purple-900/60 rounded-lg px-2.5 py-1.5 text-xs text-white"
              >
                {bridgeModels.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={bridgePrompt}
                onChange={(e) => setBridgePrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleSendLocalBridge();
                }}
                placeholder="Trimite un prompt către PC-ul tău..."
                className="flex-1 min-w-0 bg-[#16122d] border border-purple-900/60 rounded-xl px-3 py-2 text-xs text-white"
              />
              <button
                type="button"
                disabled={bridgeSending}
                onClick={() => void handleSendLocalBridge()}
                className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {bridgeSending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                <span>Rulează</span>
              </button>
            </div>
            {bridgeReply && (
              <div className="p-3 rounded-xl bg-[#0b0914] border border-emerald-500/30 text-xs text-emerald-100 whitespace-pre-wrap max-h-40 overflow-y-auto">
                {bridgeReply}
              </div>
            )}
          </div>
        )}

        {bridgeError && <p className="text-xs text-amber-300">{bridgeError}</p>}
      </section>
    </div>
  );
}
