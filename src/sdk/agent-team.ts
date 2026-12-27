/**
 * Echipa AP Agent: agenți specializați, pe departamente, care lucrează singuri la ore stabilite
 * (cât timp aplicația e deschisă sau pornește) și îți raportează în chat + notificare.
 *
 * Două feluri:
 * - „local”: se uită în datele deja aduse (licitații, Gmail, WhatsApp, task-uri, Hunter, financiar). Fără model, fără cost.
 * - „lucru”: pornește un lucru în fundal pe server (model AI): rapoarte și idei. Rezultatul vine prin „Lucru în fundal”.
 */
import { readTenders, unseenTenders } from "../lib/tenders";
import { readGoogleCache } from "../lib/google-workspace";
import { readWaInbox } from "../lib/whatsapp";
import { financeTotals, fiscalReminders, fmtLei } from "../lib/finance";
import { startWork } from "../lib/work-client";
import { recentPhoneNotifications, summarizeNotifications } from "../lib/phone-notifications";
import { loadStrategies, reevaluationGoal, trackStrategy } from "../lib/strategies";
import { prepareDrafts } from "../lib/reply-drafts";
import { asTeamAgent, customAgents } from "./custom-agents";

export type Department = "Vânzări" | "Suport" | "Operațiuni" | "Financiar PFA" | "Marketing";

export type Schedule =
  | { kind: "daily"; time: string; weekdaysOnly?: boolean }
  | { kind: "weekly"; day: number; time: string } // 1 = luni … 5 = vineri
  | { kind: "interval"; hours: number };

export type AgentDef = {
  id: string;
  department: Department;
  name: string;
  role: string;
  schedule: Schedule;
  defaultOn: boolean;
  mode: "local" | "lucru";
  run: () => Promise<string>; // textul raportului; gol = nimic de raportat
};

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function loadTasks(): any[] {
  try {
    const v = JSON.parse(localStorage.getItem("ap_agent_tasks") || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export const TEAM: AgentDef[] = [
  // ───────── Vânzări ─────────
  {
    id: "licitatii",
    department: "Vânzări",
    name: "Cercetașul de licitații",
    role: "Urmărește SEAP și TED după cuvintele tale și îți spune ce a apărut nou.",
    schedule: { kind: "daily", time: "08:30", weekdaysOnly: true },
    defaultOn: true,
    mode: "local",
    run: async () => {
      const fresh = unseenTenders();
      if (!fresh.length) return "";
      return `${fresh.length} licitații noi potrivite:\n${fresh
        .slice(0, 6)
        .map((t) => `- ${t.title} — ${t.buyer}${t.deadline ? `, termen ${t.deadline.slice(0, 10)}` : ""} (${t.url})`)
        .join("\n")}`;
    },
  },
  {
    id: "urmarire",
    department: "Vânzări",
    name: "Agentul de revenire",
    role: "Găsește e-mailurile și mesajele WhatsApp trimise de tine la care nu ți-a răspuns nimeni de 3+ zile.",
    schedule: { kind: "daily", time: "10:00", weekdaysOnly: true },
    defaultOn: true,
    mode: "local",
    run: async () => {
      const g = readGoogleCache();
      const mail = (g?.awaiting || []).map((a) => `- e-mail către ${a.to}: „${a.subject}”`);
      const wa = readWaInbox();
      const last = new Map<string, any>();
      (wa?.messages || []).forEach((m) => last.set(m.phone, m));
      const now = Date.now();
      const waLines = [...last.values()]
        .filter((m) => m.dir === "out" && now - m.at > 3 * 86400_000 && now - m.at < 14 * 86400_000)
        .map((m) => `- WhatsApp ${m.name || m.phone}: „${String(m.text).slice(0, 60)}”`);
      const all = [...mail, ...waLines];
      return all.length ? `Aștepți răspuns la ${all.length}:\n${all.slice(0, 8).join("\n")}\nSpune „revino-i lui …” și îți pregătesc mesajul.` : "";
    },
  },
  // ───────── Suport ─────────
  {
    id: "inbox",
    department: "Suport",
    name: "Triajul inboxului",
    role: "Îți spune ce e-mailuri necitite ai și de la cine, ca să știi ce e urgent.",
    schedule: { kind: "daily", time: "08:00" },
    defaultOn: true,
    mode: "local",
    run: async () => {
      const g = readGoogleCache();
      if (!g?.mail?.length) return "";
      return `${g.unreadTotal} e-mailuri necitite. Primele:\n${g.mail
        .slice(0, 6)
        .map((m) => `- ${m.from.replace(/<.*>/, "").trim()}: „${m.subject}”`)
        .join("\n")}\nSpune „răspunde-i lui …” și îți fac ciorna.`;
    },
  },
  {
    id: "whatsapp",
    department: "Suport",
    name: "Recepția WhatsApp",
    role: "Îți spune cine ți-a scris pe WhatsApp Business și la cine mai poți răspunde direct azi.",
    schedule: { kind: "interval", hours: 3 },
    defaultOn: true,
    mode: "local",
    run: async () => {
      const wa = readWaInbox();
      if (!wa?.ok) return "";
      const since = Date.now() - 3 * 3600_000;
      const inbound = wa.messages.filter((m) => m.dir === "in" && m.at > since);
      if (!inbound.length) return "";
      return `Mesaje noi pe WhatsApp:\n${inbound
        .slice(-6)
        .map((m) => `- ${m.name || m.phone}: „${m.text.slice(0, 80)}”`)
        .join("\n")}`;
    },
  },
  {
    id: "ciorne",
    department: "Suport",
    name: "Agentul de răspunsuri",
    role: "Pregătește răspunsuri la mesajele WhatsApp și e-mailurile la care nu ai răspuns. Le citești și le trimiți tu.",
    schedule: { kind: "interval", hours: 3 },
    defaultOn: true,
    mode: "lucru",
    run: async () => {
      const made = await prepareDrafts();
      return made.length ? `Am pregătit ${made.length === 1 ? "un răspuns" : `${made.length} răspunsuri`} pentru: ${made.map((d) => d.name).join(", ")}. Le citești și le trimiți din „De urmărit”.` : "";
    },
  },
  {
    id: "telefon",
    department: "Suport",
    name: "Recepția telefonului",
    role: "Din notificări: cine ți-a scris pe WhatsApp, SMS și în alte aplicații (doar în aplicația Android, cu acces la notificări).",
    schedule: { kind: "interval", hours: 2 },
    defaultOn: true,
    mode: "local",
    run: async () => {
      const items = recentPhoneNotifications(2 * 3600_000).filter((n) => /whatsapp|messag|mesaj|sms|telegram|signal|gmail|mail|outlook|messenger/i.test(`${n.pkg} ${n.app}`));
      if (!items.length) return "";
      return `În ultimele 2 ore ți-au scris:\n${summarizeNotifications(items, 4).map((l) => `- ${l}`).join("\n")}`;
    },
  },
  // ───────── Operațiuni ─────────
  {
    id: "agenda",
    department: "Operațiuni",
    name: "Secretarul agendei",
    role: "Seara îți spune ce ai mâine în calendar și dacă se suprapune ceva.",
    schedule: { kind: "daily", time: "20:00" },
    defaultOn: true,
    mode: "local",
    run: async () => {
      const g = readGoogleCache();
      const tm = new Date(Date.now() + 86400_000);
      const key = ymd(tm);
      const ev = (g?.events || []).filter((e) => String(e.start).slice(0, 10) === key);
      if (!ev.length) return "";
      const sorted = ev.filter((e) => !e.allDay).sort((a, b) => a.start.localeCompare(b.start));
      const clash = sorted.some((e, i) => i > 0 && e.start < sorted[i - 1].end);
      return `Mâine ai ${ev.length} programări:\n${ev
        .map((e) => `- ${e.allDay ? "toată ziua" : new Date(e.start).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" })}: ${e.title}`)
        .join("\n")}${clash ? "\nAtenție: unele se suprapun." : ""}`;
    },
  },
  {
    id: "taskuri",
    department: "Operațiuni",
    name: "Dispecerul de task-uri",
    role: "Îți spune task-urile întârziate și cele de azi.",
    schedule: { kind: "daily", time: "08:15" },
    defaultOn: true,
    mode: "local",
    run: async () => {
      const t = ymd();
      const open = loadTasks().filter((x) => !x.completed && x.dueDate);
      const late = open.filter((x) => String(x.dueDate).slice(0, 10) < t);
      const now = open.filter((x) => String(x.dueDate).slice(0, 10) === t);
      if (!late.length && !now.length) return "";
      return [
        late.length ? `Întârziate: ${late.slice(0, 6).map((x) => x.title).join("; ")}` : "",
        now.length ? `Pentru azi: ${now.slice(0, 6).map((x) => x.title).join("; ")}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    },
  },
  {
    id: "raport-vineri",
    department: "Operațiuni",
    name: "Raportul de vineri",
    role: "Vinerea după-amiază scrie raportul săptămânii: ce s-a făcut, ce a rămas, ce urmează.",
    schedule: { kind: "weekly", day: 5, time: "16:30" },
    defaultOn: true,
    mode: "lucru",
    run: async () => {
      const done = loadTasks().filter((x) => x.completed).slice(-20).map((x) => x.title);
      const open = loadTasks().filter((x) => !x.completed).slice(0, 20).map((x) => x.title);
      const f = financeTotals();
      const goal = `Scrie raportul săptămânii pentru CJ (PFA, ecosistemul Access Power), în română, scurt și concret: 1) ce s-a făcut, 2) ce a rămas deschis și ce e întârziat, 3) bani: încasări luna aceasta ${fmtLei(f.monthIncome)}, cheltuieli ${fmtLei(f.monthExpense)}, facturi neîncasate ${f.unpaid.length}, 4) primele 3 priorități pentru săptămâna viitoare. Task-uri bifate recent: ${done.join("; ") || "—"}. Task-uri deschise: ${open.join("; ") || "—"}. Nu inventa activități care nu apar aici.`;
      const r = await startWork(goal, "Raportul de vineri");
      return r.ok ? "Am pornit raportul săptămânii; îl primești aici când e gata." : `Raportul nu a pornit: ${r.error}`;
    },
  },
  // ───────── Financiar PFA ─────────
  {
    id: "incasari",
    department: "Financiar PFA",
    name: "Urmăritorul de plăți",
    role: "Îți spune facturile neîncasate și pe cele trecute de scadență.",
    schedule: { kind: "daily", time: "09:30", weekdaysOnly: true },
    defaultOn: true,
    mode: "local",
    run: async () => {
      const f = financeTotals();
      if (!f.overdue.length) return "";
      return `Facturi trecute de scadență (${f.overdue.length}):\n${f.overdue
        .slice(0, 8)
        .map((e) => `- ${e.party}: ${fmtLei(e.amount)}, scadentă ${e.dueDate}`)
        .join("\n")}\nSpune „scrie-i lui … pentru plată” și îți pregătesc mesajul.`;
    },
  },
  {
    id: "contabil",
    department: "Financiar PFA",
    name: "Contabilul lunii",
    role: "În prima zi a lunii îți face totalul lunii trecute: încasări, cheltuieli, ce a rămas.",
    schedule: { kind: "daily", time: "09:00" },
    defaultOn: true,
    mode: "local",
    run: async () => {
      const now = new Date();
      if (now.getDate() !== 1) return "";
      const prev = new Date(now.getFullYear(), now.getMonth() - 1, 15);
      const f = financeTotals(undefined, prev);
      if (!f.monthIncome && !f.monthExpense) return "";
      return `Luna trecută: încasări ${fmtLei(f.monthIncome)}, cheltuieli ${fmtLei(f.monthExpense)}, rămas ${fmtLei(f.monthIncome - f.monthExpense)}. De la începutul anului: încasări ${fmtLei(f.yearIncome)}, cheltuieli ${fmtLei(f.yearExpense)}.`;
    },
  },
  {
    id: "fiscal",
    department: "Financiar PFA",
    name: "Calendarul fiscal",
    role: "Îți amintește din timp de declarația unică și de termenele PFA.",
    schedule: { kind: "weekly", day: 1, time: "09:00" },
    defaultOn: true,
    mode: "local",
    run: async () => fiscalReminders().join("\n"),
  },
  {
    id: "strategie",
    department: "Operațiuni",
    name: "Analistul strategic",
    role: "Luni reevaluează analizele strategice urmărite cu informațiile noi și îți spune ce s-a schimbat (șansa țintei, scenarii).",
    schedule: { kind: "weekly", day: 1, time: "11:30" },
    defaultOn: true,
    mode: "lucru",
    run: async () => {
      const active = loadStrategies().filter((s) => s.active).slice(0, 2);
      if (!active.length) return "";
      const started: string[] = [];
      for (const s of active) {
        const r = await startWork(reevaluationGoal(s), `Reevaluare: ${s.title}`, "strategy");
        if (r.ok) {
          trackStrategy(s.question, s.title, r.job?.id);
          started.push(s.title);
        }
      }
      return started.length ? `Reevaluez: ${started.join("; ")}. Primești rezultatul aici, cu ce s-a schimbat.` : "";
    },
  },
  // ───────── Marketing ─────────
  {
    id: "idei-revista",
    department: "Marketing",
    name: "Redactorul de idei (revista)",
    role: "Luni dimineața propune 5 subiecte de articole pentru Business Disability Magazine, cu titlu și unghi.",
    schedule: { kind: "weekly", day: 1, time: "10:00" },
    defaultOn: false,
    mode: "lucru",
    run: async () => {
      const r = await startWork(
        "Propune 5 subiecte de articole pentru Business Disability Magazine (revistă românească despre business și dizabilitate, unități protejate, angajare incluzivă, accesibilitate). Caută ce e de actualitate săptămâna aceasta în România și UE. Pentru fiecare: titlu, unghiul, de ce acum, 2 surse.",
        "Idei pentru revistă"
      );
      return r.ok ? "Caut ideile de articole ale săptămânii; le primești aici." : `Nu am putut porni: ${r.error}`;
    },
  },
];

/** Toată echipa: agenții gata făcuți și cei creați de utilizator. */
export const allAgents = (): AgentDef[] => [...TEAM, ...customAgents.get().map(asTeamAgent)];

// ───────── Starea echipei (pornit/oprit, ultima rulare, ultimul raport) ─────────
const STATE_KEY = "ap_team_v1";
export type TeamState = { on: Record<string, boolean>; lastRun: Record<string, number>; lastReport: Record<string, string> };

export function loadTeamState(): TeamState {
  try {
    const v = JSON.parse(localStorage.getItem(STATE_KEY) || "{}");
    return { on: v.on || {}, lastRun: v.lastRun || {}, lastReport: v.lastReport || {} };
  } catch {
    return { on: {}, lastRun: {}, lastReport: {} };
  }
}

export function saveTeamState(s: TeamState) {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(s));
  } catch {}
  try {
    window.dispatchEvent(new CustomEvent("ap-team-updated"));
  } catch {}
}

export function isOn(a: AgentDef, s = loadTeamState()): boolean {
  return s.on[a.id] ?? a.defaultOn;
}

function atToday(time: string, now: Date): number {
  const [h, m] = time.split(":").map(Number);
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), h || 0, m || 0).getTime();
}

/** Momentul programat cel mai recent (≤ acum) pentru un agent; null dacă azi nu e zi de lucru pentru el. */
export function lastSlot(a: AgentDef, now = new Date()): number | null {
  const sc = a.schedule;
  if (sc.kind === "interval") return now.getTime() - sc.hours * 3600_000;
  if (sc.kind === "daily") {
    const dow = now.getDay();
    if (sc.weekdaysOnly && (dow === 0 || dow === 6)) return null;
    const t = atToday(sc.time, now);
    return t <= now.getTime() ? t : null;
  }
  const dow = now.getDay() === 0 ? 7 : now.getDay();
  if (dow !== sc.day) return null;
  const t = atToday(sc.time, now);
  return t <= now.getTime() ? t : null;
}

/** E rândul agentului? (a trecut ora de azi și nu a rulat de atunci; pentru interval: a trecut perioada). */
export function isDue(a: AgentDef, s: TeamState, now = new Date()): boolean {
  const slot = lastSlot(a, now);
  if (slot === null) return false;
  const last = s.lastRun[a.id] || 0;
  if (a.schedule.kind === "interval") return last <= slot;
  // nu rulăm rapoarte vechi de peste 6 ore (ex. aplicația deschisă seara pentru raportul de dimineață)
  if (now.getTime() - slot > 6 * 3600_000) return false;
  return last < slot;
}

export function scheduleText(sc: Schedule): string {
  if (sc.kind === "interval") return `la fiecare ${sc.hours} ore`;
  if (sc.kind === "daily") return `zilnic${sc.weekdaysOnly ? " (L–V)" : ""} la ${sc.time}`;
  const days = ["", "luni", "marți", "miercuri", "joi", "vineri", "sâmbătă", "duminică"];
  return `${days[sc.day]} la ${sc.time}`;
}

/** Rulează un agent și salvează raportul. */
export async function runAgent(a: AgentDef): Promise<string> {
  let text = "";
  try {
    text = (await a.run()).trim();
  } catch (e: any) {
    text = `Nu am putut lucra: ${e?.message || e}`;
  }
  const s = loadTeamState();
  s.lastRun[a.id] = Date.now();
  s.lastReport[a.id] = text || "Nimic de raportat.";
  saveTeamState(s);
  return text;
}

/** Rulează agenții cărora le-a venit rândul. Întoarce rapoartele nevide. */
export async function runDueAgents(now = new Date()): Promise<Array<{ agent: AgentDef; text: string }>> {
  const s = loadTeamState();
  const out: Array<{ agent: AgentDef; text: string }> = [];
  for (const a of allAgents()) {
    if (!isOn(a, s) || !isDue(a, s, now)) continue;
    const text = await runAgent(a);
    if (text) out.push({ agent: a, text });
  }
  return out;
}

/** Pentru model: cine e în echipă (ca să poată spune ce face fiecare și să-i pornească). */
export function teamSnapshot(): string {
  const s = loadTeamState();
  return `ECHIPA AP AGENT (agenți automați): ${allAgents().map((a) => `${a.name} [${a.department}, ${isOn(a, s) ? scheduleText(a.schedule) : "oprit"}]`).join("; ")}. Utilizatorul îi poate porni/opri din Meniu → Echipă agenți; tu poți rula unul cu acțiunea run_team_agent {value: numele} și poți crea unul nou cu team_agent_create.`;
}
