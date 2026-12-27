import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import express from "express";
import JSZip from "jszip";

const store = new Map<string, string>();
const g = globalThis as any;
g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
g.window = Object.assign(new EventTarget(), { localStorage: g.localStorage, location: { search: "", origin: "https://x.ro" } });

const O = await import("../src/lib/site-offer");
const S = await import("../src/server/site-offer.server");
const D = await import("../src/lib/tender-dossier");
const SD = await import("../src/server/seap-docs.server");
const DS = await import("../src/server/tender-dossier.server");
const R = await import("../src/lib/receipt");
const F = await import("../src/lib/finance");
const P = await import("../src/lib/phone-controls");
const Q = await import("../src/sdk/quick-commands");
const QR = await import("../src/lib/qr");
beforeEach(() => {
  store.clear();
  delete g.window.APNative;
});

test("auditul adună problemele din mai multe pagini, iar oferta are ore și preț din tariful tău", async () => {
  const page = (body: string) => `<html lang="ro"><head><title>Firma</title></head><body><main><h1>Bun venit</h1><a href="#continut">Sari la conținut</a>${body}${"text ".repeat(80)}</main></body></html>`;
  const site: Record<string, string> = {
    "https://firma.ro/": page('<img src="a.jpg"><a href="/contact">Contact</a><a href="https://alt.ro/x">Alt</a><a href="/fisa.pdf">PDF</a><a href="/lipsa">Lipsă</a>'),
    "https://firma.ro/contact": page('<img src="b.jpg"><img src="c.jpg"><input name="email">'),
  };
  const asked: string[] = [];
  const audit = await S.auditSite("firma.ro", async (u) => {
    const url = new URL(u).href;
    asked.push(url);
    if (!site[url]) throw new Error("404");
    return { html: site[url]!, url };
  });
  assert.deepEqual(asked, ["https://firma.ro/", "https://firma.ro/contact", "https://firma.ro/lipsa"]);
  assert.deepEqual(audit.failedPages, ["https://firma.ro/lipsa"]);
  const img = audit.findings.find((f) => f.id === "img_alt")!;
  assert.deepEqual([img.count, img.pages], [3, 2]);
  assert.ok(audit.findings.some((f) => f.id === "form_labels"));
  const offer = { id: "1", client: "Firma SRL", audit, lines: O.offerLines(audit), days: 10, notes: "", updatedAt: "2026-12-27T10:00:00Z" };
  const p = { id: "firma" as const, name: "Access Power", contact: "", about: "", rate: 100, updatedAt: "" };
  const t = O.offerTotals(offer, 100);
  assert.equal(t.price, t.hours * 100);
  assert.match(O.offerMarkdown(offer, p), /Pentru o persoană nevăzătoare, ele nu există\. \(3 cazuri, 2 pagini/);
  // Fără tarif, prețul nu se inventează.
  assert.match(O.offerMarkdown(offer, { ...p, rate: 0 }), /Preț: \[de completat\]/);
});

test("documentul semnat (.p7s) se scoate din semnătură, și când e fragmentat", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "p7s-"));
  const f = (n: string) => path.join(dir, n);
  const body = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(9000, "ab\0c"), Buffer.from("%%EOF")]);
  fs.writeFileSync(f("d.pdf"), body);
  const ssl = (...a: string[]) => execFileSync("openssl", a, { stdio: "pipe" });
  ssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", f("k"), "-out", f("c"), "-subj", "/CN=x", "-days", "2");
  for (const [out, extra] of [["a", []], ["b", ["-stream", "-indef"]]] as const) {
    ssl("cms", "-sign", "-binary", "-nodetach", "-in", f("d.pdf"), "-signer", f("c"), "-inkey", f("k"), "-outform", "DER", "-out", f(out), ...extra);
    assert.ok(SD.unwrapSigned(fs.readFileSync(f(out)))?.equals(body), out);
  }
  ssl("cms", "-sign", "-binary", "-in", f("d.pdf"), "-signer", f("c"), "-inkey", f("k"), "-outform", "DER", "-out", f("det"));
  assert.equal(SD.unwrapSigned(fs.readFileSync(f("det"))), null);
  assert.equal(SD.unwrapSigned(Buffer.from("nu e semnătură")), null);
  fs.rmSync(dir, { recursive: true });
});

test("SEAP: ia secțiunile și fișierele cu cookie-ul listei, iar ce nu merge se spune", async () => {
  const zip = new JSZip();
  zip.file("caiet de sarcini.txt", "x");
  const calls: string[] = [];
  const text = "Ofertantul trebuie să fie unitate protejată autorizată conform Legii 448/2006. ".repeat(3);
  const get = async (url: string, h?: Record<string, string>) => {
    calls.push(`${url.split("/api-pub/")[1]?.split("?")[0]} ${h?.Cookie || ""}`.trim());
    if (url.includes("GetSection3View")) return Response.json({ id: 7, efCriteriaMin: `<p>${text}</p>`, cod: "a".repeat(40) });
    if (url.includes("GetSection4View")) return new Response("", { status: 403 });
    if (url.includes("GetDfNotice"))
      return new Response(JSON.stringify({ dfNoticeDocs: [{ noticeDocumentName: "Plan.dwg", noticeDocumentUrl: "https://www.e-licitatie.ro/api-pub/files/1" }, { noticeDocumentName: "Fisa de date.txt", noticeDocumentUrl: "https://www.e-licitatie.ro/api-pub/files/2" }, { noticeDocumentName: "Rau.txt", noticeDocumentUrl: "https://alt-site.ro/x" }] }), { headers: { "Set-Cookie": "sesiune=abc; Path=/; HttpOnly" } });
    return new Response(text);
  };
  const out = await SD.collectTender({ id: "seap-1", cNoticeId: 5, sysNoticeTypeId: 2 }, get);
  assert.deepEqual(out.docs.map((d) => d.name), ["Anunț: condiții de participare", "Fisa de date.txt"]);
  assert.ok(!out.docs[0]!.text.includes("aaaa"));
  assert.ok(calls.includes("files/2 sesiune=abc"));
  assert.equal(out.gaps.length, 3);
  assert.ok(!calls.some((c) => c.includes("alt-site")));
  await assert.rejects(SD.collectTender({ id: "seap-1" }, get), /Salvează și caută acum/);
});

test("dosarul: fragmentele inventate sunt marcate, iar fără descrierea firmei nu există verdict", async () => {
  const src = "Ofertanții vor depune DUAE completat. Garanția de participare este de 1.500 lei.";
  const app = express().use(express.json());
  const reply: any = { requirements: [{ text: "DUAE", quote: "vor depune DUAE completat" }, { text: "ISO 9001", quote: "certificat ISO 9001 obligatoriu" }], money: [{ text: "Garanție 1.500 lei", quote: "garanția de participare este de 1.500" }] };
  app.use("/d", DS.createDossierRouter({ tender: async () => undefined, collect: SD.collectTender, ask: async (sys) => (sys.includes("verdict") ? JSON.stringify({ verdict: "merita", why: ["ok"], draft: "## Propunere" }) : JSON.stringify(reply)) }));
  const srv = app.listen(0);
  try {
    const post = async (p: string, b: object) => {
      const r = await fetch(`http://127.0.0.1:${(srv.address() as any).port}/d${p}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
      return [r.status, await r.json()] as [number, any];
    };
    const [, x] = await post("/extract", { name: "Fișa", text: src });
    assert.deepEqual(x.facts.requirements.map((q: any) => q.checked), [true, false]);
    assert.equal(x.facts.money[0].checked, true);
    assert.equal((await post("/decide", { about: "", facts: x.facts }))[1].conclusion.verdict, "nu_stiu");
    assert.equal((await post("/decide", { about: "Facem audit de accesibilitate și avem autorizație de unitate protejată.", facts: x.facts }))[1].conclusion.verdict, "merita");
    assert.equal((await post("/collect", { id: "nu-e" }))[0], 404);
  } finally {
    srv.close();
  }
});

test("un dosar foarte lung păstrează bucățile cu cerințe", () => {
  const long = (w: string) => `${w} `.repeat(3500);
  const docs = [...Array(9)].map((_, i) => ({ name: `d${i}`, text: i === 8 ? long("cerință termen") : long("plan parter") }));
  const { parts, dropped } = D.dossierParts(docs);
  assert.equal(parts.length, D.MAX_PARTS);
  assert.ok(dropped > 0 && parts.some((p) => p.name === "d8"));
  const m = D.mergeFacts([{ ...D.EMPTY_FACTS, requirements: [{ text: "DUAE", checked: false }] }, { ...D.EMPTY_FACTS, requirements: [{ text: "duae.", checked: true }] }]);
  assert.deepEqual(m.requirements.map((r) => r.checked), [true]);
});

test("bonul: total, dată, firmă și CIF; subtotalul, TVA-ul și restul nu se iau drept total", () => {
  const now = new Date("2026-12-27T12:00:00");
  const bon = "MEGA IMAGE S.R.L.\nBD. TIMISOARA 26\nC.I.F.: RO 6719278\nPAINE 1 X 5,50\nLAPTE 2 X 7,25\nSUBTOTAL 20,00\nTOTAL LEI 1.020,00\nTOTAL TVA B 9% 1,65\nNUMERAR 1.100,00\nREST 80,00\n24.12.2026 18:22\nCIF CLIENT 14399840";
  assert.deepEqual(R.parseReceipt(bon, now), { amount: 1020, date: "2026-12-24", party: "MEGA IMAGE S.R.L.", cif: "6719278" });
  assert.equal(R.parseReceipt("Magazin\nTOTAL\n45, 50\nDATA 31.12.2031", now).amount, 45.5);
  assert.equal(R.parseReceipt("Magazin\nTOTAL\n45, 50\nDATA 31.12.2031", now).date, "");
  assert.equal(R.parseReceipt("fără sumă", now).amount, 0);
  assert.equal(R.parseReceipt("C.I.F. R011607939", now).cif, "11607939");
  assert.ok(R.validCif("14399840") && !R.validCif("14399841"));
  F.addFinance({ kind: "cheltuiala", amount: "1.020,00", date: "2026-12-24", party: "Mega" });
  assert.equal(R.sameReceipt({ amount: 1020, date: "2026-12-24" })?.party, "Mega");
  assert.equal(R.sameReceipt({ amount: 1020, date: "2026-12-25" }), undefined);
});

test("comenzile telefonului: clare, doar pentru aplicații care există, iar în browser se spune adevărul", () => {
  const c = (t: string) => { const a = P.parsePhoneCommand(t); return a && `${a.type}:${a.value ?? a.title}`; };
  assert.equal(c("Aprinde lanterna!"), "phone_torch:on");
  assert.equal(c("stinge lanterna"), "phone_torch:off");
  assert.equal(c("pune volumul la jumătate"), "phone_volume:50");
  assert.equal(c("volum la 30%"), "phone_volume:30");
  assert.equal(c("dă mai tare"), "phone_volume:up");
  assert.equal(c("melodia următoare"), "phone_media:next");
  assert.equal(c("deschide YouTube"), null);
  assert.match(P.runPhoneAction({ type: "phone_torch", value: "on" }), /^✗ .*doar în aplicația Android/);
  const did: string[] = [];
  g.window.APNative = {
    listApps: () => JSON.stringify([{ name: "YouTube", pkg: "yt" }, { name: "YouTube Music", pkg: "ytm" }, { name: "Hărți", pkg: "maps" }, { name: "Setări", pkg: "set" }]),
    openApp: (p: string) => (did.push(p), ""), phoneTorch: () => "Telefonul nu are lanternă.", phoneVolume: (l: number) => String(l), phoneMedia: () => "",
  };
  assert.equal(c("deschide YouTube"), "phone_open_app:YouTube");
  assert.equal(c("deschide sarcinile"), null);
  assert.equal(c("deschide setările"), null);
  assert.equal(c("deschide aplicația setări"), "phone_open_app:Setări");
  assert.equal(P.runPhoneAction({ type: "phone_open_app", title: "harti" }), "✓ Am deschis Hărți");
  assert.deepEqual(did, ["maps"]);
  assert.equal(P.runPhoneAction({ type: "phone_torch", value: "on" }), "✗ Telefonul nu are lanternă.");
  assert.equal(P.runPhoneAction({ type: "phone_volume", value: "40" }), "✓ Volumul e la 40%");
});

test("comenzile rapide pentru ofertă și bon", () => {
  const a = Q.tryQuickCommand("Verifică site-ul Firma-Mea.ro și fă oferta", {})?.actions[0];
  assert.deepEqual([a?.type, a?.value], ["site_offer", "firma-mea.ro"]);
  assert.equal(Q.tryQuickCommand("Trece bonul la cheltuieli", {})?.actions[0]?.type, "receipt_scan");
  assert.equal(Q.tryQuickCommand("verifică factura", {}), null);
});

test("codul QR are mărimea corectă, colțurile fixe și refuză textul prea lung", () => {
  const m = QR.qrMatrix("https://accesspower.ro");
  assert.equal(m.length, 25);
  assert.equal(m.map((r) => r.map((x) => (x ? 1 : 0)).join("")).slice(0, 7).map((r) => r.slice(0, 7)).join("|"), "1111111|1000001|1011101|1011101|1011101|1000001|1111111");
  // Amprenta codurilor (scurt, cu diacritice, lung), identice cu biblioteca „qrcode” și citite corect de ZXing.
  const print = crypto.createHash("sha256").update(["https://accesspower.ro", "Bună ziua, șțăîâ!", "z".repeat(1400)].map((t) => QR.qrMatrix(t).map((r) => r.map(Number).join("")).join("\n")).join("|")).digest("hex");
  assert.equal(print.slice(0, 16), "cdf6d87092d872d7");
  assert.equal(QR.wifiText("Casa;mea", "p:a"), "WIFI:T:WPA;S:Casa\\;mea;P:p\\:a;;");
  assert.throws(() => QR.qrMatrix("x".repeat(2400)), /prea lung/);
});
