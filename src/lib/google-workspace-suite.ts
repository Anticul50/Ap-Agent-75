import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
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
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/drive.readonly",
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/drive.metadata.readonly",
  "https://www.googleapis.com/auth/documents",
  "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/presentations",
  "https://www.googleapis.com/auth/tasks",
  "https://www.googleapis.com/auth/contacts.readonly",
  "https://www.googleapis.com/auth/forms.body",
  "https://www.googleapis.com/auth/forms.responses.readonly",
  "https://www.googleapis.com/auth/chat.spaces.readonly",
  "https://www.googleapis.com/auth/chat.messages",
  "https://www.googleapis.com/auth/meetings.space.created",
  "https://www.googleapis.com/auth/meetings.space.readonly",
  "https://www.googleapis.com/auth/classroom.courses.readonly",
] as const;

let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;
let cachedEmail: string | undefined;

const tokenListeners = new Set<() => void>();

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
    }
    return { token: null };
  }
  return {
    token: cachedAccessToken,
    email: cachedEmail || auth.currentUser?.email || undefined,
    minutesLeft: Math.max(1, Math.round((cachedTokenExpiresAt - Date.now()) / 60_000)),
  };
}

export function clearInMemoryAccessToken(): void {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
  cachedEmail = undefined;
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
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      cachedTokenExpiresAt = 0;
      cachedEmail = undefined;
      onAuthFailure?.();
    }
  });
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
    cachedAccessToken = credential.accessToken;
    cachedTokenExpiresAt = Date.now() + 55 * 60_000;
    cachedEmail = result.user?.email || undefined;
    notifyTokenListeners();
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function getWorkspaceAccessToken(): Promise<string | null> {
  return getInMemoryTokenMeta().token;
}

export async function workspaceLogout(): Promise<void> {
  const current = cachedAccessToken;
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
  cachedEmail = undefined;
  if (current) {
    void fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(current)}`, {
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
    clearInMemoryAccessToken();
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
