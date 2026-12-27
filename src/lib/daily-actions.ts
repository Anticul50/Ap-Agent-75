/** Acțiunile de zi cu zi ale Aurei: cronometre, „Spune-mi când”, răspunsuri pregătite, agenți noi, unelte externe. */
import type { AgentAction } from "./agent-types";
import { foldText } from "./local-list";
import { callMcpTool, findMcpTool } from "./mcp-tools";
import { prepareDrafts } from "./reply-drafts";
import { durationText, parseDuration, readTimers, startTimer, stopTimers } from "./timers";
import { addWatch, endWatch, watches, watchSources } from "./watches";
import { createAgent, customAgents, removeAgent } from "../sdk/custom-agents";
import { scheduleText } from "../sdk/agent-team";

export const DAILY_ACTIONS = ["timer_start", "timer_stop", "timer_read", "watch_add", "watch_stop", "reply_drafts", "team_agent_create", "team_agent_delete", "mcp_call"] as const;
export const isDailyAction = (type: string): boolean => (DAILY_ACTIONS as readonly string[]).includes(type);

export interface DailyResult {
  /** Ce s-a întâmplat pe loc; începe cu ✓, ✗ sau ⏳. */
  now: string;
  /** Ce vine mai târziu. `data` = date citite, din care Aura răspunde. */
  later?: Promise<{ text: string; data?: { tag: string; text: string } }>;
  failed?: string;
}

const SOURCE = { email: "e-mail", whatsapp: "WhatsApp", telefon: "notificările telefonului" } as const;

function run(act: AgentAction, confirmed: boolean): DailyResult {
  const title = String(act.title || "").trim();
  const value = String(act.value || "").trim();
  switch (act.type) {
    case "timer_start": {
      const seconds = /^\d+$/.test(value) ? Number(value) : parseDuration(value);
      if (value && !seconds) return { now: "✗ Nu am înțeles cât să dureze cronometrul" };
      const t = startTimer(seconds, title);
      return { now: t.endsAt ? `✓ Cronometru pornit: ${durationText(seconds)}${t.label ? `, pentru ${t.label}` : ""}` : "✓ Cronometrul merge. Spune „oprește cronometrul” când termini" };
    }
    case "timer_stop":
      return { now: `✓ ${stopTimers()}` };
    case "timer_read":
      return { now: `✓ ${readTimers()}` };
    case "watch_add": {
      const who = title || value;
      if (!who) return { now: "✗ Spune-mi pe cine să urmăresc" };
      const from = watchSources();
      if (!from.length) return { now: `✗ Nu am unde să văd răspunsul lui ${who}: conectează Google sau WhatsApp Business, ori dă-mi acces la notificările telefonului` };
      const w = addWatch(who);
      return { now: `✓ ${w.existing ? "Urmăream deja" : "Urmăresc"} răspunsul de la ${w.watch.who} (${from.map((s) => SOURCE[s]).join(", ")}). Te anunț cât timp aplicația e pornită` };
    }
    case "watch_stop": {
      const open = watches.get().filter((w) => !w.done);
      const gone = title ? open.filter((w) => foldText(w.who).includes(foldText(title))) : open;
      gone.forEach((w) => endWatch(w.id));
      return { now: gone.length ? `✓ Nu mai urmăresc: ${gone.map((w) => w.who).join(", ")}` : "✗ Nu urmăream pe nimeni cu acest nume" };
    }
    case "reply_drafts":
      return {
        now: "⏳ Pregătesc răspunsuri la mesajele care așteaptă",
        failed: "Nu am putut pregăti răspunsurile",
        later: prepareDrafts().then((d) => ({ text: d.length ? `Am pregătit ${d.length === 1 ? "un răspuns" : `${d.length} răspunsuri`} pentru ${d.map((x) => x.name).join(", ")}. Le citești și le trimiți din „De urmărit”` : "Nu te așteaptă niciun mesaj nou fără răspuns" })),
      };
    case "team_agent_create": {
      const a = createAgent({ name: title, job: value, department: act.note, days: act.days, time: act.triggerTime });
      return { now: `✓ Agent nou: ${a.name} (${scheduleText(a.schedule)}). Îl vezi în Echipa AP` };
    }
    case "team_agent_delete": {
      const found = customAgents.get().filter((a) => foldText(a.name).includes(foldText(title || value || "-")));
      if (found.length !== 1) return { now: found.length ? `✗ Sunt mai mulți: ${found.map((a) => a.name).join(", ")}. Spune-mi care` : "✗ Nu găsesc un agent făcut de tine cu acest nume (cei gata făcuți se opresc din Echipa AP)" };
      removeAgent(found[0]!.id);
      return { now: `✓ Am șters agentul ${found[0]!.name}` };
    }
    case "mcp_call": {
      const hit = findMcpTool(title, value);
      if (!hit) return { now: `✗ Nu am unealta „${title}” la serverele legate` };
      return {
        now: `⏳ Folosesc ${hit.tool.name} (${hit.server.name})`,
        failed: "Unealta externă nu a mers",
        later: callMcpTool(title, value, act.input, confirmed).then((r) => ({ text: `Am folosit ${r.name}`, data: { tag: `Date din unealta externă ${r.name}`, text: r.text } })),
      };
    }
    default:
      return { now: "✗ Acțiune necunoscută" };
  }
}

export function runDailyAction(act: AgentAction, confirmed = false): DailyResult {
  try {
    return run(act, confirmed);
  } catch (e: any) {
    return { now: `✗ ${e?.message || "Nu am reușit"}` };
  }
}
