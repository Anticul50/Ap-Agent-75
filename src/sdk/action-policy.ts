/**
 * Politica acțiunilor AP Agent: ce se execută direct, ce cere confirmarea utilizatorului
 * și ce e blocat. Modelul de conversație doar PROPUNE acțiuni; AP Agent decide aici.
 */
import type { AgentAction } from "../lib/agent-types";
import { thingAddLabel } from "../lib/things";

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
  "photo_describe", // descriere ultimă poză atașată (sub plafon AI)
  "document_scan", // OCR ultimă poză de document (sub plafon AI)
  "photo_pick", // afișează butonul „Alege poza” (nu deschide fereastra automat)
  "decision_check", // evaluare decizii pe întrebările utilizatorului (sub plafon AI)
  "protein_find", // consultare structură proteină AlphaFold DB
  "briefing_read", // citire briefing executiv
  "report_make", // generează raport (doar ciornă, nu trimite)
  "campaign_draft", // generează ciornă de campanie (nu publică)
  "efactura_list", // citire stare e-Factura
  "timer_start",
  "timer_stop",
  "timer_read",
  "watch_add", // doar se uită după un mesaj; nu trimite nimic
  "watch_stop",
  "reply_drafts", // scrie ciorne (sub plafon AI); trimiterea o face utilizatorul
  "site_offer", // verifică un site public și scrie oferta; nu trimite nimic
  "tender_dossier", // citește documentele licitației (sub plafon AI)
  "receipt_scan", // citește bonul; trecerea la cheltuieli cere „da”
  "phone_open_app", // comenzi simple ale telefonului
  "phone_torch",
  "phone_volume",
  "phone_media",
  "phone_status", // doar citește starea telefonului
  "phone_use", // lucrează în altă aplicație, cu bara „Oprește”; trimiterile, plățile și ștergerile întreabă pe loc (src/lib/hands.ts)
  "photo_find", // caută în indexul de pe telefon
  "device_send", // pune treaba la rând pe alt dispozitiv al tău; acolo trece prin aceleași reguli
  "autonomy_set", // devine „confirm” când îi dai mai multă libertate (mai jos)
  "ui_set", // mărimea textului, contrast, temă, meniu
  "teach_start",
  "teach_stop",
  "teach_run", // fiecare pas repetat trece din nou prin aceste reguli
  "discussion", // ascultă camera, cu bara vizibilă; pornește doar din comanda ta (vezi App)
  "video_play",
  "video_control",
  "history_search", // caută în discuțiile de pe dispozitiv
  "skill_learn", // notează metoda (sub plafon AI)
  "voice_owner", // răspunde doar vocii tale / oricui (vezi și garda pentru date din afară)
  "sport_read",
  "python_run", // izolat pe dispozitiv: fără datele aplicației și fără rețea liberă
  "undo_last", // pune la loc ultima schimbare
  "jules_preview", // plan + previzualizare diff Jules (nu scrie nimic)
  "self_heal_analyze", // caută cauza greșelilor și arată propunerile; nu schimbă nimic
  "thing_query",
  "screen_make", // doar arată; butoanele trec din nou pe aici
]);

/** Acțiuni care cer confirmarea explicită a utilizatorului. */
const CONFIRM: ReadonlySet<string> = new Set([
  "thing_add", // confirmarea arată fișa întreagă și mementourile puse
  "thing_delete",
  "delete_memory", // ștergere ireversibilă
  "delete_calendar_event",
  "request_device_access", // contacte, locație, clipboard, fișiere de pe telefon
  "calendar_add", // scrie în calendarul Google real al utilizatorului
  "gmail_draft", // ciornă în Gmail (nu se trimite niciodată automat)
  "gmail_send", // trimite un e-mail în numele utilizatorului
  "phone_reply", // răspunde la un mesaj primit, prin notificarea lui
  "whatsapp_send", // trimite pe WhatsApp Business în numele utilizatorului
  "meet_create", // creează o ședință Google Meet reală
  "gtask_add", // adaugă o sarcină în Google Tasks
  "contact_add", // adaugă un contact nou în Google Contacts
  "sheet_add_row", // scrie un rând nou în Google Sheets
  "doc_create", // creează un document nou în Google Docs
  "report_send", // trimite raportul pe canalul ales
  "campaign_publish", // publică/trimite campania pe canalul ales
  "flow_run", // pornește o automatizare
  "scene_run", // pornește o scenă din casă
  "jules_apply", // aplică schimbarea Jules (sau deschide PR în producție)
  "team_agent_create", // lucrează apoi singur, cu cost AI
  "team_agent_delete",
  "mcp_call", // devine „safe” doar pentru uneltele externe care numai citesc (vezi App)
  "jules_rollback", // anulează schimbarea Jules după previzualizare/aplicare
]);

export function classifyAction(action: AgentAction): ActionRisk {
  const type = String(action?.type || "");
  if (type === "autonomy_set") return action.value === "auto" ? "confirm" : "safe";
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
    case "ui_set":
      return `schimb aspectul (${action.title}: ${action.value})`;
    case "teach_start":
      return `învăț treaba „${action.title}”`;
    case "teach_stop":
      return "închei lecția";
    case "teach_run":
      return `fac treaba învățată „${action.title}”`;
    case "discussion":
      return action.value === "start" ? "ascult discuția" : "opresc ascultarea";
    case "video_play":
      return `pun un video: ${action.query || action.value}`;
    case "video_control":
      return "comand videoul";
    case "history_search":
      return `caut în discuțiile vechi${action.query ? ` „${action.query}”` : ""}${action.value ? ` (${action.value})` : ""}`;
    case "skill_learn":
      return action.value === "list" ? "spun ce am învățat" : "notez cum am făcut";
    case "phone_status":
      return "verific starea telefonului";
    case "phone_use":
      return `lucrez${action.title ? ` în ${action.title}` : " pe telefon"}: ${action.value}`;
    case "photo_find":
      return `caut poze cu „${action.query || action.title}”`;
    case "device_send":
      return `trimit pe ${action.title}: ${action.value || "discuția noastră"}`;
    case "autonomy_set":
      return action.value === "auto" ? "trec pe „Automat”: scriu în calendar, contacte, foi, documente și ciorne și citesc contactele, locația și fișierele fără să te mai întreb" : `trec pe „${action.value === "careful" ? "Precaut" : "Echilibrat"}”`;
    case "phone_reply":
      return `răspund lui ${action.title}${action.to ? ` pe ${action.to}` : ""}: „${action.value}”`;
    case "voice_owner":
      return action.value === "off" ? "răspund oricui mă cheamă" : "răspund doar vocii tale";
    case "sport_read":
      return `caut ${action.value === "table" ? "clasamentul" : action.value === "team" ? "meciurile" : "scorurile"} ${action.query || ""}`.trim();
    case "python_run":
      return `rulez cod Python${action.title ? `: ${action.title}` : ""}`;
    case "site_offer":
      return `verific site-ul ${action.value || action.title} și fac oferta`;
    case "tender_dossier":
      return `fac dosarul licitației „${action.query || action.title}”`;
    case "receipt_scan":
      return "citesc bonul din poză";
    case "phone_open_app":
      return `deschid ${action.title || action.value}`;
    case "phone_torch":
      return /^off/i.test(String(action.value)) ? "sting lanterna" : "aprind lanterna";
    case "phone_volume":
      return "schimb volumul";
    case "phone_media":
      return "comand muzica";
    case "timer_start":
      return `pornesc cronometrul${action.value ? ` (${action.value})` : ""}`;
    case "timer_stop":
      return "opresc cronometrul";
    case "timer_read":
      return "citesc cronometrul";
    case "watch_add":
      return `te anunț când răspunde ${action.title || action.value}`;
    case "watch_stop":
      return `nu mai urmăresc ${action.title || "răspunsurile"}`;
    case "reply_drafts":
      return "pregătesc răspunsuri la mesajele care așteaptă (nu le trimit)";
    case "undo_last":
      return "anulez ultima acțiune";
    case "team_agent_create":
      return `creez agentul „${action.title}”: ${String(action.value || "").slice(0, 200)} (${[action.days || "luni–vineri", action.triggerTime || (/or[ăei]/i.test(action.days || "") ? "" : "09:00")].filter(Boolean).join(", ")}). Folosește modelul AI, în limita plafonului`;
    case "team_agent_delete":
      return `șterg agentul „${action.title || action.value}”`;
    case "mcp_call":
      return `folosesc unealta externă „${action.title}”${action.value ? ` de la ${action.value}` : ""}, cu datele: ${(typeof action.input === "string" ? action.input : JSON.stringify(action.input ?? "")).slice(0, 200) || "niciuna"}`;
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
    case "photo_describe":
      return "descriu ultima poză atașată";
    case "document_scan":
      return "scanez ultima poză de document (OCR)";
    case "photo_pick":
      return "afișez butonul „Alege poza” pentru Google Foto";
    case "decision_check":
      return `evaluez decizia${action.title ? ` „${action.title}”` : ""} pe întrebările date`;
    case "protein_find":
      return `caut structura proteinei „${action.uniprotId || action.query || action.title || ""}” în AlphaFold`;
    case "briefing_read":
      return "citesc briefingul executiv";
    case "report_make":
      return `generez ciorna raportului${action.reportType ? ` (${action.reportType})` : ""}`;
    case "campaign_draft":
      return `generez ciorna campaniei „${action.title || ""}”`;
    case "efactura_list":
      return "citesc lista și starea e-Factura";
    case "jules_preview":
      return `pregătesc planul și previzualizarea modificării pentru „${action.filePath || action.title || action.prompt || "cod"}” (fără scriere)`;
    case "report_send": {
      const ch = String(action.channel || "").toLowerCase();
      const dest =
        ch === "telegram"
          ? "pe Telegram, la conversația ta configurată"
          : ch === "slack"
            ? "pe Slack, la canalul configurat"
            : ch === "webhook"
              ? "la webhook-ul configurat"
              : "pe canalul nespecificat";
      return `TRIMIT raportul „${action.title || action.reportId || "selectat"}” ${dest}`;
    }
    case "campaign_publish": {
      const ch = String(action.channel || "").toLowerCase();
      const dest =
        ch === "telegram"
          ? "pe Telegram, la conversația ta configurată"
          : ch === "slack"
            ? "pe Slack, la canalul configurat"
            : ch === "webhook"
              ? "la webhook-ul configurat"
              : "pe canalul nespecificat";
      return `PUBLIC campania „${action.title || action.campaignId || "selectată"}” ${dest}`;
    }
    case "flow_run": {
      const summary = action.flowSummary ? ` — ${action.flowSummary}` : "";
      return `pornesc automatizarea „${action.title || action.flowId || "selectată"}”${summary}`;
    }
    case "scene_run": {
      const devices = action.sceneDevices ? ` (dispozitive modificate: ${action.sceneDevices})` : "";
      return `pornesc scena „${action.title || action.sceneId || "selectată"}”${devices}`;
    }
    case "jules_apply": {
      const target = action.filePath || action.title || action.previewId || "previzualizare";
      const repoName = String(action.repo || "Anticul50/Ap-Agent-75").trim();
      return `aplic modificarea Jules pentru „${target}”${action.previewId ? ` (previzualizare ${action.previewId})` : ""} (Pull Request în ${repoName})`;
    }
    case "jules_rollback": {
      const target = action.filePath || action.title || action.previewId || "previzualizare";
      return `anulez (rollback) modificarea Jules pentru „${target}”${action.previewId ? ` (previzualizare ${action.previewId})` : ""}`;
    }
    case "self_heal_analyze":
      return "caut ce n-am făcut bine";
    case "thing_add":
      return thingAddLabel(action);
    case "thing_delete":
      return action.value === "reminders" ? `șterg și mementourile puse pentru „${action.title}”` : `șterg „${action.title}” din Lucrurile mele, cu tot istoricul`;
    case "thing_query":
      return "caut în Lucrurile mele";
    case "screen_make":
      return `fac ecranul „${action.query || action.title}”`;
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
