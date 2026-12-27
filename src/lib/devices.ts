/**
 * Treburi trimise de pe un dispozitiv pe altul: începi pe telefon, termini pe calculator.
 * Dispozitivele se leagă o dată, cu un cod scurt; după aceea se recunosc printr-un secret al lor, păstrat doar pe ele.
 * Pe celălalt dispozitiv treaba e ca un mesaj scris de tine acolo: trece prin aceleași reguli și cere „da” unde e cazul.
 */
import { currentPlatform } from "../platform/native-bridge";
import { apiFetch } from "./access-key";
import type { AgentAction } from "./agent-types";
import { foldText, newId } from "./local-list";

export type DeviceKind = "phone" | "computer";
export interface Device {
  id: string;
  name: string;
  kind: DeviceKind;
  seen: number;
}
export interface DeviceJob {
  id: string;
  from: string;
  to: string;
  text: string;
  /** Ultimele mesaje, ca celălalt dispozitiv să știe despre ce era vorba. */
  context?: string;
  at: number;
  state: "new" | "taken" | "done";
  result?: string;
}
export interface DeviceState {
  devices: Device[];
  jobs: DeviceJob[];
}
const GROUP = "ap_device_group_v1";
const read = (k: string) => {
  try {
    return localStorage.getItem(k) || "";
  } catch {
    return "";
  }
};
const keep = (k: string, v: string) => {
  try {
    if (v) localStorage.setItem(k, v);
    else localStorage.removeItem(k);
  } catch {
    /* fără stocare: valabil până închizi pagina */
  }
};
export const linked = () => Boolean(read(GROUP));

export function thisDevice(): Omit<Device, "seen"> {
  let id = read("ap_device_id_v1");
  if (!id) keep("ap_device_id_v1", (id = newId()));
  const p = currentPlatform();
  const phone = p === "android" || (p === "web" && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent));
  const name = read("ap_device_name_v1") || (p === "android" ? "Telefon" : p === "desktop" ? "Calculator" : phone ? "Telefon, în browser" : "Calculator, în browser");
  return { id, name, kind: phone ? "phone" : "computer" };
}

/** Dispozitivul numit: după nume, altfel după fel; dintre mai multe, cel folosit ultimul. Niciodată cel de aici. */
export function findDevice(asked: string, s: DeviceState, meId: string): Device | null {
  const q = foldText(asked).trim();
  const others = s.devices.filter((d) => d.id !== meId).sort((a, b) => b.seen - a.seen);
  const kind: DeviceKind | "" = /calculator|laptop|\bpc\b|desktop/.test(q) ? "computer" : /telefon|mobil|tablet/.test(q) ? "phone" : "";
  return others.find((d) => foldText(d.name) === q) || others.find((d) => (kind ? d.kind === kind : q.length > 2 && foldText(d.name).includes(q))) || null;
}

async function call(path: string, body: object): Promise<any> {
  const r = await apiFetch(`/api/devices/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => null);
  if (r.status === 410) keep(GROUP, ""); // legătura nu mai există pe server
  if (!r.ok) throw new Error(d?.error || "Serverul nu răspunde. Încearcă din nou.");
  return d;
}

let latest: DeviceState = { devices: [], jobs: [] };
export const devicesNow = () => latest;
const publish = (s: DeviceState) => {
  latest = { devices: Array.isArray(s?.devices) ? s.devices : [], jobs: Array.isArray(s?.jobs) ? s.jobs : [] };
  window.dispatchEvent(new Event("ap-devices"));
  return latest;
};
const sync = async (change: object = {}) => publish(await call("sync", { group: read(GROUP), me: thisDevice(), ...change }));

/** Codul pe care îl scrii pe celălalt dispozitiv; ține 10 minute. */
export async function newPairCode(): Promise<string> {
  const d = await call("code", { group: read(GROUP) });
  keep(GROUP, d.group);
  await sync();
  return d.code;
}
export async function joinWithCode(code: string): Promise<void> {
  keep(GROUP, (await call("join", { code: code.toUpperCase().replace(/[^A-Z0-9]/g, "") })).group);
  await sync();
}
export async function unlinkDevice(id: string): Promise<void> {
  await sync({ remove: id });
  if (id === thisDevice().id) {
    keep(GROUP, "");
    publish({ devices: [], jobs: [] });
  }
}
export async function renameDevice(name: string): Promise<void> {
  keep("ap_device_name_v1", name.trim().slice(0, 40));
  if (linked()) await sync();
}
export const sendJob = (to: Device, text: string, context = "") => sync({ send: { id: newId(), to: to.id, text: text.slice(0, 6000), context: context.slice(-6000) } });
export const finishJob = (id: string, result: string) => sync({ finish: { id, result: result.slice(0, 4000) } });

/** Întreabă serverul din când în când: treburi noi pentru acest dispozitiv și răspunsuri la cele trimise de aici. */
export function watchDevices(on: { job: (j: DeviceJob, from: string) => void; result: (j: DeviceJob, by: string) => void }): () => void {
  let busy = false;
  const look = async () => {
    if (busy || !linked()) return;
    busy = true;
    try {
      const s = await sync();
      const me = thisDevice().id;
      // Aceeași treabă nu pornește de două ori, nici cu aplicația deschisă în două file.
      const old = read("ap_device_done_v1").split(",");
      const mine = s.jobs.filter((j) => (j.to === me && j.state === "new") || (j.from === me && j.state === "done")).filter((j) => !old.includes(`${j.id}${j.state}`));
      if (!mine.length) return;
      keep("ap_device_done_v1", [...old, ...mine.map((j) => `${j.id}${j.state}`)].slice(-80).join(","));
      await sync({ got: mine.map((j) => j.id) });
      const nameOf = (id: string) => s.devices.find((d) => d.id === id)?.name || "alt dispozitiv";
      for (const j of mine) j.state === "new" ? on.job(j, nameOf(j.from)) : on.result(j, nameOf(j.to));
    } catch {
      /* fără internet: rămân pe server */
    } finally {
      busy = false;
    }
  };
  void look();
  const t = window.setInterval(() => void look(), 15_000);
  const seen = () => void (document.visibilityState === "visible" && look());
  document.addEventListener("visibilitychange", seen);
  return () => {
    window.clearInterval(t);
    document.removeEventListener("visibilitychange", seen);
  };
}

const WHERE = "(calculator(?:ul)?|laptop(?:ul)?|pc|desktop|telefon(?:ul)?|mobil(?:ul)?|tablet[aă])";
/** „Continuă pe calculator”, „trimite pe telefon: cumpără lapte”, „fă pe calculator: raportul lunii”. */
export function parseDeviceCommand(raw: string): AgentAction | null {
  const go = new RegExp(`^\\s*(?:te rog\\s+|aura,?\\s+)?(?:continu[aă](?:m)?|mut[aă](?:\\s+discu[tț]ia)?|trimite(?:\\s+(?:discu[tț]ia|asta))?|treci|termin[aă])\\s+pe\\s+${WHERE}\\s*[.!]?\\s*$`, "i").exec(raw);
  if (go) return { type: "device_send", title: go[1]!.toLowerCase(), value: "" };
  const job = new RegExp(`^\\s*(?:te rog\\s+|aura,?\\s+)?(?:trimite|f[aă]|lucreaz[aă]|scrie)\\s+(?:asta\\s+)?pe\\s+${WHERE}\\s*(?::|,)\\s*(\\S[\\s\\S]*)$`, "i").exec(raw);
  return job ? { type: "device_send", title: job[1]!.toLowerCase(), value: job[2]!.trim() } : null;
}
