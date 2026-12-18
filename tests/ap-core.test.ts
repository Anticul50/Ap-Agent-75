/**
 * Teste pentru modulele adăugate în decembrie 2026 (audit): financiar PFA, echipa de agenți, permisiuni,
 * modelul de pe telefon, sincronizare, server opțional, politica de acțiuni, notificări, licitații, WhatsApp.
 * Rulează fără rețea și fără chei: tot ce e extern e simulat.
 */
import test from "node:test";
import assert from "node:assert/strict";

// ── mediu de browser minimal (localStorage, window, evenimente) ──
const store = new Map<string, string>();
const listeners = new Map<string, Set<(e: any) => void>>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
};
(globalThis as any).sessionStorage = (globalThis as any).localStorage;
(globalThis as any).CustomEvent = class {
  type: string;
  detail: any;
  constructor(type: string, init?: any) {
    this.type = type;
    this.detail = init?.detail;
  }
};
(globalThis as any).window = {
  location: { host: "localhost:3000", origin: "http://localhost:3000", href: "http://localhost:3000/", search: "" },
  addEventListener: (t: string, f: any) => {
    if (!listeners.has(t)) listeners.set(t, new Set());
    listeners.get(t)!.add(f);
  },
  removeEventListener: (t: string, f: any) => listeners.get(t)?.delete(f),
  dispatchEvent: (e: any) => {
    listeners.get(e.type)?.forEach((f) => f(e));
    return true;
  },
};
const reset = () => store.clear();

// ─────────────── Financiar PFA ───────────────
test("Financiar: sume în format românesc", async () => {
  const f = await import("../src/lib/finance");
  assert.equal(f.parseAmount("2.000"), 2000);
  assert.equal(f.parseAmount("12.500"), 12500);
  assert.equal(f.parseAmount("2.500,50"), 2500.5);
  assert.equal(f.parseAmount("1,200.75"), 1200.75);
  assert.equal(f.parseAmount("300 lei"), 300);
  assert.equal(f.parseAmount("2.5"), 2.5);
  assert.equal(f.parseAmount("abc"), 0);
  assert.equal(f.parseAmount("-50"), 0);
});

test("Financiar: tipuri, totaluri, facturi scadente, încasare", async () => {
  reset();
  const f = await import("../src/lib/finance");
  assert.equal(f.normalizeKind("cheltuială"), "cheltuiala");
  assert.equal(f.normalizeKind("factura"), "factura");
  assert.equal(f.normalizeKind("am primit"), "incasare");
  f.addFinance({ kind: "incasare", amount: "2.000", party: "Firma X" });
  f.addFinance({ kind: "cheltuiala", amount: "300", party: "Contabil" });
  f.addFinance({ kind: "factura", amount: "1500", party: "Primăria Cluj", dueDate: "2000-01-01" });
  assert.equal(f.addFinance({ amount: "zero" }), null);
  let t = f.financeTotals();
  assert.equal(t.monthIncome, 2000);
  assert.equal(t.monthExpense, 300);
  assert.equal(t.unpaid.length, 1);
  assert.equal(t.overdue.length, 1);
  assert.equal(f.markInvoicePaid("primăria")?.party, "Primăria Cluj");
  t = f.financeTotals();
  assert.equal(t.unpaid.length, 0);
  assert.equal(t.monthIncome, 3500, "încasarea facturii se adaugă la încasări");
  assert.equal(f.markInvoicePaid("nu există"), null);
  assert.match(f.financeSnapshot(), /FINANCIAR PFA/);
});

// ─────────────── Echipa de agenți ───────────────
test("Echipa: programare zilnică, L–V, săptămânală, interval și fereastra de 6 ore", async () => {
  reset();
  const t = await import("../src/sdk/agent-team");
  const s = t.loadTeamState();
  const byId = (id: string) => t.TEAM.find((a) => a.id === id)!;
  const fri1640 = new Date(2026, 11, 18, 16, 40); // vineri
  const sat0900 = new Date(2026, 11, 19, 9, 0); // sâmbătă
  const fri2330 = new Date(2026, 11, 18, 23, 30);
  assert.equal(t.isDue(byId("raport-vineri"), s, fri1640), true);
  assert.equal(t.isDue(byId("raport-vineri"), s, sat0900), false, "săptămânal doar vinerea");
  assert.equal(t.isDue(byId("licitatii"), s, sat0900), false, "L–V nu rulează sâmbăta");
  assert.equal(t.isDue(byId("inbox"), s, fri2330), false, "raportul de la 08:00 nu mai rulează după 6 ore");
  assert.equal(t.isDue(byId("whatsapp"), s, fri1640), true, "interval: niciodată rulat");
  s.lastRun.whatsapp = fri1640.getTime() - 3600_000;
  assert.equal(t.isDue(byId("whatsapp"), s, fri1640), false, "interval de 3 ore: încă nu");
  s.lastRun["raport-vineri"] = fri1640.getTime();
  assert.equal(t.isDue(byId("raport-vineri"), s, new Date(2026, 11, 18, 17, 0)), false, "o singură dată pe zi");
  assert.equal(t.isOn(byId("idei-revista"), s), false, "marketingul e oprit implicit");
  assert.match(t.scheduleText(byId("licitatii").schedule), /L–V/);
});

test("Echipa: dispecerul de task-uri raportează întârziatele și pe cele de azi", async () => {
  reset();
  const t = await import("../src/sdk/agent-team");
  const pad = (n: number) => String(n).padStart(2, "0");
  const d = new Date();
  const today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  store.set("ap_agent_tasks", JSON.stringify([
    { title: "Ofertă primărie", completed: false, dueDate: "2000-01-01" },
    { title: "Sună contabilul", completed: false, dueDate: today },
    { title: "Gata deja", completed: true, dueDate: "2000-01-01" },
  ]));
  const text = await t.runAgent(t.TEAM.find((a) => a.id === "taskuri")!);
  assert.match(text, /Întârziate: Ofertă primărie/);
  assert.match(text, /Pentru azi: Sună contabilul/);
  assert.doesNotMatch(text, /Gata deja/);
  assert.ok(t.loadTeamState().lastRun.taskuri > 0);
});

// ─────────────── Permisiuni ───────────────
test("Permisiuni: generale + dispozitiv, fără duplicate, retragere, linii scurte primele", async () => {
  reset();
  const g = await import("../src/lib/device-grants");
  g.recordGrant("contacts" as any);
  assert.equal(g.recordPermission("Poți să-mi citești calendarul oricând"), "Poți să-mi citești calendarul oricând");
  g.recordPermission("poți să-mi citești calendarul oricând");
  g.recordPermission("Ai voie să salvezi informații despre proiecte");
  const lines = g.grantsLines();
  assert.equal(lines.length, 3, "dispozitiv + 2 permisiuni (duplicatul ignorat)");
  assert.ok(lines.every((l) => l.length <= 290));
  assert.equal(g.revokePermission("salvezi"), true);
  assert.equal(g.grantsLines().length, 2);
  assert.equal(g.revokePermission("nu există"), false);
  assert.match(g.grantsSummary(), /PERMISIUNI DATE DEJA/);
});

// ─────────────── Politica de acțiuni ───────────────
test("Politica: trimiterile și calendarul cer „da”; notițele și citirile nu", async () => {
  const p = await import("../src/sdk/action-policy");
  const confirm = ["gmail_send", "whatsapp_send", "gmail_draft", "calendar_add"];
  const safe = ["finance_add", "grant_permission", "drive_find", "run_team_agent", "whatsapp_message"];
  for (const type of confirm) assert.equal(p.classifyAction({ type } as any), "confirm", type);
  for (const type of safe) assert.equal(p.classifyAction({ type } as any), "safe", type);
  assert.match(p.describeAction({ type: "gmail_send", to: "a@b.ro", value: "text" } as any), /TRIMIT/);
  assert.equal(p.isConfirmUtterance("da"), true);
  assert.equal(p.isCancelUtterance("nu"), true);
});

// ─────────────── Modelul de pe telefon ───────────────
test("Model local: JSON tolerant și doar acțiuni sigure", async () => {
  const l = await import("../src/lib/local-llm");
  const r = l.parseLocalJson('```json\n{"reply":"Gata","actions":[{"type":"finance_add","value":"100"},{"type":"gmail_send","to":"x@y.ro"}]}\n```');
  assert.equal(r.reply, "Gata");
  assert.deepEqual(r.actions.map((a: any) => a.type), ["finance_add"], "trimiterea e filtrată");
  assert.equal(l.parseLocalJson("Doar text, fără JSON").reply, "Doar text, fără JSON");
  assert.equal(l.parseLocalJson('Iată: {"reply":"ok","actions":[]} gata').reply, "ok");
  assert.equal(l.localAvailable(), false, "în browser nu există modelul de pe telefon");
  assert.equal(l.localReady(), false);
});

test("Model local: generare prin puntea Android (simulată), cu răspuns și eroare", async () => {
  reset();
  const l = await import("../src/lib/local-llm");
  (globalThis as any).window.APNative = {
    localModelStatus: () => JSON.stringify({ models: [], active: "gemma4-e2b", activeLabel: "Gemma 4 E2B", loaded: true, backend: "GPU", busy: false, error: "" }),
    localModelGenerate: (id: string, _s: string, prompt: string) =>
      setTimeout(() => {
        const detail = prompt.includes("eroare")
          ? { type: "llm", id, ok: false, error: "memorie insuficientă" }
          : { type: "llm", id, ok: true, text: '{"reply":"Salut, CJ","actions":[]}', model: "Gemma 4 E2B", backend: "GPU", ms: 900 };
        (globalThis as any).window.dispatchEvent(new (globalThis as any).CustomEvent("ap-native", { detail }));
      }, 5),
  };
  try {
    assert.equal(l.localReady(), true);
    const r = await l.localAgentTurn({ message: "salut", history: [], memory: [], tasks: [] });
    assert.equal(r.reply, "Salut, CJ");
    assert.match(r.provider, /Gemma 4 E2B pe telefon \(GPU\)/);
    await assert.rejects(l.localGenerate("s", "eroare"), /memorie insuficientă/);
    l.setLocalMode("always");
    assert.equal(l.getLocalMode(), "always");
  } finally {
    delete (globalThis as any).window.APNative;
  }
});

// ─────────────── Server opțional (aplicația cu interfața inclusă) ───────────────
test("Server opțional: în browser aceeași origine; în APK fără server = fără /api", async () => {
  reset();
  const sb = await import("../src/lib/server-base");
  assert.equal(sb.isBundledApp(), false);
  assert.equal(sb.getServerBase(), "");
  assert.equal(sb.apiOrigin(), "http://localhost:3000");
  const w = (globalThis as any).window;
  const prev = w.location;
  w.location = { host: sb.BUNDLED_HOST, origin: "https://" + sb.BUNDLED_HOST, href: "https://" + sb.BUNDLED_HOST + "/", search: "" };
  try {
    assert.equal(sb.isBundledApp(), true);
    assert.equal(sb.getServerBase(), "");
    assert.equal(sb.setServerBase("http://nesigur.ro"), "", "doar https");
    assert.equal(sb.setServerBase("https://aura.run.app/"), "https://aura.run.app");
    assert.equal(sb.apiOrigin(), "https://aura.run.app");
    assert.equal(sb.wsUrl("/ws/live"), "wss://aura.run.app/ws/live");
  } finally {
    w.location = prev;
  }
});

// ─────────────── Sincronizare ───────────────
test("Sincronizare: memoria și finanțele se îmbină după cea mai nouă versiune", async () => {
  const s = await import("../src/lib/state-sync");
  const mem = (s.SYNC_SPECS as any).memories;
  const fin = (s.SYNC_SPECS as any).finance;
  assert.ok(mem && fin && (s.SYNC_SPECS as any).grants && (s.SYNC_SPECS as any).team);
  const merged = s.mergeLists(mem, [{ id: "1", value: "vechi", updatedAt: "2026-12-01" }], [{ id: "1", value: "nou", updatedAt: "2026-12-10" }, { id: "2", value: "z", updatedAt: "2026-12-05" }], {});
  assert.deepEqual(merged.map((x: any) => x.value).sort(), ["nou", "z"]);
});

// ─────────────── Notificările telefonului ───────────────
test("Notificări: grupare pe aplicații și context pentru agent", async () => {
  const n = await import("../src/lib/phone-notifications");
  const now = Date.now();
  const items = [
    { key: "1", pkg: "com.whatsapp", app: "WhatsApp", title: "Ion", text: "Ne vedem mâine?", category: "msg", at: now - 1000 },
    { key: "2", pkg: "com.whatsapp", app: "WhatsApp", title: "Maria", text: "Factura e gata", category: "msg", at: now - 500 },
    { key: "3", pkg: "com.samsung.android.messaging", app: "Mesaje", title: "Banca", text: "Cod", category: "msg", at: now - 200 },
  ];
  const lines = n.summarizeNotifications(items as any);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^WhatsApp: Maria/);
  assert.equal(n.notificationsSupported(), false);
  assert.equal(n.phoneNotificationsSnapshot(), "");
});

// ─────────────── Licitații ───────────────
test("Licitații: potrivire fără diacritice și surse simulate (SEAP, TED, una căzută)", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ap-tenders-"));
  const cwd = process.cwd();
  process.chdir(dir);
  const realFetch = globalThis.fetch;
  (globalThis as any).fetch = async (url: string) => {
    if (url.includes("GetCNoticeList")) return { ok: true, json: async () => ({ items: [{ noticeId: 1, contractTitle: "Servicii de curățenie - contract rezervat unităților protejate", contractingAuthorityNameAndFN: "Primăria Cluj" }, { noticeId: 2, contractTitle: "Asfaltare" }] }) };
    if (url.includes("DirectAcquisition")) return { ok: false, status: 500, json: async () => ({}) };
    if (url.includes("ted.europa.eu")) return { ok: true, json: async () => ({ notices: [{ "publication-number": "9-2026", "notice-title": { ron: "Achiziție rezervată art. 56" }, "buyer-name": { ron: ["Spital"] }, "publication-date": "2026-12-17", links: { html: { RON: "https://ted.europa.eu/x" } } }] }) };
    throw new Error("neașteptat " + url);
  };
  try {
    const t = await import("../src/lib/tenders.server");
    assert.deepEqual(t.matchKeywords("Contract REZERVAT unităților Protejate", ["protejat", "xx"]), ["protejat"]);
    await t.runTenders(3);
    const st = t.tendersStatus();
    assert.equal(st.items.length, 2);
    assert.ok(st.errors["SEAP achiziții directe"], "sursa căzută e raportată, restul merg");
    await t.runTenders(3);
    assert.equal(t.tendersStatus().items.length, 2, "fără duplicate la a doua rulare");
  } finally {
    (globalThis as any).fetch = realFetch;
    process.chdir(cwd);
  }
});

// ─────────────── WhatsApp Business ───────────────
test("WhatsApp Business: verificare webhook, semnătură, regula de 24 h", async () => {
  const crypto = await import("node:crypto");
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ap-wa-"));
  const cwd = process.cwd();
  process.chdir(dir);
  Object.assign(process.env, { WHATSAPP_TOKEN: "T", WHATSAPP_PHONE_NUMBER_ID: "1", WHATSAPP_VERIFY_TOKEN: "vt", WHATSAPP_APP_SECRET: "sec" });
  const realFetch = globalThis.fetch;
  const sent: any[] = [];
  (globalThis as any).fetch = async (_u: string, init: any) => {
    sent.push(JSON.parse(init.body));
    return { ok: true, status: 200, json: async () => ({ messages: [{ id: "out1" }] }) };
  };
  try {
    const w = await import("../src/lib/whatsapp-cloud.server");
    assert.equal(w.waVerify({ "hub.mode": "subscribe", "hub.verify_token": "vt", "hub.challenge": "42" }), "42");
    assert.equal(w.waVerify({ "hub.mode": "subscribe", "hub.verify_token": "gresit" }), null);
    const body = { entry: [{ changes: [{ value: { contacts: [{ wa_id: "40722123456", profile: { name: "Ion Pop" } }], messages: [{ id: "m1", from: "40722123456", timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: "Mai e valabilă oferta?" } }] } }] }] };
    const raw = Buffer.from(JSON.stringify(body));
    const sig = "sha256=" + crypto.createHmac("sha256", "sec").update(raw).digest("hex");
    assert.equal(w.waSignatureOk(raw, sig), true);
    assert.equal(w.waSignatureOk(raw, "sha256=00"), false);
    assert.equal(w.waIngest(body), 1);
    assert.equal(w.waIngest(body), 0, "fără duplicate");
    assert.equal(w.waNormalize("0722 123 456"), "40722123456");
    const old = await w.waSend("0733000000", "Salut");
    assert.equal(old.ok, false, "fără mesaj primit în 24 h nu se poate răspunde liber");
    const ok = await w.waSend("ion", "Da, până vineri.");
    assert.equal(ok.ok, true);
    assert.equal(sent.at(-1).to, "40722123456");
  } finally {
    (globalThis as any).fetch = realFetch;
    process.chdir(cwd);
  }
});

// ─────────────── Cost Guard: evidența readusă după repornire ───────────────
test("Cost Guard: importul evidenței păstrează costul mai mare și ignoră altă lună", async () => {
  const { CostBudgetGuard } = await import("../src/sdk/security-cost-guard");
  const g = new CostBudgetGuard({ monthlyCeilingEur: 6, ledgerFilePath: null } as any);
  const cur = g.exportLedger();
  g.importLedger({ monthKey: cur.monthKey, monthlySpentEur: 5.9, dateKey: cur.dateKey, dailySpentEur: 0.05 });
  assert.equal(g.exportLedger().monthlySpentEur, 5.9, "costul lunii nu se pierde la repornire");
  g.importLedger({ monthKey: "1999-01", monthlySpentEur: 100 });
  assert.equal(g.exportLedger().monthlySpentEur, 5.9, "altă lună e ignorată");
  g.importLedger({ monthKey: cur.monthKey, monthlySpentEur: 1 });
  assert.equal(g.exportLedger().monthlySpentEur, 5.9, "nu scade niciodată");
  assert.equal(g.canSpend(0.5).allowed, false, "aproape de limită: apelul mare e refuzat");
});
