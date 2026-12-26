/**
 * Google Photos Picker API client for AP Agent.
 * Exclusively uses Google Photos Picker API with scope:
 *   https://www.googleapis.com/auth/photospicker.mediaitems.readonly
 * No Google Drive fallback and no legacy Photos Library fallback.
 */
import { apiFetch } from "./access-key";
import { getInMemoryTokenMeta } from "./google-workspace-suite";

export const PHOTOS_PICKER_SCOPE = "https://www.googleapis.com/auth/photospicker.mediaitems.readonly";

export interface GooglePhotoItem {
  id: string;
  filename: string;
  baseUrl: string;
  mimeType: string;
  createTime?: string;
  description?: string;
  width?: number;
  height?: number;
  productUrl?: string;
  source: "photos_picker";
}

export interface PhotosPickerSession {
  sessionId: string;
  pickerUri: string;
  pollingConfig?: {
    pollInterval?: string;
    timeoutIn?: string;
  };
}

async function gfetchPhotosPicker(url: string, init: RequestInit = {}): Promise<any> {
  const meta = getInMemoryTokenMeta();
  const token = meta?.token;

  if (!token) {
    throw new Error("Nu ești conectat la contul Google. Conectează-te din Google Workspace cu permisiunea Google Photos Picker.");
  }

  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init.headers || {}),
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });

  if (!res.ok) {
    let errorDetail = `HTTP ${res.status}`;
    try {
      const errJson = await res.json();
      errorDetail = errJson?.error?.message || errorDetail;
    } catch {}

    if (res.status === 401) {
      throw new Error("Sesiunea Google a expirat (401). Reconectează-te pentru a folosi Google Photos Picker.");
    }
    if (res.status === 403) {
      throw new Error(
        `Acces refuzat de Google Photos Picker (403): ${errorDetail}. Verifică dacă permisiunea ${PHOTOS_PICKER_SCOPE} a fost acordată și dacă Photos Picker API este activat în proiectul Google Cloud.`
      );
    }
    throw new Error(`Google Photos Picker API a răspuns cu o eroare: ${errorDetail}`);
  }

  return res.status === 204 ? null : res.json();
}

/**
 * Creează o sesiune nouă Google Photos Picker.
 */
export async function createGooglePhotosPickerSession(): Promise<PhotosPickerSession> {
  const data = await gfetchPhotosPicker("https://photospicker.googleapis.com/v1/sessions", {
    method: "POST",
    body: JSON.stringify({}),
  });
  const sessionId = data?.id || data?.sessionId;
  const pickerUri = data?.pickerUri;
  if (!sessionId || !pickerUri) {
    throw new Error("Google Photos Picker nu a returnat un ID de sesiune sau un link valid.");
  }
  return {
    sessionId: String(sessionId),
    pickerUri: String(pickerUri),
    pollingConfig: data?.pollingConfig,
  };
}

/**
 * Verifică dacă utilizatorul a terminat selecția în sesiunea Photos Picker.
 */
export async function getGooglePhotosPickerSession(sessionId: string): Promise<{ mediaItemsSet: boolean }> {
  const data = await gfetchPhotosPicker(
    `https://photospicker.googleapis.com/v1/sessions/${encodeURIComponent(sessionId)}`
  );
  return { mediaItemsSet: Boolean(data?.mediaItemsSet) };
}

/**
 * Preia pozele alese de utilizator dintr-o sesiune Google Photos Picker.
 */
export async function getPickedGooglePhotos(sessionId: string): Promise<GooglePhotoItem[]> {
  const data = await gfetchPhotosPicker(
    `https://photospicker.googleapis.com/v1/mediaItems?sessionId=${encodeURIComponent(sessionId)}`
  );
  const items = Array.isArray(data?.mediaItems) ? data.mediaItems : [];
  return items.map((m: any) => ({
    id: String(m.id || ""),
    filename: String(m.mediaFile?.filename || m.filename || "google-photo.jpg"),
    baseUrl: String(m.mediaFile?.baseUrl || m.baseUrl || ""),
    mimeType: String(m.mediaFile?.mimeType || m.mimeType || "image/jpeg"),
    createTime: m.createTime,
    description: m.description,
    width: m.mediaFile?.mediaFileMetadata?.width ? Number(m.mediaFile.mediaFileMetadata.width) : undefined,
    height: m.mediaFile?.mediaFileMetadata?.height ? Number(m.mediaFile.mediaFileMetadata.height) : undefined,
    source: "photos_picker",
  }));
}

/**
 * Descarcă o fotografie aleasă prin Photos Picker prin proxy-ul serverului
 * (acceptă doar https pe googleusercontent.com, max 1600 px, fără salvarea tokenului).
 */
export async function fetchPickedGooglePhotoBlob(baseUrl: string, mimeType = "image/jpeg"): Promise<Blob> {
  const meta = getInMemoryTokenMeta();
  if (!meta?.token) {
    throw new Error("Nu ești conectat la contul Google pentru a descărca fotografia aleasă.");
  }
  const res = await apiFetch("/api/integrations/google-photos/fetch", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${meta.token}`,
    },
    body: JSON.stringify({ url: baseUrl }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(errText || `Nu am putut descărca imaginea din Google Photos Picker (HTTP ${res.status}).`);
  }
  const blob = await res.blob();
  return blob.type ? blob : new Blob([blob], { type: mimeType });
}

export interface ActivePhotosSession {
  sessionId: string;
  pickerUri: string;
  createdAt: number;
}

export type FetchPickedAttachResult =
  | { status: "attached"; count: number; message: string }
  | { status: "no_session" | "not_picked" | "empty" | "expired" | "error"; message: string };

const ACTIVE_SESSION_KEY = "ap_google_photos_active_session_v1";
const sessionListeners = new Set<() => void>();
let inFlightAttachPromise: Promise<FetchPickedAttachResult> | null = null;
let memoryActiveSession: ActivePhotosSession | null = null;

function notifySessionListeners() {
  for (const cb of sessionListeners) {
    try {
      cb();
    } catch {}
  }
}

export function saveActivePhotosSession(session: ActivePhotosSession): void {
  memoryActiveSession = session;
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(session));
    }
  } catch {}
  notifySessionListeners();
}

export function getActivePhotosSession(): ActivePhotosSession | null {
  if (memoryActiveSession?.sessionId) return memoryActiveSession;
  try {
    if (typeof sessionStorage !== "undefined") {
      const raw = sessionStorage.getItem(ACTIVE_SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.sessionId && parsed?.pickerUri) {
          memoryActiveSession = {
            sessionId: String(parsed.sessionId),
            pickerUri: String(parsed.pickerUri),
            createdAt: Number(parsed.createdAt || Date.now()),
          };
          return memoryActiveSession;
        }
      }
    }
  } catch {}
  return null;
}

export function clearActivePhotosSession(): void {
  memoryActiveSession = null;
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem(ACTIVE_SESSION_KEY);
    }
  } catch {}
  notifySessionListeners();
}

export function subscribeActivePhotosSession(cb: () => void): () => void {
  sessionListeners.add(cb);
  return () => {
    sessionListeners.delete(cb);
  };
}

function isExpiredPhotosError(err: any): boolean {
  const msg = String(err?.message || "").toLowerCase();
  return /404|410|expirat|expired|not found|invalid.*session|nu exista/.test(msg);
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader === "undefined" || blob.size <= 0 || blob.size > 8 * 1024 * 1024) return "";
  return new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => resolve("");
    reader.readAsDataURL(blob);
  });
}

/**
 *flux unic (conversație + meniul „+”): creează sesiunea Google Photos Picker și o păstrează pentru preluare.
 */
export async function startChatGooglePhotosSession(): Promise<ActivePhotosSession> {
  const created = await createGooglePhotosPickerSession();
  const active: ActivePhotosSession = {
    sessionId: created.sessionId,
    pickerUri: created.pickerUri,
    createdAt: Date.now(),
  };
  saveActivePhotosSession(active);
  return active;
}

/**
 * Flux unic (conversație + meniul „+”): verifică sesiunea salvată, descarcă pozele alese și le atașează în chat.
 */
export async function fetchAndAttachPickedPhotos(sessionId?: string): Promise<FetchPickedAttachResult> {
  if (inFlightAttachPromise) return inFlightAttachPromise;

  const sid = String(sessionId || getActivePhotosSession()?.sessionId || "").trim();
  if (!sid) {
    return {
      status: "no_session",
      message: "Nu există o sesiune Google Foto activă. Apasă „Alege poza” pentru a deschide Google Foto.",
    };
  }

  inFlightAttachPromise = (async (): Promise<FetchPickedAttachResult> => {
    try {
      const state = await getGooglePhotosPickerSession(sid);
      if (!state.mediaItemsSet) {
        return {
          status: "not_picked",
          message: "Nu ai ales încă nicio poză în Google Foto. Alege o poză, apasă Done și apoi «Preia poza aleasă».",
        };
      }

      const picked = await getPickedGooglePhotos(sid);
      if (picked.length === 0) {
        return {
          status: "empty",
          message: "Nu s-a ales nicio poză în această sesiune Google Foto.",
        };
      }

      const uploaded: any[] = [];
      let lastImageData: { imageBase64: string; mimeType: string; name: string } | undefined;

      for (const item of picked.slice(0, 10)) {
        const blob = await fetchPickedGooglePhotoBlob(item.baseUrl, item.mimeType);
        const form = new FormData();
        form.append("files", blob, item.filename || "google-photo.jpg");
        const res = await apiFetch("/api/media/ingest", { method: "POST", body: form });
        let data: any = null;
        try {
          data = await res.json();
        } catch {
          data = null;
        }
        if (!res.ok || !Array.isArray(data?.attachments) || data.attachments.length === 0) {
          throw new Error(data?.error || "Serverul nu a putut atașa fotografia în conversație.");
        }
        uploaded.push(...data.attachments);
        const dataUrl = await blobToDataUrl(blob);
        if (dataUrl) {
          lastImageData = {
            imageBase64: dataUrl,
            mimeType: item.mimeType || blob.type || "image/jpeg",
            name: item.filename || "google-photo.jpg",
          };
        }
      }

      if (typeof window !== "undefined") {
        const pendingKey = "__AP_PENDING_CHAT_ATTACHMENTS__";
        const existing = Array.isArray((window as any)[pendingKey]) ? (window as any)[pendingKey] : [];
        (window as any)[pendingKey] = [...existing, ...uploaded].slice(-10);
        window.dispatchEvent(
          new CustomEvent("ap-photo-for-chat", { detail: { attachments: uploaded, imageData: lastImageData } })
        );
      }

      clearActivePhotosSession();
      return {
        status: "attached",
        count: uploaded.length,
        message:
          uploaded.length === 1
            ? "Am preluat și atașat poza aleasă din Google Foto. Acum pot s-o descriu sau să scanez documentul."
            : `Am preluat și atașat ${uploaded.length} poze din Google Foto.`,
      };
    } catch (err: any) {
      if (isExpiredPhotosError(err)) {
        clearActivePhotosSession();
        return {
          status: "expired",
          message: "Sesiunea Google Foto a expirat. Apasă «Alege poza» pentru a crea una nouă.",
        };
      }
      return {
        status: "error",
        message: err?.message || "Nu am putut prelua poza aleasă din Google Foto.",
      };
    } finally {
      inFlightAttachPromise = null;
    }
  })();

  return inFlightAttachPromise;
}
