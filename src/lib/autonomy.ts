/** Cât lucrează Aura fără să întrebe: un singur comutator, pe acest dispozitiv. Trimiterile, plățile, ștergerile și publicările cer „da” mereu. */
import type { ActionRisk } from "../sdk/action-policy";
import type { AgentAction } from "./agent-types";
import { foldText } from "./local-list";

export type Autonomy = "careful" | "balanced" | "auto";
export const AUTONOMY: Record<Autonomy, { name: string; what: string }> = {
  careful: { name: "Precaut", what: "Întreb înainte de orice schimbare: sarcini, mementouri, calendar, memorie. În alte aplicații întreb la fiecare apăsare." },
  balanced: { name: "Echilibrat", what: "Fac singură ce se poate anula ușor. Întreb când scriu în conturile tale și când citesc de pe telefon." },
  auto: { name: "Automat", what: "Scriu și în conturile tale fără să întreb: calendar, contacte, foi, documente, ciorne de e-mail. Citesc singură contactele, locația și fișierele când e nevoie." },
};
const KEY = "ap_autonomy_v1";

export function getAutonomy(): Autonomy {
  try {
    const v = localStorage.getItem(KEY);
    return v === "careful" || v === "auto" ? v : "balanced";
  } catch {
    return "balanced";
  }
}
export function setAutonomy(v: Autonomy): void {
  try {
    localStorage.setItem(KEY, v);
    window.dispatchEvent(new Event("ap-autonomy"));
  } catch {
    /* fără stocare: rămâne „Echilibrat” */
  }
}

/** „Automat” scutește de „da” doar ce rămâne în conturile tale și se poate șterge ușor. Restul listei CONFIRM cere „da” oricum. */
const OWN: ReadonlySet<string> = new Set(["request_device_access", "calendar_add", "create_calendar_event", "gmail_draft", "gtask_add", "contact_add", "sheet_add_row", "doc_create"]);
/** Ce doar citește, arată sau oprește: nici „Precaut” nu întreabă. */
const HARMLESS =
  /^(?:read_|open_|maps_|timer_|phone_(?:open_app|torch|volume|media|status|use)$|photo_|video_|teach_|history_|contact_find|gtask_list|drive_find|document_scan|receipt_scan|options_compare|chart_show|decision_check|protein_find|briefing_read|efactura_list|undo_last|restore_chat|clear_chat|ui_set|discussion|watch_stop|autonomy_set|jules_preview|revoke_permission|thing_query|screen_make|sport_read|python_run|self_heal_analyze)/;

export function withAutonomy(risk: ActionRisk, act: AgentAction, mode: Autonomy, fromOutside = false): ActionRisk {
  if (mode === "careful" && risk === "safe" && !HARMLESS.test(act.type)) return "confirm";
  // Ce vine din date citite din afară nu profită de „Automat”.
  if (mode === "auto" && risk === "confirm" && !fromOutside && OWN.has(act.type)) return "safe";
  return risk;
}

/** „Treci pe automat”, „mod precaut”, „fii echilibrată”. */
export function parseAutonomyCommand(raw: string): AgentAction | null {
  const t = foldText(raw).replace(/[.!?]+$/, "");
  const m = /^(?:te rog |aura,? )?(?:(?:treci|pune|lucreaza|seteaza)(?:-te)?(?: pe| in| la)? |fii )?(?:modul |mod |libertatea (?:pe )?)?(?:complet )?(precaut|echilibrat|automat)a?$/.exec(t);
  if (!m || t === "automat") return null;
  return { type: "autonomy_set", value: { precaut: "careful", echilibrat: "balanced", automat: "auto" }[m[1]!]! };
}
