/** Agenții făcuți de utilizator prin vorbă sau din Echipa AP: nume, ce au de făcut și programul lor. */
import { foldText, localList, newId } from "../lib/local-list";
import { startWork } from "../lib/work-client";
import type { AgentDef, Department, Schedule } from "./agent-team";

export interface CustomAgent {
  id: string;
  name: string;
  /** Ce are de făcut, pe larg. */
  job: string;
  department: Department;
  schedule: Schedule;
  updatedAt: string;
}

export const DEPARTMENTS: Department[] = ["Vânzări", "Suport", "Operațiuni", "Financiar PFA", "Marketing"];
export const customAgents = localList<CustomAgent>("ap_custom_agents_v1", 20, (a) => typeof a?.id === "string" && typeof a.job === "string" && Boolean(a.schedule));

const DAYS = ["", "luni", "marti", "miercuri", "joi", "vineri", "sambata", "duminica"];

/** „Zilnic”, „Luni-Vineri”, „marți”, „la 3 ore” + „HH:mm”. Fără program clar: luni–vineri la 9. */
export function parseSchedule(days = "", time = ""): Schedule {
  const d = foldText(days);
  const every = /(\d{1,2})\s*(?:de )?or[ei]/.exec(d);
  if (every && Number(every[1]) >= 1) return { kind: "interval", hours: Math.min(168, Number(every[1])) };
  const m = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/.exec(time.trim());
  const at = m ? `${m[1]!.padStart(2, "0")}:${m[2]}` : "09:00";
  if (/luni\s*(?:-|–|pana)\s*vineri|lucratoare|l-v/.test(d) || !d) return { kind: "daily", time: at, weekdaysOnly: true };
  const day = DAYS.findIndex((x) => x && d.includes(x));
  return day > 0 ? { kind: "weekly", day, time: at } : { kind: "daily", time: at };
}

export function createAgent(input: { name: string; job: string; department?: string; days?: string; time?: string }): CustomAgent {
  const name = input.name.trim().slice(0, 60);
  const job = input.job.trim().slice(0, 1500);
  if (!name) throw new Error("Spune-mi cum se numește agentul.");
  if (job.length < 12) throw new Error("Spune-mi mai pe larg ce are de făcut agentul.");
  const list = customAgents.get();
  if (list.some((a) => foldText(a.name) === foldText(name))) throw new Error(`Ai deja un agent cu numele „${name}”.`);
  if (list.length >= 20) throw new Error("Ai deja 20 de agenți ai tăi. Șterge unul întâi.");
  const department = DEPARTMENTS.find((x) => foldText(x).startsWith(foldText(input.department || "-").slice(0, 6))) || "Operațiuni";
  const a: CustomAgent = { id: `al-meu-${newId()}`, name, job, department, schedule: parseSchedule(input.days, input.time), updatedAt: new Date().toISOString() };
  customAgents.set([...list, a]);
  return a;
}

export const removeAgent = (id: string) => customAgents.set(customAgents.get().filter((a) => a.id !== id));

export const asTeamAgent = (a: CustomAgent): AgentDef => ({
  id: a.id,
  department: a.department,
  name: a.name,
  role: a.job,
  schedule: a.schedule,
  defaultOn: true,
  mode: "lucru",
  run: async () => {
    const r = await startWork(`Ești agentul „${a.name}”. Ce ai de făcut: ${a.job}\nScrie raportul pe scurt, în română, doar cu informații verificate.`, a.name);
    if (!r.ok) throw new Error(r.error || "nu am putut porni");
    return "M-am apucat de lucru. Rezultatul vine în „Lucru în fundal”.";
  },
});
