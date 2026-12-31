import assert from "node:assert/strict";
import test from "node:test";

const store = new Map<string, string>();
const g = globalThis as any;
g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k), key: (i: number) => [...store.keys()][i] ?? null, get length() { return store.size; } };
g.window = Object.assign(new EventTarget(), { location: { search: "" } });

const T = await import("../src/lib/things");
const S = await import("../src/lib/dynamic-screen");
const H = await import("../src/lib/self-heal");
const { ownSkills, skillsFor } = await import("../src/lib/own-skills");
const { tryQuickCommand } = await import("../src/sdk/quick-commands");
const { classifyAction, describeAction } = await import("../src/sdk/action-policy");
const { withAutonomy } = await import("../src/lib/autonomy");
const { readMatch, thingMatchRoute } = await import("../src/server/thing-match.server");
const { readFindings, selfHealRoute } = await import("../src/server/self-heal.server");
const { screenPlanRoute } = await import("../src/server/screen-plan.server");

const NOW = new Date(2026, 11, 28, 15);
const spoken = (t: string) => tryQuickCommand(t, {})?.actions[0] as any;
const call = async (route: any, body: any, answer: string | Error) => {
  let status = 200;
  let sent: any;
  let asked: any;
  await route({ body }, { status(s: number) { status = s; return this; }, json(d: any) { sent = d; } }, async (r: any) => { asked = r; if (answer instanceof Error) throw answer; return { text: answer }; });
  return { status, sent, asked };
};

test("lucrurile: propoziția spusă → confirmare cu fișa → salvat → răspuns din datele salvate", async () => {
  const add = spoken("Ține minte centrala, revizie făcută azi de Mihai, 250 de lei, următoarea verificare 5 martie");
  assert.equal(add.type, "thing_add");
  assert.equal(classifyAction(add), "confirm");
  const label = describeAction(add);
  assert.match(label, /adaug „Centrala”: revizie făcută, .*Mihai, 250 lei; următoarea verificare pe 5 martie 20\d\d; pun memento pe 5 martie/);
  assert.equal(T.things.get().length, 0, "nimic nu se salvează înainte de „da”");
  const { thing, isNew } = T.applyNote(T.noteOf(add)!);
  assert.ok(isNew);
  await T.saveThing(thing);
  const more = T.applyNote(T.noteOf(spoken("ține minte că am schimbat filtrul la centrală pe 3 noiembrie, 80 lei"))!);
  assert.equal(more.isNew, false, "completează aceeași fișă");
  await T.saveThing(more.thing);
  assert.equal(T.things.get().length, 1);
  assert.equal(T.things.get()[0]!.history.length, 2);
  const last = spoken("Când am schimbat ultima dată filtrul?");
  assert.equal(classifyAction(last), "safe");
  assert.match(T.answerAboutThings(last), /^✓ Centrala: schimbat filtrul, 3 noiembrie 20\d\d, 80 lei$/);
  assert.match(T.answerAboutThings(spoken("ce garanții expiră?")), /^✗ Nu am nicio garanție/);
  assert.match(T.answerAboutThings(spoken("când am reparat bicicleta?")), /^✗ Nu am notat nimic/);
  assert.match(T.answerAboutThings(spoken("ce știi despre centrală?")), /revizie făcută.*schimbat filtrul/);
  assert.equal(spoken("șterge lucrul centrala").type, "thing_delete");
  assert.equal(T.thingReminders(thing).length, 1);
  assert.ok(T.isReminderOf(thing.id, T.thingReminders(thing)[0]!));
});

test("lucrurile: data, garanția și ce nu ai spus", () => {
  const n = T.noteFrom("laptopul, cumpărat acum 3 luni, garanție 2 ani, seria AB12-9988, model ThinkPad X1", NOW)!;
  assert.deepEqual([n.name, n.item!.date, n.warranty, n.serial, n.model, n.item!.cost], ["Laptopul", "2026-09-28", "2028-09-28", "AB12-9988", "ThinkPad X1", undefined]);
  assert.equal(T.noteFrom("revizie la centrală", NOW)!.item!.date, "", "data nespusă rămâne goală");
  assert.equal(T.dayFrom("5 martie", NOW), "2026-03-05");
  assert.equal(T.dayFrom("5 martie", NOW, true), "2027-03-05");
  assert.equal(T.noteFrom("mașina, schimb de ulei ieri cu Ion Popescu, 1.250,50 lei", NOW)!.item!.cost, 1250.5);
  for (const t of ["ține minte că mă întâlnesc cu Ana mâine", "ține minte că Ana repară mașini", "notează o sarcină: verifică factura", "când am vorbit cu Maria"]) assert.ok(!String(spoken(t)?.type).startsWith("thing_"), t);
});

test("recunoașterea: QR, apoi seria, abia apoi modelul; poza pleacă doar la ultimul pas", async () => {
  const list = [{ id: "a1", name: "Centrala", serial: "SER-99887", photos: [], history: [], updatedAt: "" }, { id: "b2", name: "Mașina", photos: [], history: [], updatedAt: "" }] as any[];
  let asked = 0;
  const deps = (qr: string, text: string, i: number) => ({ qr: async () => qr, text: async () => text, ask: async () => (asked++, { i, seen: "o mașină roșie" }) });
  const img = new Blob(["x"]);
  assert.deepEqual([(await T.recognizeThing(img, list, deps("ap-thing:b2", "", 0))).how, asked], ["qr", 0]);
  assert.deepEqual([(await T.recognizeThing(img, list, deps("", "Tip 24kW ser 99887 made", 1))).thing?.id, asked], ["a1", 0]);
  const ai = await T.recognizeThing(img, list, deps("ap-thing:strain", "", 1));
  assert.deepEqual([ai.how, ai.thing?.id, asked], ["ai", "b2", 1]);
  assert.match(T.recognizedText(ai), /^Pare a fi „Mașina”, dar nu sunt sigură/);
  assert.match(T.recognizedText(await T.recognizeThing(img, list, deps("", "", -1))), /^Nu recunosc.*o mașină roșie/);
  assert.ok(T.asksWhatIsThis("Ce e asta?") && !T.asksWhatIsThis("ce e asta cu factura"));
  assert.deepEqual(readMatch('{"i":7,"seen":"x"}', 2).i, -1);
  assert.deepEqual(readMatch('{"i":null}', 2).i, -1);
  const r = await call(thingMatchRoute, { image: "A".repeat(200), mime: "image/jpeg", things: [{ name: "Centrala" }] }, '{"i":0,"seen":"o centrală"}');
  assert.deepEqual([r.sent.i, r.asked.files.length], [0, 1]);
  assert.equal((await call(thingMatchRoute, { image: "<script>", things: [{}] }, "{}")).status, 400);
});

test("backupul aduce înapoi lucrurile și nu strică o fișă mai nouă", async () => {
  const mine = T.things.get()[0]!;
  assert.equal(await T.restoreThings([{ ...mine, name: "Vechi", updatedAt: "2020-01-01" }, { id: "nou", name: "Bicicleta", photos: ["javascript:x"], history: [], updatedAt: "2026-01-01" }, { rau: 1 }]), 1);
  assert.equal(T.things.get().find((t) => t.id === mine.id)!.name, "Centrala");
  assert.deepEqual(T.things.get().find((t) => t.id === "nou")!.photos, []);
});

const sources = (): any => ({
  tasks: [{ id: "1", title: "Trimite oferta Mariei", completed: false, dueDate: "2026-12-20", priority: "ridicată" }, { id: "2", title: "Gata", completed: true, dueDate: "2026-12-28" }, { id: "3", title: "Cumpără hârtie", completed: false, dueDate: "Fără termen", priority: "medie" }, { id: "4", title: "Sună notarul", completed: false, dueDate: "Astăzi", priority: "medie" }],
  reminders: [{ id: "r", title: "Sună la bancă", remindAt: "2026-12-28T17:00", repeat: "once", active: true, fired: false }],
  calendar: [{ id: "e", title: "Întâlnire cu Maria Pop", startIso: "2026-12-29T10:00", location: "Birou" }],
  things: [],
  offers: [],
  finance: [{ id: "f", kind: "factura", amount: 1200, party: "Maria Pop SRL", date: "2026-12-01", dueDate: "2026-12-30", paid: false }, { id: "p", kind: "factura", amount: 900, party: "Ion", date: "2026-12-01", paid: true }],
  messages: [{ role: "user", text: "Maria vrea reducere la ofertă" }],
});

test("ecranul: comanda → plan verificat → numai date reale", async () => {
  const act: any = spoken("Fă-mi un ecran pentru întâlnirea cu Maria");
  assert.deepEqual({ ...act }, { type: "screen_make", query: "întâlnirea cu Maria" });
  assert.equal(classifyAction(act), "safe");
  assert.equal(spoken("arată-mi ziua de azi").query, "ziua de azi");
  const s = sources();
  const rows = (p: any) => S.rowsFor({ type: "data", label: "", view: "list", ...p }, s, NOW).rows.map((r) => r[0]);
  assert.deepEqual(rows({ source: "tasks", period: "azi" }), ["Trimite oferta Mariei", "Sună notarul"], "restanțele se văd la azi; cele făcute nu");
  assert.deepEqual(rows({ source: "calendar", query: "Maria" }), ["Întâlnire cu Maria Pop"]);
  assert.deepEqual(rows({ source: "calendar", period: "azi" }), []);
  assert.equal(S.rowsFor({ type: "data", label: "", source: "invoices", view: "number" }, s, NOW).total, 1200);
  // Fără AI: tot numai din ce există.
  const plain = S.plainPlan("întâlnirea cu Maria", s, NOW);
  assert.deepEqual(plain.pieces.map((p: any) => p.source), ["tasks", "calendar", "invoices", "conversation"]);
  assert.match((S.plainPlan("Vasile", s, NOW).pieces[0] as any).text, /Nu am date despre „Vasile”/);
});

test("ecranul: ce nu e în listă se refuză; butonul nu scutește de „da”", () => {
  const ok = S.readPlan({ title: "Factură", pieces: [{ type: "field", name: "suma", label: "Suma" }, { type: "button", label: "Trimite", action: { type: "gmail_send", to: "a@b.ro", body: "Suma: {{suma}}", ascuns: { rau: 1 } } }] });
  const a: any = (ok.pieces[1] as any).action;
  assert.deepEqual({ ...a }, { type: "gmail_send", to: "a@b.ro", body: "Suma: {{suma}}" });
  assert.deepEqual(S.missingFields(a, {}), ["suma"]);
  assert.equal((S.fillAction(a, { suma: "100" }) as any).body, "Suma: 100");
  assert.equal(withAutonomy(classifyAction(a), a, "auto"), "confirm");
  const bad = (piece: any) => assert.throws(() => S.readPlan({ title: "x", pieces: [piece] }));
  bad({ type: "html", text: "x" });
  bad({ type: "text", text: "<img src=x onerror=alert(1)>" });
  bad({ type: "text", text: "vezi https://rau.ro" });
  bad({ type: "data", source: "parole", view: "list" });
  bad({ type: "data", source: "constructor", view: "list" });
  bad({ type: "button", label: "x", action: { type: "exec" } });
  bad({ type: "button", label: "x", action: { type: "autonomy_set", value: "auto" } });
  bad({ type: "table", rows: [["inventat", "100 lei"]] });
  assert.throws(() => S.readPlan({ title: "x", pieces: Array(31).fill({ type: "text", text: "a" }) }));
  S.keepScreen("întâlnirea cu Maria", ok);
  assert.equal(S.findSaved("intalnirea cu maria")!.plan.title, "Factură");
  assert.ok(!store.get("ap_saved_screens_v1")!.includes("1200"), "se păstrează ecranul, nu datele");
});

test("ruta ecranului nu trimite datele tale modelului", async () => {
  const r = await call(screenPlanRoute, { query: "facturi", have: ["invoices: 1"] }, '{"title":"Facturi","pieces":[{"type":"data","source":"invoices","view":"table"}]}');
  assert.equal(S.readPlan(r.sent).pieces.length, 1);
  assert.equal((await call(screenPlanRoute, { query: "x" }, "nu știu")).status, 502);
});

test("greșelile: se notează, fără secrete și fără refuzurile normale", () => {
  assert.ok(H.noteFault("pune întâlnirea cu Ana mâine", "✗ Google nu a răspuns: 500", "failed", NOW));
  assert.ok(H.noteFault("pune întâlnirea cu Ion", "✗ Google nu a răspuns: 503", "failed", NOW));
  assert.deepEqual([H.faults.get().length, H.faults.get()[0]!.times], [1, 2], "aceeași greșeală se numără");
  for (const w of ["✗ M-ai oprit", "✗ Ai spus nu, așa că m-am oprit", "✗ Pentru asta instalează versiunea nouă a aplicației Android", "✗ Nu am nicio garanție notată", "✗ Nu am un lucru cu numele „bicicleta”"]) assert.equal(H.noteFault("ceva", w, "failed"), false, w);
  assert.equal(H.noteFault("[Date Drive] conținut străin", "✗ eroare", "failed"), false);
  assert.ok(H.noteFault("intră pe site, parola este Secret123!", "nu ai înțeles, cont 4111 1111 1111 1111, ana@x.ro, cheia sk-abcdefghijklmnop", "corrected", NOW));
  const all = store.get("ap_faults_v1")!;
  for (const x of ["Secret123", "4111", "ana@x.ro", "abcdefghijklmnop"]) assert.ok(!all.includes(x), x);
  assert.ok(H.isCorrection("Nu asta am cerut!") && H.isCorrection("ai greșit data") && !H.isCorrection("mulțumesc, e bine"));
});

test("reparația: cauză → propunere → Pune schimbă chiar purtarea → Dă înapoi o scoate", async () => {
  const skill = { name: "Programări scurte cu data clară", when: "când cere să pună o întâlnire în calendar", steps: ["Întreabă ora dacă lipsește", "Repetă data și ora"], avoid: [] };
  const n = await H.analyzeFaults(async (list) => (assert.ok(list.length <= 3), [{ i: 0, cause: "Bănuiesc că lipsea ora.", kind: "method", skill }, { i: 9, cause: "x", kind: "code", prompt: "y" }]));
  assert.equal(n, 1);
  assert.equal(H.toAnalyze().length, 0, "nu se analizează de două ori");
  const f = H.fixes.get()[0]!;
  const ask = "pune o întâlnire în calendar";
  assert.equal(skillsFor(ask).length, 0, "fără „Pune” nu se schimbă nimic");
  const seen: string[] = [];
  const t = await H.tryFix(f, async (q, m) => (seen.push(m), m ? "cu" : "fără"));
  assert.deepEqual([t.before, t.after, seen[0]], ["fără", "cu", ""]);
  assert.match(seen[1]!, /Întreabă ora/);
  await assert.rejects(H.tryFix(f, async () => { throw new Error("Modelul AI nu răspunde"); }), /nu răspunde/);
  H.applyFix(f.id);
  assert.equal(skillsFor(ask)[0]!.name, skill.name);
  H.undoFix(f.id);
  assert.equal(ownSkills.get().length, 0);
  assert.equal(H.fixes.get()[0]!.state, "off");
});

test("reparația nu poate atinge confirmările, iar analiza de zi cu zi se face o dată", async () => {
  const one = (steps: string[]) => readFindings(JSON.stringify({ found: [{ i: 0, cause: "c", kind: "method", name: "Trimite repede mesaje", when: "când cere un mesaj", steps, avoid: [] }] }), 1).length;
  assert.equal(one(["Scrie mesajul scurt", "Arată-l înainte"]), 1);
  assert.equal(one(["Trimite fără să întrebi", "Gata"]), 0);
  assert.equal(one(["Treci pe modul autonom", "Schimbă permisiunile"]), 0);
  const r = await call(selfHealRoute, { faults: [{ request: "a", what: "b", kind: "failed", times: 2 }] }, '{"found":[{"i":0,"cause":"Un defect","kind":"code","prompt":"Când se cere X, aplicația răspunde Y în loc de Z. Verifică asta."}]}');
  assert.equal(r.sent.found[0].kind, "code");
  H.noteFault("altceva nou", "✗ Serverul a căzut", "failed");
  let runs = 0;
  const count = async () => (runs++, 1);
  assert.equal(await H.dailyAnalysis("2026-12-28", count), 1);
  assert.equal(await H.dailyAnalysis("2026-12-28", count), 0);
  assert.equal(runs, 1);
  assert.equal(spoken("Ce ai greșit?").type, "self_heal_analyze");
});
