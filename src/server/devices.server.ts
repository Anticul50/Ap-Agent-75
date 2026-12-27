/**
 * Coada de treburi între dispozitivele aceluiași om. Fiecare grup are un secret lung, ținut doar pe dispozitive;
 * aici se păstrează numai amprenta lui. Un dispozitiv nou intră cu un cod scurt, valabil 10 minute, o singură dată.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import type { Request, Response } from "express";
import { durableFile } from "../lib/durable-data.server";
import type { Device, DeviceJob, DeviceState } from "../lib/devices";

interface Group extends DeviceState {
  used: number;
}
interface Code {
  group: string;
  until: number;
}
const DAY = 86_400_000;
const MAX_GROUPS = 200;
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // fără litere care se confundă

const file = durableFile("device-jobs.json", { reload: () => load() });
let state: { groups: Record<string, Group>; codes: Record<string, Code> } = { groups: {}, codes: {} };
function load(): void {
  try {
    const v = JSON.parse(fs.readFileSync(file.path, "utf8"));
    state = { groups: v?.groups || {}, codes: v?.codes || {} };
  } catch {
    /* prima pornire */
  }
}
load();
const save = () => file.write(JSON.stringify(state));
const mark = (s: string) => crypto.createHash("sha256").update(`ap-devices:${s}`).digest("hex");
const text = (v: unknown, n: number) => String(v ?? "").slice(0, n);

export class DeviceError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function clean(now: number): void {
  for (const [k, c] of Object.entries(state.codes)) if (c.until < now) delete state.codes[k];
  // Grupurile nefolosite pleacă după 90 de zile; cele în care n-a intrat al doilea dispozitiv, după o zi.
  for (const [k, g] of Object.entries(state.groups)) if (now - g.used > (g.devices.length > 1 ? 90 : 1) * DAY) delete state.groups[k];
}

export function newCode(group: string, now = Date.now()): { group: string; code: string } {
  clean(now);
  const known = Boolean(group && state.groups[mark(group)]);
  if (!known && Object.keys(state.groups).length >= MAX_GROUPS) throw new DeviceError("Nu mai pot lega dispozitive acum. Încearcă mâine.", 429);
  const secret = known ? group : crypto.randomBytes(32).toString("hex");
  if (!known) state.groups[mark(secret)] = { devices: [], jobs: [], used: now };
  const code = Array.from({ length: 8 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join("");
  state.codes[mark(code)] = { group: secret, until: now + 10 * 60_000 };
  save();
  return { group: secret, code };
}

let tries: number[] = [];
export function join(code: string, now = Date.now()): { group: string } {
  tries = tries.filter((t) => now - t < 60_000);
  if (tries.length >= 10) throw new DeviceError("Prea multe încercări. Așteaptă un minut.", 429);
  tries.push(now);
  clean(now);
  const c = state.codes[mark(code)];
  if (!c) throw new DeviceError("Codul nu e bun sau a expirat. Fă unul nou pe celălalt dispozitiv.", 404);
  delete state.codes[mark(code)];
  save();
  return { group: c.group };
}

/** Un singur drum: spune cine sunt, trimite sau încheie o treabă și primește starea grupului. */
export function sync(b: any, now = Date.now()): DeviceState {
  const g = state.groups[mark(String(b?.group || ""))];
  if (!b?.group || !g) throw new DeviceError("Dispozitivul nu mai e legat. Leagă-l din nou.", 410);
  const me: Device = { id: text(b.me?.id, 40), name: text(b.me?.name, 40) || "Dispozitiv", kind: b.me?.kind === "phone" ? "phone" : "computer", seen: now };
  if (!me.id) throw new DeviceError("Lipsește dispozitivul.", 400);
  const before = JSON.stringify(g);
  const old = g.devices.find((d) => d.id === me.id);
  // „Văzut ultima dată” se scrie rar, ca să nu salvăm la fiecare întrebare.
  if (old && old.name === me.name && now - old.seen < 10 * 60_000) me.seen = old.seen;
  else g.used = now;
  g.devices = [me, ...g.devices.filter((d) => d.id !== me.id)].slice(0, 12);
  if (b.remove) g.devices = g.devices.filter((d) => d.id !== String(b.remove));
  if (b.send) {
    const job: DeviceJob = { id: text(b.send.id, 40), from: me.id, to: text(b.send.to, 40), text: text(b.send.text, 6000), context: text(b.send.context, 6000), at: now, state: "new" };
    if (!job.id || !job.text.trim() || !g.devices.some((d) => d.id === job.to)) throw new DeviceError("Nu găsesc dispozitivul acela.", 404);
    if (!g.jobs.some((j) => j.id === job.id)) g.jobs.push(job);
  }
  if (b.finish) for (const j of g.jobs) if (j.id === b.finish.id && j.to === me.id) Object.assign(j, { state: "done", result: text(b.finish.result, 4000), context: "" });
  // Luat: o treabă nouă începe; un răspuns citit pleacă din listă.
  const got = new Set<string>(Array.isArray(b.got) ? b.got.map(String) : []);
  g.jobs = g.jobs.filter((j) => !(got.has(j.id) && j.from === me.id && j.state === "done") && now - j.at < 7 * DAY && g.devices.some((d) => d.id === j.to));
  for (const j of g.jobs) if (got.has(j.id) && j.to === me.id && j.state === "new") j.state = "taken";
  g.jobs = g.jobs.slice(-30);
  if (JSON.stringify(g) !== before) save();
  return { devices: g.devices, jobs: g.jobs.filter((j) => j.to === me.id || j.from === me.id) };
}

export function devicesRoute(req: Request, res: Response): void {
  try {
    const b = req.body || {};
    if (req.path.endsWith("/code")) return void res.json(newCode(String(b.group || "")));
    if (req.path.endsWith("/join")) return void res.json(join(String(b.code || "")));
    res.json(sync(b));
  } catch (e: any) {
    res.status(e instanceof DeviceError ? e.status : 500).json({ error: e instanceof DeviceError ? e.message : "Nu am putut lega dispozitivele acum." });
  }
}
