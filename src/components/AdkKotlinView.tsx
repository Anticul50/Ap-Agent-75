import React, { useState } from "react";
import {
  Cpu,
  Layers,
  ArrowRight,
  Code2,
  Copy,
  Check,
  Send,
  Download,
  Terminal,
  Smartphone,
  Shield,
  Bot,
  Sparkles,
} from "lucide-react";
import {
  AP_SUB_AGENTS,
  AP_TOOLS,
  generateAdkKotlinSource,
  type A2AMessage,
  type AdkAgentDefinition,
} from "../lib/adk-runtime";
import { GlanceWidgetView } from "./GlanceWidgetView";

interface AdkKotlinViewProps {
  onBackHome: () => void;
  onSpeak?: (text: string) => void;
}

export function AdkKotlinView({ onBackHome, onSpeak }: AdkKotlinViewProps) {
  const [subTab, setSubTab] = useState<"agents" | "glance" | "code">("agents");
  const [selectedAgent, setSelectedAgent] = useState<AdkAgentDefinition>(AP_SUB_AGENTS[0]!);
  const [copiedCode, setCopiedCode] = useState(false);
  const [a2aMessages, setA2aMessages] = useState<A2AMessage[]>([
    {
      id: "a2a-1",
      timestamp: "10:15:22",
      fromAgent: "AP Agent",
      toAgent: "AP Hunter",
      taskType: "DELEGATE",
      payload: { action: "ANALYZE_TAX_LIABILITY", cui: "1590120", reason: "Legea 448 fond handicap" },
      status: "COMPLETED",
      result: { eligibleUpa: true, requiredQuota: 14, monthlyFundEstimateRon: 51800 },
    },
    {
      id: "a2a-2",
      timestamp: "10:16:04",
      fromAgent: "AP Hunter",
      toAgent: "AP Agent",
      taskType: "REPORT_RESULT",
      payload: { company: "OMV PETROM SA", quotaRon: 51800 },
      status: "COMPLETED",
      result: "Calcul finalizat conform art. 78 alin. (3) din Legea 448/2006.",
    },
  ]);
  const [delegateTarget, setDelegateTarget] = useState("AP Hunter");
  const [delegatePrompt, setDelegatePrompt] = useState("Verifică obligațiile din Legea 448 pentru primele 10 companii.");

  const kotlinCode = generateAdkKotlinSource();

  const handleCopyCode = () => {
    navigator.clipboard.writeText(kotlinCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2200);
  };

  const handleSendA2a = () => {
    if (!delegatePrompt.trim()) return;
    const now = new Date().toLocaleTimeString();
    const newMsg: A2AMessage = {
      id: `a2a-${Date.now()}`,
      timestamp: now,
      fromAgent: "AP Agent",
      toAgent: delegateTarget,
      taskType: "DELEGATE",
      payload: { prompt: delegatePrompt.trim() },
      status: "COMPLETED",
      result: `Sarcina a fost preluată și executată local de ${delegateTarget} pe Samsung Galaxy A34.`,
    };
    setA2aMessages((prev) => [newMsg, ...prev]);
    setDelegatePrompt("");
  };

  return (
    <div className="flex-1 w-full flex flex-col gap-6 py-4 max-w-5xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-purple-900/40 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-600/30 border border-purple-500/40 flex items-center justify-center shrink-0 text-purple-300">
            <Cpu className="w-5 h-5 text-purple-300" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-white">Google ADK Kotlin & LiteRT-LM</h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-950/80 text-purple-300 border border-purple-800/60 font-semibold">
                v2.0.0 Android Native
              </span>
            </div>
            <p className="text-xs text-purple-300/75 mt-0.5">
              Arhitectură multi-agent on-device pentru Samsung Galaxy A34 (MediaTek Dimensity 1080) · Protocol Agent2Agent (A2A)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onBackHome}
          className="px-4 py-2 rounded-xl border border-purple-800/50 text-xs font-medium text-purple-300 hover:text-white hover:border-purple-500 transition-colors whitespace-nowrap shrink-0"
        >
          Înapoi
        </button>
      </div>

      {/* Hardware Target Spec Card */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-1">
          <div className="flex items-center gap-1.5 text-xs text-purple-300/80">
            <Smartphone className="w-3.5 h-3.5 text-purple-400" />
            <span>Hardware Țintă</span>
          </div>
          <span className="text-base font-bold text-white">Galaxy A34 5G</span>
          <span className="text-[10px] text-purple-300/80 font-mono">Dimensity 1080 · 8GB RAM</span>
        </div>
        <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-1">
          <div className="flex items-center gap-1.5 text-xs text-purple-300/80">
            <Cpu className="w-3.5 h-3.5 text-indigo-400" />
            <span>Motor Inferență</span>
          </div>
          <span className="text-base font-bold text-indigo-300">Google LiteRT-LM</span>
          <span className="text-[10px] text-purple-300/80 font-mono">INT4 Quantized On-Device</span>
        </div>
        <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-1">
          <div className="flex items-center gap-1.5 text-xs text-purple-300/80">
            <Layers className="w-3.5 h-3.5 text-emerald-400" />
            <span>Protocol Agenți</span>
          </div>
          <span className="text-base font-bold text-emerald-400">Google ADK A2A</span>
          <span className="text-[10px] text-purple-300/80 font-mono">Agent2Agent RPC Flow</span>
        </div>
        <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-1">
          <div className="flex items-center gap-1.5 text-xs text-purple-300/80">
            <Shield className="w-3.5 h-3.5 text-purple-400" />
            <span>Securitate Date</span>
          </div>
          <span className="text-base font-bold text-purple-200">AEAD AES-256-GCM</span>
          <span className="text-[10px] text-purple-300/80 font-mono">AES-256-GCM + PBKDF2</span>
        </div>
      </div>

      {/* Subtab Navigation */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#120f24] border border-purple-900/40 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setSubTab("agents")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            subTab === "agents" ? "bg-purple-600 text-white" : "text-purple-300/80 hover:text-white"
          }`}
        >
          <Bot className="w-3.5 h-3.5" />
          <span>Ierarhie & Protocol A2A</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab("glance")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            subTab === "glance" ? "bg-purple-600 text-white" : "text-purple-300/80 hover:text-white"
          }`}
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span>Widget-uri Glance (Samsung A34)</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab("code")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            subTab === "code" ? "bg-purple-600 text-white" : "text-purple-300/80 hover:text-white"
          }`}
        >
          <Code2 className="w-3.5 h-3.5" />
          <span>Cod Sursă Kotlin Producție</span>
        </button>
      </div>

      {subTab === "glance" && <GlanceWidgetView />}

      {subTab === "code" && (
        <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-purple-900/40 pb-3">
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-purple-400" />
              <h4 className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                Cod Sursă Producție: APAgentAdkService.kt & Glance Widget
              </h4>
            </div>

            <button
              type="button"
              onClick={handleCopyCode}
              className="px-3 py-1.5 rounded-xl bg-purple-900/50 hover:bg-purple-800 text-purple-200 text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCode ? "Copiat!" : "Copiază Codul"}</span>
            </button>
          </div>

          <pre className="p-4 bg-[#181433] border border-purple-900/50 rounded-xl text-[11px] font-mono text-purple-100 overflow-x-auto max-h-96 leading-relaxed">
            {kotlinCode}
          </pre>
        </div>
      )}

      {/* Main Grid: Multi-Agent Tree vs Tools & A2A Simulator */}
      {subTab === "agents" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Agent Hierarchy (1 col) */}
        <div className="flex flex-col gap-3">
          <h3 className="text-xs font-bold text-purple-200 uppercase tracking-wider font-mono">
            Ierarhie Agenți ADK (5 Roluri)
          </h3>
          <div className="flex flex-col gap-2">
            {AP_SUB_AGENTS.map((agent) => (
              <button
                key={agent.id}
                type="button"
                onClick={() => setSelectedAgent(agent)}
                className={`p-3.5 rounded-2xl border text-left transition-all ${
                  selectedAgent.id === agent.id
                    ? "bg-purple-900/40 border-purple-500 shadow-md shadow-purple-950/40"
                    : "bg-[#120f24] border-purple-900/40 hover:border-purple-700/60"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Bot className="w-4 h-4 text-purple-400" />
                    <span className="text-xs font-bold text-white">{agent.name}</span>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-950 text-purple-300 border border-purple-800/60">
                    {agent.id === "ap-agent" ? "Root Orchestrator" : "Sub-Agent"}
                  </span>
                </div>
                <div className="text-[11px] text-purple-300/80 mt-1 font-medium">{agent.role}</div>
                <p className="text-[11px] text-purple-300/80 mt-1 line-clamp-2">{agent.description}</p>
                <div className="mt-2 text-[10px] font-mono text-emerald-400">
                  {agent.tools.length} unelte înregistrate (@Tool)
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Right: Selected Agent Detail & A2A Simulator (2 cols) */}
        <div className="lg:col-span-2 flex flex-col gap-5">
          {/* Selected Agent Card */}
          <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-purple-900/40 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Bot className="w-4 h-4 text-purple-400" />
                  Specificație Agent ADK: {selectedAgent.name}
                </h3>
                <p className="text-xs text-purple-300/70">{selectedAgent.role}</p>
              </div>
              <span className="text-xs font-mono text-indigo-300 bg-[#181433] px-3 py-1.5 rounded-xl border border-indigo-800/50">
                Model: {selectedAgent.model}
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] text-purple-300/80 font-mono">Instrucțiune de Sistem (ADK instruction):</span>
              <p className="text-xs text-slate-200 bg-[#181433] p-3 rounded-xl border border-purple-900/50 leading-relaxed font-mono">
                {selectedAgent.systemInstruction}
              </p>
            </div>

            {/* Registered Tools */}
            <div className="flex flex-col gap-2">
              <span className="text-[11px] text-purple-300/80 font-mono">
                Unelte Kotlin Înregistrate (@Tool KSP):
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {selectedAgent.tools.map((tool) => (
                  <div
                    key={tool.name}
                    className="p-3 rounded-xl bg-[#181433] border border-purple-900/40 flex flex-col gap-1"
                  >
                    <span className="text-xs font-bold text-white font-mono flex items-center gap-1.5">
                      <Code2 className="w-3.5 h-3.5 text-purple-400" />
                      {tool.name}()
                    </span>
                    <p className="text-[11px] text-purple-300/70 leading-relaxed">{tool.description}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* A2A Communication Simulator */}
          <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-purple-900/40 pb-3">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-indigo-400" />
                <h4 className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                  Simulator Protocol Agent2Agent (A2A)
                </h4>
              </div>
              <span className="text-[10px] font-mono text-indigo-300 bg-indigo-950/60 px-2 py-0.5 rounded border border-indigo-800/50">
                google-adk-kotlin-a2a
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <select aria-label="Agentul căruia îi deleg sarcina"
                value={delegateTarget}
                onChange={(e) => setDelegateTarget(e.target.value)}
                className="bg-[#181433] border border-purple-900/60 rounded-xl px-3 py-2 text-xs text-white focus:outline-hidden"
              >
                <option value="AP Hunter">Către: AP Hunter (Financiar & UPA)</option>
                <option value="AP Agency">Către: AP Agency (Audit Accesibilitate)</option>
                <option value="AP Events">Către: AP Events (Evenimente & Calendar)</option>
                <option value="AP Studio">Către: AP Studio (Media & Conținut)</option>
              </select>

              <input
                type="text"
                value={delegatePrompt}
                onChange={(e) => setDelegatePrompt(e.target.value)}
                placeholder="Introdu sarcina de delegat prin protocolul A2A..."
                className="flex-1 bg-[#181433] border border-purple-900/60 rounded-xl px-3 py-2 text-xs text-white placeholder:text-purple-400/40 focus:outline-hidden"
              />

              <button
                type="button"
                onClick={handleSendA2a}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Deleagă A2A</span>
              </button>
            </div>

            {/* A2A Log Feed */}
            <div className="flex flex-col gap-2 max-h-56 overflow-y-auto pr-1">
              {a2aMessages.map((msg) => (
                <div
                  key={msg.id}
                  className="p-3 rounded-xl bg-[#181433] border border-purple-900/40 flex flex-col gap-1.5 text-xs font-mono"
                >
                  <div className="flex items-center justify-between text-[10px] text-purple-300/70">
                    <span className="flex items-center gap-1.5 text-purple-200">
                      <span className="font-bold text-white">{msg.fromAgent}</span>
                      <ArrowRight className="w-3 h-3 text-purple-400" />
                      <span className="font-bold text-indigo-300">{msg.toAgent}</span>
                    </span>
                    <span>{msg.timestamp} · {msg.taskType}</span>
                  </div>
                  <div className="text-slate-200 bg-[#120f24] p-2 rounded-lg border border-purple-900/30">
                    {JSON.stringify(msg.payload)}
                  </div>
                  {msg.result && (
                    <div className="text-emerald-300 text-[11px] font-sans pl-1">
                      → Rezultat: {typeof msg.result === "string" ? msg.result : JSON.stringify(msg.result)}
                    </div>
                  )}
                </div>
              ))}
            </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
