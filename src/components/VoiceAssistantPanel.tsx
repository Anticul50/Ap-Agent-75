import React, { useEffect, useState } from "react";
import { Mic, MicOff, Send, Command, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";

interface VoiceLogEntry {
  id: string;
  query: string;
  answer: string;
  intent: string;
  timestamp: string;
}

export const VoiceAssistantPanel: React.FC = () => {
  const [isListening, setIsListening] = useState(false);
  const [sending, setSending] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [responseLog, setResponseLog] = useState<VoiceLogEntry[]>([]);
  const [inputText, setInputText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const loadHistory = async () => {
    try {
      const res = await fetch("/api/integrations/executive/voice-history");
      const data = await res.json();
      if (res.ok && data.ok && Array.isArray(data.history)) {
        setResponseLog(data.history);
      }
    } catch {
      // ignore initial read issue
    }
  };

  useEffect(() => {
    void loadHistory();
  }, []);

  const handleCommandSubmit = async (query: string) => {
    const clean = query.trim();
    if (!clean) return;
    setSending(true);
    setError(null);

    try {
      const res = await fetch("/api/integrations/executive/voice-command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: clean }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Nu am putut procesa comanda.");
      }

      const entry: VoiceLogEntry = data.entry;
      setResponseLog((prev) => [entry, ...prev]);
      setInputText("");

      if ("speechSynthesis" in window && entry.answer) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(entry.answer);
        utterance.lang = "ro-RO";
        window.speechSynthesis.speak(utterance);
      }
    } catch (err: any) {
      setError(err?.message || "Eroare la executarea comenzii vocale.");
    } finally {
      setSending(false);
    }
  };

  const toggleListening = () => {
    if (isListening) {
      setIsListening(false);
      return;
    }

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setError("Browserul curent nu suportă Web Speech Recognition. Introduceți comanda text mai jos.");
      return;
    }

    setError(null);
    try {
      const recognition = new SpeechRecognition();
      recognition.lang = "ro-RO";
      recognition.interimResults = false;
      recognition.onresult = (event: any) => {
        const speechToText = String(event.results?.[0]?.[0]?.transcript || "").trim();
        setTranscript(speechToText);
        setIsListening(false);
        if (speechToText) {
          void handleCommandSubmit(speechToText);
        }
      };
      recognition.onerror = (ev: any) => {
        setIsListening(false);
        setError(`Microfon / recunoaștere vocală: ${ev?.error || "eroare"}`);
      };
      recognition.onend = () => setIsListening(false);
      recognition.start();
      setIsListening(true);
    } catch (err: any) {
      setIsListening(false);
      setError(err?.message || "Nu am putut porni microfonul.");
    }
  };

  return (
    <div className="bg-slate-900/90 border border-indigo-500/30 rounded-2xl p-6 text-slate-100 shadow-2xl backdrop-blur-md">
      <div className="flex items-center justify-between pb-6 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2 text-indigo-400 text-sm font-semibold tracking-wide uppercase">
            <Mic className="w-4 h-4" />
            Control Vocal &amp; Comenzi Operaționale Reale
          </div>
          <h2 className="text-xl font-bold text-white mt-1">
            Interacțiune Vocală în Limba Română conectată la Server
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
          <span className="text-xs text-slate-400 font-medium">Conectat la Gemini + Date Live</span>
        </div>
      </div>

      {error && (
        <div className="mt-4 p-3 bg-rose-950/50 border border-rose-500/30 rounded-xl text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="my-6 p-6 bg-gradient-to-r from-indigo-950/60 to-purple-950/60 border border-indigo-500/30 rounded-2xl flex flex-col items-center justify-center text-center">
        <button
          type="button"
          onClick={toggleListening}
          disabled={sending}
          className={`w-20 h-20 rounded-full flex items-center justify-center transition-all duration-300 shadow-2xl disabled:opacity-50 ${
            isListening
              ? "bg-rose-600 text-white animate-pulse shadow-rose-600/50 ring-4 ring-rose-400/30"
              : "bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-600/40 hover:scale-105"
          }`}
          title={isListening ? "Ascult... Vorbiți acum" : "Apăsați pentru a vorbi"}
        >
          {isListening ? <MicOff className="w-8 h-8" /> : <Mic className="w-8 h-8" />}
        </button>
        <p className="text-sm font-semibold text-white mt-4">
          {isListening
            ? "Ascult comandă reală prin microfon..."
            : sending
            ? "Procesez comanda pe server..."
            : "Apăsați microfonul și rostiți o comandă"}
        </p>
        <p className="text-xs text-slate-400 mt-1">
          Exemple: „Care este situația încasărilor Pomelo și e-Factura?”, „Câte licitații SEAP avem?”, „Cât buget AI a mai rămas?”
        </p>
        {transcript && (
          <div className="mt-4 px-4 py-2 bg-slate-800/80 border border-slate-700 rounded-xl text-xs text-indigo-300">
            Transcriere: „{transcript}”
          </div>
        )}
      </div>

      <div className="flex gap-2 mb-6">
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void handleCommandSubmit(inputText)}
          placeholder="Sau introduceți o comandă operațională text..."
          className="flex-1 bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
        />
        <button
          type="button"
          onClick={() => void handleCommandSubmit(inputText)}
          disabled={sending || !inputText.trim()}
          className="bg-indigo-600 hover:bg-indigo-500 text-white px-5 py-2.5 rounded-xl font-medium transition flex items-center gap-2 disabled:opacity-50"
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          Trimite
        </button>
      </div>

      <div>
        <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
          Istoric Persistent Comenzi &amp; Răspunsuri ({responseLog.length})
        </h3>
        {responseLog.length === 0 ? (
          <div className="text-xs text-slate-400 bg-slate-800/30 border border-slate-800 rounded-xl p-4">
            Nicio comandă executată încă. Trimite o comandă vocală sau text pentru a interoga datele live ale aplicației.
          </div>
        ) : (
          <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
            {responseLog.map((log) => (
              <div key={log.id} className="bg-slate-800/50 border border-slate-700/60 rounded-xl p-4 space-y-2">
                <div className="flex justify-between items-center text-xs text-slate-400">
                  <span className="font-medium text-indigo-300 flex items-center gap-1">
                    <Command className="w-3.5 h-3.5" /> {log.intent}
                  </span>
                  <span>{new Date(log.timestamp).toLocaleString("ro-RO")}</span>
                </div>
                <p className="text-sm font-semibold text-white">{log.query}</p>
                <div className="pt-2 border-t border-slate-700/50 text-xs text-slate-300 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{log.answer}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
