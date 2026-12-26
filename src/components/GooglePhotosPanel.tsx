import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  LogIn,
  Send,
  Sparkles,
} from "lucide-react";
import {
  PHOTOS_PICKER_SCOPE,
  createGooglePhotosPickerSession,
  fetchPickedGooglePhotoBlob,
  getGooglePhotosPickerSession,
  getPickedGooglePhotos,
  type GooglePhotoItem,
} from "../lib/google-photos";
import {
  getInMemoryTokenMeta,
  subscribeWorkspaceAuth,
  workspaceSignIn,
} from "../lib/google-workspace-suite";
import { apiFetch } from "../lib/access-key";

interface GooglePhotosPanelProps {
  onSelectPhotoForChat?: (photoUrl: string, name: string) => void;
}

export function GooglePhotosPanel({ onSelectPhotoForChat }: GooglePhotosPanelProps) {
  const [photos, setPhotos] = useState<GooglePhotoItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [pickerSessionId, setPickerSessionId] = useState<string | null>(null);
  const [pickerUri, setPickerUri] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(() => Boolean(getInMemoryTokenMeta().token));

  useEffect(() => {
    return subscribeWorkspaceAuth(() => {
      setIsConnected(Boolean(getInMemoryTokenMeta().token));
    });
  }, []);

  const handleConnectGoogle = async () => {
    setError(null);
    setSuccessNotice(null);
    setConnecting(true);
    try {
      await workspaceSignIn();
      setIsConnected(Boolean(getInMemoryTokenMeta().token));
      setSuccessNotice("Contul Google este conectat. Acum poți apăsa «Deschide Photos Picker».");
    } catch (e: any) {
      setError(e?.message || "Conectarea cu Google nu a reușit. Încearcă din nou.");
    } finally {
      setConnecting(false);
    }
  };

  const handleCreateSession = async () => {
    setError(null);
    setSuccessNotice(null);
    setLoading(true);
    try {
      const session = await createGooglePhotosPickerSession();
      setPickerSessionId(session.sessionId);
      setPickerUri(session.pickerUri);
      setSuccessNotice(
        "Sesiunea Google Photos Picker este pregătită. Deschide linkul de mai jos, alege fotografiile și apoi apasă «Preluare fotografii alese»."
      );
    } catch (e: any) {
      setError(
        e?.message ||
          `Google Photos Picker nu este disponibil. Verifică permisiunea ${PHOTOS_PICKER_SCOPE} și activarea Photos Picker API în Google Cloud. Nu afișez poze din Google Drive în loc.`
      );
    } finally {
      setLoading(false);
    }
  };

  const handleFetchPickedItems = async () => {
    if (!pickerSessionId) return;
    setLoading(true);
    setError(null);
    setSuccessNotice(null);
    try {
      const sessionState = await getGooglePhotosPickerSession(pickerSessionId).catch(() => ({ mediaItemsSet: true }));
      if (!sessionState.mediaItemsSet) {
        setError("Nu ai finalizat încă selecția în fereastra Google Photos Picker. Alege cel puțin o fotografie și apasă Done.");
        return;
      }
      const picked = await getPickedGooglePhotos(pickerSessionId);
      if (picked.length === 0) {
        setSuccessNotice("Nu a fost selectată nicio fotografie în această sesiune.");
        return;
      }
      setPhotos(picked);
      setSuccessNotice(`S-au preluat ${picked.length} fotografii alese din Google Photos Picker.`);
    } catch (e: any) {
      setError(
        e?.message ||
          "Nu am putut prelua fotografiile alese din Google Photos Picker. Nu afișez poze din Google Drive în loc."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSendToChat = async (item: GooglePhotoItem) => {
    setSendingId(item.id);
    setError(null);
    setSuccessNotice(null);
    try {
      const blob = await fetchPickedGooglePhotoBlob(item.baseUrl, item.mimeType);
      const form = new FormData();
      form.append("files", blob, item.filename || "google-photo.jpg");
      const res = await apiFetch("/api/media/ingest", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data?.attachments) || data.attachments.length === 0) {
        throw new Error(data?.error || "Serverul nu a putut atașa fotografia în conversație.");
      }

      let imageData: { imageBase64: string; mimeType: string; name: string } | undefined;
      if (blob.size > 0 && blob.size <= 8 * 1024 * 1024) {
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
          reader.onerror = () => resolve("");
          reader.readAsDataURL(blob);
        });
        if (dataUrl) {
          imageData = {
            imageBase64: dataUrl,
            mimeType: item.mimeType || blob.type || "image/jpeg",
            name: item.filename || "google-photo.jpg",
          };
        }
      }
      if (typeof window !== "undefined") {
        // Păstrăm în memorie/eveniment pentru caseta de conversație chiar dacă e montată ulterior.
        const pendingKey = "__AP_PENDING_CHAT_ATTACHMENTS__";
        const existing = Array.isArray((window as any)[pendingKey]) ? (window as any)[pendingKey] : [];
        (window as any)[pendingKey] = [...existing, ...data.attachments].slice(-10);
        window.dispatchEvent(new CustomEvent("ap-photo-for-chat", { detail: { attachments: data.attachments, imageData } }));
      }
      onSelectPhotoForChat?.(item.baseUrl, item.filename);
      setSuccessNotice(`Fotografia „${item.filename}” a fost pregătită și atașată în conversație.`);
    } catch (e: any) {
      setError(e?.message || "Nu am putut trimite fotografia în conversație.");
    } finally {
      setSendingId(null);
    }
  };

  return (
    <div className="bg-[#120f24] border border-purple-900/40 p-4 sm:p-5 rounded-2xl flex flex-col gap-4 text-sm overflow-x-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-purple-900/30 pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-gradient-to-tr from-amber-500/20 to-purple-600/30 border border-purple-800/50 text-amber-300 shrink-0">
            <ImageIcon className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-white">Google Foto (doar Photos Picker)</h3>
            <p className="text-sm text-purple-200/80">
              Folosește exclusiv Google Photos Picker (<code>photospicker.mediaitems.readonly</code>), fără poze din Google Drive în loc.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCreateSession}
            disabled={loading || !isConnected}
            className="min-h-[44px] px-4 rounded-xl border border-purple-700/60 bg-[#181330] hover:bg-purple-900/40 text-purple-100 text-sm font-semibold flex items-center gap-2 disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Sparkles className="w-4 h-4" aria-hidden="true" />}
            <span>Deschide Photos Picker</span>
          </button>

          {pickerSessionId && (
            <button
              type="button"
              onClick={handleFetchPickedItems}
              disabled={loading}
              className="min-h-[44px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>Preluare fotografii alese</span>
            </button>
          )}
        </div>
      </div>

      {pickerUri && (
        <div className="p-3 rounded-xl bg-indigo-950/40 border border-indigo-500/40 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-indigo-100">
            1. Deschide Google Photos Picker și alege fotografiile. 2. Revino și apasă „Preluare fotografii alese”.
          </span>
          <a
            href={pickerUri}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm inline-flex items-center gap-2"
          >
            <span>Alege în Google Foto</span>
            <ExternalLink className="w-4 h-4" aria-hidden="true" />
          </a>
        </div>
      )}

      {error && (
        <div role="alert" className="p-3 bg-red-950/40 border border-red-500/40 rounded-xl text-sm text-red-200 flex flex-col gap-3">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-400" aria-hidden="true" />
            <span className="break-words">{error}</span>
          </div>
          <button
            type="button"
            onClick={handleConnectGoogle}
            disabled={connecting}
            className="min-h-[48px] px-4 rounded-xl bg-white text-slate-900 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 text-sm font-semibold inline-flex items-center justify-center gap-2 self-start disabled:opacity-60"
          >
            {connecting ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <LogIn className="w-4 h-4" aria-hidden="true" />}
            <span>Reconectează contul Google</span>
          </button>
        </div>
      )}

      {successNotice && (
        <div role="status" className="p-3 bg-emerald-950/40 border border-emerald-500/40 rounded-xl text-sm text-emerald-200 flex items-start gap-2">
          <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-400" aria-hidden="true" />
          <span className="break-words">{successNotice}</span>
        </div>
      )}

      {!isConnected && (
        <div className="p-5 rounded-xl border border-dashed border-purple-900/50 bg-[#16122d] flex flex-col items-center gap-3 text-center text-sm text-purple-200/85">
          <p>Apasă o singură dată pe butonul de mai jos ca să conectezi contul Google și să alegi fotografii.</p>
          <button
            type="button"
            onClick={handleConnectGoogle}
            disabled={connecting}
            className="min-h-[52px] px-6 rounded-xl bg-white text-slate-900 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 text-base font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {connecting ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> : <LogIn className="w-5 h-5" aria-hidden="true" />}
            <span>Conectează Google</span>
          </button>
        </div>
      )}

      {photos.length === 0 ? (
        isConnected && (
          <div className="py-8 text-center text-sm text-purple-200/75 border border-dashed border-purple-900/40 rounded-xl px-4">
            Nicio fotografie aleasă încă. Folosește „Deschide Photos Picker” — dacă API-ul sau permisiunea lipsesc, îți voi explica exact motivul aici.
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {photos.map((item) => (
            <div
              key={item.id}
              className="p-3 rounded-xl border bg-[#181330] border-purple-900/40 flex flex-col gap-2.5"
            >
              <div className="relative aspect-4/3 rounded-lg overflow-hidden bg-[#0e0b1c] border border-purple-950 flex items-center justify-center">
                <ImageIcon className="w-8 h-8 text-purple-500/60" aria-hidden="true" />
                <img
                  src={`${item.baseUrl}${item.baseUrl.includes("=") ? "" : "=w600-h450"}`}
                  alt={item.filename}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = "none";
                  }}
                />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">{item.filename}</p>
                <p className="text-sm text-purple-300/80">Sursă: Google Photos Picker</p>
              </div>
              <button
                type="button"
                disabled={sendingId === item.id}
                onClick={() => void handleSendToChat(item)}
                className="min-h-[44px] w-full px-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {sendingId === item.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="w-4 h-4" aria-hidden="true" />
                )}
                <span>Trimite în conversație</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
