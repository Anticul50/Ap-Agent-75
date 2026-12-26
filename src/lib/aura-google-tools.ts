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
  getInMemoryTokenMeta,
  listWorkspaceTasks,
  WorkspaceApiError,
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

    const rawProb = Number(opt!.winProbability);
    const winProbability = rawProb > 1 && rawProb <= 100 ? rawProb / 100 : rawProb;
    const winPayoff = Number(opt!.winPayoff);
    const lossPayoff = Number(opt!.lossPayoff);

    if (!Number.isFinite(winProbability) || winProbability < 0 || winProbability > 1) {
      return {
        ok: false,
        missingMessage: `Șansa pentru „${label}” trebuie să fie între 0 și 100% (sau 0–1). Care este șansa exactă?`,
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
    return `Lipsește permisiunea necesară în contul Google pentru ${serviceName}${requiredScope ? ` (${requiredScope})` : ""}. Reconectează contul din Google Workspace.`;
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
  searchContacts?: (query: string, max?: number) => Promise<ContactItem[]>;
  listTasks?: () => Promise<Array<{ id: string; title: string; status: string; due?: string; notes?: string }>>;
  createMeet?: () => Promise<{ name: string; meetingUri: string; meetingCode: string }>;
  createTask?: (title: string, notes?: string) => Promise<{ id: string; title: string }>;
  createContact?: (input: { name: string; email?: string; phone?: string }) => Promise<{ ok: boolean; resourceName?: string; error?: string }>;
  appendSheet?: (spreadsheetId: string, range: string, rowValues: string[]) => Promise<{ updatedRange?: string }>;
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
    const work = (async () => {
      if (!name) throw new Error("Lipsește numele contactului.");
      if (!hasGoogleToken()) throw new WorkspaceApiError("Nu ești conectat la Google.", 401);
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
    const range = String(act.range || "A1").trim();
    const values = Array.isArray(act.values)
      ? act.values.map((v) => String(v))
      : typeof act.value === "string" && act.value.trim()
        ? act.value.split("|").map((s) => s.trim())
        : [];
    const appendSheet = deps.appendSheet ?? appendGoogleSheetRow;
    const work = (async () => {
      if (!spreadsheetId) throw new Error("Lipsește ID-ul foii Google Sheets.");
      if (values.length === 0) throw new Error("Lipsesc valorile rândului de adăugat în Google Sheets.");
      if (!hasGoogleToken()) throw new WorkspaceApiError("Nu ești conectat la Google.", 401);
      const res = await appendSheet(spreadsheetId, range, values);
      return `Făcut: am adăugat rândul în Google Sheets (${res.updatedRange || range})`;
    })().catch((err) => {
      throw new Error(formatGoogleToolError(err, "Google Sheets", "https://www.googleapis.com/auth/spreadsheets"));
    });
    return {
      work,
      pendingLabel: `Adaug rând în Google Sheets (${spreadsheetId || "fără ID"})`,
      failedPrefix: "Nu am putut scrie în Google Sheets",
      journalKey: "google_sheets_append",
      journalDetail: `${spreadsheetId} @ ${range}`,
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
