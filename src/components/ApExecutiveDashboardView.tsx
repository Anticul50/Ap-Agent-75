import React, { useState } from "react";
import { Shield, Activity, Cpu, Sparkles, Compass, Globe, Database, Radio, CheckCircle2, ArrowRight } from "lucide-react";
import { RESEARCH_CAPABILITIES_70, RESEARCH_RED_TEAM_20 } from "../sdk/research-intelligence";
import { CREATIVE_CAPABILITIES_35, CREATIVE_RED_TEAM_20 } from "../sdk/creative-intelligence";
import { STRATEGIC_CAPABILITIES_30, STRATEGIC_RED_TEAM_20 } from "../sdk/strategic-intelligence";
import { WEB_RED_TEAM_20 } from "../sdk/web-intelligence";
import { MEMORY_KNOWLEDGE_RED_TEAM_20 } from "../sdk/memory-knowledge-v2";

interface ApExecutiveDashboardViewProps {
  onNavigateView: (view: string) => void;
  onBackHome: () => void;
}

export function ApExecutiveDashboardView({ onNavigateView, onBackHome }: ApExecutiveDashboardViewProps) {
  const [activeTab, setActiveTab] = useState<"overview" | "research" | "creative" | "strategic" | "web" | "memory">("overview");

  return (
    <div className="max-w-6xl mx-auto flex flex-col gap-6 p-4 sm:p-6 animate-fadeIn text-slate-100">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#130f26] border border-purple-900/40 rounded-2xl p-5 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-xl bg-purple-600/20 border border-purple-500/40 text-purple-300">
            <Shield className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              AP Executive Dashboard · Centru de Comandă Unificat
            </h1>
            <p className="text-xs sm:text-sm text-purple-200/80 mt-0.5">
              One Person. One Agent. An Entire Organization. (Standard APS · 0 EUR · Red Team Hardened)
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onBackHome}
          className="min-h-[44px] px-4 rounded-xl bg-purple-950/60 border border-purple-500/30 text-purple-200 hover:text-white text-xs font-semibold transition-colors"
        >
          Înapoi Acasă
        </button>
      </div>

      {/* Tabs */}
      <div role="tablist" aria-label="Secțiuni AP Executive Dashboard" className="flex flex-wrap gap-2">
        {[
          { id: "overview", label: "Panou General", Icon: Activity },
          { id: "research", label: `AP Research (${RESEARCH_CAPABILITIES_70.length})`, Icon: Compass },
          { id: "creative", label: `AP Creative (${CREATIVE_CAPABILITIES_35.length})`, Icon: Sparkles },
          { id: "strategic", label: `AP Strategic (${STRATEGIC_CAPABILITIES_30.length})`, Icon: Cpu },
          { id: "web", label: "AP Web Intelligence", Icon: Globe },
          { id: "memory", label: "AP Memory & Knowledge", Icon: Database },
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => setActiveTab(id as any)}
            className={`min-h-[44px] px-4 rounded-xl flex items-center gap-2 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 ${
              activeTab === id
                ? "bg-purple-600 text-white shadow-lg shadow-purple-600/30 border border-purple-400"
                : "bg-[#130f26] text-purple-100 border border-purple-900/40 hover:bg-purple-950/50"
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === "overview" && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {/* Card 1: Research */}
          <div className="bg-[#130f26] border border-purple-900/40 rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Compass className="w-5 h-5 text-indigo-300" />
                <h3 className="font-bold text-white text-sm">AP Research V2.0</h3>
              </div>
              <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-medium">
                {RESEARCH_CAPABILITIES_70.length} capabilități
              </span>
            </div>
            <p className="text-xs text-slate-300">
              Coordonare autonomă, descoperire federată surse, sinteză evidențe și validare Red Team ({RESEARCH_RED_TEAM_20.length} mecanisme).
            </p>
            <button
              type="button"
              onClick={() => onNavigateView("control_center")}
              className="mt-auto min-h-[44px] w-full rounded-xl bg-purple-950/50 border border-purple-500/30 text-purple-200 hover:text-white text-xs font-semibold flex items-center justify-center gap-2"
            >
              <span>Accesează Controlul</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card 2: Creative */}
          <div className="bg-[#130f26] border border-purple-900/40 rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-5 h-5 text-fuchsia-300" />
                <h3 className="font-bold text-white text-sm">AP Creative V2.0</h3>
              </div>
              <span className="text-xs px-2 py-0.5 rounded-full bg-fuchsia-500/20 text-fuchsia-300 font-medium">
                {CREATIVE_CAPABILITIES_35.length} capabilități
              </span>
            </div>
            <p className="text-xs text-slate-300">
              Gândire divergentă/convergentă, analogii, combinare conceptuală, prototipare rapidă și protocoale de originalitate ({CREATIVE_RED_TEAM_20.length} mecanisme).
            </p>
            <button
              type="button"
              onClick={() => onNavigateView("control_center")}
              className="mt-auto min-h-[44px] w-full rounded-xl bg-purple-950/50 border border-purple-500/30 text-purple-200 hover:text-white text-xs font-semibold flex items-center justify-center gap-2"
            >
              <span>Accesează Controlul</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card 3: Strategic */}
          <div className="bg-[#130f26] border border-purple-900/40 rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Cpu className="w-5 h-5 text-purple-300" />
                <h3 className="font-bold text-white text-sm">AP Strategic V2.0</h3>
              </div>
              <span className="text-xs px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 font-medium">
                {STRATEGIC_CAPABILITIES_30.length} capabilități
              </span>
            </div>
            <p className="text-xs text-slate-300">
              Analiză strategică, scenarii, simulări Monte Carlo in-memory (1000 rulări), matrice SWOT/TOWS, PESTLE și echilibru decizional ({STRATEGIC_RED_TEAM_20.length} mecanisme).
            </p>
            <button
              type="button"
              onClick={() => onNavigateView("control_center")}
              className="mt-auto min-h-[44px] w-full rounded-xl bg-purple-950/50 border border-purple-500/30 text-purple-200 hover:text-white text-xs font-semibold flex items-center justify-center gap-2"
            >
              <span>Accesează Controlul</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card 4: Web Intelligence */}
          <div className="bg-[#130f26] border border-purple-900/40 rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Globe className="w-5 h-5 text-sky-300" />
                <h3 className="font-bold text-white text-sm">AP Web Intelligence V2.0</h3>
              </div>
              <span className="text-xs px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 font-medium">
                Sef/SSRF & SHA-256
              </span>
            </div>
            <p className="text-xs text-slate-300">
              Parsare adaptivă, eliminare boilerplate, extragere entități și amprentare criptografică SHA-256 pentru surse web sigilate.
            </p>
            <button
              type="button"
              onClick={() => onNavigateView("library")}
              className="mt-auto min-h-[44px] w-full rounded-xl bg-purple-950/50 border border-purple-500/30 text-purple-200 hover:text-white text-xs font-semibold flex items-center justify-center gap-2"
            >
              <span>Vezi Biblioteca</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card 5: Memory & Knowledge */}
          <div className="bg-[#130f26] border border-purple-900/40 rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Database className="w-5 h-5 text-emerald-300" />
                <h3 className="font-bold text-white text-sm">Memory & Knowledge V2.0</h3>
              </div>
              <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-medium">
                12 Niveluri Memorie
              </span>
            </div>
            <p className="text-xs text-slate-300">
              Persistență trans-sesiune, căutare după sens, pe dispozitiv și consolidare de cunoștințe cu etichetare epistemică strictă.
            </p>
            <button
              type="button"
              onClick={() => onNavigateView("memory")}
              className="mt-auto min-h-[44px] w-full rounded-xl bg-purple-950/50 border border-purple-500/30 text-purple-200 hover:text-white text-xs font-semibold flex items-center justify-center gap-2"
            >
              <span>Vezi Memoria</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card 6: Voice & WhatsApp */}
          <div className="bg-[#130f26] border border-purple-900/40 rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Radio className="w-5 h-5 text-amber-300" />
                <h3 className="font-bold text-white text-sm">Voice & WhatsApp Platform</h3>
              </div>
              <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-medium">
                Cloud API & Live
              </span>
            </div>
            <p className="text-xs text-slate-300">
              Recunoaștere vocală în limba română, Gemini Live real-time audio și integrare WhatsApp Business cu verificare HMAC și control uman pe drafturi.
            </p>
            <button
              type="button"
              onClick={() => onNavigateView("voice_nlp")}
              className="mt-auto min-h-[44px] w-full rounded-xl bg-purple-950/50 border border-purple-500/30 text-purple-200 hover:text-white text-xs font-semibold flex items-center justify-center gap-2"
            >
              <span>Recunoaștere Vocală</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {activeTab === "research" && (
        <div className="bg-[#130f26] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4">
          <h3 className="text-base font-bold text-white">AP Research Intelligence (70 Capabilități)</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[500px] overflow-y-auto pr-2">
            {RESEARCH_CAPABILITIES_70.map((c) => (
              <div key={c.id} className="p-3 rounded-xl bg-[#1a1533] border border-purple-900/40 text-xs">
                <div className="font-bold text-indigo-200">{String(c.id).padStart(2, "0")}. {c.name}</div>
                <div className="text-xs text-slate-300 mt-1">Grup {c.group} · {c.note}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === "creative" && (
        <div className="bg-[#130f26] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4">
          <h3 className="text-base font-bold text-white">AP Creative Intelligence (35 Capabilități)</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[500px] overflow-y-auto pr-2">
            {CREATIVE_CAPABILITIES_35.map((c) => (
              <div key={c.id} className="p-3 rounded-xl bg-[#1a1533] border border-purple-900/40 text-xs">
                <div className="font-bold text-fuchsia-200">{String(c.id).padStart(2, "0")}. {c.name}</div>
                <div className="text-xs text-slate-300 mt-1">{c.implementationSymbol}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === "strategic" && (
        <div className="bg-[#130f26] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4">
          <h3 className="text-base font-bold text-white">AP Strategic Intelligence (30 Capabilități)</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[500px] overflow-y-auto pr-2">
            {STRATEGIC_CAPABILITIES_30.map((c) => (
              <div key={c.id} className="p-3 rounded-xl bg-[#1a1533] border border-purple-900/40 text-xs">
                <div className="font-bold text-purple-200">{String(c.id).padStart(2, "0")}. {c.name}</div>
                <div className="text-xs text-slate-300 mt-1">{c.implementationSymbol}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === "web" && (
        <div className="bg-[#130f26] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4">
          <h3 className="text-base font-bold text-white">AP Web Intelligence V2.0 · Mecanisme Red Team</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {WEB_RED_TEAM_20.map((rt) => (
              <div key={rt.id} className="p-3 rounded-xl bg-[#1a1533] border border-sky-900/40 text-xs">
                <div className="font-bold text-sky-200">{rt.id}. {rt.name}</div>
                <div className="text-xs text-slate-300 mt-1">{rt.note}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === "memory" && (
        <div className="bg-[#130f26] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4">
          <h3 className="text-base font-bold text-white">AP Memory & Knowledge V2.0 · Mecanisme Red Team</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {MEMORY_KNOWLEDGE_RED_TEAM_20.map((rt) => (
              <div key={rt.id} className="p-3 rounded-xl bg-[#1a1533] border border-emerald-900/40 text-xs">
                <div className="font-bold text-emerald-200">{rt.id}. {rt.name}</div>
                <div className="text-xs text-slate-300 mt-1">{rt.note}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
