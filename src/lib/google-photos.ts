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
