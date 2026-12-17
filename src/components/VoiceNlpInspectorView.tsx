import React, { useState } from "react";
import {
  Mic,
  MicOff,
  Sparkles,
  Play,
  CheckCircle2,
  AlertCircle,
  Clock,
  CheckSquare,
  Building,
  Layers,
  Volume2,
  Cpu,
  ArrowRight,
  RefreshCw,
  Zap,
} from "lucide-react";
import type { Reminder, Routine, Task } from "../lib/agent-types";
import type { CustomVoiceCommand } from "../lib/custom-voice-commands";
import {
  analyzeComplexVoiceCommand,
  type ComplexVoiceCommandAnalysis,
} from "../sdk/voice-nlp-engine";

interface VoiceNlpInspectorViewProps {
  tasks: Task[];
  reminders: Reminder[];
  routines: Routine[];
  customCommands: CustomVoiceCommand[];
  onExecutePlan: (analysis: ComplexVoiceCommandAnalysis) => void;
  onSpeakText: (text: string) => void;
  onBackHome: () => void;
}

const PRESET_COMPLEX_COMMANDS = [
  {
    title: "Sarcină Urgentă + Memento Mâine + Briefing",
    text: "Adaugă o sarcină urgentă să trimit dosarul UPA către Dedeman SRL, amintește-mi mâine dimineață la 9 despre asta și fă-mi briefingul.",
    tag: "3 Intenții Compuse",
  },
  {
    title: "Pauză 45 Min + Task B2B + Navigare Hunter",
    text: "Pune un memento peste 45 de minute să verific contractul, notează o sarcină de muncă să revizuiesc bugetul și deschide modulul Hunter.",
    tag: "Multi-Acțiune",
  },
  {
    title: "Interogare Agendă + Memento Diseară",
    text: "Ce sarcini am pe azi și amintește-mi diseară la 20:30 să trimit raportul final.",
    tag: "Agendă & Notificare",
  },
  {
    title: "Scanare Companii Legea 448 + Task Personal",
    text: "Caută companii eligibile Legea 448 cu peste 50 de angajați și adaugă o sarcină personală să cumpăr baterii.",
    tag: "Hunter & Personal",
  },
];

export function VoiceNlpInspectorView({
  tasks,
  reminders,
  routines,
  customCommands,
  onExecutePlan,
  onSpeakText,
  onBackHome,
}: VoiceNlpInspectorViewProps) {
  const [inputText, setInputText] = useState(PRESET_COMPLEX_COMMANDS[0]!.text);
  const [isListening, setIsListening] = useState(false);
  const [sttStatus, setSttStatus] = useState<string>("");
  const [analysis, setAnalysis] = useState<ComplexVoiceCommandAnalysis | null>(() => {
    return analyzeComplexVoiceCommand(PRESET_COMPLEX_COMMANDS[0]!.text, {
      tasks,
      reminders,
      routines,
      customCommands,
    });
  });
  const [executedFeedback, setExecutedFeedback] = useState<string>("");

  const runAnalysis = (textToAnalyze: string) => {
    const text = textToAnalyze.trim();
    if (!text) return;
    const res = analyzeComplexVoiceCommand(text, {
      tasks,
      reminders,
      routines,
      customCommands,
    });
    setAnalysis(res);
    setExecutedFeedback("");
  };

  const handleStartMic = async () => {
    if (isListening) return;
    try {
      if (!("webkitSpeechRecognition" in window) && !("SpeechRecognition" in window)) {
        setSttStatus("Browserul nu are suport direct SpeechRecognition.");
        return;
      }
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      const rec = new SpeechRecognition();
      rec.lang = "ro-RO";
      rec.continuous = false;
      rec.interimResults = true;

      setIsListening(true);
      setSttStatus("Te ascult... Vorbește natural în română.");

      rec.onresult = (ev: any) => {
        let transcript = "";
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          transcript += ev.results[i][0].transcript;
        }
        setInputText(transcript);
        if (ev.results[ev.results.length - 1].isFinal) {
          runAnalysis(transcript);
          setIsListening(false);
          setSttStatus("Transcriere finalizată cu succes!");
        }
      };

      rec.onerror = (ev: any) => {
        setIsListening(false);
        setSttStatus(`Eroare microfon: ${ev.error}`);
      };

      rec.onend = () => {
        setIsListening(false);
      };

      rec.start();
    } catch (e: any) {
      setIsListening(false);
      setSttStatus(`Eroare acces microfon: ${e.message}`);
    }
  };

  const handleExecute = () => {
    if (!analysis) return;
    onExecutePlan(analysis);
    setExecutedFeedback(`Planul a fost executat cu succes! (${analysis.suggestedActions.length} acțiuni aplicate)`);
    onSpeakText(analysis.naturalSpokenResponse);
  };

  return (
    <div className="flex-1 w-full flex flex-col gap-6 py-4 max-w-5xl mx-auto px-2">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-purple-900/40 pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-purple-800 flex items-center justify-center text-white shadow-md">
              <Cpu className="w-4 h-4 text-white" />
            </div>
            <h2 className="text-xl font-bold text-white">Recunoaștere Vocală Avansată & NLP</h2>
            <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
              Multi-Intent
            </span>
          </div>
          <p className="text-xs text-purple-300/70 mt-1">
            Procesare de limbaj natural (NLP) pentru descompunerea comenzilor vocale complexe, extragerea entităților și sinteza răspunsurilor naturale.
          </p>
        </div>

        <button
          type="button"
          onClick={onBackHome}
          className="px-3 py-1.5 rounded-xl bg-purple-950/60 border border-purple-900/60 text-xs text-purple-300 hover:text-white hover:bg-purple-900/50 transition-colors self-start sm:self-auto"
        >
          Înapoi la Acasă
        </button>
      </div>

      {/* Preset Command Chips */}
      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-purple-300 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          <span>Exemple de Comenzi Vocale Complexe:</span>
        </span>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {PRESET_COMPLEX_COMMANDS.map((preset) => (
            <button
              key={preset.title}
              type="button"
              onClick={() => {
                setInputText(preset.text);
                runAnalysis(preset.text);
              }}
              className="bg-[#120f24] hover:bg-purple-950/40 border border-purple-900/50 hover:border-purple-600/50 p-3 rounded-xl text-left transition-all flex flex-col justify-between gap-2 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">{preset.title}</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-900/60 text-purple-300">
                  {preset.tag}
                </span>
              </div>
              <p className="text-[11px] text-purple-200/80 italic">„{preset.text}”</p>
            </button>
          ))}
        </div>
      </div>

      {/* Input Workbench */}
      <div className="bg-[#120f24] border border-purple-900/50 p-4 rounded-2xl flex flex-col gap-3 shadow-md">
        <div className="flex items-center justify-between">
          <label className="text-xs font-bold text-white flex items-center gap-2">
            <Mic className="w-4 h-4 text-purple-400" />
            <span>Transcriere Vocală / Text Intrare</span>
          </label>
          {sttStatus && <span className="text-xs text-indigo-300 italic">{sttStatus}</span>}
        </div>

        <div className="relative">
          <textarea
            rows={3}
            value={inputText}
            onChange={(e) => {
              setInputText(e.target.value);
              runAnalysis(e.target.value);
            }}
            placeholder="Rostește sau tastează o comandă complexă..."
            className="w-full bg-[#1a1533] border border-purple-900/60 rounded-xl p-3.5 text-sm text-white focus:outline-hidden focus:border-purple-400 resize-none"
          />
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleStartMic}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
              isListening
                ? "bg-rose-600 text-white animate-pulse"
                : "bg-purple-600 hover:bg-purple-500 text-white shadow-md"
            }`}
          >
            {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            <span>{isListening ? "Oprește ascultarea..." : "Vorbește la microfon (STT)"}</span>
          </button>

          <button
            type="button"
            onClick={() => runAnalysis(inputText)}
            className="px-4 py-2 rounded-xl bg-purple-950/80 border border-purple-800/60 hover:bg-purple-900/80 text-purple-200 text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5 text-purple-400" />
            <span>Re-analizează NLP</span>
          </button>
        </div>
      </div>

      {/* Analysis Output Results */}
      {analysis && (
        <div className="flex flex-col gap-4 animate-fadeIn">
          {/* Summary Banner */}
          <div className="bg-gradient-to-r from-[#171233] to-[#120f28] border border-purple-700/50 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-purple-600/30 border border-purple-500/40 flex items-center justify-center text-purple-300 shrink-0">
                <Zap className="w-5 h-5 text-amber-300" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-bold text-white">
                    {analysis.isCompound
                      ? `Comandă Compusă Identificată (${analysis.segmentsCount} Intenții)`
                      : "Comandă Simplă"}
                  </h3>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-purple-950 text-purple-300">
                    Încredere: {Math.round(analysis.overallConfidence * 100)}%
                  </span>
                </div>
                <p className="text-xs text-purple-300/80 mt-0.5">
                  Motorul a izolat clauzele acționabile și a extras entitățile temporale și prioritățile.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleExecute}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-2 shrink-0 shadow-md transition-colors"
            >
              <Play className="w-4 h-4" />
              <span>Execută Acțiunile Extrase</span>
            </button>
          </div>

          {executedFeedback && (
            <div className="bg-emerald-950/40 border border-emerald-500/50 text-emerald-300 px-4 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2 animate-fadeIn">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>{executedFeedback}</span>
            </div>
          )}

          {/* Natural Voice Response Box */}
          <div className="bg-[#120f24] border border-purple-900/50 p-4 rounded-2xl flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-purple-200 flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-purple-400" />
                <span>Răspuns Vocal Sintetizat (Natural Romanian Feedback)</span>
              </span>
              <button
                type="button"
                onClick={() => onSpeakText(analysis.naturalSpokenResponse)}
                className="px-3 py-1 rounded-lg bg-purple-950/80 border border-purple-700/50 hover:bg-purple-800 text-purple-200 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Play className="w-3.5 h-3.5 text-emerald-400" />
                <span>Ascultă Audio (TTS)</span>
              </button>
            </div>
            <p className="text-sm text-purple-100 font-medium bg-[#191433] p-3.5 rounded-xl border border-purple-900/40 italic">
              „{analysis.naturalSpokenResponse}”
            </p>
          </div>

          {/* Breakdown of Segments and Intents */}
          <div className="flex flex-col gap-3">
            <h4 className="text-xs font-bold text-purple-200">
              Descompunere Pe Segmente & Entități Extrase:
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {analysis.intents.map((intent, idx) => (
                <div
                  key={intent.id}
                  className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col justify-between gap-3 shadow-sm"
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-white flex items-center gap-1.5">
                        <span className="w-5 h-5 rounded-md bg-purple-950 border border-purple-800/60 flex items-center justify-center text-[10px] text-purple-300">
                          {idx + 1}
                        </span>
                        <span>{intent.type}</span>
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-950/60 text-emerald-300 border border-emerald-800/40">
                        {Math.round(intent.confidence * 100)}% încredere
                      </span>
                    </div>

                    <p className="text-xs text-purple-300/80 bg-[#171233] p-2 rounded-lg italic">
                      Clauză: „{intent.rawSegment}”
                    </p>

                    {/* Extracted Entities */}
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {intent.entities.temporal && (
                        <span className="text-[10px] px-2 py-0.5 rounded-md bg-amber-950/60 text-amber-300 border border-amber-800/40 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>{intent.entities.temporal.description}</span>
                        </span>
                      )}

                      {intent.entities.priority && (
                        <span className="text-[10px] px-2 py-0.5 rounded-md bg-purple-950/60 text-purple-300 border border-purple-800/40">
                          Prioritate: {intent.entities.priority}
                        </span>
                      )}

                      {intent.entities.category && (
                        <span className="text-[10px] px-2 py-0.5 rounded-md bg-indigo-950/60 text-indigo-300 border border-indigo-800/40">
                          {intent.entities.category}
                        </span>
                      )}

                      {intent.entities.companyName && (
                        <span className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-950/60 text-emerald-300 border border-emerald-800/40 flex items-center gap-1">
                          <Building className="w-3 h-3" />
                          <span>{intent.entities.companyName}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Planned Execution Action */}
                  <div className="pt-2 border-t border-purple-950 text-xs text-purple-200">
                    {intent.type === "ADD_TASK" && (
                      <span className="flex items-center gap-1 text-emerald-300">
                        <CheckSquare className="w-3.5 h-3.5" />
                        <span>Task: „{intent.actionPayload.task?.title}”</span>
                      </span>
                    )}
                    {intent.type === "ADD_REMINDER" && (
                      <span className="flex items-center gap-1 text-amber-300">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Memento: „{intent.actionPayload.reminder?.title}”</span>
                      </span>
                    )}
                    {intent.type === "BRIEFING" && (
                      <span className="flex items-center gap-1 text-purple-300">
                        <Zap className="w-3.5 h-3.5" />
                        <span>Generare briefing operațional</span>
                      </span>
                    )}
                    {intent.type === "SEARCH_HUNTER" && (
                      <span className="flex items-center gap-1 text-indigo-300">
                        <Building className="w-3.5 h-3.5" />
                        <span>Căutare companii Legea 448</span>
                      </span>
                    )}
                    {intent.type === "NAVIGATE_VIEW" && (
                      <span className="flex items-center gap-1 text-purple-300">
                        <ArrowRight className="w-3.5 h-3.5" />
                        <span>Comutare ecran: {intent.actionPayload.view}</span>
                      </span>
                    )}
                    {intent.type === "GENERAL_CONVERSATION" && (
                      <span className="text-purple-400 italic">
                        Trimis către model: „{intent.actionPayload.prompt}”
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
