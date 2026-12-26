import { getApps, initializeApp } from "firebase/app";
import {
  browserPopupRedirectResolver,
  getAuth,
  GoogleAuthProvider,
  initializeAuth,
  inMemoryPersistence,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from "firebase/auth";
import { auth, firebaseConfig } from "./firebase-client";

export const WORKSPACE_PROJECT_ID = firebaseConfig.projectId || "gen-lang-client-0868485216";

/**
 * Exact set of approved 1P Google Workspace scopes configured via set_up_oauth.
 * Access tokens are cached strictly in memory and cleared on sign-out.
 */
export const WORKSPACE_SCOPES = [
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/drive.readonly",
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/drive.metadata.readonly",
  "https://www.googleapis.com/auth/documents",
  "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/presentations",
  "https://www.googleapis.com/auth/tasks",
  "https://www.googleapis.com/auth/contacts.readonly",
  "https://www.googleapis.com/auth/contacts",
  "https://www.googleapis.com/auth/forms.body",
  "https://www.googleapis.com/auth/forms.responses.readonly",
  "https://www.googleapis.com/auth/chat.spaces.readonly",
  "https://www.googleapis.com/auth/chat.messages",
  "https://www.googleapis.com/auth/meetings.space.created",
  "https://www.googleapis.com/auth/meetings.space.readonly",
  "https://www.googleapis.com/auth/classroom.courses.readonly",
  "https://www.googleapis.com/auth/photospicker.mediaitems.readonly",
] as const;

const GMAIL_MULTI_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/gmail.send",
] as const;

export interface GmailAccountSession {
  email: string;
  displayName?: string;
  accessToken: string;
  expiresAt: number;
  isPrimaryWorkspace: boolean;
}

export interface GmailAccountInfo {
  email: string;
  displayName?: string;
  minutesLeft: number;
  isActive: boolean;
  isPrimaryWorkspace: boolean;
}

let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;
let cachedEmail: string | undefined;
let cachedGrantedScopes: Set<string> | null = null;

// Multi-account Gmail sessions stored strictly in RAM (cleared on sign-out / refresh)
const gmailAccountsMap = new Map<string, GmailAccountSession>();
let activeGmailKey: string | null = null;

const tokenListeners = new Set<() => void>();

function normalizeEmailKey(email?: string | null): string {
  return String(email || "").trim().toLowerCase();
}

function pruneExpiredGmailAccounts(): void {
  const now = Date.now();
  for (const [key, acc] of gmailAccountsMap.entries()) {
    if (!acc.accessToken || now >= acc.expiresAt - 60_000) {
      gmailAccountsMap.delete(key);
    }
  }
  if (activeGmailKey && !gmailAccountsMap.has(activeGmailKey)) {
    const first = gmailAccountsMap.keys().next();
    activeGmailKey = first.done ? null : first.value;
  }
}

function upsertGmailAccount(input: {
  email: string;
  displayName?: string;
  accessToken: string;
  expiresAt: number;
  isPrimaryWorkspace: boolean;
  makeActive?: boolean;
}): GmailAccountInfo {
  const key = normalizeEmailKey(input.email);
  if (!key) {
    throw new Error("Contul Google selectat nu a returnat o adresă de e-mail validă.");
  }
  gmailAccountsMap.set(key, {
    email: input.email.trim(),
    displayName: input.displayName?.trim() || undefined,
    accessToken: input.accessToken,
    expiresAt: input.expiresAt,
    isPrimaryWorkspace: input.isPrimaryWorkspace,
  });
  if (input.makeActive || !activeGmailKey || !gmailAccountsMap.has(activeGmailKey)) {
    activeGmailKey = key;
  }
  pruneExpiredGmailAccounts();
  notifyTokenListeners();
  return {
    email: input.email.trim(),
    displayName: input.displayName?.trim() || undefined,
    minutesLeft: Math.max(1, Math.round((input.expiresAt - Date.now()) / 60_000)),
    isActive: activeGmailKey === key,
    isPrimaryWorkspace: input.isPrimaryWorkspace,
  };
}

function getSecondaryGmailAuth(): Auth {
  const existing = getApps().find((a) => a.name === "ap-gmail-multi");
  if (existing) return getAuth(existing);
  const secondaryApp = initializeApp(firebaseConfig, "ap-gmail-multi");
  try {
    return initializeAuth(secondaryApp, {
      persistence: inMemoryPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(secondaryApp);
  }
}

function notifyTokenListeners(): void {
  tokenListeners.forEach((fn) => {
    try {
      fn();
    } catch {}
  });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("ap-google-updated"));
  }
}

export function subscribeWorkspaceAuth(listener: () => void): () => void {
  tokenListeners.add(listener);
  return () => {
    tokenListeners.delete(listener);
  };
}

export function getInMemoryTokenMeta(): {
  token: string | null;
  email?: string;
  minutesLeft?: number;
} {
  if (!cachedAccessToken || Date.now() >= cachedTokenExpiresAt - 60_000) {
    if (cachedAccessToken && Date.now() >= cachedTokenExpiresAt - 60_000) {
      cachedAccessToken = null;
      cachedTokenExpiresAt = 0;
      cachedGrantedScopes = null;
    }
    return { token: null };
  }
  return {
    token: cachedAccessToken,
    email: cachedEmail || auth.currentUser?.email || undefined,
    minutesLeft: Math.max(1, Math.round((cachedTokenExpiresAt - Date.now()) / 60_000)),
  };
}

export function getGrantedWorkspaceScopes(): ReadonlySet<string> | null {
  if (!getInMemoryTokenMeta().token) return null;
  return cachedGrantedScopes;
}

export function listConnectedGmailAccounts(): GmailAccountInfo[] {
  pruneExpiredGmailAccounts();
  const list: GmailAccountInfo[] = [];
  for (const [key, acc] of gmailAccountsMap.entries()) {
    list.push({
      email: acc.email,
      displayName: acc.displayName,
      minutesLeft: Math.max(1, Math.round((acc.expiresAt - Date.now()) / 60_000)),
      isActive: activeGmailKey === key,
      isPrimaryWorkspace: acc.isPrimaryWorkspace,
    });
  }
  return list;
}

export function getActiveGmailAccount(): {
  email?: string;
  accessToken: string | null;
  minutesLeft?: number;
} {
  pruneExpiredGmailAccounts();
  if (activeGmailKey) {
    const active = gmailAccountsMap.get(activeGmailKey);
    if (active) {
      return {
        email: active.email,
        accessToken: active.accessToken,
        minutesLeft: Math.max(1, Math.round((active.expiresAt - Date.now()) / 60_000)),
      };
    }
  }
  const primary = getInMemoryTokenMeta();
  return {
    email: primary.email,
    accessToken: primary.token,
    minutesLeft: primary.minutesLeft,
  };
}

export function getGmailAccessTokenFor(email?: string): {
  token: string | null;
  email?: string;
} {
  pruneExpiredGmailAccounts();
  const key = normalizeEmailKey(email);
  if (key) {
    const found = gmailAccountsMap.get(key);
    if (found) return { token: found.accessToken, email: found.email };
    const primary = getInMemoryTokenMeta();
    if (primary.token && normalizeEmailKey(primary.email) === key) {
      return { token: primary.token, email: primary.email };
    }
    return { token: null, email };
  }
  const active = getActiveGmailAccount();
  return { token: active.accessToken, email: active.email };
}

export function setActiveGmailAccount(email: string): boolean {
  pruneExpiredGmailAccounts();
  const key = normalizeEmailKey(email);
  if (!gmailAccountsMap.has(key)) return false;
  activeGmailKey = key;
  notifyTokenListeners();
  return true;
}

export function clearGmailAccountToken(email?: string): void {
  const key = normalizeEmailKey(email);
  if (!key) {
    if (activeGmailKey) {
      gmailAccountsMap.delete(activeGmailKey);
      const next = gmailAccountsMap.keys().next();
      activeGmailKey = next.done ? null : next.value;
    }
  } else {
    gmailAccountsMap.delete(key);
    if (activeGmailKey === key) {
      const next = gmailAccountsMap.keys().next();
      activeGmailKey = next.done ? null : next.value;
    }
  }
  notifyTokenListeners();
}

export function removeGmailAccount(email: string): void {
  const key = normalizeEmailKey(email);
  const acc = gmailAccountsMap.get(key);
  if (acc?.accessToken) {
    void fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(acc.accessToken)}`, {
      method: "POST",
    }).catch(() => {});
  }
  gmailAccountsMap.delete(key);
  if (normalizeEmailKey(cachedEmail) === key) {
    // Keep primary Workspace services if user still wants Workspace, or clear cached primary if matching
    cachedAccessToken = null;
    cachedTokenExpiresAt = 0;
  }
  if (activeGmailKey === key) {
    const next = gmailAccountsMap.keys().next();
    activeGmailKey = next.done ? null : next.value;
  }
  notifyTokenListeners();
}

export function clearInMemoryAccessToken(): void {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
  cachedEmail = undefined;
  cachedGrantedScopes = null;
  gmailAccountsMap.clear();
  activeGmailKey = null;
  notifyTokenListeners();
}

export function initWorkspaceAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      const meta = getInMemoryTokenMeta();
      if (meta.token) {
        onAuthSuccess?.(user, meta.token);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        cachedTokenExpiresAt = 0;
        cachedGrantedScopes = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      cachedTokenExpiresAt = 0;
      cachedEmail = undefined;
      cachedGrantedScopes = null;
      gmailAccountsMap.clear();
      activeGmailKey = null;
      onAuthFailure?.();
    }
  });
}

async function refreshGrantedScopesInMemory(token: string, rawScopeString?: unknown): Promise<void> {
  if (typeof rawScopeString === "string" && rawScopeString.trim()) {
    cachedGrantedScopes = new Set(rawScopeString.trim().split(/\s+/).filter(Boolean));
    return;
  }
  try {
    const res = await fetch("https://oauth2.googleapis.com/tokeninfo", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ access_token: token }).toString(),
    });
    if (!res.ok) return;
    const info = await res.json().catch(() => null);
    if (typeof info?.scope === "string" && info.scope.trim()) {
      cachedGrantedScopes = new Set(info.scope.trim().split(/\s+/).filter(Boolean));
    }
  } catch {
    // Dacă tokeninfo nu răspunde, API-ul țintă va raporta 403 ACCESS_TOKEN_SCOPE_INSUFFICIENT la apel.
  }
}

export async function workspaceSignIn(): Promise<{ user: User; accessToken: string }> {
  const provider = new GoogleAuthProvider();
  WORKSPACE_SCOPES.forEach((scope) => provider.addScope(scope));
  provider.setCustomParameters({ prompt: "consent select_account" });

  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error("Google nu a returnat un token de acces pentru Workspace.");
    }
    const expiresAt = Date.now() + 55 * 60_000;
    cachedAccessToken = credential.accessToken;
    cachedTokenExpiresAt = expiresAt;
    cachedEmail = result.user?.email || undefined;
    cachedGrantedScopes = null;
    void refreshGrantedScopesInMemory(
      credential.accessToken,
      (result as any)?._tokenResponse?.scope
    );

    if (cachedEmail) {
      upsertGmailAccount({
        email: cachedEmail,
        displayName: result.user?.displayName || undefined,
        accessToken: cachedAccessToken,
        expiresAt,
        isPrimaryWorkspace: true,
        makeActive: !activeGmailKey || normalizeEmailKey(cachedEmail) === activeGmailKey,
      });
    } else {
      notifyTokenListeners();
    }
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

/**
 * Conectează un cont Gmail suplimentar fără a suprascrie sesiunea principală Firestore/Workspace.
 * Dacă nu există încă o sesiune principală Workspace, inițiază conectarea completă Workspace.
 */
export async function addGmailAccount(): Promise<GmailAccountInfo> {
  const primary = getInMemoryTokenMeta();
  if (!primary.token) {
    const res = await workspaceSignIn();
    const email = res.user.email || "";
    const list = listConnectedGmailAccounts();
    const found = list.find((a) => normalizeEmailKey(a.email) === normalizeEmailKey(email));
    if (found) return found;
    return {
      email,
      displayName: res.user.displayName || undefined,
      minutesLeft: 55,
      isActive: true,
      isPrimaryWorkspace: true,
    };
  }

  const secondaryAuth = getSecondaryGmailAuth();
  const provider = new GoogleAuthProvider();
  GMAIL_MULTI_SCOPES.forEach((scope) => provider.addScope(scope));
  provider.setCustomParameters({ prompt: "consent select_account" });

  const result = await signInWithPopup(secondaryAuth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken;
  const email = result.user?.email || "";
  const displayName = result.user?.displayName || undefined;

  void signOut(secondaryAuth).catch(() => {});

  if (!accessToken) {
    throw new Error("Google nu a returnat un token de acces pentru acest cont Gmail.");
  }
  if (!email) {
    throw new Error("Contul Gmail selectat nu a furnizat o adresă de e-mail.");
  }

  const isPrimary = normalizeEmailKey(email) === normalizeEmailKey(cachedEmail);
  const expiresAt = Date.now() + 55 * 60_000;
  if (isPrimary) {
    cachedAccessToken = accessToken;
    cachedTokenExpiresAt = expiresAt;
  }

  return upsertGmailAccount({
    email,
    displayName,
    accessToken,
    expiresAt,
    isPrimaryWorkspace: isPrimary,
    makeActive: true,
  });
}

export async function getWorkspaceAccessToken(): Promise<string | null> {
  return getInMemoryTokenMeta().token;
}

export async function workspaceLogout(): Promise<void> {
  const tokensToRevoke = new Set<string>();
  if (cachedAccessToken) tokensToRevoke.add(cachedAccessToken);
  for (const acc of gmailAccountsMap.values()) {
    if (acc.accessToken) tokensToRevoke.add(acc.accessToken);
  }
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
  cachedEmail = undefined;
  cachedGrantedScopes = null;
  gmailAccountsMap.clear();
  activeGmailKey = null;

  for (const tok of tokensToRevoke) {
    void fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tok)}`, {
      method: "POST",
    }).catch(() => {});
  }
  await auth.signOut();
  notifyTokenListeners();
}

export class WorkspaceApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "WorkspaceApiError";
    this.status = status;
  }
}

async function workspaceFetch<T = any>(
  url: string,
  init: RequestInit = {},
  tokenOverride?: string
): Promise<T> {
  const token = tokenOverride || (await getWorkspaceAccessToken());
  if (!token) {
    throw new WorkspaceApiError(
      "Sesiunea Google Workspace nu este activă. Conectează-te cu Google pentru a continua.",
      401
    );
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    ...(init.headers as Record<string, string> | undefined),
  };
  if (init.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(url, { ...init, headers });

  if (res.status === 401) {
    if (!tokenOverride) {
      clearInMemoryAccessToken();
    }
    throw new WorkspaceApiError("Accesul Google a expirat (401). Conectează-te din nou cu Google.", 401);
  }

  if (!res.ok) {
    const raw = await res.text().catch(() => "");
    let apiMessage = raw;
    try {
      const parsed = JSON.parse(raw);
      apiMessage = parsed?.error?.message || raw;
    } catch {}
    throw new WorkspaceApiError(
      apiMessage || `Google API a răspuns cu eroarea HTTP ${res.status}.`,
      res.status
    );
  }

  if (res.status === 204) return null as T;
  return res.json() as Promise<T>;
}

// ---------------- Google Drive & Picker ----------------

export interface WorkspaceDriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export async function listDriveFiles(query = "", pageSize = 12): Promise<WorkspaceDriveFile[]> {
  const clean = query.trim().replace(/['\\]/g, " ");
  const q = clean
    ? `trashed=false and name contains '${clean}'`
    : "trashed=false";
  const params = new URLSearchParams({
    q,
    pageSize: String(pageSize),
    orderBy: "modifiedTime desc",
    fields: "files(id,name,mimeType,modifiedTime,webViewLink)",
    includeItemsFromAllDrives: "true",
    supportsAllDrives: "true",
  });
  const data = await workspaceFetch<{ files?: WorkspaceDriveFile[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`
  );
  return data?.files || [];
}

export async function searchSpreadsheetsByName(query: string, pageSize = 10): Promise<WorkspaceDriveFile[]> {
  const clean = query.trim().replace(/['\\]/g, " ");
  const plain = clean.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const nameFilter = clean
    ? plain !== clean
      ? `(name contains '${clean}' or name contains '${plain}')`
      : `name contains '${clean}'`
    : "";
  const q = [
    "trashed=false",
    "mimeType='application/vnd.google-apps.spreadsheet'",
    nameFilter,
  ]
    .filter(Boolean)
    .join(" and ");
  const params = new URLSearchParams({
    q,
    pageSize: String(pageSize),
    orderBy: "modifiedTime desc",
    fields: "files(id,name,mimeType,modifiedTime,webViewLink)",
    includeItemsFromAllDrives: "true",
    supportsAllDrives: "true",
  });
  const data = await workspaceFetch<{ files?: WorkspaceDriveFile[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`
  );
  return data?.files || [];
}

export async function getDriveFileMeta(fileId: string): Promise<WorkspaceDriveFile | null> {
  const safeId = encodeURIComponent(fileId.trim());
  if (!safeId) return null;
  try {
    return await workspaceFetch<WorkspaceDriveFile>(
      `https://www.googleapis.com/drive/v3/files/${safeId}?fields=id,name,mimeType,modifiedTime,webViewLink&supportsAllDrives=true`
    );
  } catch {
    return null;
  }
}

let pickerScriptPromise: Promise<void> | null = null;

function loadGooglePickerApi(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("Browser indisponibil."));
  const w = window as any;
  if (w.google?.picker?.PickerBuilder) return Promise.resolve();
  if (pickerScriptPromise) return pickerScriptPromise;

  pickerScriptPromise = new Promise<void>((resolve, reject) => {
    const loadPickerModule = () => {
      const gapi = (window as any).gapi;
      if (!gapi?.load) {
        reject(new Error("Biblioteca Google API nu s-a încărcat."));
        return;
      }
      gapi.load("picker", {
        callback: () => resolve(),
        onerror: () => reject(new Error("Nu am putut încărca Google Picker.")),
      });
    };

    if ((window as any).gapi) {
      loadPickerModule();
      return;
    }

    const script = document.createElement("script");
    script.src = "https://apis.google.com/js/api.js";
    script.async = true;
    script.onload = loadPickerModule;
    script.onerror = () => reject(new Error("Nu am putut descărca scriptul Google Picker."));
    document.head.appendChild(script);
  }).catch((err) => {
    pickerScriptPromise = null;
    throw err;
  });

  return pickerScriptPromise;
}

export interface PickedDriveFile {
  id: string;
  name: string;
  mimeType: string;
  url?: string;
}

export async function openGoogleDrivePicker(): Promise<PickedDriveFile[]> {
  const accessToken = await getWorkspaceAccessToken();
  if (!accessToken) {
    throw new WorkspaceApiError("Conectează-te cu Google înainte de a deschide Google Picker.", 401);
  }
  await loadGooglePickerApi();

  return new Promise<PickedDriveFile[]>((resolve) => {
    const g = (window as any).google;
    const pickerOrigin =
      window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0
        ? window.location.ancestorOrigins[window.location.ancestorOrigins.length - 1]
        : window.location.origin;

    const picker = new g.picker.PickerBuilder()
      .addView(g.picker.ViewId.DOCS)
      .setOAuthToken(accessToken)
      .setOrigin(pickerOrigin)
      .setCallback((data: any) => {
        if (data?.action === g.picker.Action.PICKED) {
          const docs = (data.docs || []).map((doc: any) => ({
            id: String(doc.id || ""),
            name: String(doc.name || "(fără nume)"),
            mimeType: String(doc.mimeType || ""),
            url: doc.url ? String(doc.url) : undefined,
          }));
          resolve(docs);
        } else if (data?.action === g.picker.Action.CANCEL) {
          resolve([]);
        }
      })
      .build();

    picker.setVisible(true);
  });
}

// ---------------- Google Docs ----------------

export interface WorkspaceDocSummary {
  documentId: string;
  title: string;
  url: string;
  previewText?: string;
}

export async function createGoogleDoc(title: string, initialText?: string): Promise<WorkspaceDocSummary> {
  const created = await workspaceFetch<{ documentId: string; title: string }>(
    "https://docs.googleapis.com/v1/documents",
    {
      method: "POST",
      body: JSON.stringify({ title: title.trim() || "Document AURA" }),
    }
  );

  if (initialText?.trim()) {
    await workspaceFetch(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(created.documentId)}:batchUpdate`,
      {
        method: "POST",
        body: JSON.stringify({
          requests: [
            {
              insertText: {
                location: { index: 1 },
                text: initialText.trim(),
              },
            },
          ],
        }),
      }
    );
  }

  return {
    documentId: created.documentId,
    title: created.title,
    url: `https://docs.google.com/document/d/${created.documentId}/edit`,
  };
}

export async function readGoogleDoc(documentId: string): Promise<WorkspaceDocSummary> {
  const safeId = encodeURIComponent(documentId.trim());
  const doc = await workspaceFetch<any>(`https://docs.googleapis.com/v1/documents/${safeId}`);
  const chunks: string[] = [];
  for (const el of doc?.body?.content || []) {
    for (const pe of el?.paragraph?.elements || []) {
      if (pe?.textRun?.content) chunks.push(pe.textRun.content);
    }
  }
  return {
    documentId: doc.documentId || documentId,
    title: doc.title || "(fără titlu)",
    url: `https://docs.google.com/document/d/${doc.documentId || documentId}/edit`,
    previewText: chunks.join("").trim().slice(0, 2000),
  };
}

// ---------------- Google Sheets ----------------

export interface WorkspaceSheetSummary {
  spreadsheetId: string;
  title: string;
  url: string;
}

export async function createGoogleSpreadsheet(title: string): Promise<WorkspaceSheetSummary> {
  const created = await workspaceFetch<any>("https://sheets.googleapis.com/v4/spreadsheets", {
    method: "POST",
    body: JSON.stringify({
      properties: { title: title.trim() || "Foaie de calcul AURA" },
    }),
  });
  return {
    spreadsheetId: created.spreadsheetId,
    title: created?.properties?.title || title,
    url: created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
  };
}

export async function readGoogleSheetRange(
  spreadsheetId: string,
  range = "A1:E15"
): Promise<string[][]> {
  const safeId = encodeURIComponent(spreadsheetId.trim());
  const safeRange = encodeURIComponent(range.trim() || "A1:E15");
  const data = await workspaceFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${safeRange}`
  );
  return data?.values || [];
}

export async function appendGoogleSheetRow(
  spreadsheetId: string,
  range: string,
  rowValues: string[]
): Promise<{ updatedRange?: string }> {
  const safeId = encodeURIComponent(spreadsheetId.trim());
  const safeRange = encodeURIComponent(range.trim() || "A1");
  const data = await workspaceFetch<any>(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${safeRange}:append?valueInputOption=USER_ENTERED`,
    {
      method: "POST",
      body: JSON.stringify({ values: [rowValues] }),
    }
  );
  return { updatedRange: data?.updates?.updatedRange };
}

// ---------------- Google Slides ----------------

export async function createGoogleSlidesDeck(
  title: string
): Promise<{ presentationId: string; title: string; url: string }> {
  const created = await workspaceFetch<any>("https://slides.googleapis.com/v1/presentations", {
    method: "POST",
    body: JSON.stringify({ title: title.trim() || "Prezentare AURA" }),
  });
  return {
    presentationId: created.presentationId,
    title: created.title || title,
    url: `https://docs.google.com/presentation/d/${created.presentationId}/edit`,
  };
}

// ---------------- Google Forms ----------------

export interface WorkspaceFormSummary {
  formId: string;
  title: string;
  responderUri?: string;
  editUrl: string;
  questionCount?: number;
}

export async function createGoogleForm(title: string): Promise<WorkspaceFormSummary> {
  const created = await workspaceFetch<any>("https://forms.googleapis.com/v1/forms", {
    method: "POST",
    body: JSON.stringify({
      info: {
        title: title.trim() || "Formular AURA",
        documentTitle: title.trim() || "Formular AURA",
      },
    }),
  });
  return {
    formId: created.formId,
    title: created?.info?.title || title,
    responderUri: created.responderUri,
    editUrl: `https://docs.google.com/forms/d/${created.formId}/edit`,
  };
}

export async function readGoogleFormAndResponses(formId: string): Promise<{
  form: WorkspaceFormSummary;
  responsesCount: number;
  latestSubmittedAt?: string;
}> {
  const safeFormId = encodeURIComponent(formId.trim());
  const [form, responses] = await Promise.all([
    workspaceFetch<any>(`https://forms.googleapis.com/v1/forms/${safeFormId}`),
    workspaceFetch<any>(`https://forms.googleapis.com/v1/forms/${safeFormId}/responses`).catch(() => ({
      responses: [],
    })),
  ]);
  const list = Array.isArray(responses?.responses) ? responses.responses : [];
  return {
    form: {
      formId: form.formId || formId,
      title: form?.info?.title || "(fără titlu)",
      responderUri: form.responderUri,
      editUrl: `https://docs.google.com/forms/d/${form.formId || formId}/edit`,
      questionCount: Array.isArray(form?.items) ? form.items.length : 0,
    },
    responsesCount: list.length,
    latestSubmittedAt: list[0]?.lastSubmittedTime,
  };
}

// ---------------- Google Meet ----------------

export interface WorkspaceMeetSpace {
  name: string;
  meetingUri: string;
  meetingCode: string;
}

export interface WorkspaceConferenceRecord {
  name: string;
  startTime?: string;
  endTime?: string;
  space?: string;
}

export async function createGoogleMeetSpace(): Promise<WorkspaceMeetSpace> {
  const data = await workspaceFetch<any>("https://meet.googleapis.com/v2/spaces", {
    method: "POST",
    body: JSON.stringify({}),
  });
  return {
    name: data.name || "",
    meetingUri: data.meetingUri || "",
    meetingCode: data.meetingCode || "",
  };
}

export async function listGoogleMeetConferenceRecords(): Promise<WorkspaceConferenceRecord[]> {
  const data = await workspaceFetch<{ conferenceRecords?: WorkspaceConferenceRecord[] }>(
    "https://meet.googleapis.com/v2/conferenceRecords?pageSize=10"
  );
  return data?.conferenceRecords || [];
}

// ---------------- Google Chat ----------------

export interface WorkspaceChatSpace {
  name: string;
  displayName: string;
  spaceType?: string;
}

export const GOOGLE_CHAT_CONSOLE_URL = `https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat?project=${WORKSPACE_PROJECT_ID}`;

export async function listGoogleChatSpaces(): Promise<WorkspaceChatSpace[]> {
  const data = await workspaceFetch<{ spaces?: any[] }>(
    "https://chat.googleapis.com/v1/spaces?pageSize=20"
  );
  return (data?.spaces || []).map((s) => ({
    name: s.name,
    displayName: s.displayName || s.name,
    spaceType: s.spaceType,
  }));
}

export async function postGoogleChatMessage(spaceName: string, text: string): Promise<{ name: string }> {
  const normalized = spaceName.trim().startsWith("spaces/")
    ? spaceName.trim()
    : `spaces/${spaceName.trim()}`;
  const data = await workspaceFetch<{ name: string }>(
    `https://chat.googleapis.com/v1/${normalized}/messages`,
    {
      method: "POST",
      body: JSON.stringify({ text: text.trim() }),
    }
  );
  return { name: data?.name || "" };
}

// ---------------- Google Tasks ----------------

export interface WorkspaceTaskItem {
  id: string;
  title: string;
  status: string;
  due?: string;
  notes?: string;
}

export async function listWorkspaceTasks(): Promise<WorkspaceTaskItem[]> {
  const lists = await workspaceFetch<{ items?: Array<{ id: string; title: string }> }>(
    "https://tasks.googleapis.com/tasks/v1/users/@me/lists"
  );
  const firstList = lists?.items?.[0];
  if (!firstList) return [];
  const tasks = await workspaceFetch<{ items?: any[] }>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(firstList.id)}/tasks?showCompleted=false&maxResults=20`
  );
  return (tasks?.items || []).map((t) => ({
    id: t.id,
    title: t.title || "(fără titlu)",
    status: t.status || "needsAction",
    due: t.due,
    notes: t.notes,
  }));
}

export async function createWorkspaceTask(title: string, notes?: string): Promise<WorkspaceTaskItem> {
  const lists = await workspaceFetch<{ items?: Array<{ id: string }> }>(
    "https://tasks.googleapis.com/tasks/v1/users/@me/lists"
  );
  const firstList = lists?.items?.[0];
  if (!firstList) {
    throw new WorkspaceApiError("Nu există nicio listă Google Tasks disponibilă în cont.", 404);
  }
  const created = await workspaceFetch<any>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(firstList.id)}/tasks`,
    {
      method: "POST",
      body: JSON.stringify({
        title: title.trim(),
        notes: notes?.trim() || undefined,
      }),
    }
  );
  return {
    id: created.id,
    title: created.title || title,
    status: created.status || "needsAction",
    due: created.due,
    notes: created.notes,
  };
}

// ---------------- Google Contacts (People API) ----------------

export interface WorkspaceContact {
  resourceName: string;
  name: string;
  email?: string;
  phone?: string;
}

export async function searchWorkspaceContacts(query: string): Promise<WorkspaceContact[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    const data = await workspaceFetch<{ connections?: any[] }>(
      "https://people.googleapis.com/v1/people/me/connections?personFields=names,emailAddresses,phoneNumbers&pageSize=15"
    );
    return (data?.connections || []).map((person) => ({
      resourceName: person.resourceName || "",
      name: person.names?.[0]?.displayName || "(fără nume)",
      email: person.emailAddresses?.[0]?.value,
      phone: person.phoneNumbers?.[0]?.value,
    }));
  }
  const data = await workspaceFetch<{ results?: any[] }>(
    `https://people.googleapis.com/v1/people:searchContacts?query=${encodeURIComponent(trimmed)}&readMask=names,emailAddresses,phoneNumbers`
  );
  return (data?.results || []).map((r) => {
    const person = r.person || {};
    return {
      resourceName: person.resourceName || "",
      name: person.names?.[0]?.displayName || "(fără nume)",
      email: person.emailAddresses?.[0]?.value,
      phone: person.phoneNumbers?.[0]?.value,
    };
  });
}

// ---------------- Google Classroom ----------------

export interface WorkspaceClassroomCourse {
  id: string;
  name: string;
  section?: string;
  alternateLink?: string;
}

export async function listWorkspaceClassroomCourses(): Promise<WorkspaceClassroomCourse[]> {
  const data = await workspaceFetch<{ courses?: any[] }>(
    "https://classroom.googleapis.com/v1/courses?courseState=ACTIVE&pageSize=20"
  );
  return (data?.courses || []).map((c) => ({
    id: c.id,
    name: c.name,
    section: c.section,
    alternateLink: c.alternateLink,
  }));
}

// ---------------- Multi-Account Gmail (Inbox Read) ----------------

export interface WorkspaceGmailMessage {
  id: string;
  threadId?: string;
  from: string;
  subject: string;
  snippet: string;
  date: string;
  unread: boolean;
  accountEmail: string;
}

function getMailHeader(headers: Array<{ name?: string; value?: string }> | undefined, name: string): string {
  const found = (headers || []).find((h) => String(h?.name || "").toLowerCase() === name.toLowerCase());
  return String(found?.value || "");
}

function decodeHtmlEntitiesLite(input: string): string {
  return input
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

export async function listGmailInboxMessages(options?: {
  accountEmail?: string;
  query?: string;
  maxResults?: number;
}): Promise<{ accountEmail: string; messages: WorkspaceGmailMessage[]; totalEstimate: number }> {
  const resolved = getGmailAccessTokenFor(options?.accountEmail);
  if (!resolved.token) {
    throw new WorkspaceApiError(
      options?.accountEmail
        ? `Contul Gmail ${options.accountEmail} nu are o sesiune activă. Reconectează-l pentru a citi mesajele.`
        : "Niciun cont Gmail conectat în sesiunea curentă.",
      401
    );
  }

  const accountEmail = resolved.email || options?.accountEmail || cachedEmail || "Cont activ";
  const maxResults = Math.max(1, Math.min(options?.maxResults ?? 12, 25));
  const query = options?.query?.trim() || "in:inbox";
  const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(query)}&maxResults=${maxResults}`;

  let list: { messages?: Array<{ id: string; threadId?: string }>; resultSizeEstimate?: number };
  try {
    list = await workspaceFetch(listUrl, {}, resolved.token);
  } catch (err) {
    if (err instanceof WorkspaceApiError && err.status === 401) {
      clearGmailAccountToken(accountEmail);
    }
    throw err;
  }

  const refs = list?.messages || [];
  const messages = await Promise.all(
    refs.map(async (ref) => {
      const msg = await workspaceFetch<any>(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
        {},
        resolved.token || undefined
      );
      const headers = msg?.payload?.headers;
      const labels: string[] = Array.isArray(msg?.labelIds) ? msg.labelIds : [];
      return {
        id: ref.id,
        threadId: ref.threadId || msg?.threadId,
        from: getMailHeader(headers, "From") || "(expeditor necunoscut)",
        subject: getMailHeader(headers, "Subject") || "(fără subiect)",
        snippet: decodeHtmlEntitiesLite(String(msg?.snippet || "")).slice(0, 220),
        date: getMailHeader(headers, "Date"),
        unread: labels.includes("UNREAD"),
        accountEmail,
      } satisfies WorkspaceGmailMessage;
    })
  );

  return {
    accountEmail,
    messages,
    totalEstimate: Number(list?.resultSizeEstimate || messages.length),
  };
}

