/**
 * Politica acțiunilor AP Agent: ce se execută direct, ce cere confirmarea utilizatorului
 * și ce e blocat. Modelul de conversație doar PROPUNE acțiuni; AP Agent decide aici.
 */
import type { AgentAction } from "../lib/agent-types";

export type ActionRisk = "safe" | "confirm" | "blocked";

/** Acțiuni cunoscute și sigure: adaugă ceva, nu șterge și nu scoate date de pe telefon. */
const SAFE: ReadonlySet<string> = new Set([
  "add_task",
  "complete_task", // devine „confirm” dacă se potrivesc mai multe sarcini (vezi App)
  "add_reminder",
  "edit_reminder",
  "read_reminders",
  "create_calendar_event", // devine „confirm” când ajunge și în Google Calendar (vezi App)
  "edit_calendar_event",
  "read_calendar_events",
  "add_routine",
  "save_memory", // memoria păstrează istoricul: o informație înlocuită nu se pierde
  "open_hunter",
  "hunter_save_company", // doar lista locală de prospecți
  "hunter_update_prospect", // etapă, pas următor, notă; nu trimite nimic nimănui
  "module_note", // dosarul local al unui modul AP
  "module_add_step",
  "module_complete_step",
  "open_module", // deschide adresa salvată a modulului, nimic altceva
  "start_work", // lucru în fundal: caută, citește, scrie, verifică; nu trimite nimic nimănui
  "clear_chat", // golește conversația de pe ecran; se poate readuce cu restore_chat
  "restore_chat",
  "drive_find", // doar citire din Drive
  "grant_permission", // utilizatorul tocmai a dat permisiunea
  "finance_add", // notează ce a spus utilizatorul (se poate șterge din panou)
  "finance_paid",
  "run_team_agent",
  "start_strategy", // pornește analiza (cost AI sub Cost Guard)
  "revoke_permission",
  "whatsapp_message", // doar deschide WhatsApp cu textul pus; trimiterea o face utilizatorul
  "contact_find", // doar citire din Google Contacts
  "gtask_list", // doar citire din Google Tasks
  "maps_weather", // doar citire meteo Google Maps
  "maps_route", // doar calcul traseu Google Maps
  "maps_place", // doar căutare locuri Google Maps
  "options_compare", // simulare Monte Carlo doar din cifre date
  "plan_improve", // planificare iterativă AlphaZero (sub plafon AI)
  "chart_show", // grafic Google Charts în conversație din cifre reale
]);

/** Acțiuni care cer confirmarea explicită a utilizatorului. */
const CONFIRM: ReadonlySet<string> = new Set([
  "delete_memory", // ștergere ireversibilă
  "delete_calendar_event",
  "request_device_access", // contacte, locație, clipboard, fișiere de pe telefon
  "calendar_add", // scrie în calendarul Google real al utilizatorului
  "gmail_draft", // ciornă în Gmail (nu se trimite niciodată automat)
  "gmail_send", // trimite un e-mail în numele utilizatorului
  "whatsapp_send", // trimite pe WhatsApp Business în numele utilizatorului
  "meet_create", // creează o ședință Google Meet reală
  "gtask_add", // adaugă o sarcină în Google Tasks
  "contact_add", // adaugă un contact nou în Google Contacts
  "sheet_add_row", // scrie un rând nou în Google Sheets
  "doc_create", // creează un document nou în Google Docs
]);

export function classifyAction(action: AgentAction): ActionRisk {
  const type = String(action?.type || "");
  if (CONFIRM.has(type)) return "confirm";
  if (SAFE.has(type)) return "safe";
  return "blocked"; // tip necunoscut: nu se execută
}

const RESOURCE_LABEL: Record<string, string> = {
  contacts: "contactele",
  location: "locația",
  clipboard: "clipboard-ul",
  files: "fișierele",
};

/** Descriere scurtă, în română, a acțiunii propuse. */
export function describeAction(action: AgentAction): string {
  switch (action.type) {
    case "add_task":
      return `adaug sarcina „${action.title}”`;
    case "complete_task":
      return `marchez ca finalizată sarcina „${action.title}”`;
    case "add_reminder":
      return `setez mementoul „${action.title}”`;
    case "edit_reminder":
      return `modific mementoul „${action.title || action.query || "selectat"}”`;
    case "read_reminders":
      return "citesc mementourile active";
    case "create_calendar_event":
      return `adaug în calendar evenimentul „${action.title}”`;
    case "edit_calendar_event":
      return `modific în calendar evenimentul „${action.title || action.query || "selectat"}”`;
    case "read_calendar_events":
      return "citesc evenimentele din calendar";
    case "delete_calendar_event":
      return `șterg evenimentul din calendar „${action.title || action.query || "selectat"}”`;
    case "add_routine":
      return `creez rutina „${action.title}”`;
    case "save_memory":
      return `rețin „${action.key}”`;
    case "delete_memory":
      return `șterg din memorie „${action.key}”`;
    case "hunter_save_company":
      return `adaug în Hunter firma „${action.title || action.cui}”`;
    case "hunter_update_prospect":
      return `actualizez în Hunter firma „${action.title || action.cui}”${action.stage ? ` (etapa: ${action.stage})` : ""}`;
    case "start_work":
      return `mă apuc de lucru: ${action.title || "sarcina"}`;
    case "clear_chat":
      return "golesc conversația de pe ecran";
    case "restore_chat":
      return "readuc conversația golită";
    case "open_module":
      return `deschid ${action.title}${action.value === "admin" ? " (administrarea)" : ""}`;
    case "module_note":
      return `notez la modulul ${action.title}`;
    case "module_add_step":
      return `adaug la modulul ${action.title} pasul „${action.nextStep}”`;
    case "module_complete_step":
      return `bifez la modulul ${action.title} pasul „${action.nextStep}”`;
    case "calendar_add":
      return `adaug în Google Calendar „${action.title}”${action.remindAt ? ` (${String(action.remindAt).replace("T", ", ora ")})` : ""}`;
    case "gmail_draft":
      return `pregătesc în Gmail o ciornă${action.to ? ` către ${action.to}` : ""}${action.title ? ` cu subiectul „${action.title}”` : ""} (nu o trimit)`;
    case "gmail_send":
      return `TRIMIT e-mailul către ${action.to}${action.title ? `, subiect „${action.title}”` : ""}: „${String(action.value || "").slice(0, 160)}”`;
    case "whatsapp_send":
      return `TRIMIT pe WhatsApp către ${action.title ? `${action.title} (${action.to})` : action.to}: „${String(action.value || "").slice(0, 160)}”`;
    case "whatsapp_message":
      return `deschid WhatsApp cu mesajul pentru ${action.title || action.to || "contactul ales"} (îl trimiți tu)`;
    case "request_device_access":
      return `citesc de pe telefon ${RESOURCE_LABEL[String(action.resource)] || "date"}`;
    case "open_hunter":
      return `deschid fișa Hunter a companiei`;
    case "contact_find":
      return `caut în Google Contacts „${action.query || action.title || action.value || "contacte"}”`;
    case "gtask_list":
      return "citesc lista de sarcini din Google Tasks";
    case "maps_weather":
      return `verific vremea prin Google Maps${action.location || action.query || action.value ? ` pentru ${action.location || action.query || action.value}` : ""}`;
    case "maps_route":
      return `calculez ruta în Google Maps${action.origin && action.destination ? ` de la ${action.origin} la ${action.destination}` : ""}`;
    case "maps_place":
      return `caut locul „${action.query || action.location || action.title || action.value || ""}” în Google Maps`;
    case "options_compare":
      return `compar opțiunile prin simulare Monte Carlo${action.title ? ` (${action.title})` : ""}`;
    case "plan_improve":
      return `îmbunătățesc planul iterativ în 3 runde pentru „${action.title || action.value || "obiectiv"}”`;
    case "chart_show":
      return `afișez graficul „${action.title || "Date"}”`;
    case "meet_create":
      return `creez o ședință Google Meet${action.title ? ` („${action.title}”)` : ""}`;
    case "gtask_add":
      return `adaug în Google Tasks sarcina „${action.title || action.value || ""}”`;
    case "contact_add":
      return `adaug în Google Contacts pe „${action.title || action.to || ""}”${action.email ? ` (${action.email})` : ""}${action.phone ? ` · ${action.phone}` : ""}`;
    case "sheet_add_row": {
      const sheetName = String(action.title || action.query || action.spreadsheetId || "nespecificată").trim();
      const rowVals = Array.isArray(action.values)
        ? action.values.map((v) => String(v))
        : typeof action.value === "string" && action.value.trim()
          ? action.value.split("|").map((s) => s.trim())
          : [];
      const valsText = rowVals.length > 0 ? `: [${rowVals.join(" | ")}]` : "";
      return `adaug rândul în foaia Google Sheets „${sheetName}”${action.range ? ` (interval ${action.range})` : ""}${valsText}`;
    }
    case "doc_create":
      return `creez documentul Google Docs „${action.title || "Document AURA"}”`;
    default:
      return `acțiunea „${String((action as any)?.type || "necunoscută")}”`;
  }
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** „Da”, „Confirm”, „Fă-o”, „Sigur”… (răspuns scurt, fără alt conținut). */
export function isConfirmUtterance(text: string): boolean {
  const t = normalize(text);
  if (!t || t.split(" ").length > 5) return false;
  return /^(?:da|confirm|confirma|confirmat|sigur|ok|okay|fa-o|fa o|executa|da te rog|da confirm|da sigur|e in regula|in regula|accept)(?:\s+(?:te rog|acum|confirm))?$/.test(t);
}

/** „Nu”, „Anulează”, „Lasă”… (răspuns scurt, fără alt conținut). */
export function isCancelUtterance(text: string): boolean {
  const t = normalize(text);
  if (!t || t.split(" ").length > 5) return false;
  return /^(?:nu|anuleaza|anulat|lasa|lasa asta|renunta|renunt|nu mai|nu te rog|nu acum|refuz)(?:\s+(?:te rog|acum|asta))?$/.test(t);
}
