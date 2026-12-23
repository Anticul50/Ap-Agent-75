import React from "react";
import { FeedbackBox } from "./FeedbackBox";
import { ExportButtons } from "./ExportButtons";
import { RuleSuggestion } from "./RuleSuggestion";
import { looksLikeStandingRule, ruleTextFrom } from "../sdk/correction-detect";
import { ExternalLink, FileText, Film, Image as ImageIcon, Mic, Radio, Send, Shield, Square, Volume2, VolumeX } from "lucide-react";

export interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  timestamp: string;
  audioBase64?: string | null;
  executedActions?: string[];
  privacyNotice?: string;
  sources?: Array<{ title: string; url: string }>;
  /** Competențele folosite pentru acest răspuns (Setări → Competențe). */
  skillsUsed?: string[];
  /** Transparența motorului (Constituția, Art. 48): cine a răspuns, refuzuri, reluări. */
  engineNote?: string;
  /** Regulă de durată propusă din mesajul utilizatorului („de acum…”, „nu mai…”). */
  ruleSuggestion?: string;
  attachments?: Array<{ id: string; name: string; kind: string; detectedFormat: string }>;
}

interface AgentChatProps {
  assistantName: string;
  messages: ChatMessage[];
  inputMessage: string;
  setInputMessage: (val: string) => void;
  isLoading: boolean;
  /** Răspunsul care se scrie acum. */
  draftReply?: string;
  onStopReply?: () => void;
  listening: boolean;
  processingVoice: boolean;
  speaking: boolean;
  autoSpeak: boolean;
  onToggleAutoSpeak: () => void;
  liveActive?: boolean;
  onToggleLive?: () => void;
  confirmCard?: React.ReactNode;
  voiceNotice: string;
  voiceError: string;
  privacyEnabled: boolean;
  chatEndRef: React.RefObject<HTMLDivElement | null>;
  onSendMessage: (text?: string) => void;
  onToggleListening: () => void;
  onToggleSpeaking: (text: string, audioBase64?: string | null) => void;
  onBackHome: () => void;
}

export function AgentChat({
  assistantName,
  messages,
  inputMessage,
  setInputMessage,
  isLoading,
  draftReply = "",
  onStopReply,
  listening,
  processingVoice,
  speaking,
  autoSpeak,
  onToggleAutoSpeak,
  liveActive = false,
  onToggleLive,
  confirmCard,
  voiceNotice,
  voiceError,
  privacyEnabled,
  chatEndRef,
  onSendMessage,
  onToggleListening,
  onToggleSpeaking,
  onBackHome,
}: AgentChatProps) {
  return (
    <div className="flex-1 w-full max-w-4xl flex flex-col gap-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-900/30 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-white">Conversație {assistantName}</h2>
            {privacyEnabled && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-950/60 border border-emerald-500/30 text-emerald-300 flex items-center gap-1">
                <Shield className="w-3 h-3" />
                <span>Filtru activ</span>
              </span>
            )}
          </div>
          {Boolean(
            voiceNotice ||
              (voiceError &&
                !voiceError.toLowerCase().includes("permission") &&
                !voiceError.toLowerCase().includes("denied") &&
                !voiceError.toLowerCase().includes("permisiun"))
          ) && (
            <p
              className={`text-xs mt-0.5 ${
                voiceError &&
                !voiceError.toLowerCase().includes("permission") &&
                !voiceError.toLowerCase().includes("denied") &&
                !voiceError.toLowerCase().includes("permisiun")
                  ? "text-rose-400"
                  : "text-purple-300/80"
              }`}
            >
              {(voiceError &&
              !voiceError.toLowerCase().includes("permission") &&
              !voiceError.toLowerCase().includes("denied") &&
              !voiceError.toLowerCase().includes("permisiun")
                ? voiceError
                : "") || voiceNotice}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleAutoSpeak}
            className={`text-xs px-2.5 py-1.5 rounded-full border flex items-center gap-1.5 transition-colors ${
              autoSpeak
                ? "bg-purple-950/60 border-purple-500/40 text-purple-200 hover:text-white"
                : "bg-[#16122d] border-purple-900/40 text-slate-400 hover:text-white"
            }`}
            title="Activează sau oprește redarea vocală automată a discuției în chat"
          >
            {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{autoSpeak ? "Redare vocală" : "Redare oprită"}</span>
          </button>
          {onToggleLive && (
            <button
              type="button"
              onClick={onToggleLive}
              className={`text-xs px-2.5 py-1.5 rounded-full border flex items-center gap-1.5 transition-colors ${
                liveActive
                  ? "bg-emerald-950/70 border-emerald-500/50 text-emerald-300"
                  : "bg-[#16122d] border-purple-900/40 text-purple-300 hover:text-white"
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>{liveActive ? "Live activ" : "Live vocal"}</span>
            </button>
          )}
          <button onClick={onBackHome} className="text-xs text-purple-400 hover:text-white ml-1">
            Acasă
          </button>
        </div>
      </div>

      <div className="flex-1 bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-4 overflow-y-auto max-h-[520px] md:max-h-[calc(100dvh-15rem)]">
        {messages.map((m, mi) => (
          <div key={m.id} className={`flex gap-3 max-w-[85%] ${m.role === "user" ? "ml-auto flex-row-reverse" : "mr-auto"}`}>
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ${m.role === "user" ? "bg-purple-600 text-white" : "bg-indigo-600 text-white"}`}>
              {m.role === "user" ? "CJ" : "AP"}
            </div>
            <div className={`flex flex-col gap-1.5 ${m.role === "user" ? "items-end" : "items-start"}`}>
              {m.attachments && m.attachments.length > 0 && (
                <div className="flex flex-wrap gap-1.5 justify-end">
                  {m.attachments.map((att) => (
                    <span
                      key={att.id}
                      className="text-xs bg-purple-950/70 border border-purple-500/40 text-purple-200 px-2.5 py-0.5 rounded-full flex items-center gap-1.5"
                    >
                      {att.kind === "image" ? (
                        <ImageIcon className="w-3 h-3 text-purple-300 shrink-0" />
                      ) : att.kind === "video" ? (
                        <Film className="w-3 h-3 text-fuchsia-300 shrink-0" />
                      ) : (
                        <FileText className="w-3 h-3 text-indigo-300 shrink-0" />
                      )}
                      <span className="truncate max-w-[160px]">{att.name}</span>
                      <span className="text-xs uppercase text-purple-300/80">{att.detectedFormat}</span>
                    </span>
                  ))}
                </div>
              )}

              <div className={`p-4 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap ${m.role === "user" ? "bg-purple-600 text-white rounded-tr-xs" : "bg-[#1a1533] border border-purple-950 text-purple-100 rounded-tl-xs"}`}>
                {m.text}
              </div>

              {m.privacyNotice && (
                <span className="text-xs text-emerald-400/90 flex items-center gap-1">
                  <Shield className="w-3 h-3" />
                  <span>{m.privacyNotice}</span>
                </span>
              )}

              {m.executedActions && m.executedActions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {m.executedActions.map((act, idx) => (
                    <span
                      key={idx}
                      className={`text-xs border px-2.5 py-0.5 rounded-xl ${
                        act.startsWith("✗")
                          ? "bg-rose-950/60 border-rose-500/40 text-rose-200"
                          : act.startsWith("⏳")
                            ? "bg-amber-950/60 border-amber-500/40 text-amber-200"
                            : "bg-emerald-950/60 border-emerald-500/30 text-emerald-300"
                      }`}
                    >
                      {act}
                    </span>
                  ))}
                </div>
              )}

              {m.engineNote && (
                <p className="text-xs text-slate-400 mt-1">{m.engineNote}</p>
              )}
              {m.skillsUsed && m.skillsUsed.length > 0 && (
                <p className="text-xs text-purple-300/70 mt-1">Competențe folosite: {m.skillsUsed.join(", ")}</p>
              )}
              {m.role === "model" &&
                (() => {
                  // Și pentru voce: dacă mesajul tău de dinainte era o regulă de durată, propunem s-o reținem.
                  const prev = mi > 0 ? messages[mi - 1] : undefined;
                  const suggestion =
                    m.ruleSuggestion || (prev?.role === "user" && looksLikeStandingRule(prev.text) ? ruleTextFrom(prev.text) : "");
                  return suggestion && mi === messages.length - 1 ? <RuleSuggestion initial={suggestion} /> : null;
                })()}
              {m.role === "model" && m.text.length > 600 && (
                <ExportButtons title={(m.text.split("\n")[0] || "Răspuns AP Agent").replace(/^Gata:\s*/, "").slice(0, 80)} text={m.text.replace(/^Gata:[^\n]*\n+/, "")} />
              )}
              {m.role === "model" && mi > 0 && mi >= messages.length - 2 && (
                <FeedbackBox
                  request={[...messages.slice(0, mi)].reverse().find((x) => x.role === "user")?.text || ""}
                  response={m.text}
                  engineNote={m.engineNote}
                />
              )}
              {m.sources && m.sources.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {m.sources
                    .filter((s) => /^https?:\/\//i.test(s.url))
                    .slice(0, 4)
                    .map((src, idx) => (
                      <a
                        key={idx}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs bg-indigo-950/60 border border-indigo-500/30 text-indigo-200 hover:text-white hover:border-indigo-400 px-2.5 py-1 rounded-full flex items-center gap-1 max-w-[230px]"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span className="truncate">{src.title}</span>
                      </a>
                    ))}
                </div>
              )}

              {m.role === "model" && (
                <button
                  onClick={() => onToggleSpeaking(m.text, m.audioBase64)}
                  className="text-xs text-purple-400 hover:text-white flex items-center gap-1"
                >
                  {speaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  <span>{speaking ? "Oprește vocea" : "Ascultă"}</span>
                </button>
              )}
            </div>
          </div>
        ))}

        {(isLoading || processingVoice) && (
          <div className="flex gap-3 mr-auto">
            <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold text-xs">
              AP
            </div>
            <div className="flex flex-col items-start gap-1.5 max-w-[85%]">
              {draftReply ? (
                <div className="p-4 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap bg-[#1a1533] border border-purple-950 text-purple-100 rounded-tl-xs">
                  {draftReply}
                </div>
              ) : (
                <div className="bg-[#1a1533] p-4 rounded-2xl text-sm text-purple-300 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-purple-400 animate-bounce motion-reduce:animate-none"></span>
                  <span>{assistantName} procesează...</span>
                </div>
              )}
              {isLoading && onStopReply && (
                <button
                  type="button"
                  onClick={onStopReply}
                  className="min-h-[44px] px-3 text-xs text-purple-300 hover:text-white flex items-center gap-1.5"
                >
                  <Square className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Oprește răspunsul</span>
                </button>
              )}
            </div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>
      {/* Cititorul de ecran aude răspunsul o singură dată, întreg, nu fiecare cuvânt adăugat. */}
      <div role="status" className="sr-only">
        {isLoading ? `${assistantName} răspunde` : messages[messages.length - 1]?.role === "model" ? messages[messages.length - 1]!.text : ""}
      </div>

      {confirmCard}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSendMessage();
        }}
        className="flex items-center gap-2 w-full min-w-0 bg-[#120f24] border border-purple-900/40 p-2 rounded-2xl"
      >
        <button
          type="button"
          onClick={onToggleListening}
          className={`p-3 rounded-xl shrink-0 transition-colors ${listening ? "bg-rose-600 text-white animate-pulse" : "bg-[#1a1533] text-purple-300 hover:text-white"}`}
          title={listening ? "Oprește înregistrarea" : "Dictează vocal"}
        >
          <Mic className="w-4 h-4" />
        </button>
        <input
          type="text"
          value={inputMessage}
          onChange={(e) => setInputMessage(e.target.value)}
          placeholder={`Spune sau scrie o comandă pentru ${assistantName}...`}
          className="flex-1 min-w-0 bg-transparent px-2 sm:px-3 py-2 text-sm text-white focus:outline-hidden"
        />
        <button aria-label="Trimite mesajul" type="submit" className="p-3 shrink-0 bg-purple-600 hover:bg-purple-500 text-white rounded-xl">
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
