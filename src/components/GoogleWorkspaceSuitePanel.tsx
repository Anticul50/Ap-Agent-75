import React, { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import {
  AlertCircle,
  BookOpen,
  Calendar as CalendarIcon,
  CheckCircle2,
  CheckSquare,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Loader2,
  LogOut,
  Mail,
  MessageSquare,
  Plus,
  Presentation,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  StickyNote,
  Users,
  Video,
} from "lucide-react";
import { GoogleSignInButton } from "./GoogleSignInButton";
import {
  createDraft,
  createEvent,
  listEvents,
  sendMail,
  type CalItem,
} from "../lib/google-workspace";
import {
  GOOGLE_CHAT_CONSOLE_URL,
  WorkspaceApiError,
  appendGoogleSheetRow,
  createGoogleDoc,
  createGoogleForm,
  createGoogleMeetSpace,
  createGoogleSlidesDeck,
  createGoogleSpreadsheet,
  createWorkspaceTask,
  getInMemoryTokenMeta,
  initWorkspaceAuth,
  listDriveFiles,
  listGoogleChatSpaces,
  listGoogleMeetConferenceRecords,
  listWorkspaceClassroomCourses,
  listWorkspaceTasks,
  openGoogleDrivePicker,
  postGoogleChatMessage,
  readGoogleDoc,
  readGoogleFormAndResponses,
  readGoogleSheetRange,
  searchWorkspaceContacts,
  workspaceLogout,
  workspaceSignIn,
  type PickedDriveFile,
  type WorkspaceChatSpace,
  type WorkspaceClassroomCourse,
  type WorkspaceConferenceRecord,
  type WorkspaceContact,
  type WorkspaceDocSummary,
  type WorkspaceDriveFile,
  type WorkspaceFormSummary,
  type WorkspaceMeetSpace,
  type WorkspaceSheetSummary,
  type WorkspaceTaskItem,
} from "../lib/google-workspace-suite";

type SuiteTab = "mail_calendar" | "drive_office" | "tasks_contacts" | "collab";

interface PendingConfirmation {
  title: string;
  description: string;
  details: string[];
  confirmLabel: string;
  run: () => Promise<void>;
}

function formatEventDate(iso: string, allDay: boolean): string {
  if (!iso) return "";
  const d = new Date(allDay ? `${iso}T00:00:00` : iso);
  const day = d.toLocaleDateString("ro-RO", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  return allDay
    ? `${day}, toată ziua`
    : `${day}, ${d.toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" })}`;
}

export function GoogleWorkspaceSuitePanel() {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SuiteTab>("mail_calendar");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [chatConfigNeeded, setChatConfigNeeded] = useState(false);

  // Confirmation modal state (MANDATORY before any mutating Workspace API call)
  const [pendingAction, setPendingAction] = useState<PendingConfirmation | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Live data states (no fake or seeded data)
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [events, setEvents] = useState<CalItem[] | null>(null);
  const [driveFiles, setDriveFiles] = useState<WorkspaceDriveFile[] | null>(null);
  const [pickedFiles, setPickedFiles] = useState<PickedDriveFile[]>([]);
  const [tasks, setTasks] = useState<WorkspaceTaskItem[] | null>(null);
  const [contacts, setContacts] = useState<WorkspaceContact[] | null>(null);
  const [chatSpaces, setChatSpaces] = useState<WorkspaceChatSpace[] | null>(null);
  const [meetRecords, setMeetRecords] = useState<WorkspaceConferenceRecord[] | null>(null);
  const [lastMeetSpace, setLastMeetSpace] = useState<WorkspaceMeetSpace | null>(null);
  const [courses, setCourses] = useState<WorkspaceClassroomCourse[] | null>(null);

  // Form inputs — Gmail & Calendar
  const [mailTo, setMailTo] = useState("");
  const [mailSubject, setMailSubject] = useState("");
  const [mailBody, setMailBody] = useState("");
  const [eventTitle, setEventTitle] = useState("");
  const [eventStart, setEventStart] = useState("");
  const [eventMinutes, setEventMinutes] = useState("60");

  // Form inputs — Drive, Docs, Sheets, Slides
  const [driveQuery, setDriveQuery] = useState("");
  const [docTitle, setDocTitle] = useState("");
  const [docBody, setDocBody] = useState("");
  const [docReadId, setDocReadId] = useState("");
  const [docResult, setDocResult] = useState<WorkspaceDocSummary | null>(null);

  const [sheetTitle, setSheetTitle] = useState("");
  const [sheetResult, setSheetResult] = useState<WorkspaceSheetSummary | null>(null);
  const [sheetId, setSheetId] = useState("");
  const [sheetRange, setSheetRange] = useState("A1:E10");
  const [sheetRowCsv, setSheetRowCsv] = useState("");
  const [sheetRows, setSheetRows] = useState<string[][] | null>(null);

  const [slidesTitle, setSlidesTitle] = useState("");
  const [slidesResult, setSlidesResult] = useState<{ title: string; url: string } | null>(null);

  // Form inputs — Tasks & Contacts
  const [taskTitle, setTaskTitle] = useState("");
  const [taskNotes, setTaskNotes] = useState("");
  const [contactQuery, setContactQuery] = useState("");

  // Form inputs — Forms & Chat
  const [formTitle, setFormTitle] = useState("");
  const [formIdInput, setFormIdInput] = useState("");
  const [formInspectResult, setFormInspectResult] = useState<{
    form: WorkspaceFormSummary;
    responsesCount: number;
    latestSubmittedAt?: string;
  } | null>(null);
  const [chatSpaceName, setChatSpaceName] = useState("");
  const [chatText, setChatText] = useState("");

  useEffect(() => {
    const unsubscribe = initWorkspaceAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  const handleApiError = (err: unknown, contextLabel: string) => {
    if (err instanceof WorkspaceApiError && err.status === 401) {
      setToken(null);
      setNeedsAuth(true);
      setAuthNotice("Sesiunea Google a expirat. Te rugăm să te conectezi din nou cu Google.");
      return;
    }
    const message = err instanceof Error ? err.message : String(err);
    if (contextLabel === "Google Chat" && /404|chat app not found|not configured|workspace/i.test(message)) {
      setChatConfigNeeded(true);
    }
    setErrorMessage(`${contextLabel}: ${message}`);
  };

  const handleSignIn = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const result = await workspaceSignIn();
      setUser(result.user);
      setToken(result.accessToken);
      setNeedsAuth(false);
      setStatusMessage(`Conectat la Google Workspace (${result.user.email || "cont activ"}).`);
      // Load initial real Calendar events immediately after login
      setBusyKey("calendar");
      try {
        const upcoming = await listEvents(7);
        setEvents(upcoming);
      } catch (err) {
        handleApiError(err, "Google Calendar");
      } finally {
        setBusyKey(null);
      }
    } catch (err: any) {
      const code = String(err?.code || "");
      if (code.includes("popup-blocked")) {
        setAuthNotice("Fereastra pop-up a fost blocată de browser. Permite ferestrele pop-up și încearcă din nou.");
      } else if (code.includes("popup-closed") || code.includes("cancelled")) {
        setAuthNotice("Conectarea cu Google a fost anulată înainte de finalizare.");
      } else {
        setAuthNotice(err?.message || "Conectarea cu Google nu a reușit. Încearcă din nou.");
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await workspaceLogout();
    setUser(null);
    setToken(null);
    setNeedsAuth(true);
    setEvents(null);
    setDriveFiles(null);
    setPickedFiles([]);
    setTasks(null);
    setContacts(null);
    setChatSpaces(null);
    setMeetRecords(null);
    setLastMeetSpace(null);
    setCourses(null);
    setStatusMessage(null);
    setErrorMessage(null);
  };

  const executeConfirmedAction = async () => {
    if (!pendingAction) return;
    setConfirmBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await pendingAction.run();
      setPendingAction(null);
    } catch (err) {
      handleApiError(err, pendingAction.title);
      setPendingAction(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  // ---------------- Read Actions (non-mutating) ----------------

  const loadCalendarEvents = async () => {
    setBusyKey("calendar");
    setErrorMessage(null);
    try {
      const data = await listEvents(7);
      setEvents(data);
    } catch (err) {
      handleApiError(err, "Google Calendar");
    } finally {
      setBusyKey(null);
    }
  };

  const loadDriveFiles = async () => {
    setBusyKey("drive");
    setErrorMessage(null);
    try {
      const files = await listDriveFiles(driveQuery, 12);
      setDriveFiles(files);
    } catch (err) {
      handleApiError(err, "Google Drive");
    } finally {
      setBusyKey(null);
    }
  };

  const handleOpenPicker = async () => {
    setBusyKey("picker");
    setErrorMessage(null);
    try {
      const selected = await openGoogleDrivePicker();
      if (selected.length > 0) {
        setPickedFiles(selected);
        setStatusMessage(`Ai selectat ${selected.length} fișier(e) prin Google Picker.`);
      }
    } catch (err) {
      handleApiError(err, "Google Picker");
    } finally {
      setBusyKey(null);
    }
  };

  const handleReadDoc = async () => {
    if (!docReadId.trim()) return;
    setBusyKey("doc_read");
    setErrorMessage(null);
    try {
      const summary = await readGoogleDoc(docReadId.trim());
      setDocResult(summary);
      setStatusMessage(`Documentul „${summary.title}” a fost citit.`);
    } catch (err) {
      handleApiError(err, "Google Docs");
    } finally {
      setBusyKey(null);
    }
  };

  const handleReadSheet = async () => {
    if (!sheetId.trim()) return;
    setBusyKey("sheet_read");
    setErrorMessage(null);
    try {
      const values = await readGoogleSheetRange(sheetId.trim(), sheetRange.trim() || "A1:E10");
      setSheetRows(values);
    } catch (err) {
      handleApiError(err, "Google Sheets");
    } finally {
      setBusyKey(null);
    }
  };

  const loadTasks = async () => {
    setBusyKey("tasks");
    setErrorMessage(null);
    try {
      const items = await listWorkspaceTasks();
      setTasks(items);
    } catch (err) {
      handleApiError(err, "Google Tasks");
    } finally {
      setBusyKey(null);
    }
  };

  const loadContacts = async () => {
    setBusyKey("contacts");
    setErrorMessage(null);
    try {
      const items = await searchWorkspaceContacts(contactQuery);
      setContacts(items);
    } catch (err) {
      handleApiError(err, "Google Contacts");
    } finally {
      setBusyKey(null);
    }
  };

  const handleInspectForm = async () => {
    if (!formIdInput.trim()) return;
    setBusyKey("forms_read");
    setErrorMessage(null);
    try {
      const info = await readGoogleFormAndResponses(formIdInput.trim());
      setFormInspectResult(info);
    } catch (err) {
      handleApiError(err, "Google Forms");
    } finally {
      setBusyKey(null);
    }
  };

  const loadMeetRecords = async () => {
    setBusyKey("meet_list");
    setErrorMessage(null);
    try {
      const items = await listGoogleMeetConferenceRecords();
      setMeetRecords(items);
    } catch (err) {
      handleApiError(err, "Google Meet");
    } finally {
      setBusyKey(null);
    }
  };

  const loadChatSpaces = async () => {
    setBusyKey("chat_list");
    setErrorMessage(null);
    setChatConfigNeeded(false);
    try {
      const items = await listGoogleChatSpaces();
      setChatSpaces(items);
      if (items.length > 0 && !chatSpaceName) {
        setChatSpaceName(items[0].name);
      }
    } catch (err) {
      handleApiError(err, "Google Chat");
    } finally {
      setBusyKey(null);
    }
  };

  const loadClassroomCourses = async () => {
    setBusyKey("classroom");
    setErrorMessage(null);
    try {
      const items = await listWorkspaceClassroomCourses();
      setCourses(items);
    } catch (err) {
      handleApiError(err, "Google Classroom");
    } finally {
      setBusyKey(null);
    }
  };

  // ---------------- Mutating Actions (ALL gated by confirmation modal) ----------------

  const requestCreateDraft = () => {
    if (!mailSubject.trim() && !mailBody.trim()) return;
    setPendingAction({
      title: "Creează ciornă în Gmail",
      description: "Această acțiune va salva o ciornă nouă în contul tău Gmail.",
      details: [
        `Destinatar: ${mailTo.trim() || "(nespecificat)"}`,
        `Subiect: ${mailSubject.trim() || "(fără subiect)"}`,
        `Conținut: ${(mailBody.trim() || "(gol)").slice(0, 140)}`,
      ],
      confirmLabel: "Salvează ciorna",
      run: async () => {
        const res = await createDraft({
          to: mailTo.trim() || undefined,
          subject: mailSubject.trim() || "(fără subiect)",
          body: mailBody.trim(),
        });
        setStatusMessage(`Ciorna Gmail a fost salvată (ID: ${res.id}).`);
      },
    });
  };

  const requestSendEmail = () => {
    if (!mailTo.trim() || !mailSubject.trim()) return;
    setPendingAction({
      title: "Trimite e-mail prin Gmail",
      description: "E-mailul va fi expediat imediat din contul tău Google. Această acțiune nu poate fi anulată.",
      details: [
        `Către: ${mailTo.trim()}`,
        `Subiect: ${mailSubject.trim()}`,
        `Mesaj: ${(mailBody.trim() || "(gol)").slice(0, 160)}`,
      ],
      confirmLabel: "Confirmă și trimite e-mailul",
      run: async () => {
        const res = await sendMail({
          to: mailTo.trim(),
          subject: mailSubject.trim(),
          body: mailBody.trim(),
        });
        setMailBody("");
        setStatusMessage(`E-mailul a fost trimis către ${mailTo.trim()} (ID: ${res.id}).`);
      },
    });
  };

  const requestCreateEvent = () => {
    if (!eventTitle.trim() || !eventStart.trim()) return;
    setPendingAction({
      title: "Adaugă eveniment în Google Calendar",
      description: "Se va crea un eveniment nou în calendarul tău principal Google.",
      details: [
        `Titlu: ${eventTitle.trim()}`,
        `Data / Ora: ${eventStart.trim()}`,
        `Durată: ${eventMinutes || "60"} minute`,
      ],
      confirmLabel: "Creează evenimentul",
      run: async () => {
        await createEvent({
          title: eventTitle.trim(),
          start: eventStart.trim(),
          minutes: Number(eventMinutes) || 60,
        });
        setEventTitle("");
        setStatusMessage("Evenimentul a fost adăugat în Google Calendar.");
        const upcoming = await listEvents(7);
        setEvents(upcoming);
      },
    });
  };

  const requestCreateDoc = () => {
    if (!docTitle.trim()) return;
    setPendingAction({
      title: "Creează document Google Docs",
      description: "Se va crea un document nou în Google Drive / Docs.",
      details: [
        `Titlu: ${docTitle.trim()}`,
        `Text inițial: ${docBody.trim() ? `${docBody.trim().slice(0, 120)}` : "(document gol)"}`,
      ],
      confirmLabel: "Creează Google Doc",
      run: async () => {
        const created = await createGoogleDoc(docTitle.trim(), docBody.trim());
        setDocResult(created);
        setDocReadId(created.documentId);
        setDocTitle("");
        setDocBody("");
        setStatusMessage(`Documentul „${created.title}” a fost creat în Google Docs.`);
      },
    });
  };

  const requestCreateSheet = () => {
    if (!sheetTitle.trim()) return;
    setPendingAction({
      title: "Creează foaie Google Sheets",
      description: "Se va crea o foaie de calcul nouă în Google Sheets.",
      details: [`Titlu: ${sheetTitle.trim()}`],
      confirmLabel: "Creează Google Sheet",
      run: async () => {
        const created = await createGoogleSpreadsheet(sheetTitle.trim());
        setSheetResult(created);
        setSheetId(created.spreadsheetId);
        setSheetTitle("");
        setStatusMessage(`Foaia „${created.title}” a fost creată în Google Sheets.`);
      },
    });
  };

  const requestAppendSheetRow = () => {
    if (!sheetId.trim() || !sheetRowCsv.trim()) return;
    const cells = sheetRowCsv.split(",").map((c) => c.trim());
    setPendingAction({
      title: "Adaugă rând în Google Sheets",
      description: "Se vor scrie date noi în foaia de calcul specificată.",
      details: [
        `ID Spreadsheet: ${sheetId.trim()}`,
        `Interval: ${sheetRange.trim() || "A1"}`,
        `Valori (${cells.length} celule): ${cells.join(" | ")}`,
      ],
      confirmLabel: "Adaugă rândul",
      run: async () => {
        const out = await appendGoogleSheetRow(sheetId.trim(), sheetRange.trim() || "A1", cells);
        setSheetRowCsv("");
        setStatusMessage(`Rând adăugat în Google Sheets${out.updatedRange ? ` (${out.updatedRange})` : ""}.`);
      },
    });
  };

  const requestCreateSlides = () => {
    if (!slidesTitle.trim()) return;
    setPendingAction({
      title: "Creează prezentare Google Slides",
      description: "Se va crea o prezentare nouă în Google Slides.",
      details: [`Titlu: ${slidesTitle.trim()}`],
      confirmLabel: "Creează prezentarea",
      run: async () => {
        const created = await createGoogleSlidesDeck(slidesTitle.trim());
        setSlidesResult({ title: created.title, url: created.url });
        setSlidesTitle("");
        setStatusMessage(`Prezentarea „${created.title}” a fost creată în Google Slides.`);
      },
    });
  };

  const requestCreateTask = () => {
    if (!taskTitle.trim()) return;
    setPendingAction({
      title: "Adaugă sarcină în Google Tasks",
      description: "Se va adăuga o sarcină nouă în lista ta implicită Google Tasks.",
      details: [
        `Sarcină: ${taskTitle.trim()}`,
        ...(taskNotes.trim() ? [`Notă: ${taskNotes.trim().slice(0, 120)}`] : []),
      ],
      confirmLabel: "Creează sarcina",
      run: async () => {
        await createWorkspaceTask(taskTitle.trim(), taskNotes.trim());
        setTaskTitle("");
        setTaskNotes("");
        setStatusMessage("Sarcina a fost adăugată în Google Tasks.");
        const updated = await listWorkspaceTasks();
        setTasks(updated);
      },
    });
  };

  const requestCreateForm = () => {
    if (!formTitle.trim()) return;
    setPendingAction({
      title: "Creează formular Google Forms",
      description: "Se va crea un formular nou în contul tău Google Forms.",
      details: [`Titlu: ${formTitle.trim()}`],
      confirmLabel: "Creează formularul",
      run: async () => {
        const created = await createGoogleForm(formTitle.trim());
        setFormIdInput(created.formId);
        setFormInspectResult({ form: created, responsesCount: 0 });
        setFormTitle("");
        setStatusMessage(`Formularul „${created.title}” a fost creat în Google Forms.`);
      },
    });
  };

  const requestCreateMeetSpace = () => {
    setPendingAction({
      title: "Creează cameră Google Meet",
      description: "Se va genera un link nou de întâlnire video Google Meet asociat contului tău.",
      details: ["Serviciu: Google Meet (meet.googleapis.com/v2/spaces)"],
      confirmLabel: "Generează link Meet",
      run: async () => {
        const space = await createGoogleMeetSpace();
        setLastMeetSpace(space);
        setStatusMessage(`Camera Google Meet a fost creată (${space.meetingCode || space.meetingUri}).`);
      },
    });
  };

  const requestPostChatMessage = () => {
    if (!chatSpaceName.trim() || !chatText.trim()) return;
    setPendingAction({
      title: "Trimite mesaj în Google Chat",
      description: "Mesajul va fi postat imediat în spațiul Google Chat selectat.",
      details: [
        `Spațiu: ${chatSpaceName.trim()}`,
        `Mesaj: ${chatText.trim().slice(0, 160)}`,
      ],
      confirmLabel: "Trimite mesajul",
      run: async () => {
        await postGoogleChatMessage(chatSpaceName.trim(), chatText.trim());
        setChatText("");
        setStatusMessage(`Mesajul a fost trimis în spațiul ${chatSpaceName.trim()}.`);
      },
    });
  };

  const tokenMeta = getInMemoryTokenMeta();

  if (isCheckingAuth) {
    return (
      <section className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-6 flex items-center gap-3 text-purple-200 text-sm">
        <Loader2 className="w-4 h-4 animate-spin text-purple-400" aria-hidden="true" />
        <span>Se verifică sesiunea Google Workspace…</span>
      </section>
    );
  }

  // Signed-out cohesive connect view (zero fake/seeded Workspace data)
  if (needsAuth || !token) {
    return (
      <section
        aria-label="Conectare Google Workspace"
        className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-6 flex flex-col gap-5"
      >
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-purple-300">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <span>Ecosistem Google Workspace — Integrat</span>
          </div>
          <h3 className="text-lg font-bold text-white">Conectează contul tău Google</h3>
          <p className="text-sm text-purple-200/80 leading-relaxed">
            Conectarea cu Google deblochează acces live (doar cu permisiunea ta și confirmare înainte de orice scriere
            sau trimitere) pentru Gmail, Google Calendar, Google Drive, Google Picker, Google Docs, Google Sheets,
            Google Slides, Google Tasks, Google Contacts, Google Forms, Google Meet, Google Chat și Google Classroom.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 text-xs text-purple-200/85">
          {[
            "Gmail (ciorne & trimitere)",
            "Google Calendar",
            "Google Drive & Picker",
            "Google Docs",
            "Google Sheets",
            "Google Slides",
            "Google Tasks",
            "Google Contacts",
            "Google Forms",
            "Google Meet",
            "Google Chat",
            "Google Classroom",
          ].map((service) => (
            <div
              key={service}
              className="px-3 py-2 rounded-xl bg-[#16122d] border border-purple-900/40 flex items-center gap-2"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
              <span className="truncate">{service}</span>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <GoogleSignInButton
            onClick={handleSignIn}
            disabled={isLoggingIn}
            label={isLoggingIn ? "Se conectează…" : "Sign in with Google"}
          />
          <span className="text-xs text-purple-300/75">
            Cheia de sesiune este păstrată exclusiv în memoria activă a filei și se șterge automat la deconectare.
          </span>
        </div>

        {authNotice && (
          <div
            role="status"
            className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{authNotice}</span>
          </div>
        )}
      </section>
    );
  }

  return (
    <section
      aria-label="Hub Google Workspace"
      className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-5"
    >
      {/* Active Session Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-purple-900/40 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-950/70 border border-emerald-500/30 flex items-center justify-center text-emerald-300 shrink-0">
            <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">Google Workspace conectat</h3>
            <p className="text-xs text-purple-200/80">
              {user?.email || tokenMeta.email || "Cont Google activ"}
              {tokenMeta.minutesLeft ? ` · sesiune activă (~${tokenMeta.minutesLeft} min)` : ""}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleSignIn}
            disabled={isLoggingIn}
            className="min-h-[40px] px-3 rounded-xl border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoggingIn ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Reînnoiește sesiunea</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="min-h-[40px] px-3 rounded-xl border border-rose-500/40 text-xs text-rose-200 hover:bg-rose-950/40 flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Deconectează</span>
          </button>
        </div>
      </div>

      {/* Feedback Banners */}
      {statusMessage && (
        <div
          role="status"
          className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-emerald-200 text-xs flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      )}
      {errorMessage && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-200 text-xs flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Workspace Sub-Navigation */}
      <div role="tablist" aria-label="Module Google Workspace" className="flex gap-2 flex-wrap">
        {(
          [
            ["mail_calendar", "Gmail & Calendar"],
            ["drive_office", "Drive, Picker, Docs, Sheets & Slides"],
            ["tasks_contacts", "Tasks & Contacts"],
            ["collab", "Meet, Forms, Chat, Classroom & Keep"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => setActiveTab(id)}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border transition-colors ${
              activeTab === id
                ? "bg-purple-600 border-purple-400 text-white"
                : "bg-[#16122d] border-purple-900/50 text-purple-200 hover:bg-purple-950/50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Gmail & Google Calendar */}
      {activeTab === "mail_calendar" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Google Calendar */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <CalendarIcon className="w-4 h-4 text-purple-400" aria-hidden="true" />
                <span>Google Calendar (7 zile)</span>
              </h4>
              <button
                type="button"
                disabled={busyKey === "calendar"}
                onClick={loadCalendarEvents}
                className="min-h-[36px] px-3 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 disabled:opacity-50"
              >
                {busyKey === "calendar" ? "Se încarcă…" : "Încarcă agenda"}
              </button>
            </div>

            {events === null ? (
              <p className="text-xs text-purple-300/70">
                Apasă „Încarcă agenda” pentru a citi evenimentele din următoarele 7 zile.
              </p>
            ) : events.length === 0 ? (
              <p className="text-xs text-purple-300/70">Nu există evenimente programate în următoarele 7 zile.</p>
            ) : (
              <ul className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                {events.slice(0, 12).map((ev) => (
                  <li
                    key={ev.id}
                    className="p-2.5 rounded-lg bg-[#120f24] border border-purple-900/40 text-xs text-purple-100"
                  >
                    <p className="font-semibold text-white">{ev.title}</p>
                    <p className="text-[11px] text-purple-300/80">{formatEventDate(ev.start, ev.allDay)}</p>
                  </li>
                ))}
              </ul>
            )}

            <div className="border-t border-purple-900/40 pt-3 flex flex-col gap-2">
              <p className="text-xs font-semibold text-purple-200">Eveniment nou (cu confirmare)</p>
              <input
                type="text"
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                placeholder="Titlu întâlnire..."
                className="bg-[#120f24] border border-purple-900/60 rounded-lg px-3 py-2 text-xs text-white"
              />
              <div className="flex gap-2">
                <input
                  type="datetime-local"
                  value={eventStart}
                  onChange={(e) => setEventStart(e.target.value)}
                  className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
                />
                <input
                  type="number"
                  min={5}
                  max={480}
                  value={eventMinutes}
                  onChange={(e) => setEventMinutes(e.target.value)}
                  placeholder="Min"
                  aria-label="Durată în minute"
                  className="w-20 bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
                />
              </div>
              <button
                type="button"
                disabled={!eventTitle.trim() || !eventStart.trim()}
                onClick={requestCreateEvent}
                className="min-h-[38px] px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Adaugă în Calendar</span>
              </button>
            </div>
          </div>

          {/* Gmail Compose & Send */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Mail className="w-4 h-4 text-purple-400" aria-hidden="true" />
              <span>Gmail — Ciornă &amp; Trimitere</span>
            </h4>
            <p className="text-xs text-purple-300/75">
              Orice salvare de ciornă sau trimitere de e-mail solicită confirmarea ta explicită înainte de execuție.
            </p>
            <input
              type="email"
              value={mailTo}
              onChange={(e) => setMailTo(e.target.value)}
              placeholder="Destinatar (ex: nume@domeniu.ro)"
              className="bg-[#120f24] border border-purple-900/60 rounded-lg px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              value={mailSubject}
              onChange={(e) => setMailSubject(e.target.value)}
              placeholder="Subiect..."
              className="bg-[#120f24] border border-purple-900/60 rounded-lg px-3 py-2 text-xs text-white"
            />
            <textarea
              rows={4}
              value={mailBody}
              onChange={(e) => setMailBody(e.target.value)}
              placeholder="Conținut mesaj..."
              className="bg-[#120f24] border border-purple-900/60 rounded-lg px-3 py-2 text-xs text-white resize-none"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!mailSubject.trim() && !mailBody.trim()}
                onClick={requestCreateDraft}
                className="min-h-[38px] flex-1 px-3 rounded-lg border border-purple-600/70 text-purple-100 hover:bg-purple-950/60 text-xs font-semibold disabled:opacity-40"
              >
                Salvează ciornă
              </button>
              <button
                type="button"
                disabled={!mailTo.trim() || !mailSubject.trim()}
                onClick={requestSendEmail}
                className="min-h-[38px] flex-1 px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Trimite e-mail</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Drive, Picker, Docs, Sheets, Slides */}
      {activeTab === "drive_office" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Google Drive & Picker */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-purple-400" aria-hidden="true" />
              <span>Google Drive &amp; Google Picker</span>
            </h4>
            <div className="flex gap-2">
              <input
                type="text"
                value={driveQuery}
                onChange={(e) => setDriveQuery(e.target.value)}
                placeholder="Caută după numele fișierului..."
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
              />
              <button
                type="button"
                disabled={busyKey === "drive"}
                onClick={loadDriveFiles}
                className="min-h-[38px] px-3 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 flex items-center gap-1.5 disabled:opacity-50"
              >
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{busyKey === "drive" ? "Caut…" : "Caută"}</span>
              </button>
            </div>

            <button
              type="button"
              disabled={busyKey === "picker"}
              onClick={handleOpenPicker}
              className="min-h-[38px] px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{busyKey === "picker" ? "Se deschide Picker…" : "Selectează fișier cu Google Picker"}</span>
            </button>

            {pickedFiles.length > 0 && (
              <div className="p-2.5 rounded-lg bg-emerald-950/30 border border-emerald-500/30 text-xs space-y-1">
                <p className="font-semibold text-emerald-300">Fișiere selectate din Picker:</p>
                {pickedFiles.map((f) => (
                  <div key={f.id} className="flex items-center justify-between gap-2 text-purple-100">
                    <span className="truncate">• {f.name}</span>
                    {f.url && (
                      <a
                        href={f.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-purple-300 hover:text-white shrink-0 inline-flex items-center gap-1"
                      >
                        Deschide <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}

            {driveFiles !== null && (
              driveFiles.length === 0 ? (
                <p className="text-xs text-purple-300/70">Nu s-au găsit fișiere în Google Drive pentru căutare.</p>
              ) : (
                <ul className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {driveFiles.map((file) => (
                    <li
                      key={file.id}
                      className="p-2 rounded-lg bg-[#120f24] border border-purple-900/40 text-xs flex items-center justify-between gap-2"
                    >
                      <span className="truncate text-purple-100">{file.name}</span>
                      {file.webViewLink && (
                        <a
                          href={file.webViewLink}
                          target="_blank"
                          rel="noreferrer"
                          className="text-purple-300 hover:text-white shrink-0"
                          aria-label={`Deschide ${file.name}`}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )
            )}
          </div>

          {/* Google Docs */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-purple-400" aria-hidden="true" />
              <span>Google Docs</span>
            </h4>
            <input
              type="text"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder="Titlu document nou..."
              className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
            />
            <textarea
              rows={2}
              value={docBody}
              onChange={(e) => setDocBody(e.target.value)}
              placeholder="Text inițial opțional..."
              className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white resize-none"
            />
            <button
              type="button"
              disabled={!docTitle.trim()}
              onClick={requestCreateDoc}
              className="min-h-[38px] px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold disabled:opacity-40"
            >
              Creează Google Doc
            </button>

            <div className="border-t border-purple-900/40 pt-2.5 flex gap-2">
              <input
                type="text"
                value={docReadId}
                onChange={(e) => setDocReadId(e.target.value)}
                placeholder="ID Document pentru citire..."
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-1.5 text-xs text-white"
              />
              <button
                type="button"
                disabled={!docReadId.trim() || busyKey === "doc_read"}
                onClick={handleReadDoc}
                className="min-h-[36px] px-3 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 disabled:opacity-40"
              >
                {busyKey === "doc_read" ? "Citesc…" : "Citește"}
              </button>
            </div>

            {docResult && (
              <div className="p-2.5 rounded-lg bg-[#120f24] border border-purple-900/40 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white truncate">{docResult.title}</span>
                  <a
                    href={docResult.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-purple-300 hover:text-white shrink-0 inline-flex items-center gap-1"
                  >
                    Deschide <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                {docResult.previewText && (
                  <p className="text-purple-200/80 whitespace-pre-wrap line-clamp-4">{docResult.previewText}</p>
                )}
              </div>
            )}
          </div>

          {/* Google Sheets */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-purple-400" aria-hidden="true" />
              <span>Google Sheets</span>
            </h4>
            <div className="flex gap-2">
              <input
                type="text"
                value={sheetTitle}
                onChange={(e) => setSheetTitle(e.target.value)}
                placeholder="Titlu foaie nouă..."
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
              />
              <button
                type="button"
                disabled={!sheetTitle.trim()}
                onClick={requestCreateSheet}
                className="min-h-[38px] px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold disabled:opacity-40"
              >
                Creează
              </button>
            </div>

            {sheetResult && (
              <div className="text-xs text-emerald-300 flex items-center justify-between gap-2 bg-[#120f24] p-2 rounded-lg border border-purple-900/40">
                <span className="truncate">{sheetResult.title}</span>
                <a href={sheetResult.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline shrink-0">
                  Deschide <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}

            <div className="flex gap-2">
              <input
                type="text"
                value={sheetId}
                onChange={(e) => setSheetId(e.target.value)}
                placeholder="ID Spreadsheet"
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-1.5 text-xs text-white"
              />
              <input
                type="text"
                value={sheetRange}
                onChange={(e) => setSheetRange(e.target.value)}
                placeholder="A1:E10"
                className="w-24 bg-[#120f24] border border-purple-900/60 rounded-lg px-2 py-1.5 text-xs text-white"
              />
              <button
                type="button"
                disabled={!sheetId.trim() || busyKey === "sheet_read"}
                onClick={handleReadSheet}
                className="min-h-[36px] px-2.5 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 disabled:opacity-40"
              >
                Citește
              </button>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={sheetRowCsv}
                onChange={(e) => setSheetRowCsv(e.target.value)}
                placeholder="Valori separate prin virgulă (ex: Data, Client, Sumă)"
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-1.5 text-xs text-white"
              />
              <button
                type="button"
                disabled={!sheetId.trim() || !sheetRowCsv.trim()}
                onClick={requestAppendSheetRow}
                className="min-h-[36px] px-2.5 rounded-lg bg-purple-600/80 hover:bg-purple-500 text-xs text-white font-semibold disabled:opacity-40"
              >
                Adaugă rând
              </button>
            </div>

            {sheetRows !== null && (
              sheetRows.length === 0 ? (
                <p className="text-xs text-purple-300/70">Intervalul selectat este gol.</p>
              ) : (
                <div className="max-h-32 overflow-auto bg-[#120f24] rounded-lg p-2 border border-purple-900/40 text-[11px] text-purple-100 space-y-1">
                  {sheetRows.slice(0, 8).map((row, idx) => (
                    <div key={idx} className="truncate">
                      {row.join(" · ")}
                    </div>
                  ))}
                </div>
              )
            )}
          </div>

          {/* Google Slides */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Presentation className="w-4 h-4 text-purple-400" aria-hidden="true" />
              <span>Google Slides</span>
            </h4>
            <p className="text-xs text-purple-300/75">
              Creează o prezentare nouă Google Slides direct în Google Drive.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={slidesTitle}
                onChange={(e) => setSlidesTitle(e.target.value)}
                placeholder="Titlu prezentare nouă..."
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
              />
              <button
                type="button"
                disabled={!slidesTitle.trim()}
                onClick={requestCreateSlides}
                className="min-h-[38px] px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold disabled:opacity-40"
              >
                Creează
              </button>
            </div>
            {slidesResult && (
              <div className="p-2.5 rounded-lg bg-[#120f24] border border-purple-900/40 text-xs flex items-center justify-between gap-2 text-emerald-300">
                <span className="truncate">{slidesResult.title}</span>
                <a href={slidesResult.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline shrink-0">
                  Deschide <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Tasks & Contacts */}
      {activeTab === "tasks_contacts" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Google Tasks */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-purple-400" aria-hidden="true" />
                <span>Google Tasks</span>
              </h4>
              <button
                type="button"
                disabled={busyKey === "tasks"}
                onClick={loadTasks}
                className="min-h-[36px] px-3 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 disabled:opacity-50"
              >
                {busyKey === "tasks" ? "Citesc…" : "Încarcă sarcini"}
              </button>
            </div>

            {tasks !== null && (
              tasks.length === 0 ? (
                <p className="text-xs text-purple-300/70">Nu există sarcini active în Google Tasks.</p>
              ) : (
                <ul className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {tasks.map((t) => (
                    <li key={t.id} className="p-2 rounded-lg bg-[#120f24] border border-purple-900/40 text-xs text-purple-100">
                      • {t.title}
                    </li>
                  ))}
                </ul>
              )
            )}

            <div className="border-t border-purple-900/40 pt-3 flex flex-col gap-2">
              <input
                type="text"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Sarcină nouă..."
                className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={taskNotes}
                onChange={(e) => setTaskNotes(e.target.value)}
                placeholder="Notă opțională..."
                className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
              />
              <button
                type="button"
                disabled={!taskTitle.trim()}
                onClick={requestCreateTask}
                className="min-h-[38px] px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold disabled:opacity-40"
              >
                Adaugă sarcină
              </button>
            </div>
          </div>

          {/* Google Contacts */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-purple-400" aria-hidden="true" />
              <span>Google Contacts (People API)</span>
            </h4>
            <div className="flex gap-2">
              <input
                type="text"
                value={contactQuery}
                onChange={(e) => setContactQuery(e.target.value)}
                placeholder="Nume, e-mail sau lasă gol pentru lista recentă..."
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
              />
              <button
                type="button"
                disabled={busyKey === "contacts"}
                onClick={loadContacts}
                className="min-h-[38px] px-3 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 disabled:opacity-50"
              >
                {busyKey === "contacts" ? "Caut…" : "Caută"}
              </button>
            </div>

            {contacts !== null && (
              contacts.length === 0 ? (
                <p className="text-xs text-purple-300/70">Nu au fost găsite contacte.</p>
              ) : (
                <ul className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                  {contacts.map((c) => (
                    <li
                      key={c.resourceName || c.name}
                      className="p-2 rounded-lg bg-[#120f24] border border-purple-900/40 text-xs text-purple-100"
                    >
                      <p className="font-semibold text-white">{c.name}</p>
                      <p className="text-[11px] text-purple-300/80">
                        {[c.email, c.phone].filter(Boolean).join(" · ") || "Fără e-mail / telefon"}
                      </p>
                    </li>
                  ))}
                </ul>
              )
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Meet, Forms, Chat, Classroom & Keep */}
      {activeTab === "collab" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Google Meet */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Video className="w-4 h-4 text-purple-400" aria-hidden="true" />
              <span>Google Meet</span>
            </h4>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={requestCreateMeetSpace}
                className="min-h-[38px] px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold"
              >
                Creează cameră Meet
              </button>
              <button
                type="button"
                disabled={busyKey === "meet_list"}
                onClick={loadMeetRecords}
                className="min-h-[38px] px-3 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 disabled:opacity-50"
              >
                {busyKey === "meet_list" ? "Citesc…" : "Istoric conferințe"}
              </button>
            </div>

            {lastMeetSpace && (
              <div className="p-2.5 rounded-lg bg-emerald-950/30 border border-emerald-500/30 text-xs space-y-1">
                <p className="font-semibold text-emerald-300">Cameră Meet pregătită:</p>
                <a
                  href={lastMeetSpace.meetingUri}
                  target="_blank"
                  rel="noreferrer"
                  className="text-white underline break-all inline-flex items-center gap-1"
                >
                  {lastMeetSpace.meetingUri} <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </div>
            )}

            {meetRecords !== null && (
              meetRecords.length === 0 ? (
                <p className="text-xs text-purple-300/70">Nu există înregistrări recente de conferințe Meet.</p>
              ) : (
                <ul className="space-y-1 max-h-32 overflow-y-auto text-xs text-purple-200">
                  {meetRecords.map((rec) => (
                    <li key={rec.name} className="p-2 rounded-lg bg-[#120f24] border border-purple-900/40 truncate">
                      {rec.startTime ? new Date(rec.startTime).toLocaleString("ro-RO") : rec.name}
                    </li>
                  ))}
                </ul>
              )
            )}
          </div>

          {/* Google Forms */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-purple-400" aria-hidden="true" />
              <span>Google Forms</span>
            </h4>
            <div className="flex gap-2">
              <input
                type="text"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="Titlu formular nou..."
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
              />
              <button
                type="button"
                disabled={!formTitle.trim()}
                onClick={requestCreateForm}
                className="min-h-[38px] px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold disabled:opacity-40"
              >
                Creează
              </button>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={formIdInput}
                onChange={(e) => setFormIdInput(e.target.value)}
                placeholder="ID Formular pentru răspunsuri..."
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-1.5 text-xs text-white"
              />
              <button
                type="button"
                disabled={!formIdInput.trim() || busyKey === "forms_read"}
                onClick={handleInspectForm}
                className="min-h-[36px] px-3 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 disabled:opacity-40"
              >
                {busyKey === "forms_read" ? "Citesc…" : "Răspunsuri"}
              </button>
            </div>

            {formInspectResult && (
              <div className="p-2.5 rounded-lg bg-[#120f24] border border-purple-900/40 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white truncate">{formInspectResult.form.title}</span>
                  <a
                    href={formInspectResult.form.editUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-purple-300 hover:text-white inline-flex items-center gap-1 shrink-0"
                  >
                    Editează <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <p className="text-purple-300/80">Răspunsuri primite: {formInspectResult.responsesCount}</p>
              </div>
            )}
          </div>

          {/* Google Chat */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-purple-400" aria-hidden="true" />
                <span>Google Chat</span>
              </h4>
              <button
                type="button"
                disabled={busyKey === "chat_list"}
                onClick={loadChatSpaces}
                className="min-h-[36px] px-3 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 disabled:opacity-50"
              >
                {busyKey === "chat_list" ? "Citesc…" : "Listează spații"}
              </button>
            </div>

            {chatConfigNeeded && (
              <div className="p-2.5 rounded-lg bg-amber-950/40 border border-amber-500/30 text-[11px] text-amber-200 space-y-1">
                <p>
                  Google Chat necesită un cont Google Workspace Business/Enterprise și configurarea aplicației Chat în
                  Google Cloud Console.
                </p>
                <a
                  href={GOOGLE_CHAT_CONSOLE_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="underline inline-flex items-center gap-1 font-semibold"
                >
                  Configurează Google Chat API <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}

            {chatSpaces !== null && chatSpaces.length > 0 && (
              <select
                value={chatSpaceName}
                onChange={(e) => setChatSpaceName(e.target.value)}
                aria-label="Spațiu Google Chat"
                className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
              >
                {chatSpaces.map((sp) => (
                  <option key={sp.name} value={sp.name}>
                    {sp.displayName} ({sp.name})
                  </option>
                ))}
              </select>
            )}

            <input
              type="text"
              value={chatSpaceName}
              onChange={(e) => setChatSpaceName(e.target.value)}
              placeholder="Nume spațiu (ex: spaces/AAAA...)"
              className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-1.5 text-xs text-white"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Mesaj pentru Google Chat..."
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-1.5 text-xs text-white"
              />
              <button
                type="button"
                disabled={!chatSpaceName.trim() || !chatText.trim()}
                onClick={requestPostChatMessage}
                className="min-h-[36px] px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold disabled:opacity-40"
              >
                Trimite
              </button>
            </div>
          </div>

          {/* Google Classroom & Keep */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-purple-400" aria-hidden="true" />
                <span>Google Classroom</span>
              </h4>
              <button
                type="button"
                disabled={busyKey === "classroom"}
                onClick={loadClassroomCourses}
                className="min-h-[36px] px-3 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 disabled:opacity-50"
              >
                {busyKey === "classroom" ? "Citesc…" : "Listează cursuri"}
              </button>
            </div>

            {courses !== null && (
              courses.length === 0 ? (
                <p className="text-xs text-purple-300/70">Nu există cursuri active în Google Classroom.</p>
              ) : (
                <ul className="space-y-1 max-h-28 overflow-y-auto text-xs text-purple-100">
                  {courses.map((c) => (
                    <li key={c.id} className="p-2 rounded-lg bg-[#120f24] border border-purple-900/40">
                      • {c.name}
                      {c.section ? ` (${c.section})` : ""}
                    </li>
                  ))}
                </ul>
              )
            )}

            <div className="mt-auto pt-3 border-t border-purple-900/40 flex items-start gap-2.5 text-xs text-purple-300/80">
              <StickyNote className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold text-white">Google Keep (Enterprise)</p>
                <p className="text-[11px] text-purple-300/75 mt-0.5">
                  API-ul oficial Google Keep este restricționat de Google exclusiv la conturi Google Workspace
                  Enterprise cu delegare la nivel de domeniu. Pentru notițe rapide pe conturi personale, poți folosi
                  Google Docs sau Google Tasks de mai sus.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mandatory Confirmation Dialog for Mutating/Destructive Workspace Actions */}
      {pendingAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="workspace-confirm-title"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-[#16122d] border border-purple-500/40 rounded-2xl p-5 shadow-2xl flex flex-col gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-950/60 border border-amber-500/40 flex items-center justify-center text-amber-300 shrink-0">
                <ShieldAlert className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h4 id="workspace-confirm-title" className="text-base font-bold text-white">
                  {pendingAction.title}
                </h4>
                <p className="text-xs text-purple-200/85 mt-1">{pendingAction.description}</p>
              </div>
            </div>

            <ul className="bg-[#120f24] border border-purple-900/50 rounded-xl p-3 space-y-1.5 text-xs text-purple-100">
              {pendingAction.details.map((line, i) => (
                <li key={i} className="break-words">
                  • {line}
                </li>
              ))}
            </ul>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setPendingAction(null)}
                className="min-h-[42px] px-4 rounded-xl border border-purple-700/60 text-xs font-semibold text-purple-200 hover:bg-purple-950/60 disabled:opacity-50"
              >
                Anulează
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={executeConfirmedAction}
                className="min-h-[42px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white flex items-center gap-2 disabled:opacity-50"
              >
                {confirmBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                <span>{pendingAction.confirmLabel}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
