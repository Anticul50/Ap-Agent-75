import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import express from "express";

// Browserul minim de care au nevoie listele de pe telefon.
const store = new Map<string, string>();
const g = globalThis as any;
g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
g.window = Object.assign(new EventTarget(), { localStorage: g.localStorage, location: { search: "", origin: "https://x.ro" } });
process.env.AP_ACCESS_KEY = "o-parola-lunga-de-test";
process.env.TELEGRAM_BOT_TOKEN = "123:abc";
process.env.TELEGRAM_CHAT_ID = "77";

const T = await import("../src/lib/timers");
const U = await import("../src/lib/undo");
const W = await import("../src/lib/watches");
const D = await import("../src/lib/reply-drafts");
const A = await import("../src/sdk/custom-agents");
const DA = await import("../src/lib/daily-actions");
const Q = await import("../src/sdk/quick-commands");
const M = await import("../src/server/mcp-client.server");
const TG = await import("../src/server/telegram-chat.server");
const { classifyAction } = await import("../src/sdk/action-policy");
beforeEach(() => store.clear());

test("cronometrul înțelege durata spusă în română și sună o singură dată", () => {
  for (const [t, s] of [["10 minute", 600], ["o oră și jumătate", 5400], ["două minute și 30 de secunde", 150], ["jumătate de oră", 1800], ["un sfert de oră", 900], ["20 de minute", 1200], ["paste", 0]] as const) assert.equal(T.parseDuration(t), s, t);
  assert.deepEqual(T.parseTimerCommand("Pune un cronometru de 10 minute pentru paste."), { op: "start", seconds: 600, label: "paste" });
  assert.deepEqual(T.parseTimerCommand("oprește cronometrul"), { op: "stop" });
  assert.equal(T.parseTimerCommand("cum funcționează un cronometru mecanic"), null);
  T.startTimer(60, "ceai", 1000);
  assert.equal(T.takeDueTimers(60_000).length, 0);
  assert.equal(T.takeDueTimers(61_000)[0]!.label, "ceai");
  assert.equal(T.takeDueTimers(62_000).length, 0);
});

test("anularea pune la loc exact ce s-a schimbat și păstrează ce a apărut între timp", () => {
  const before = { tasks: [{ id: "a", t: 1 }, { id: "b", t: 1 }, { id: "c", t: 1 }] };
  const after = { tasks: [{ id: "n", t: 1 }, { id: "a", t: 2 }, { id: "c", t: 1 }] };
  const d = U.diffLists(before, after)!;
  const later = [{ id: "z", t: 9 }, ...after.tasks];
  assert.deepEqual(U.revertList(later as any, d.tasks!), [{ id: "z", t: 9 }, { id: "b", t: 1 }, { id: "a", t: 1 }, { id: "c", t: 1 }]);
  assert.equal(U.diffLists(before, { tasks: [...before.tasks] }), null);
  U.pushUndo({ label: "una" });
  U.pushUndo({ label: "două" });
  assert.equal(U.takeUndo()!.label, "două");
  assert.equal(U.takeUndo()!.label, "una");
  assert.equal(U.takeUndo(), null);
});

test("comenzile rapide pornesc acțiunea potrivită; „anulează” simplu nu desface nimic", () => {
  const type = (t: string) => Q.tryQuickCommand(t, {})?.actions[0]?.type;
  assert.equal(type("Anulează ultima acțiune"), "undo_last");
  assert.equal(type("Anulează"), undefined);
  assert.equal(type("cronometru 5 minute"), "timer_start");
  assert.equal(type("cât mai e la cronometru?"), "timer_read");
  assert.equal(Q.tryQuickCommand("Spune-mi când răspunde Ion Popescu pe mail", {})?.actions[0]?.title, "Ion Popescu");
  assert.equal(type("Spune-mi când e ziua mamei"), undefined);
});

test("urmărirea găsește doar mesajele venite după pornire, de la omul potrivit", () => {
  const { watch: w } = W.addWatch("Ion Popescu");
  const m = (id: string, from: string, at: number) => ({ id, from, at, source: "email" as const, text: "ok" });
  assert.equal(W.findInMessages(w, [m("vechi", "Ion Popescu", w.createdAt - 5), m("alt", "Maria Ionescu", w.createdAt + 5)]), null);
  assert.equal(W.findInMessages(w, [m("2", "Ion Popescu <i@x.ro>", w.createdAt + 9), m("1", "Popescu Ion", w.createdAt + 5)])?.id, "1");
  assert.equal(W.addWatch("ion popescu").existing, true);
});

test("fără nicio sursă de mesaje, Aura spune că nu are unde să se uite", () => {
  assert.match(DA.runDailyAction({ type: "watch_add", title: "Ion" }).now, /^✗ Nu am unde/);
});

test("ciornele: doar cine așteaptă un răspuns, fără mesaje automate și fără dubluri", () => {
  const now = Date.now();
  const wa: any = { ok: true, missing: [], messages: [
    { id: "1", dir: "in", phone: "40711", name: "Ana", text: "Ne vedem mâine?", at: now - 3600_000 },
    { id: "2", dir: "in", phone: "40722", name: "Dan", text: "Trimiți oferta?", at: now - 7200_000 },
    { id: "3", dir: "out", phone: "40722", name: "Dan", text: "Da", at: now - 3600_000 },
  ] };
  const mail: any = [
    { id: "m1", from: "Elena <elena@firma.ro>", subject: "Contract", snippet: "Când semnăm?", date: new Date(now - 3600_000).toISOString() },
    { id: "m2", from: "noreply@banca.ro", subject: "Extras", snippet: "x", date: new Date(now).toISOString() },
  ];
  assert.deepEqual(D.waitingForMe(wa, mail, []).map((x) => x.name), ["Ana", "Elena"]);
  assert.deepEqual(D.waitingForMe(wa, mail, [{ messageId: "1" } as any]).map((x) => x.name), ["Elena"]);
});

test("agentul creat prin vorbă are programul cerut, iar crearea cere confirmare", () => {
  assert.deepEqual(A.parseSchedule("Marți", "8:05"), { kind: "weekly", day: 2, time: "08:05" });
  assert.deepEqual(A.parseSchedule("la 3 ore"), { kind: "interval", hours: 3 });
  assert.deepEqual(A.parseSchedule("Luni-Vineri", "25:00"), { kind: "daily", time: "09:00", weekdaysOnly: true });
  assert.match(DA.runDailyAction({ type: "team_agent_create", title: "Presa", value: "Caută știri despre accesibilitate în România", days: "Zilnic", triggerTime: "07:30" }).now, /^✓ Agent nou: Presa/);
  assert.match(DA.runDailyAction({ type: "team_agent_create", title: "presa", value: "Altceva destul de lung" }).now, /^✗ Ai deja/);
  assert.equal(classifyAction({ type: "team_agent_create" }), "confirm");
  assert.equal(classifyAction({ type: "mcp_call" }), "confirm");
  assert.match(DA.runDailyAction({ type: "team_agent_delete", title: "presa" }).now, /^✓ Am șters/);
});

async function listen(app: express.Express, fn: (base: string) => Promise<void>) {
  const srv = app.listen(0);
  try {
    await fn(`http://127.0.0.1:${(srv.address() as any).port}`);
  } finally {
    srv.close();
  }
}

test("uneltele externe: se leagă, citirea merge direct, schimbarea cere „da”, cheia nu iese", async () => {
  const seen: any[] = [];
  const remote = express().use(express.json()).post("/mcp", (req, res) => {
    seen.push([req.body.method, req.get("authorization"), req.get("mcp-session-id")]);
    if (req.get("authorization") !== "Bearer secret-1") return void res.sendStatus(401);
    if (req.body.method === "notifications/initialized") return void res.sendStatus(202);
    const result: any = {
      initialize: { protocolVersion: "2025-06-18", capabilities: {} },
      "tools/list": { tools: [{ name: "caută", description: "Caută", annotations: { readOnlyHint: true }, inputSchema: { properties: { q: {} }, required: ["q"] } }, { name: "șterge" }] },
      "tools/call": { content: [{ type: "text", text: `rezultat ${req.body.params?.arguments?.q || ""}` }] },
    }[req.body.method as string];
    res.setHeader("Mcp-Session-Id", "s1").setHeader("Content-Type", "text/event-stream");
    res.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: req.body.id, result })}\n\n`);
  });
  await listen(remote as any, async (url) => {
    const app = express().use(express.json()).use("/c", M.createMcpClientRouter({ checkUrl: async (u) => new URL(u), fetch }));
    await listen(app as any, async (base) => {
      const post = (p: string, body: object) => fetch(`${base}/c${p}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      assert.equal((await post("/servers", { url: `${url}/mcp`, key: "greșit" })).status, 400);
      const added = await post("/servers", { url: `${url}/mcp`, key: "secret-1", name: "Probă" });
      const text = await added.text();
      assert.equal(added.status, 200, text);
      assert.ok(!text.includes("secret"), "cheia sau forma ei criptată nu se întorc în aplicație");
      assert.match(M.mcpPromptBlock(), /caută \[Probă\]: .*q\*/);
      assert.equal(((await (await post("/call", { tool: "caută", server: "Probă", args: { q: "pâine" } })).json()) as any).text, "rezultat pâine");
      assert.equal((await post("/call", { tool: "șterge" })).status, 409);
      assert.equal((await post("/call", { tool: "șterge", confirmed: true })).status, 200);
      assert.equal((await post("/call", { tool: "nu există" })).status, 404);
      assert.ok(seen.some(([m, , s]) => m === "tools/call" && s === "s1"));
      const id = JSON.parse(text).servers[0].id;
      assert.deepEqual(await (await fetch(`${base}/c/servers/${id}`, { method: "DELETE" })).json(), { servers: [] });
    });
  });
  await assert.rejects((await import("../src/server/ap-connector-universal")).assertSafePublicHttpsUrl("https://localhost/mcp"));
});

test("Telegram: răspunde numai ție, o singură dată, iar acțiunile ajung la un singur dispozitiv", async () => {
  const sent: any[] = [];
  let turns = 0;
  const deps = {
    fetch: (async (url: string, init: any) => {
      if (String(url).includes("/file/")) return new Response("ogg");
      sent.push([String(url).split("/").pop(), JSON.parse(init.body)]);
      return Response.json({ ok: true, result: { file_path: "v.ogg" } });
    }) as any,
    transcribe: async () => "amintește-mi de lapte",
    runTurn: async (m: string) => (turns++, { reply: `**Bine**: ${m.split("\n").pop()}`, actions: [{ type: "add_task" as const, title: "lapte" }] }),
  };
  const app = express().use(express.json()).post("/w", (q, s) => void TG.telegramWebhook(q, s, deps));
  await listen(app as any, async (base) => {
    const hit = (body: object, secret = TG.webhookSecret()) => fetch(`${base}/w`, { method: "POST", headers: { "Content-Type": "application/json", "x-telegram-bot-api-secret-token": secret }, body: JSON.stringify(body) }).then((r) => r.status);
    const base0 = Date.now(); // starea rămâne pe disc între rulări
    const msg = (id: number, chat: number, over: object) => ({ update_id: base0 + id, message: { chat: { id: chat, type: "private" }, ...over } });
    assert.equal(await hit(msg(1, 77, { text: "salut" }), crypto.randomBytes(32).toString("hex")), 403);
    assert.equal(await hit(msg(2, 99, { text: "sunt altcineva" })), 200);
    assert.equal(turns, 0);
    await hit(msg(3, 77, { voice: { file_id: "f", duration: 4 } }));
    await hit(msg(3, 77, { voice: { file_id: "f", duration: 4 } }));
    assert.equal(turns, 1);
    const said = sent.filter(([m]) => m === "sendMessage");
    assert.equal(said.length, 1);
    assert.match(said[0]![1].text, /^Am auzit: „amintește-mi de lapte”\n\nBine: amintește-mi de lapte$/);
    const ids = TG.telegramInbox().map((e) => e.id);
    assert.equal(ids.length, 1);
    assert.deepEqual(TG.telegramAck(ids), ids);
    assert.deepEqual(TG.telegramAck(ids), []);
    assert.equal(TG.telegramInbox().length, 0);
  });
});
