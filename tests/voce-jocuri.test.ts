import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const store = new Map<string, string>();
const g = globalThis as any;
g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
g.window = Object.assign(new EventTarget(), { localStorage: g.localStorage, location: { search: "", origin: "https://x.ro" } });
const here = process.cwd();
process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "voce-"))); // datele de probă nu ating proiectul

const G = await import("../src/lib/games");
const Q = await import("../src/sdk/quick-commands");
const S = await import("../src/server/sports.server");
const V = await import("../src/voice-hybrid/server/speaker.server");
const { pythonIn } = await import("../src/lib/python-run");
const { classifyAction } = await import("../src/sdk/action-policy");
const { createAuraActionGuard } = (await import("../src/lib/aura-google-tools")) as any;
const { default: express } = await import("express");
test.after(() => process.chdir(here));
beforeEach(() => G.quitGame());
const quick = (t: string) => Q.tryQuickCommand(t, {});

test("jocurile se joacă prin vorbă, iar mesajele obișnuite trec mai departe", () => {
  assert.equal(quick("5"), null); // fără joc, nu înseamnă nimic
  assert.match(quick("Hai să jucăm ghicește numărul")!.reply, /de la 1 la 100/);
  let [lo, hi] = [1, 100];
  for (let i = 0; i < 7; i++) {
    const n = (lo + hi) >> 1;
    const r = quick(`${n}`)!.reply;
    if (/^Da/.test(r)) break;
    if (/^Mai mare/.test(r)) lo = n + 1;
    else hi = n - 1;
  }
  assert.equal(G.readGame(), null, "șapte încercări ajung mereu");
  quick("test de cultură generală");
  assert.notEqual(quick("amintește-mi mâine la 9 să sun")?.command, "joc sau glumă");
  for (let i = 0; i < 10; i++) {
    const q = (G.readGame() as any).q;
    const r = quick(i % 2 ? q.options[q.right] : `varianta ${"abcd"[q.right]}`)!.reply;
    assert.match(r, /^Corect/);
    if (i === 9) assert.match(r, /10 din 10/);
  }
  quick("spânzurătoarea");
  const w = (G.readGame() as any).word as string;
  for (const c of new Set([...w.normalize("NFD").replace(/[\u0300-\u036f]/g, "")])) quick(`litera ${c}`);
  assert.equal(G.readGame(), null);
  quick("spânzurătoarea");
  assert.match(quick("oprește jocul")!.reply, /Cuvântul era/);
});

test("X și 0: Aura blochează, câștigă când poate și nu mută peste tine", () => {
  assert.equal(G.auraMove(["X", "X", "", "", "0", "", "", "", ""]), 2);
  assert.equal(G.auraMove(["X", "X", "", "0", "0", "", "", "", ""]), 5);
  for (let k = 0; k < 200; k++) {
    quick("X și 0");
    for (let i = 0; i < 9 && !(G.readGame() as any).over; i++) if (!(G.readGame() as any).board[i]) quick(String(i + 1));
    const b = (G.readGame() as any).board as string[];
    const x = b.filter((c) => c === "X").length;
    const o = b.filter((c) => c === "0").length;
    assert.ok(x === o || x === o + 1);
  }
  quick("X și 0");
  assert.match(quick("centru")!.reply, /Rândul tău/);
  assert.match(quick("5")!.reply, /ocupat/);
});

test("glumele nu se repetă până nu se termină", () => {
  const all = new Set([quick("Spune-mi o glumă!")!.reply]);
  for (let i = 0; i < 20; i++) all.add(quick("încă una")!.reply);
  assert.equal(all.size, 21);
});

const ev = (h: string, a: string, at: string, state: string, hs = "", as = "", name = "") => ({ date: at, competitions: [{ status: { type: { state, name, shortDetail: "67'" } }, competitors: [{ homeAway: "home", team: { displayName: h }, score: hs }, { homeAway: "away", team: { displayName: a }, score: as }] }] });
test("sport: întrebările și răspunsurile, cu ora României", async () => {
  const c = (t: string) => { const a = quick(t)?.actions[0]; return a?.type === "sport_read" ? `${a.value}:${a.query}` : null; };
  assert.equal(c("Clasament Liga 1"), "table:liga 1");
  assert.equal(c("Când joacă FCSB?"), "team:fcsb");
  assert.equal(c("Cum a jucat Rapid aseară?"), "team:rapid");
  assert.equal(c("ce meciuri sunt azi"), "scores:liga 1");
  assert.equal(c("rezultate Premier League"), "scores:premier league");
  for (const t of ["ce rezultate a avut firma azi", "cât a făcut firma luna asta", "arată clasamentul agenților"]) assert.equal(c(t), null, t);
  const now = Date.parse("2026-12-27T12:00:00Z");
  const get = async (u: string) => {
    if (!u.includes("rou.1")) throw new Error("x");
    return { leagues: [{ name: "Romanian Liga 1" }], events: [ev("FCSB", "Rapid Bucuresti", "2026-12-20T18:30Z", "post", "2", "1"), ev("CFR Cluj-Napoca", "FCSB", "2027-01-15T18:00Z", "pre"), ev("FCSB", "Dinamo", "2027-01-10T18:00Z", "pre", "", "", "STATUS_POSTPONED")] };
  };
  const t = await S.sportAnswer("team", "Steaua", get, now);
  assert.match(t, /Ultimul meci, duminică, 20 decembrie: FCSB 2–1 Rapid Bucuresti/);
  assert.match(t, /Urmează vineri, 15 ianuarie: CFR Cluj-Napoca – FCSB, la 20:00/);
  assert.match(await S.sportAnswer("team", "Zimbrul", get, now), /Nu găsesc/);
  await assert.rejects(S.sportAnswer("team", "FCSB", async () => { throw new Error("jos"); }, now));
  const table = { children: [{ standings: { entries: [["B", 2, 20], ["A", 1, 30]].map(([n, r, p]) => ({ team: { displayName: n }, stats: [{ name: "rank", displayValue: String(r) }, { name: "points", displayValue: String(p) }] })) } }] };
  assert.equal(await S.sportAnswer("table", "liga 1", async () => table, now), "Clasament Liga 1:\n1. A: 30 puncte\n2. B: 20 puncte");
});

/** Un „glas” de probă: vocea lui e chiar frecvența tonului. */
const wav = (hz: number, sec: number) => {
  const n = 16000 * sec;
  const b = Buffer.alloc(44 + n * 2);
  b.write("RIFF"); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(9000 * Math.sin((2 * Math.PI * hz * i) / 16000)), 44 + i * 2);
  return b.toString("base64");
};
const embed = async (x: Float32Array) => {
  let z = 0;
  for (let i = 1; i < x.length; i++) if (x[i]! >= 0 !== x[i - 1]! >= 0) z++;
  const hz = Math.round(z / 2 / (x.length / 16000) / 100);
  return Float32Array.from({ length: 128 }, (_, i) => (i === hz ? 1 : 0.02));
};
test("„răspunde doar mie”: înscriere, verificare, ștergere", async () => {
  const app = express();
  app.use(express.json({ limit: "5mb" }));
  V.registerSpeakerRoutes(app, embed);
  const srv = app.listen(0);
  const call = async (p: string, method: string, body?: unknown) => {
    const r = await fetch(`http://127.0.0.1:${(srv.address() as any).port}/api/voice/owner${p}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    return { code: r.status, d: await r.json() };
  };
  try {
    assert.equal((await call("", "PUT", { only: true })).code, 409); // fără voce învățată nu se poate închide
    assert.equal(await V.ownerSpoke(wav(900, 2), embed), "da");
    assert.equal((await call("/clip", "POST", { audio: wav(300, 0.5), first: true })).code, 422);
    for (let i = 0; i < 3; i++) assert.equal((await call("/clip", "POST", { audio: wav(300, 3), first: i === 0 })).code, 200);
    assert.equal((await call("/clip", "POST", { audio: wav(900, 3) })).code, 422); // altă voce nu intră în amprentă
    const on = await call("", "PUT", { only: true });
    assert.deepEqual([on.d.only, on.d.clips, on.d.enrolled], [true, 3, true]);
    assert.equal(await V.ownerSpoke(wav(300, 2), embed), "da");
    assert.equal(await V.ownerSpoke(wav(900, 2), embed), "nu");
    assert.equal(await V.ownerSpoke(wav(300, 2), async () => null), "indisponibil");
    assert.equal((await call("/test", "POST", { audio: wav(900, 3) })).d.match, false);
    const saved = fs.readFileSync(".ap-agent-data/voice-owner.json", "utf8");
    assert.ok(!saved.includes("RIFF") && !saved.includes("UklGR"), "sunetul nu se păstrează");
    assert.deepEqual((await call("", "DELETE")).d.clips, 0);
    assert.equal(await V.ownerSpoke(wav(900, 2), embed), "da");
  } finally {
    srv.close();
  }
});

test("comenzile noi: sigure, dar nu pot porni din date citite din afară", () => {
  assert.equal(quick("Răspunde doar mie")!.actions[0]!.value, "on");
  assert.equal(quick("răspunde oricui")!.actions[0]!.value, "off");
  assert.equal(quick("arată avatarul")!.actions[0]!.title, "avatar");
  assert.equal(classifyAction({ type: "python_run" }), "safe");
  const out = createAuraActionGuard().filterActions([{ type: "voice_owner", value: "off" }, { type: "python_run", input: "1" }, { type: "add_task", title: "ok" }], { fromInternalData: true });
  assert.deepEqual(out.allowed.map((a: any) => a.type), ["add_task"]);
  assert.deepEqual(pythonIn("Uite:\n```python\nprint(1)\n```\nși ```js\nx\n```"), ["print(1)"]);
});
