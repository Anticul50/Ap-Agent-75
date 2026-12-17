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
  "create_calendar_event",
  "edit_calendar_event",
  "read_calendar_events",
  "delete_calendar_event",
  "add_routine",
  "save_memory", // memoria păstrează istoricul: o informație înlocuită nu se pierde
  "open_hunter",
  "hunter_save_company", // doar lista locală de prospecți
  "hunter_update_prospect", // etapă, pas următor, notă; nu trimite nimic nimănui
  "module_note", // dosarul local al unui modul AP
  "module_add_step",
  "module_complete_step",
  "open_module", // deschide adresa salvată a modulului, nimic altceva
  "clear_chat", // golește conversația de pe ecran; se poate readuce cu restore_chat
  "restore_chat",
]);

/** Acțiuni care cer confirmarea explicită a utilizatorului. */
const CONFIRM: ReadonlySet<string> = new Set([
  "delete_memory", // ștergere ireversibilă
  "request_device_access", // contacte, locație, clipboard, fișiere de pe telefon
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
    case "request_device_access":
      return `citesc de pe telefon ${RESOURCE_LABEL[String(action.resource)] || "date"}`;
    case "open_hunter":
      return `deschid fișa Hunter a companiei`;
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
