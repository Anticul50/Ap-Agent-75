import React, { useEffect, useState } from "react";
import { pythonIn } from "../lib/python-run";
import { RunPythonButton } from "./PythonRunner";
import { FeedbackBox } from "./FeedbackBox";
import { ExportButtons } from "./ExportButtons";
import { RuleSuggestion } from "./RuleSuggestion";
import { ChatGoogleChart } from "./ChatGoogleChart";
import type { ChatChartData } from "../lib/google-charts";
import type { Stage2CodeDiff } from "../lib/aura-stage2-tools";
import { looksLikeStandingRule, ruleTextFrom } from "../sdk/correction-detect";
import {
  Check,
  Copy,
  ExternalLink,
  FileText,
  Film,
  Globe,
  Image as ImageIcon,
  Mic,
  MoreVertical,
  Radio,
  Send,
  Share2,
  Shield,
  Square,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  VolumeX,
} from "lucide-react";

/** Copiază textul în clipboard și în iframe / pe telefon, cu fallback fără selecție manuală. */
async function copyTextSafely(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fallback mai jos */
  }
  try {
    if (typeof document === "undefined") return false;
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-9999px";
    area.style.left = "-9999px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.focus();
    area.select();
    area.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/** Dacă răspunsul conține un bloc de prompt/cod (```...```), extragem doar interiorul pentru copiere rapidă. */
function extractPromptBlock(text: string): string | null {
  const m = text.match(/```(?:[a-zA-Z0-9_-]*)\n([\s\S]*?)```/);
  const inner = m?.[1]?.trim();
  return inner && inner.length > 0 ? inner : null;
}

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
  chart?: ChatChartData;
  /** Grafice PNG (base64) făcute de cod Python. */
  plots?: string[];
  codeDiff?: Stage2CodeDiff;
  actionButton?: { label: string; kind: "photo_pick" | "photo_fetch" };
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
  onPhotoPick?: () => void;
  onPhotoFetch?: () => void;
  hideInputForm?: boolean;
  embedded?: boolean;
  backLabel?: string;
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
  onPhotoPick,
  onPhotoFetch,
  hideInputForm = false,
  embedded = false,
  backLabel = "Acasă",
}: AgentChatProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [feedbackById, setFeedbackById] = useState<Record<string, "bun" | "slab">>({});
  const [openMoreId, setOpenMoreId] = useState<string | null>(null);
  const [openSourcesId, setOpenSourcesId] = useState<string | null>(null);

  useEffect(() => {
    if (!copiedKey) return;
    const t = window.setTimeout(() => setCopiedKey(null), 2500);
    return () => window.clearTimeout(t);
  }, [copiedKey]);

  const lastModelReply = [...messages].reverse().find((m) => m.role === "model" && m.text.trim().length > 0);

  const handleCopy = async (key: string, text: string) => {
    setCopyError(null);
    const ok = await copyTextSafely(text);
    if (ok) {
      setCopiedKey(key);
    } else {
      setCopyError("Telefonul a blocat copierea automată. Încearcă din nou sau folosește butonul Text.");
    }
  };

  const handleShare = async (id: string, text: string) => {
    setCopyError(null);
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ text });
        return;
      }
    } catch (e: any) {
      if (e?.name === "AbortError") return;
    }
    await handleCopy(id, text);
  };

  return (
    <div
      className={
        embedded
          ? "w-full max-w-3xl mx-auto flex flex-col gap-3 overflow-x-hidden"
          : "flex-1 w-full max-w-4xl flex flex-col gap-4 py-4 overflow-x-hidden"
      }
    >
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
        <div className="flex flex-wrap items-center gap-2">
          {lastModelReply && (
            <button
              type="button"
              onClick={() => void handleCopy("last-reply", lastModelReply.text)}
              aria-label="Copiază ultimul răspuns"
              className="min-h-[44px] text-sm px-3.5 rounded-full border border-purple-500/60 bg-purple-600/25 hover:bg-purple-600/40 text-white font-semibold flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
            >
              {copiedKey === "last-reply" ? (
                <Check className="w-4 h-4 text-emerald-300" aria-hidden="true" />
              ) : (
                <Copy className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{copiedKey === "last-reply" ? "Copiat!" : "Copiază ultimul"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleAutoSpeak}
            className={`min-h-[44px] text-sm px-3 rounded-full border flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 ${
              autoSpeak
                ? "bg-purple-950/60 border-purple-500/40 text-purple-200 hover:text-white"
                : "bg-[#16122d] border-purple-900/40 text-slate-300 hover:text-white"
            }`}
            title="Activează sau oprește redarea vocală automată a discuției în chat"
          >
            {autoSpeak ? <Volume2 className="w-4 h-4" aria-hidden="true" /> : <VolumeX className="w-4 h-4" aria-hidden="true" />}
            <span>{autoSpeak ? "Redare vocală" : "Redare oprită"}</span>
          </button>
          {onToggleLive && (
            <button
              type="button"
              onClick={onToggleLive}
              className={`min-h-[44px] text-sm px-3 rounded-full border flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 ${
                liveActive
                  ? "bg-emerald-950/70 border-emerald-500/50 text-emerald-300"
                  : "bg-[#16122d] border-purple-900/40 text-purple-200 hover:text-white"
              }`}
            >
              <Radio className="w-4 h-4" aria-hidden="true" />
              <span>{liveActive ? "Live activ" : "Live vocal"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onBackHome}
            className="min-h-[44px] min-w-[44px] px-3 text-sm text-purple-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 rounded-xl"
          >
            {backLabel}
          </button>
        </div>
      </div>

      {copyError && (
        <div role="alert" className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-sm text-amber-200">
          {copyError}
        </div>
      )}

      <div
        className={`flex-1 bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-4 overflow-y-auto ${
          embedded ? "max-h-[380px] sm:max-h-[440px]" : "max-h-[520px] md:max-h-[calc(100dvh-15rem)]"
        }`}
      >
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

              <div className={`p-4 rounded-2xl text-sm sm:text-base leading-relaxed whitespace-pre-wrap break-words ${m.role === "user" ? "bg-purple-600 text-white rounded-tr-xs" : "bg-[#1a1533] border border-purple-950 text-purple-100 rounded-tl-xs"}`}>
                {m.text}
                {m.role === "model" && pythonIn(m.text).map((code, i) => <RunPythonButton key={i} code={code} />)}
                {m.plots?.map((p, i) => <img key={i} src={`data:image/png;base64,${p}`} alt={`Graficul ${i + 1}`} className="ap-keep-colors mt-2 rounded-xl max-w-full bg-white" />)}
              </div>

              {m.chart && (
                <div className="w-full mt-1">
                  <ChatGoogleChart chart={m.chart} />
                </div>
              )}

              {m.codeDiff && (
                <div className="w-full mt-1 rounded-xl border border-purple-800/60 bg-[#0d0a1a] overflow-hidden">
                  <div className="px-3 py-2 border-b border-purple-900/50 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-purple-100 break-all">{m.codeDiff.filePath}</span>
                    <span className="flex items-center gap-2 tabular-nums">
                      <span className="text-emerald-300 font-semibold">+{m.codeDiff.addedCount} adăugate</span>
                      <span className="text-rose-300 font-semibold">-{m.codeDiff.removedCount} șterse</span>
                    </span>
                  </div>
                  {m.codeDiff.isLong ? (
                    <details className="group">
                      <summary
                        className="px-3 py-2 text-xs font-medium text-purple-200 cursor-pointer select-none hover:bg-purple-900/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
                        aria-label={`Arată sau ascunde diferența completă pentru ${m.codeDiff.filePath} (+${m.codeDiff.addedCount} adăugate, -${m.codeDiff.removedCount} șterse)`}
                      >
                        Arată diferența completă ({m.codeDiff.diffText.split("\n").length} linii, ID: {m.codeDiff.previewId})
                      </summary>
                      <pre className="p-3 text-xs font-mono leading-relaxed overflow-x-auto border-t border-purple-900/40 whitespace-pre">
                        {m.codeDiff.diffText.split("\n").map((line, idx) => (
                          <div
                            key={idx}
                            className={
                              line.startsWith("+")
                                ? "text-emerald-300 bg-emerald-950/35"
                                : line.startsWith("-")
                                  ? "text-rose-300 bg-rose-950/35"
                                  : line.startsWith("@@")
                                    ? "text-sky-300 bg-sky-950/30"
                                    : "text-slate-300"
                            }
                          >
                            {line}
                          </div>
                        ))}
                      </pre>
                    </details>
                  ) : (
                    <pre
                      aria-label={`Diferența de cod pentru ${m.codeDiff.filePath}`}
                      className="p-3 text-xs font-mono leading-relaxed overflow-x-auto whitespace-pre"
                    >
                      {m.codeDiff.diffText.split("\n").map((line, idx) => (
                        <div
                          key={idx}
                          className={
                            line.startsWith("+")
                              ? "text-emerald-300 bg-emerald-950/35"
                              : line.startsWith("-")
                                ? "text-rose-300 bg-rose-950/35"
                                : line.startsWith("@@")
                                  ? "text-sky-300 bg-sky-950/30"
                                  : "text-slate-300"
                          }
                        >
                          {line}
                        </div>
                      ))}
                    </pre>
                  )}
                </div>
              )}

              {m.actionButton && (
                <div className="mt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (m.actionButton?.kind === "photo_pick") onPhotoPick?.();
                      else if (m.actionButton?.kind === "photo_fetch") onPhotoFetch?.();
                    }}
                    className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-medium border border-purple-400/40 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
                  >
                    {m.actionButton.label}
                  </button>
                </div>
              )}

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
              {m.role === "model" && (() => {
                const promptBlock = extractPromptBlock(m.text);
                const pKey = `${m.id}:prompt`;
                const validSources = (m.sources || []).filter((s) => /^https?:\/\//i.test(s.url));
                const activeVerdict = feedbackById[m.id] || null;
                const moreOpen = openMoreId === m.id;
                const sourcesOpen = openSourcesId === m.id;
                const iconBtn =
                  "min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400";

                return (
                  <div className="flex flex-col gap-2 w-full">
                    <div
                      role="toolbar"
                      aria-label="Acțiuni pentru răspuns"
                      className="flex flex-wrap items-center gap-0.5 sm:gap-1"
                    >
                      <button
                        type="button"
                        onClick={() => void handleCopy(m.id, m.text)}
                        aria-label={copiedKey === m.id ? "Răspuns copiat" : "Copiază răspunsul"}
                        title="Copiază"
                        className={iconBtn}
                      >
                        {copiedKey === m.id ? (
                          <Check className="w-5 h-5 text-emerald-400" aria-hidden="true" />
                        ) : (
                          <Copy className="w-5 h-5" aria-hidden="true" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setFeedbackById((prev) => {
                            const next = { ...prev };
                            if (next[m.id] === "bun") delete next[m.id];
                            else next[m.id] = "bun";
                            return next;
                          })
                        }
                        aria-label="Răspuns bun"
                        aria-pressed={activeVerdict === "bun"}
                        title="Răspuns bun"
                        className={`${iconBtn} ${activeVerdict === "bun" ? "text-emerald-400 bg-emerald-500/10" : ""}`}
                      >
                        <ThumbsUp className="w-5 h-5" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setFeedbackById((prev) => {
                            const next = { ...prev };
                            if (next[m.id] === "slab") delete next[m.id];
                            else next[m.id] = "slab";
                            return next;
                          })
                        }
                        aria-label="Răspuns slab"
                        aria-pressed={activeVerdict === "slab"}
                        title="Răspuns slab"
                        className={`${iconBtn} ${activeVerdict === "slab" ? "text-rose-400 bg-rose-500/10" : ""}`}
                      >
                        <ThumbsDown className="w-5 h-5" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleSpeaking(m.text, m.audioBase64)}
                        aria-label={speaking ? "Oprește vocea" : "Ascultă răspunsul"}
                        title={speaking ? "Oprește vocea" : "Ascultă"}
                        className={iconBtn}
                      >
                        {speaking ? (
                          <VolumeX className="w-5 h-5 text-purple-300" aria-hidden="true" />
                        ) : (
                          <Volume2 className="w-5 h-5" aria-hidden="true" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleShare(m.id, m.text)}
                        aria-label="Distribuie răspunsul"
                        title="Distribuie"
                        className={iconBtn}
                      >
                        <Share2 className="w-5 h-5" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setOpenMoreId((prev) => (prev === m.id ? null : m.id))}
                        aria-label="Mai multe opțiuni"
                        aria-expanded={moreOpen}
                        title="Mai multe opțiuni"
                        className={`${iconBtn} ${moreOpen ? "bg-white/10 text-white" : ""}`}
                      >
                        <MoreVertical className="w-5 h-5" aria-hidden="true" />
                      </button>

                      {validSources.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setOpenSourcesId((prev) => (prev === m.id ? null : m.id))}
                          aria-label={`Surse (${validSources.length})`}
                          aria-expanded={sourcesOpen}
                          className="min-h-[44px] px-3 rounded-full flex items-center gap-2 text-sm font-semibold text-slate-200 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
                        >
                          <span className="flex items-center -space-x-1.5" aria-hidden="true">
                            {validSources.slice(0, 2).map((_, idx) => (
                              <span
                                key={idx}
                                className="w-5 h-5 rounded-full bg-slate-100 text-slate-900 border border-[#120f24] flex items-center justify-center"
                              >
                                <Globe className="w-3 h-3" />
                              </span>
                            ))}
                          </span>
                          <span>Surse</span>
                        </button>
                      )}
                    </div>

                    {copiedKey === m.id && (
                      <span role="status" className="text-sm text-emerald-300">
                        Copiat!
                      </span>
                    )}

                    {promptBlock && (
                      <button
                        type="button"
                        onClick={() => void handleCopy(pKey, promptBlock)}
                        aria-label={copiedKey === pKey ? "Prompt copiat!" : "Copiază promptul"}
                        className={`min-h-[44px] px-3.5 rounded-xl border text-sm font-semibold self-start flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 ${
                          copiedKey === pKey
                            ? "bg-emerald-950/60 border-emerald-500/50 text-emerald-200"
                            : "border-indigo-500/60 bg-indigo-600/30 hover:bg-indigo-600/50 text-white"
                        }`}
                      >
                        {copiedKey === pKey ? (
                          <Check className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                        ) : (
                          <Copy className="w-4 h-4" aria-hidden="true" />
                        )}
                        <span>{copiedKey === pKey ? "Prompt copiat!" : "Copiază promptul"}</span>
                      </button>
                    )}

                    {moreOpen && (
                      <div className="p-2.5 rounded-2xl bg-[#16122d] border border-purple-800/50 flex flex-col gap-2">
                        <ExportButtons
                          title={(m.text.split("\n")[0] || "Răspuns AP Agent").replace(/^Gata:\s*/, "").slice(0, 80)}
                          text={m.text.replace(/^Gata:[^\n]*\n+/, "")}
                        />
                      </div>
                    )}

                    {sourcesOpen && validSources.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {validSources.map((src, idx) => (
                          <a
                            key={idx}
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[44px] text-sm bg-indigo-950/60 border border-indigo-500/30 text-indigo-200 hover:text-white hover:border-indigo-400 px-3 rounded-full flex items-center gap-1.5 max-w-full sm:max-w-[260px]"
                          >
                            <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span className="truncate">{src.title}</span>
                          </a>
                        ))}
                      </div>
                    )}

                    {activeVerdict && (
                      <FeedbackBox
                        key={`${m.id}:${activeVerdict}`}
                        request={[...messages.slice(0, mi)].reverse().find((x) => x.role === "user")?.text || ""}
                        response={m.text}
                        engineNote={m.engineNote}
                        initialVerdict={activeVerdict}
                        onCancel={() =>
                          setFeedbackById((prev) => {
                            const next = { ...prev };
                            delete next[m.id];
                            return next;
                          })
                        }
                      />
                    )}
                  </div>
                );
              })()}

              {m.role === "user" && (
                <button
                  type="button"
                  onClick={() => void handleCopy(m.id, m.text)}
                  aria-label={copiedKey === m.id ? "Mesaj copiat" : "Copiază mesajul"}
                  title="Copiază"
                  className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
                >
                  {copiedKey === m.id ? (
                    <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Copy className="w-4 h-4" aria-hidden="true" />
                  )}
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

      {!hideInputForm && (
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
            aria-label={listening ? "Oprește dictarea vocală" : "Dictează vocal"}
            className={`min-w-[48px] min-h-[48px] p-3 rounded-xl shrink-0 transition-colors flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 ${listening ? "bg-rose-600 text-white animate-pulse" : "bg-[#1a1533] text-purple-200 hover:text-white"}`}
            title={listening ? "Oprește înregistrarea" : "Dictează vocal"}
          >
            <Mic className="w-5 h-5" aria-hidden="true" />
          </button>
          <input
            type="text"
            value={inputMessage}
            onChange={(e) => setInputMessage(e.target.value)}
            placeholder={`Spune sau scrie o comandă pentru ${assistantName}...`}
            aria-label={`Scrie sau dictează pentru ${assistantName}`}
            className="flex-1 min-w-0 min-h-[48px] bg-transparent px-2 sm:px-3 py-2 text-base text-white focus:outline-hidden"
          />
          <button
            aria-label="Trimite mesajul"
            type="submit"
            className="min-w-[48px] min-h-[48px] p-3 shrink-0 bg-purple-600 hover:bg-purple-500 text-white rounded-xl flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
          >
            <Send className="w-5 h-5" aria-hidden="true" />
          </button>
        </form>
      )}
    </div>
  );
}
