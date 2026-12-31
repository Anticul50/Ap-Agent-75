/**
 * Orchestrator comun pentru uneltele Google, Maps, Charts și Alpha legate de Aura.
 * Folosește exclusiv funcțiile existente (google-contacts, google-workspace-suite,
 * google-maps-shared, alpha-systems API) și respectă strict:
 * - acțiunile de scriere nu rulează fără confirmare;
 * - „Făcut” apare doar după confirmarea Google;
 * - la eroare / lipsă cont, permisiune sau cheie se spune exact ce lipsește;
 * - contactele multiple cer alegerea utilizatorului;
 * - datele se întorc marcate ca date, nu instrucțiuni;
 * - 50 apeluri Maps/zi din conversație și plafonul AI;
 * - cifrele lipsă nu sunt inventate.
 */
import type { AgentAction } from "./agent-types";
import { searchGoogleContacts, createGoogleContact, type ContactItem } from "./google-contacts";
import {
  appendGoogleSheetRow,
  createGoogleDoc,
  createGoogleMeetSpace,
  createWorkspaceTask,
  getDriveFileMeta,
  getGrantedWorkspaceScopes,
  getInMemoryTokenMeta,
  listWorkspaceTasks,
  searchSpreadsheetsByName,
  WorkspaceApiError,
  type WorkspaceDriveFile,
} from "./google-workspace-suite";
import {
  computeMapsRoute,
  consumeMapsConversationCall,
  fetchWeatherForQuery,
  formatDurationRo,
  getMapsApiKey,
  searchMapsPlaces,
  type TravelModeOption,
} from "./google-maps-shared";

export interface NormalizedMonteCarloOption {
  label: string;
  winProbability: number;
  winPayoff: number;
  lossPayoff: number;
}

export function validateExplicitMonteCarloOptions(
  rawOptions: unknown
): { ok: true; options: NormalizedMonteCarloOption[] } | { ok: false; missingMessage: string } {
  if (!Array.isArray(rawOptions) || rawOptions.length < 2) {
    return {
      ok: false,
      missingMessage:
        "Pentru compararea opțiunilor (Monte Carlo) am nevoie de cel puțin 2 opțiuni cu cifre reale spuse de tine: nume, șansă de câștig (%), câștig în caz de succes și pierdere/cost în caz de eșec. Spune-mi aceste cifre, nu le inventez.",
    };
  }

  const normalized: NormalizedMonteCarloOption[] = [];
  for (let i = 0; i < Math.min(rawOptions.length, 10); i++) {
    const opt = rawOptions[i] as Record<string, unknown> | null | undefined;
    const label = String(opt?.label || "").trim() || `Opțiunea ${i + 1}`;
    const missing: string[] = [];

    const hasProb = opt?.winProbability !== undefined && opt?.winProbability !== null && String(opt.winProbability).trim() !== "";
    const hasWin = opt?.winPayoff !== undefined && opt?.winPayoff !== null && String(opt.winPayoff).trim() !== "";
    const hasLoss = opt?.lossPayoff !== undefined && opt?.lossPayoff !== null && String(opt.lossPayoff).trim() !== "";

    if (!hasProb) missing.push("șansa de câștig (%)");
    if (!hasWin) missing.push("câștigul în caz de succes");
    if (!hasLoss) missing.push("pierderea/costul în caz de eșec");

    if (missing.length > 0) {
      return {
        ok: false,
        missingMessage: `Pentru „${label}” îmi lipsesc cifre de la tine (${missing.join(", ")}). Spune-mi-le ca să rulez simularea, nu inventez numere.`,
      };
    }

    const rawProbInput =
      typeof opt!.winProbability === "string"
        ? opt!.winProbability.trim().replace(/%$/, "").replace(",", ".")
        : opt!.winProbability;
    const winProbability = Number(rawProbInput);
    const winPayoff = Number(opt!.winPayoff);
    const lossPayoff = Number(opt!.lossPayoff);

    if (!Number.isFinite(winProbability) || winProbability < 0 || winProbability > 100) {
      return {
        ok: false,
        missingMessage: `Șansa pentru „${label}” trebuie să fie un procent între 0 și 100 (1 înseamnă 1%, 0,5 înseamnă 0,5%). Care este șansa exactă?`,
      };
    }
    if (!Number.isFinite(winPayoff) || !Number.isFinite(lossPayoff)) {
      return {
        ok: false,
        missingMessage: `Valorile pentru „${label}” trebuie să fie numere reale. Ce sume vrei să folosesc?`,
      };
    }

    normalized.push({ label, winProbability, winPayoff, lossPayoff });
  }

  return { ok: true, options: normalized };
}

export function formatGoogleToolError(
  err: unknown,
  serviceName: string,
  requiredScope?: string
): string {
  const status = err instanceof WorkspaceApiError ? err.status : undefined;
  const msg = err instanceof Error ? err.message : String(err || "eroare necunoscută");

  if (
    status === 401 ||
    /lipsește contul|nu ești conectat|sesiunea google.*expirat|nu este activă/i.test(msg)
  ) {
    return `Lipsește contul Google activ pentru ${serviceName}. Conectează-te din Integrări → Google Workspace.`;
  }
  if (
    status === 403 ||
    /ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient.*scope|permisiun/i.test(msg)
  ) {
    if (/has not been used|is disabled|SERVICE_DISABLED|accessNotConfigured/i.test(msg)) {
      return `Serviciul ${serviceName} nu este activat în proiectul Google Cloud.`;
    }
    if (requiredScope === "https://www.googleapis.com/auth/contacts") {
      return `Lipsește permisiunea necesară în contul Google pentru ${serviceName} (${requiredScope}). Contul Google este conectat fără această permisiune și trebuie reconectat din Integrări → Google Workspace.`;
    }
    return `Lipsește permisiunea necesară în contul Google pentru ${serviceName}${requiredScope ? ` (${requiredScope})` : ""}. Reconectează contul din Integrări → Google Workspace.`;
  }
  return msg;
}

export interface AuraReadToolOutcome {
  kind: "data" | "ambiguous" | "empty" | "missing_input" | "error";
  tag: string;
  summary: string;
  dataText?: string;
  directMessage?: string;
}

export interface AuraGoogleToolDeps {
  hasGoogleToken?: () => boolean;
  hasContactWriteScope?: () => boolean;
  searchContacts?: (query: string, max?: number) => Promise<ContactItem[]>;
  listTasks?: () => Promise<Array<{ id: string; title: string; status: string; due?: string; notes?: string }>>;
  createMeet?: () => Promise<{ name: string; meetingUri: string; meetingCode: string }>;
  createTask?: (title: string, notes?: string) => Promise<{ id: string; title: string }>;
  createContact?: (input: { name: string; email?: string; phone?: string }) => Promise<{ ok: boolean; resourceName?: string; error?: string }>;
  appendSheet?: (spreadsheetId: string, range: string, rowValues: string[]) => Promise<{ updatedRange?: string }>;
  searchSpreadsheets?: (query: string, pageSize?: number) => Promise<WorkspaceDriveFile[]>;
  getDriveFileMeta?: (fileId: string) => Promise<WorkspaceDriveFile | null>;
  createDoc?: (title: string, initialText?: string) => Promise<{ documentId: string; title: string; url: string }>;
  mapsApiKey?: string;
  consumeMapsQuota?: () => { allowed: boolean; used: number; remaining: number; limit: number };
  fetchWeather?: (apiKey: string, locationQuery?: string) => ReturnType<typeof fetchWeatherForQuery>;
  computeRoute?: (apiKey: string, input: { origin: string; destination: string; travelMode?: TravelModeOption }) => ReturnType<typeof computeMapsRoute>;
  searchPlaces?: (apiKey: string, query: string, max?: number) => ReturnType<typeof searchMapsPlaces>;
  fetchJson?: (url: string, init?: RequestInit) => Promise<{ ok: boolean; status: number; data: any }>;
}

async function defaultFetchJson(url: string, init?: RequestInit) {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export async function runAuraReadTool(
  act: AgentAction,
  deps: AuraGoogleToolDeps = {}
): Promise<AuraReadToolOutcome> {
  const hasGoogleToken = deps.hasGoogleToken ?? (() => Boolean(getInMemoryTokenMeta().token));
  const fetchJson = deps.fetchJson ?? defaultFetchJson;

  if (act.type === "contact_find") {
    const q = String(act.query || act.title || act.value || "").trim();
    if (!q) {
      return {
        kind: "missing_input",
        tag: "Google Contacts",
        summary: "Ce nume, e-mail sau telefon să caut în Google Contacts?",
        directMessage: "Ce nume, e-mail sau telefon să caut în Google Contacts?",
      };
    }
    if (!hasGoogleToken()) {
      return {
        kind: "error",
        tag: "Google Contacts",
        summary: "Lipsește contul Google activ pentru Google Contacts. Conectează-te din Integrări → Google Workspace.",
      };
    }
    try {
      const search = deps.searchContacts ?? searchGoogleContacts;
      const contacts = await search(q, 10);
      if (contacts.length === 0) {
        return {
          kind: "empty",
          tag: "Google Contacts",
          summary: `Nu am găsit niciun contact în Google Contacts pentru „${q}”.`,
          directMessage: `Nu am găsit niciun contact în Google Contacts pentru „${q}”.`,
        };
      }
      if (contacts.length > 1) {
        const list = contacts
          .slice(0, 6)
          .map(
            (c, idx) =>
              `${idx + 1}. ${c.name}${c.email ? ` — ${c.email}` : ""}${c.phone ? ` — ${c.phone}` : ""}`
          )
          .join("\n");
        return {
          kind: "ambiguous",
          tag: "Google Contacts",
          summary: `Am găsit ${contacts.length} contacte pentru „${q}”. Care dintre ele este cel potrivit?`,
          dataText: list,
          directMessage: `Am găsit ${contacts.length} contacte pentru „${q}”:\n${list}\n\nCare dintre ele este cel potrivit?`,
        };
      }
      const c = contacts[0]!;
      return {
        kind: "data",
        tag: "Google Contacts",
        summary: `Am găsit contactul „${c.name}” în Google Contacts.`,
        dataText: `Nume: ${c.name}${c.email ? `\nE-mail: ${c.email}` : ""}${c.phone ? `\nTelefon: ${c.phone}` : ""}`,
      };
    } catch (err) {
      return {
        kind: "error",
        tag: "Google Contacts",
        summary: formatGoogleToolError(err, "Google Contacts", "https://www.googleapis.com/auth/contacts.readonly"),
      };
    }
  }

  if (act.type === "gtask_list") {
    if (!hasGoogleToken()) {
      return {
        kind: "error",
        tag: "Google Tasks",
        summary: "Lipsește contul Google activ pentru Google Tasks. Conectează-te din Integrări → Google Workspace.",
      };
    }
    try {
      const list = deps.listTasks ?? listWorkspaceTasks;
      const items = await list();
      if (items.length === 0) {
        return {
          kind: "empty",
          tag: "Google Tasks",
          summary: "Nu ai nicio sarcină deschisă în Google Tasks.",
          directMessage: "Nu ai nicio sarcină deschisă în Google Tasks.",
        };
      }
      const lines = items
        .slice(0, 15)
        .map((t, i) => `${i + 1}. ${t.title}${t.due ? ` (termen: ${t.due.slice(0, 10)})` : ""}${t.notes ? ` — ${t.notes.slice(0, 80)}` : ""}`)
        .join("\n");
      return {
        kind: "data",
        tag: "Google Tasks",
        summary: `Am citit ${items.length} sarcini din Google Tasks.`,
        dataText: lines,
      };
    } catch (err) {
      return {
        kind: "error",
        tag: "Google Tasks",
        summary: formatGoogleToolError(err, "Google Tasks", "https://www.googleapis.com/auth/tasks"),
      };
    }
  }

  if (act.type === "maps_weather" || act.type === "maps_route" || act.type === "maps_place") {
    const key = getMapsApiKey(deps.mapsApiKey);
    if (!key) {
      return {
        kind: "error",
        tag: "Google Maps",
        summary: "Lipsește cheia Google Maps API (VITE_GOOGLE_MAPS_API_KEY).",
      };
    }

    // Validăm parametrii obligatorii înainte să consumăm cota zilnică
    if (act.type === "maps_route") {
      const origin = String(act.origin || "").trim();
      const destination = String(act.destination || act.location || act.query || "").trim();
      if (!origin || !destination) {
        return {
          kind: "missing_input",
          tag: "Google Maps Routes",
          summary: "Pentru calculul rutei îmi trebuie punctul de plecare și destinația.",
          directMessage: "Pentru a calcula ruta îmi trebuie punctul de plecare și destinația.",
        };
      }
    }
    if (act.type === "maps_place") {
      const q = String(act.query || act.location || act.title || act.value || "").trim();
      if (!q) {
        return {
          kind: "missing_input",
          tag: "Google Maps Places",
          summary: "Ce loc sau adresă să caut în Google Maps?",
          directMessage: "Ce loc sau adresă să caut în Google Maps?",
        };
      }
    }

    const quota = (deps.consumeMapsQuota ?? (() => consumeMapsConversationCall()))();
    if (!quota.allowed) {
      return {
        kind: "error",
        tag: "Google Maps",
        summary: `Ai atins limita de ${quota.limit} de apeluri Google Maps pe zi din conversație (${quota.used}/${quota.limit}). Poți încerca mâine sau din Integrări → Google Maps Platform.`,
      };
    }

    try {
      if (act.type === "maps_weather") {
        const q = String(act.location || act.query || act.value || act.title || "").trim();
        const weatherFn = deps.fetchWeather ?? fetchWeatherForQuery;
        const res = await weatherFn(key, q);
        const w = res.weather;
        const details = [
          `Localitate: ${res.placeName}`,
          typeof w.tempC === "number" ? `Temperatură: ${Math.round(w.tempC)}°C` : "",
          typeof w.feelsLikeC === "number" ? `Resimțită: ${Math.round(w.feelsLikeC)}°C` : "",
          w.description ? `Condiții: ${w.description}` : "",
          typeof w.humidity === "number" ? `Umiditate: ${w.humidity}%` : "",
          typeof w.windKmh === "number" ? `Vânt: ${Math.round(w.windKmh)} km/h` : "",
          typeof w.uvIndex === "number" ? `Indice UV: ${w.uvIndex}` : "",
        ]
          .filter(Boolean)
          .join("\n");
        return {
          kind: "data",
          tag: "Google Maps Weather",
          summary: `Date meteo reale din Google Maps pentru ${res.placeName} (${quota.used}/${quota.limit} azi).`,
          dataText: details,
        };
      }

      if (act.type === "maps_route") {
        const origin = String(act.origin || "").trim();
        const destination = String(act.destination || act.location || act.query || "").trim();
        const routeFn = deps.computeRoute ?? computeMapsRoute;
        const r = await routeFn(key, {
          origin,
          destination,
          travelMode: act.travelMode || "DRIVING",
        });
        const distKm = (r.distanceMeters / 1000).toFixed(1);
        const dur = formatDurationRo(r.durationMillis);
        return {
          kind: "data",
          tag: "Google Maps Routes",
          summary: `Traseu calculat de la ${origin} la ${destination}: ${distKm} km, ${dur} (${quota.used}/${quota.limit} azi).`,
          dataText: `Plecare: ${origin}\nDestinație: ${destination}\nMod: ${r.travelMode || "DRIVING"}\nDistanță: ${distKm} km (${r.distanceMeters} m)\nDurată estimată: ${dur}`,
        };
      }

      // maps_place
      const q = String(act.query || act.location || act.title || act.value || "").trim();
      const placesFn = deps.searchPlaces ?? searchMapsPlaces;
      const places = await placesFn(key, q, 5);
      if (places.length === 0) {
        return {
          kind: "empty",
          tag: "Google Maps Places",
          summary: `Nu am găsit niciun loc în Google Maps pentru „${q}”.`,
          directMessage: `Nu am găsit niciun loc în Google Maps pentru „${q}”.`,
        };
      }
      const lines = places
        .map(
          (p, i) =>
            `${i + 1}. ${p.name}${p.address ? ` — ${p.address}` : ""}${typeof p.rating === "number" ? ` (evaluare ${p.rating.toFixed(1)}/5${p.userRatingCount ? `, ${p.userRatingCount} recenzii` : ""})` : ""}${p.googleMapsUri ? ` ${p.googleMapsUri}` : ""}`
        )
        .join("\n");
      return {
        kind: "data",
        tag: "Google Maps Places",
        summary: `Am găsit ${places.length} locuri în Google Maps pentru „${q}” (${quota.used}/${quota.limit} azi).`,
        dataText: lines,
      };
    } catch (err: any) {
      return {
        kind: "error",
        tag: "Google Maps",
        summary: err?.message || "Eroare la consultarea Google Maps.",
      };
    }
  }

  if (act.type === "options_compare") {
    const check = validateExplicitMonteCarloOptions(act.options);
    if (!check.ok) {
      return {
        kind: "missing_input",
        tag: "AlphaGo Monte Carlo",
        summary: check.missingMessage,
        directMessage: check.missingMessage,
      };
    }
    try {
      const resp = await fetchJson("/api/integrations/alpha/alphago", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          options: check.options,
          iterations: Number(act.iterations) || 5000,
        }),
      });
      if (!resp.ok || !resp.data?.ok || !resp.data?.result) {
        return {
          kind: "error",
          tag: "AlphaGo Monte Carlo",
          summary: resp.data?.error || `Eroare HTTP ${resp.status} la simularea Monte Carlo.`,
        };
      }
      const r = resp.data.result;
      const lines = [
        r.analysis,
        ...(Array.isArray(r.structuredSteps) ? r.structuredSteps : []),
      ]
        .filter(Boolean)
        .join("\n");
      return {
        kind: "data",
        tag: "AlphaGo Monte Carlo",
        summary: `Simulare Monte Carlo finalizată (${r.monteCarlo?.iterations || 5000} iterații).`,
        dataText: lines,
      };
    } catch (err: any) {
      return {
        kind: "error",
        tag: "AlphaGo Monte Carlo",
        summary: err?.message || "Nu am putut rula simularea Monte Carlo.",
      };
    }
  }

  if (act.type === "plan_improve") {
    const goal = String(act.value || act.title || "").trim();
    if (!goal) {
      return {
        kind: "missing_input",
        tag: "AlphaZero",
        summary: "Descrie obiectivul sau planul pe care vrei să-l îmbunătățesc în 3 runde.",
        directMessage: "Descrie obiectivul sau planul pe care vrei să-l îmbunătățesc în 3 runde.",
      };
    }
    try {
      const resp = await fetchJson("/api/integrations/alpha/alphazero", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskDescription: goal }),
      });
      if (!resp.ok || !resp.data?.ok || !resp.data?.result) {
        return {
          kind: "error",
          tag: "AlphaZero",
          summary:
            resp.data?.error ||
            (resp.status === 429
              ? "S-a atins plafonul de cost AI pentru planificarea iterativă."
              : `Eroare HTTP ${resp.status} la rularea AlphaZero.`),
        };
      }
      const r = resp.data.result;
      const roundsSummary = Array.isArray(r.alphaZeroRounds)
        ? r.alphaZeroRounds
            .map((rd: any) => `Runda ${rd.round} — Plan:\n${rd.plan}\nCritică:\n${rd.critique}`)
            .join("\n\n")
        : r.analysis || "";
      return {
        kind: "data",
        tag: "AlphaZero (3 runde)",
        summary: `Plan îmbunătățit în 3 runde pentru „${goal.slice(0, 80)}”.`,
        dataText: String(roundsSummary).slice(0, 6000),
      };
    } catch (err: any) {
      return {
        kind: "error",
        tag: "AlphaZero",
        summary: err?.message || "Nu am putut rula planificarea iterativă AlphaZero.",
      };
    }
  }

  return {
    kind: "error",
    tag: "Acțiune",
    summary: `Acțiune nesuportată pentru citire/calcul: ${act.type}`,
  };
}

export function runConfirmedGoogleWriteAction(
  act: AgentAction,
  deps: AuraGoogleToolDeps = {}
): {
  work: Promise<string>;
  pendingLabel: string;
  failedPrefix: string;
  journalKey: string;
  journalDetail: string;
} {
  const hasGoogleToken = deps.hasGoogleToken ?? (() => Boolean(getInMemoryTokenMeta().token));

  if (act.type === "meet_create") {
    const label = String(act.title || "ședință Google Meet").trim();
    const createMeet = deps.createMeet ?? createGoogleMeetSpace;
    const work = (async () => {
      if (!hasGoogleToken()) {
        throw new WorkspaceApiError("Nu ești conectat la Google.", 401);
      }
      const space = await createMeet();
      const uri = space.meetingUri || (space.meetingCode ? `cod ${space.meetingCode}` : space.name);
      if (!uri) throw new Error("Google Meet nu a returnat adresa ședinței.");
      return `Făcut: am creat ședința Google Meet (${uri})`;
    })().catch((err) => {
      throw new Error(
        formatGoogleToolError(err, "Google Meet", "https://www.googleapis.com/auth/meetings.space.created")
      );
    });
    return {
      work,
      pendingLabel: `Creez ședința Google Meet (${label})`,
      failedPrefix: "Nu am putut crea ședința Google Meet",
      journalKey: "google_meet_create",
      journalDetail: label,
    };
  }

  if (act.type === "gtask_add") {
    const title = String(act.title || act.value || "").trim();
    const notes = typeof act.note === "string" ? act.note : typeof act.description === "string" ? act.description : undefined;
    const createTask = deps.createTask ?? createWorkspaceTask;
    const work = (async () => {
      if (!title) throw new Error("Lipsește titlul sarcinii pentru Google Tasks.");
      if (!hasGoogleToken()) throw new WorkspaceApiError("Nu ești conectat la Google.", 401);
      const created = await createTask(title, notes);
      if (!created?.id) throw new Error("Google Tasks nu a confirmat crearea sarcinii.");
      return `Făcut: am adăugat sarcina „${created.title}” în Google Tasks`;
    })().catch((err) => {
      throw new Error(formatGoogleToolError(err, "Google Tasks", "https://www.googleapis.com/auth/tasks"));
    });
    return {
      work,
      pendingLabel: `Adaug în Google Tasks: ${title || "sarcină"}`,
      failedPrefix: "Nu am putut adăuga în Google Tasks",
      journalKey: "google_tasks_add",
      journalDetail: title || "sarcină",
    };
  }

  if (act.type === "contact_add") {
    const name = String(act.title || act.to || "").trim();
    const email = act.email ? String(act.email).trim() : undefined;
    const phone = act.phone ? String(act.phone).trim() : undefined;
    const createContact = deps.createContact ?? createGoogleContact;
    const checkContactWriteScope =
      deps.hasContactWriteScope ??
      (deps.createContact
        ? () => true
        : () => {
            const granted = getGrantedWorkspaceScopes();
            if (!granted) return true;
            return granted.has("https://www.googleapis.com/auth/contacts");
          });
    const work = (async () => {
      if (!name) throw new Error("Lipsește numele contactului.");
      if (!hasGoogleToken()) throw new WorkspaceApiError("Nu ești conectat la Google.", 401);
      if (!checkContactWriteScope()) {
        throw new WorkspaceApiError("ACCESS_TOKEN_SCOPE_INSUFFICIENT", 403);
      }
      const res = await createContact({ name, email, phone });
      if (!res?.ok) {
        throw new Error(res?.error || "Google Contacts nu a confirmat salvarea contactului.");
      }
      return `Făcut: am adăugat contactul „${name}” în Google Contacts`;
    })().catch((err) => {
      throw new Error(formatGoogleToolError(err, "Google Contacts (scriere)", "https://www.googleapis.com/auth/contacts"));
    });
    return {
      work,
      pendingLabel: `Adaug contactul în Google Contacts: ${name || "contact"}`,
      failedPrefix: "Nu am putut adăuga contactul în Google Contacts",
      journalKey: "google_contacts_add",
      journalDetail: name || "contact",
    };
  }

  if (act.type === "sheet_add_row") {
    const spreadsheetId = String(act.spreadsheetId || act.key || "").trim();
    const sheetName = String(act.title || act.query || spreadsheetId || "Google Sheets").trim();
    const range = String(act.range || "A1").trim();
    const values = extractSheetRowValues(act);
    const valuesText = values.join(" | ");
    const appendSheet = deps.appendSheet ?? appendGoogleSheetRow;
    const work = (async () => {
      if (!spreadsheetId) {
        throw new Error("Nu am identificat foaia Google Sheets în Drive. Spune-mi numele foii.");
      }
      if (values.length === 0) throw new Error("Lipsesc valorile rândului de adăugat în Google Sheets.");
      if (!hasGoogleToken()) throw new WorkspaceApiError("Nu ești conectat la Google.", 401);
      const res = await appendSheet(spreadsheetId, range, values);
      return `Făcut: am adăugat în foaia „${sheetName}” rândul [${valuesText}] (${res.updatedRange || range})`;
    })().catch((err) => {
      throw new Error(formatGoogleToolError(err, "Google Sheets", "https://www.googleapis.com/auth/spreadsheets"));
    });
    return {
      work,
      pendingLabel: `Adaug rând în „${sheetName}”: [${valuesText}]`,
      failedPrefix: "Nu am putut scrie în Google Sheets",
      journalKey: "google_sheets_append",
      journalDetail: `${sheetName} (${spreadsheetId}) @ ${range}: [${valuesText}]`,
    };
  }

  // doc_create
  const title = String(act.title || "").trim() || "Document AURA";
  const initialText = typeof act.value === "string" ? act.value : typeof act.note === "string" ? act.note : undefined;
  const createDoc = deps.createDoc ?? createGoogleDoc;
  const work = (async () => {
    if (!hasGoogleToken()) throw new WorkspaceApiError("Nu ești conectat la Google.", 401);
    const created = await createDoc(title, initialText);
    if (!created?.documentId) throw new Error("Google Docs nu a confirmat crearea documentului.");
    return `Făcut: am creat documentul Google Docs „${created.title}” (${created.url})`;
  })().catch((err) => {
    throw new Error(formatGoogleToolError(err, "Google Docs", "https://www.googleapis.com/auth/documents"));
  });
  return {
    work,
    pendingLabel: `Creez documentul Google Docs: ${title}`,
    failedPrefix: "Nu am putut crea documentul Google Docs",
    journalKey: "google_docs_create",
    journalDetail: title,
  };
}

export function extractSheetRowValues(act: AgentAction): string[] {
  if (Array.isArray(act.values)) {
    return act.values.map((v) => String(v));
  }
  if (typeof act.value === "string" && act.value.trim()) {
    return act.value.split("|").map((s) => s.trim());
  }
  return [];
}

export type SheetPrepareOutcome =
  | { status: "ready"; action: AgentAction }
  | { status: "ambiguous"; message: string; matches: WorkspaceDriveFile[] }
  | { status: "error"; message: string };

/**
 * Pregătește acțiunea `sheet_add_row`:
 * - validează că există valori exacte de scris;
 * - dacă lipsește `spreadsheetId`, caută foaia după nume în Google Drive;
 * - dacă găsește mai multe foi, cere alegerea utilizatorului fără să ghicească;
 * - nu cere niciodată ID-ul foii utilizatorului.
 */
export async function prepareSheetAddRowAction(
  act: AgentAction,
  deps: AuraGoogleToolDeps = {}
): Promise<SheetPrepareOutcome> {
  const rowValues = extractSheetRowValues(act);
  if (rowValues.length === 0) {
    return {
      status: "error",
      message: "Lipsesc valorile exacte care trebuie scrise în foaia Google Sheets.",
    };
  }

  const existingId = String(act.spreadsheetId || act.key || "").trim();
  const rawName = String(act.title || act.query || "").trim();
  const hasGoogleToken = deps.hasGoogleToken ?? (() => Boolean(getInMemoryTokenMeta().token));

  if (existingId) {
    let resolvedTitle = rawName;
    if (!resolvedTitle && hasGoogleToken()) {
      const getMeta = deps.getDriveFileMeta ?? getDriveFileMeta;
      const meta = await getMeta(existingId).catch(() => null);
      if (meta?.name) resolvedTitle = meta.name;
    }
    return {
      status: "ready",
      action: {
        ...act,
        spreadsheetId: existingId,
        title: resolvedTitle || existingId,
        values: rowValues,
        range: String(act.range || "A1").trim(),
      },
    };
  }

  if (!rawName) {
    return {
      status: "error",
      message: "Spune-mi numele foii Google Sheets în care vrei să adaug rândul.",
    };
  }

  if (!hasGoogleToken()) {
    return {
      status: "error",
      message: "Lipsește contul Google activ pentru Google Drive și Sheets. Conectează-te din Integrări → Google Workspace.",
    };
  }

  try {
    const searchSheets = deps.searchSpreadsheets ?? searchSpreadsheetsByName;
    const matches = await searchSheets(rawName, 8);
    if (matches.length === 0) {
      return {
        status: "error",
        message: `Nu am găsit nicio foaie Google Sheets cu numele „${rawName}” în Google Drive.`,
      };
    }
    if (matches.length > 1) {
      const list = matches
        .slice(0, 6)
        .map(
          (f, idx) =>
            `${idx + 1}. ${f.name}${f.modifiedTime ? ` (modificat ${f.modifiedTime.slice(0, 10)})` : ""}`
        )
        .join("\n");
      return {
        status: "ambiguous",
        matches,
        message: `Am găsit ${matches.length} foi Google Sheets pentru „${rawName}”:\n${list}\n\nCare dintre ele este cea potrivită?`,
      };
    }
    const chosen = matches[0]!;
    return {
      status: "ready",
      action: {
        ...act,
        spreadsheetId: chosen.id,
        title: chosen.name,
        values: rowValues,
        range: String(act.range || "A1").trim(),
      },
    };
  } catch (err) {
    return {
      status: "error",
      message: formatGoogleToolError(err, "Google Drive / Sheets", "https://www.googleapis.com/auth/drive.readonly"),
    };
  }
}

/** Acțiunile de citire, calcul și pregătire care nu trebuie re-executate într-o buclă după un mesaj cu date interne. */
export const READ_COMPUTE_ACTION_TYPES: ReadonlySet<string> = new Set([
  "contact_find",
  "gtask_list",
  "maps_weather",
  "maps_route",
  "maps_place",
  "options_compare",
  "plan_improve",
  "photo_describe",
  "document_scan",
  "photo_pick",
  "decision_check",
  "protein_find",
  "briefing_read",
  "report_make",
  "campaign_draft",
  "efactura_list",
  "jules_preview",
  "history_search",
  "sport_read",
  "python_run",
]);

export function isInternalDataContextMessage(text: string): boolean {
  const trimmed = String(text || "").trimStart();
  return /^\[Date\b/i.test(trimmed) || /^\[Drive\]/i.test(trimmed);
}

export function formatAuraToolStatusLine(tagOrLabel: string): string {
  const clean = String(tagOrLabel || "").trim();
  if (!clean) return "Am citit datele cerute.";
  if (/^Google Contacts$/i.test(clean)) return "Am citit din Google Contacts";
  if (/^Google Tasks$/i.test(clean)) return "Am citit din Google Tasks";
  if (/^Google Maps Weather$/i.test(clean)) return "Am citit vremea din Google Maps";
  if (/^Google Maps Routes$/i.test(clean)) return "Am calculat ruta în Google Maps";
  if (/^Google Maps Places$/i.test(clean)) return "Am căutat locuri în Google Maps";
  if (/^AlphaGo Monte Carlo$/i.test(clean)) return "Am calculat simularea Monte Carlo";
  if (/^AlphaZero/i.test(clean)) return "Am pregătit planul în AlphaZero";
  if (/^Google Drive/i.test(clean)) return "Am citit din Google Drive";
  if (/^Lookout/i.test(clean)) return "Am analizat poza atașată";
  if (/^Document OCR/i.test(clean)) return "Am scanat documentul atașat";
  if (/^Decizii/i.test(clean)) return "Am evaluat decizia";
  if (/^AlphaFold/i.test(clean)) return "Am citit structura din AlphaFold";
  if (/^Briefing executiv/i.test(clean)) return "Am citit briefingul executiv";
  if (/^Raport ciornă/i.test(clean)) return "Am generat ciorna raportului";
  if (/^Campanie ciornă/i.test(clean)) return "Am generat ciorna campaniei";
  if (/^e-Factura/i.test(clean)) return "Am citit din e-Factura";
  if (/^Jules Preview/i.test(clean)) return "Am pregătit previzualizarea în Jules";
  return `Am citit din ${clean}`;
}

function canonicalizeValue(val: unknown): unknown {
  if (val === null || typeof val !== "object") return val;
  if (Array.isArray(val)) return val.map(canonicalizeValue);
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(val as Record<string, unknown>).sort()) {
    const v = (val as Record<string, unknown>)[key];
    if (v !== undefined) out[key] = canonicalizeValue(v);
  }
  return out;
}

export function canonicalActionSignature(act: AgentAction): string {
  return JSON.stringify(canonicalizeValue(act));
}

export interface AuraActionGuardResult {
  allowed: AgentAction[];
  blockedLoop: AgentAction[];
  skippedDuplicate: AgentAction[];
}

export const REPEATED_ACTION_NOTICE =
  "Am făcut asta acum câteva secunde. Spune «din nou» dacă vrei să repet.";

export function isRepeatUtterance(text: string): boolean {
  const norm = String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /^(?:(?:fa|executa|incearca|repeta|ruleaza)\s+)?din nou$/.test(norm);
}

export function createAuraActionGuard(dedupeWindowMs = 30_000) {
  const recentRuns = new Map<string, number>();
  let lastSkipped: Array<{ action: AgentAction; at: number }> = [];

  const pruneSkipped = (now: number) => {
    lastSkipped = lastSkipped.filter((entry) => now - entry.at < Math.max(dedupeWindowMs, 60_000));
  };

  return {
    filterActions(
      actions: AgentAction[],
      opts: { fromInternalData?: boolean; isVoice?: boolean; forceRepeat?: boolean; nowMs?: number } = {}
    ): AuraActionGuardResult {
      const now = opts.nowMs ?? Date.now();
      for (const [sig, ts] of recentRuns.entries()) {
        if (now - ts >= dedupeWindowMs) recentRuns.delete(sig);
      }
      pruneSkipped(now);

      const allowed: AgentAction[] = [];
      const blockedLoop: AgentAction[] = [];
      const skippedDuplicate: AgentAction[] = [];

      for (const act of actions || []) {
        const type = String(act?.type || "");
        if (opts.fromInternalData && READ_COMPUTE_ACTION_TYPES.has(type)) {
          blockedLoop.push(act);
          continue;
        }
        // Datele citite dintr-o unealtă externă nu pot porni altă unealtă externă.
        if (opts.fromInternalData && (type === "mcp_call" || type === "discussion" || type === "teach_run" || type === "skill_learn" || type === "phone_reply" || type === "voice_owner" || type === "phone_use" || type === "device_send" || type === "autonomy_set" || type === "thing_add" || type === "thing_delete" || type === "screen_make" || type === "self_heal_analyze")) {
          blockedLoop.push(act);
          continue;
        }
        const repeatable = type.startsWith("phone_") || type === "ui_set" || type === "video_control" || type === "undo_last" || type === "timer_read" || type === "timer_stop"; // „anulează” spus de două ori = două acțiuni
        const shouldDedupe = !repeatable && (opts.isVoice || READ_COMPUTE_ACTION_TYPES.has(type));
        if (shouldDedupe) {
          const sig = canonicalActionSignature(act);
          const prevAt = recentRuns.get(sig);
          if (!opts.forceRepeat && typeof prevAt === "number" && now - prevAt < dedupeWindowMs) {
            skippedDuplicate.push(act);
            continue;
          }
          recentRuns.set(sig, now);
        }
        allowed.push(act);
      }

      if (skippedDuplicate.length > 0) {
        lastSkipped = skippedDuplicate.map((action) => ({ action, at: now }));
      }

      return { allowed, blockedLoop, skippedDuplicate };
    },
    hasSkippedActions(nowMs = Date.now()): boolean {
      pruneSkipped(nowMs);
      return lastSkipped.length > 0;
    },
    consumeSkippedActions(nowMs = Date.now()): AgentAction[] {
      pruneSkipped(nowMs);
      const out = lastSkipped.map((entry) => entry.action);
      lastSkipped = [];
      return out;
    },
    reset() {
      recentRuns.clear();
      lastSkipped = [];
    },
  };
}

export interface InternalDataTurnPolicyResult<T extends { role: "user" | "model"; text: string }> {
  isInternal: boolean;
  visibleMessagesToAppend: T[];
  apiHistory: Array<{ role: "user" | "model"; text: string }>;
  learnInMemory: boolean;
  suppressReadCompute: boolean;
  statusLine?: string;
}

export function applyInternalDataMessageTurnPolicy<
  T extends { role: "user" | "model"; text: string }
>(input: {
  cleanText: string;
  userMessageForVisibleChat: T;
  existingMessages: T[];
  internalStatusLine?: string;
}): InternalDataTurnPolicyResult<T> {
  const isInternal =
    isInternalDataContextMessage(input.cleanText) || Boolean(input.internalStatusLine?.trim());

  if (!isInternal) {
    return {
      isInternal: false,
      visibleMessagesToAppend: [input.userMessageForVisibleChat],
      apiHistory: [...input.existingMessages, input.userMessageForVisibleChat]
        .slice(-30)
        .map((m) => ({ role: m.role, text: m.text })),
      learnInMemory: true,
      suppressReadCompute: false,
    };
  }

  return {
    isInternal: true,
    visibleMessagesToAppend: [],
    apiHistory: [
      ...input.existingMessages.map((m) => ({ role: m.role, text: m.text })),
      { role: "user" as const, text: input.cleanText },
    ].slice(-30),
    learnInMemory: false,
    suppressReadCompute: true,
    statusLine: input.internalStatusLine?.trim() || undefined,
  };
}
