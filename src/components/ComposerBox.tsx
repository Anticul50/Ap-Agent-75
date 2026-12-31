import React, { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  Camera,
  FileText,
  Film,
  Folder,
  Image as ImageIcon,
  Loader2,
  Mic,
  Plus,
  Send,
  Sparkles,
  Video,
  X,
} from "lucide-react";
import {
  fetchAndAttachPickedPhotos,
  getActivePhotosSession,
  startChatGooglePhotosSession,
  subscribeActivePhotosSession,
  type ActivePhotosSession,
} from "../lib/google-photos";

export interface UploadedAttachmentMeta {
  id: string;
  name: string;
  kind: "image" | "video" | "audio" | "document" | "archive" | "binary";
  mimeType: string;
  detectedFormat: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  pages?: number;
  parserUsed: string;
  summary: string;
  extractedPreview: string;
  knowledgeSnippet?: string;
  geminiReady: boolean;
  entities: {
    cuis: string[];
    ibans: string[];
    amounts: string[];
    dates: string[];
    laws: string[];
  };
  warnings: string[];
}

export interface ComposerBoxProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (text?: string) => void | Promise<void>;
  onAudioFileUpload: (file: File) => Promise<void>;
  attachments?: UploadedAttachmentMeta[];
  onAddAttachments?: (items: UploadedAttachmentMeta[]) => void;
  onRemoveAttachment?: (id: string) => void;
  onImageAttached?: (img: { imageBase64: string; mimeType: string; name: string }) => void;
  listening: boolean;
  liveActive: boolean;
  processingVoice: boolean;
  isLoading: boolean;
  onToggleDictation: () => void;
  onToggleLive: () => void;
  fullWidth?: boolean;
}

type AttachmentKind = "what_is_this" | "camera" | "photos" | "google_photos" | "files" | "audio" | "video";

interface MenuItemConfig {
  id: AttachmentKind;
  label: string;
  Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

const MENU_ITEMS: MenuItemConfig[] = [
  { id: "what_is_this", label: "Ce e asta? (Fotografiază obiect)", Icon: Camera },
  { id: "camera", label: "Cameră", Icon: Camera },
  { id: "photos", label: "Fotografii locale", Icon: ImageIcon },
  { id: "google_photos", label: "Google Foto (Cloud)", Icon: Sparkles },
  { id: "files", label: "Fișiere (orice tip)", Icon: Folder },
  { id: "audio", label: "Audio", Icon: AudioLines },
  { id: "video", label: "Video", Icon: Video },
];

/** Aduce căsuța de scris pe ecran. Pe un telefon lent apare cu întârziere, așa că mai încearcă până la 3 secunde. */
export function focusComposer(tries = 25): void {
  window.setTimeout(() => {
    window.dispatchEvent(new Event("ap-focus-composer"));
    if (tries > 0 && !(document.activeElement instanceof HTMLTextAreaElement)) focusComposer(tries - 1);
  }, 120);
}

export function ComposerBox({
  value,
  onChange,
  onSubmit,
  onAudioFileUpload,
  attachments = [],
  onAddAttachments,
  onRemoveAttachment,
  onImageAttached,
  listening,
  liveActive,
  processingVoice,
  isLoading,
  onToggleDictation,
  onToggleLive,
  fullWidth = false,
}: ComposerBoxProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeMenuIdx, setActiveMenuIdx] = useState(0);
  const [processingAttachment, setProcessingAttachment] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{
    text: string;
    tone: "ok" | "error";
  } | null>(null);
  const [activePhotosSession, setActivePhotosSession] = useState<ActivePhotosSession | null>(() =>
    getActivePhotosSession()
  );

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const plusBtnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const photosInputRef = useRef<HTMLInputElement>(null);
  const filesInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !onAddAttachments) return;
    const drainQueued = () => {
      const key = "__AP_PENDING_CHAT_ATTACHMENTS__";
      const queued = (window as any)[key];
      if (Array.isArray(queued) && queued.length > 0) {
        (window as any)[key] = [];
        onAddAttachments(queued);
      }
    };
    drainQueued();
    const onPhotoEvent = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      const items = detail?.attachments;
      if (detail?.imageData?.imageBase64 && onImageAttached) {
        onImageAttached(detail.imageData);
      }
      if (Array.isArray(items) && items.length > 0) {
        (window as any)["__AP_PENDING_CHAT_ATTACHMENTS__"] = [];
        onAddAttachments(items);
        setStatusNotice({
          text: `${items.length} fotografie(i) adăugată(e) din Google Photos Picker.`,
          tone: "ok",
        });
      }
    };
    window.addEventListener("ap-photo-for-chat", onPhotoEvent);
    const onFocusComposer = () => {
      textareaRef.current?.focus();
      textareaRef.current?.scrollIntoView({ block: "center" });
    };
    window.addEventListener("ap-focus-composer", onFocusComposer);
    return () => {
      window.removeEventListener("ap-photo-for-chat", onPhotoEvent);
      window.removeEventListener("ap-focus-composer", onFocusComposer);
    };
  }, [onAddAttachments, onImageAttached]);

  useEffect(() => {
    const sync = () => setActivePhotosSession(getActivePhotosSession());
    const unsub = subscribeActivePhotosSession(sync);
    const tryAutoFetch = async () => {
      const current = getActivePhotosSession();
      if (!current) return;
      const result = await fetchAndAttachPickedPhotos(current.sessionId);
      if (result.status === "attached") {
        setStatusNotice({ text: result.message, tone: "ok" });
      } else if (result.status === "expired" || result.status === "empty") {
        setStatusNotice({ text: result.message, tone: "error" });
      }
    };
    const onFocus = () => {
      void tryAutoFetch();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") void tryAutoFetch();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      unsub();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;

    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        plusBtnRef.current &&
        !plusBtnRef.current.contains(target)
      ) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        plusBtnRef.current?.focus();
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveMenuIdx((prev) => (prev + 1) % MENU_ITEMS.length);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveMenuIdx((prev) => (prev - 1 + MENU_ITEMS.length) % MENU_ITEMS.length);
      } else if (event.key === "Enter") {
        const focusedInMenu = menuRef.current?.contains(document.activeElement);
        if (focusedInMenu) {
          event.preventDefault();
          const chosen = MENU_ITEMS[activeMenuIdx];
          if (chosen) triggerAttachmentPicker(chosen.id);
        }
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen, activeMenuIdx]);

  const triggerAttachmentPicker = (kind: AttachmentKind) => {
    setMenuOpen(false);
    setStatusNotice(null);
    if (kind === "what_is_this") {
      onChange("Ce e asta?");
      cameraInputRef.current?.click();
    } else if (kind === "camera") cameraInputRef.current?.click();
    else if (kind === "photos") photosInputRef.current?.click();
    else if (kind === "google_photos") {
      void handleGooglePhotosPick();
    }
    else if (kind === "files") filesInputRef.current?.click();
    else if (kind === "audio") audioInputRef.current?.click();
    else if (kind === "video") videoInputRef.current?.click();
  };

  const handleGooglePhotosPick = async () => {
    try {
      setProcessingAttachment("Pregătesc Google Photos Picker...");
      const session = await startChatGooglePhotosSession();
      setActivePhotosSession(session);
      setStatusNotice({
        text: "Sesiunea Google Foto este pregătită. Apasă „Deschide Google Foto”, alege poza, apoi revino (sau apasă „Preia poza aleasă”).",
        tone: "ok",
      });
    } catch (err: any) {
      setStatusNotice({
        text: err?.message || "Pentru acces Google Foto, conectează contul Google din secțiunea Google Foto.",
        tone: "error",
      });
    } finally {
      setProcessingAttachment(null);
    }
  };

  const handleManualFetchPickedPhoto = async () => {
    try {
      setProcessingAttachment("Preiau poza aleasă din Google Foto...");
      const result = await fetchAndAttachPickedPhotos(activePhotosSession?.sessionId);
      setStatusNotice({
        text: result.message,
        tone: result.status === "attached" ? "ok" : "error",
      });
    } finally {
      setProcessingAttachment(null);
    }
  };

  const MAX_FILE_BYTES = 100 * 1024 * 1024;
  const MAX_ATTACHMENTS = 10;

  /** Trimite fișierele unul câte unul: un fișier stricat nu le blochează pe celelalte. */
  const ingestFilesOnBackend = async (files: FileList | File[] | null, progressLabel: string) => {
    const list = files ? Array.from(files) : [];
    if (list.length === 0) return;

    const room = Math.max(0, MAX_ATTACHMENTS - attachments.length);
    const selected = list.slice(0, room);
    const skippedForCount = list.length - selected.length;
    const ok: UploadedAttachmentMeta[] = [];
    const failed: string[] = [];

    setStatusNotice(null);
    try {
      for (let i = 0; i < selected.length; i++) {
        const file = selected[i]!;
        setProcessingAttachment(
          selected.length > 1 ? `${progressLabel} (${i + 1} din ${selected.length}): ${file.name}` : `${progressLabel}: ${file.name}`
        );
        if (file.size > MAX_FILE_BYTES) {
          failed.push(`${file.name}: are peste 100 MB`);
          continue;
        }
        if (file.size === 0) {
          failed.push(`${file.name}: fișierul e gol`);
          continue;
        }
        try {
          const formData = new FormData();
          formData.append("files", file, file.name || "fisier");
          const res = await fetch("/api/media/ingest", { method: "POST", body: formData });
          let data: any = null;
          try {
            data = await res.json();
          } catch {
            data = null;
          }
          if (!res.ok) {
            const reason =
              res.status === 413
                ? "prea mare pentru server"
                : data?.error || `serverul a răspuns ${res.status}`;
            failed.push(`${file.name}: ${reason}`);
            continue;
          }
          const items: UploadedAttachmentMeta[] = Array.isArray(data?.attachments) ? data.attachments : [];
          if (items.length === 0) failed.push(`${file.name}: nu a putut fi citit`);
          ok.push(...items);
          if (
            onImageAttached &&
            items.length > 0 &&
            (file.type.startsWith("image/") || /^image\//i.test(items[0]?.mimeType || "")) &&
            file.size <= 8 * 1024 * 1024
          ) {
            const reader = new FileReader();
            reader.onload = () => {
              const result = typeof reader.result === "string" ? reader.result : "";
              if (result) {
                onImageAttached({
                  imageBase64: result,
                  mimeType: file.type || items[0]?.mimeType || "image/jpeg",
                  name: file.name || items[0]?.name || "imagine",
                });
              }
            };
            reader.readAsDataURL(file);
          }
          if (Array.isArray(data?.failed)) {
            for (const f of data.failed) failed.push(`${f.name}: ${f.error}`);
          }
        } catch (err: any) {
          failed.push(`${file.name}: ${err?.message || "conexiune întreruptă"}`);
        }
      }

      if (ok.length > 0 && onAddAttachments) onAddAttachments(ok);

      const parts: string[] = [];
      if (ok.length === 1) {
        const w = ok[0]!.warnings[0];
        parts.push(`${ok[0]!.name} pregătit (${ok[0]!.detectedFormat})${w ? ` · ${w}` : ""}`);
      } else if (ok.length > 1) parts.push(`${ok.length} fișiere pregătite`);
      if (failed.length > 0) parts.push(`Nu am putut încărca: ${failed.join("; ")}`);
      if (skippedForCount > 0) parts.push(`${skippedForCount} fișiere nu au intrat: maximum ${MAX_ATTACHMENTS} pe mesaj`);
      setStatusNotice({ text: parts.join(". "), tone: failed.length > 0 || skippedForCount > 0 ? "error" : "ok" });
      window.setTimeout(() => textareaRef.current?.focus(), 40);
    } finally {
      setProcessingAttachment(null);
    }
  };

  /** Lipire: imaginile și fișierele din clipboard devin atașamente. Textul se lipește întreg, fără limită. */
  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedFiles = Array.from(event.clipboardData?.files ?? []);
    if (pastedFiles.length > 0) {
      event.preventDefault();
      void ingestFilesOnBackend(pastedFiles, "Pregătesc ce ai lipit");
      return;
    }
  };

  const canSend = (Boolean(value.trim()) || attachments.length > 0) && !isLoading && !processingAttachment;

  const handleFormSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSend) return;
    setMenuOpen(false);
    void onSubmit();
  };

  const handleTextareaKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (canSend) {
        setMenuOpen(false);
        void onSubmit();
      }
    }
  };

  return (
    <div
      className={`relative w-full ${fullWidth ? "max-w-3xl" : "max-w-md sm:max-w-lg"} mx-auto`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragging(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          void ingestFilesOnBackend(Array.from(e.dataTransfer.files), "Citesc fișierele trase");
        }
      }}
    >
      {/* Visual drag-and-drop target overlay */}
      {isDragging && (
        <div className="absolute inset-0 z-40 rounded-[26px] bg-purple-950/85 backdrop-blur-md border-2 border-dashed border-purple-400 flex flex-col items-center justify-center pointer-events-none p-4 shadow-[0_0_30px_rgba(168,85,247,0.4)]">
          <FileText className="w-9 h-9 text-purple-300 animate-bounce mb-2" />
          <span className="text-sm font-semibold text-white">Plasează fișierele aici</span>
          <span className="text-xs text-purple-200/80">Orice tip: documente, tabele, prezentări, arhive, imagini, audio, video, cod. Maximum 100 MB pe fișier.</span>
        </div>
      )}
      {/* Hidden native inputs: ANY image format, ANY file type, real video & audio */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          void ingestFilesOnBackend(files, "Procesez fotografia");
          e.target.value = "";
        }}
      />
      <input
        ref={photosInputRef}
        type="file"
        multiple
        accept="image/*,.heic,.heif,.avif,.svg,.tiff,.tif,.bmp,.ico,.jfif"
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          void ingestFilesOnBackend(files, "Pregătesc imaginea");
          e.target.value = "";
        }}
      />
      <input
        ref={filesInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = "";
          void ingestFilesOnBackend(files, "Citesc fișierul");
        }}
      />
      <input
        ref={audioInputRef}
        type="file"
        multiple
        accept="audio/*,.m4a,.aac,.opus,.amr,.flac,.ogg,.wav,.mp3,.webm"
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = "";
          void ingestFilesOnBackend(files, "Încarc fișierul audio");
        }}
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*,.mp4,.mov,.webm,.mkv,.avi,.3gp,.m4v,.ogv,.mpeg"
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          void ingestFilesOnBackend(files, "Încarc video");
          e.target.value = "";
        }}
      />

      {/* Popover menu triggered by + button */}
      {menuOpen && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Opțiuni de atașare"
          className="absolute bottom-[calc(100%+12px)] left-2 right-2 sm:right-auto sm:w-[330px] z-30 rounded-[22px] bg-[#0e0a1a]/95 backdrop-blur-xl border border-purple-500/45 p-2 shadow-[0_18px_48px_rgba(0,0,0,0.85)]"
        >
          {/* Downward pointer notch above the + button */}
          <div
            aria-hidden="true"
            className="absolute -bottom-[7px] left-[22px] w-3.5 h-3.5 rotate-45 bg-[#0e0a1a] border-r border-b border-purple-500/45"
          />

          <div className="relative z-10 flex flex-col">
            {MENU_ITEMS.map((item, idx) => {
              const isHighlighted = activeMenuIdx === idx;
              const showDividerAfter =
                idx < MENU_ITEMS.length - 1 &&
                activeMenuIdx !== idx &&
                activeMenuIdx !== idx + 1;
              const ItemIcon = item.Icon;

              return (
                <React.Fragment key={item.id}>
                  <button
                    type="button"
                    role="menuitem"
                    onMouseEnter={() => setActiveMenuIdx(idx)}
                    onFocus={() => setActiveMenuIdx(idx)}
                    onClick={() => triggerAttachmentPicker(item.id)}
                    className={`w-full min-h-[48px] px-4 py-3 rounded-[14px] flex items-center gap-3.5 text-left text-[15px] font-medium transition-all ${
                      isHighlighted
                        ? "bg-gradient-to-r from-[#8b46ff] to-[#9f6bff] text-white shadow-[0_4px_16px_rgba(139,70,255,0.38)]"
                        : "text-slate-100 hover:bg-white/[0.06]"
                    }`}
                  >
                    <ItemIcon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
                    <span>{item.label}</span>
                  </button>
                  {showDividerAfter && (
                    <div aria-hidden="true" className="mx-3 h-px bg-white/[0.07]" />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}

      {/* Glowing dark composer card */}
      <form
        onSubmit={handleFormSubmit}
        className="relative rounded-[24px] bg-[#0a0714]/95 border-[1.5px] border-[#9d5cff]/85 shadow-[0_0_26px_rgba(157,92,255,0.24)] px-4 pt-3.5 pb-3.5 transition-shadow focus-within:border-[#b37dff] focus-within:shadow-[0_0_34px_rgba(157,92,255,0.34)]"
      >
        <div className="flex items-center justify-between gap-2 mb-1.5 min-h-[18px]">
          <div className="min-w-0 flex-1">
            {processingAttachment ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-purple-300 truncate">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span className="truncate">{processingAttachment}</span>
              </span>
            ) : statusNotice ? (
              <span
                role="status"
                className={`inline-block text-xs break-words max-w-full ${
                  statusNotice.tone === "error" ? "text-rose-300" : "text-emerald-300"
                }`}
              >
                {statusNotice.text}
              </span>
            ) : null}
          </div>
          <span className="text-xs font-medium text-slate-300/80 tabular-nums shrink-0">
            {value.length > 0 ? `${value.length.toLocaleString("ro-RO")} caractere` : ""}
          </span>
        </div>

        {activePhotosSession && (
          <div className="mb-2 p-2.5 rounded-xl bg-indigo-950/50 border border-indigo-500/40 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-indigo-100">Sesiune Google Foto activă. Alege poza și revino în aplicație.</span>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={activePhotosSession.pickerUri}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold"
              >
                Deschide Google Foto
              </a>
              <button
                type="button"
                onClick={() => void handleManualFetchPickedPhoto()}
                disabled={Boolean(processingAttachment)}
                className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-semibold disabled:opacity-60"
              >
                Preia poza aleasă
              </button>
            </div>
          </div>
        )}

        {/* Attached files / images / video chips */}
        {attachments.length > 0 && (
          <div className="flex flex-col gap-2 mb-2">
            <div className="flex flex-wrap gap-1.5">
              {attachments.map((att) => {
                const fmt = att.detectedFormat.toUpperCase();
                const isPdf = fmt === "PDF";
                const isWord = fmt === "DOCX" || fmt === "DOC";
                const isExcel = fmt === "XLSX" || fmt === "XLS";
                const isPpt = fmt === "PPTX" || fmt === "PPT";

                const badgeBg = isPdf
                  ? "bg-rose-950/70 border-rose-500/40 text-rose-100"
                  : isWord
                  ? "bg-blue-950/70 border-blue-500/40 text-blue-100"
                  : isExcel
                  ? "bg-emerald-950/70 border-emerald-500/40 text-emerald-100"
                  : isPpt
                  ? "bg-amber-950/70 border-amber-500/40 text-amber-100"
                  : att.kind === "video"
                  ? "bg-fuchsia-950/70 border-fuchsia-500/40 text-fuchsia-100"
                  : "bg-purple-950/65 border-purple-500/40 text-purple-100";

                const tagColor = isPdf
                  ? "text-rose-300"
                  : isWord
                  ? "text-blue-300"
                  : isExcel
                  ? "text-emerald-300"
                  : isPpt
                  ? "text-amber-300"
                  : "text-purple-300/80";

                return (
                  <div
                    key={att.id}
                    className={`inline-flex items-center gap-1.5 max-w-full px-2.5 py-1 rounded-xl border text-xs ${badgeBg}`}
                  >
                    {att.kind === "image" ? (
                      <ImageIcon className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                    ) : att.kind === "video" ? (
                      <Film className="w-3.5 h-3.5 text-fuchsia-300 shrink-0" />
                    ) : (
                      <FileText className={`w-3.5 h-3.5 shrink-0 ${tagColor}`} />
                    )}
                    <span className="truncate max-w-[170px] font-medium">{att.name}</span>
                    <span className={`text-xs font-semibold uppercase shrink-0 ${tagColor}`}>
                      {att.detectedFormat}
                    </span>
                    {onRemoveAttachment && (
                      <button
                        type="button"
                        onClick={() => onRemoveAttachment(att.id)}
                        aria-label={`Elimină ${att.name}`}
                        className="-my-2 -mr-2 w-11 h-11 flex items-center justify-center rounded-full hover:bg-white/20 text-slate-300 hover:text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Quick document analysis shortcuts */}
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {attachments.some((a) => a.kind === "image") && (
                <button
                  type="button"
                  onClick={() => {
                    onChange("Ce e asta?");
                    window.setTimeout(() => textareaRef.current?.focus(), 40);
                  }}
                  className="text-xs px-2 py-0.5 rounded-lg bg-indigo-500/20 border border-indigo-500/40 text-indigo-200 hover:bg-indigo-500/30 transition-colors"
                >
                  🔍 Ce e asta? (Recunoaște obiect)
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onChange("Rezumă punctele cheie și concluziile esențiale din document.");
                  window.setTimeout(() => textareaRef.current?.focus(), 40);
                }}
                className="text-xs px-2 py-0.5 rounded-lg bg-purple-500/15 border border-purple-500/30 text-purple-200 hover:bg-purple-500/25 transition-colors"
              >
                📝 Rezumă punctele cheie
              </button>
              <button
                type="button"
                onClick={() => {
                  onChange("Extrage datele structurate (tabele, sume, cifre, date calendaristice, CUI, IBAN).");
                  window.setTimeout(() => textareaRef.current?.focus(), 40);
                }}
                className="text-xs px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 hover:bg-emerald-500/25 transition-colors"
              >
                📊 Extrage date structurate
              </button>
              <button
                type="button"
                onClick={() => {
                  onChange("Ce riscuri, obligații, clauze sau termene critice apar în acest fișier?");
                  window.setTimeout(() => textareaRef.current?.focus(), 40);
                }}
                className="text-xs px-2 py-0.5 rounded-lg bg-blue-500/15 border border-blue-500/30 text-blue-200 hover:bg-blue-500/25 transition-colors"
              >
                🔍 Întreabă grounded
              </button>
            </div>
          </div>
        )}

        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleTextareaKeyDown}
          onPaste={handlePaste}
          rows={3}
          placeholder={
            attachments.length > 0
              ? "Întreabă orice despre fișierele atașate sau apasă Trimite..."
              : "Scrie un mesaj..."
          }
          aria-label="Scrie un mesaj pentru asistent"
          className="w-full min-h-[82px] max-h-48 bg-transparent text-[15px] leading-relaxed text-white placeholder:text-slate-400/80 resize-none focus:outline-hidden"
        />

        <div className="flex items-center justify-between pt-2">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              ref={plusBtnRef}
              type="button"
              aria-label="Atașează conținut"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              onClick={() => {
                setMenuOpen((prev) => {
                  const next = !prev;
                  if (next) setActiveMenuIdx(0);
                  return next;
                });
              }}
              className={`w-11 h-11 rounded-full border-[1.5px] flex items-center justify-center transition-all ${
                menuOpen
                  ? "border-[#b57eff] bg-purple-600/30 text-white shadow-[0_0_14px_rgba(157,92,255,0.4)]"
                  : "border-[#9d5cff]/80 bg-[#120d22] hover:bg-purple-900/40 text-white"
              }`}
            >
              <Plus
                className={`w-5 h-5 transition-transform duration-200 ${menuOpen ? "rotate-45" : ""}`}
                strokeWidth={2}
              />
            </button>

            <button
              type="button"
              aria-label="Fotografiază obiect (Ce e asta?)"
              title="Ce e asta? (Fotografiază obiect)"
              onClick={() => {
                onChange("Ce e asta?");
                cameraInputRef.current?.click();
              }}
              className="w-11 h-11 rounded-full border-[1.5px] border-[#9d5cff]/80 bg-[#120d22] hover:bg-purple-900/40 text-white flex items-center justify-center transition-all"
            >
              <Camera className="w-5 h-5" strokeWidth={1.9} />
            </button>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <span aria-hidden="true" className="h-7 w-px bg-white/15" />

            <button
              type="button"
              onClick={onToggleDictation}
              disabled={processingVoice}
              aria-label={listening ? "Oprește dictarea vocală" : "Dictează mesajul"}
              className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
                listening
                  ? "bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/60 animate-pulse"
                  : "text-slate-200 hover:text-white hover:bg-white/[0.06]"
              }`}
            >
              <Mic className="w-5 h-5" strokeWidth={1.85} />
            </button>

            <span aria-hidden="true" className="h-7 w-px bg-white/15" />

            <button
              type="button"
              onClick={onToggleLive}
              disabled={processingVoice}
              aria-label={
                liveActive
                  ? "Oprește conversația vocală live"
                  : "Pornește conversația vocală live"
              }
              className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
                liveActive
                  ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/60"
                  : "text-slate-200 hover:text-white hover:bg-white/[0.06]"
              }`}
            >
              <AudioLines className="w-5 h-5" strokeWidth={1.9} />
            </button>

            <button
              type="submit"
              disabled={!canSend}
              aria-label="Trimite mesajul"
              className="w-12 h-11 rounded-2xl bg-[#9353ff] hover:bg-[#a166ff] disabled:opacity-45 disabled:hover:bg-[#9353ff] text-white shadow-[0_4px_18px_rgba(147,83,255,0.42)] flex items-center justify-center transition-all"
            >
              <Send
                className="w-[18px] h-[18px] -translate-x-[0.5px] translate-y-[0.5px]"
                strokeWidth={2.1}
              />
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
