import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import type { AddressInfo } from "node:net";
import { accessGuard } from "../src/lib/access-guard.server";
import type { SiteAudit } from "../src/lib/site-offer";
import {
  BADGE_RECHECK_INTERVAL_MS,
  createApsBadgeRouter,
  recheckDueBadges,
  type ApsBadgeRecord,
  type ApsBadgeStore,
} from "../src/server/aps-badge.server";

function memStore(initial: ApsBadgeRecord[] = []): ApsBadgeStore {
  let items = [...initial];
  return {
    list: () => items,
    save: (next) => {
      items = [...next];
    },
  };
}

function makeAudit(overrides: Partial<SiteAudit> = {}): SiteAudit {
  return {
    url: "https://firma-buna.ro/",
    host: "firma-buna.ro",
    title: "Firma Bună",
    at: "2026-12-27T12:00:00.000Z",
    pages: ["/", "/contact"],
    failedPages: [],
    findings: [],
    passed: ["Limba paginii declarată", "Titluri în ordine"],
    thin: false,
    ...overrides,
  };
}

test("fără cheie nu se poate crea sau șterge un ecuson, și doar cele două căi publice sunt deschise", async () => {
  const prevKey = process.env.AP_ACCESS_KEY;
  process.env.AP_ACCESS_KEY = "cheie-secreta-ecuson";
  const store = memStore();
  const app = express();
  app.use(express.json());
  app.use(accessGuard);
  app.use(
    "/api/aps-badge",
    createApsBadgeRouter({
      store,
      audit: async () => makeAudit(),
      now: () => new Date("2026-12-27T12:00:00.000Z"),
    })
  );
  const srv = app.listen(0);
  try {
    const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;

    // Fără cheie: listare, creare, ștergere și reverificare sunt blocate cu 401.
    assert.equal((await fetch(`${base}/api/aps-badge`)).status, 401);
    assert.equal(
      (
        await fetch(`${base}/api/aps-badge`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: "firma-buna.ro", client: "Firma Bună" }),
        })
      ).status,
      401
    );
    assert.equal((await fetch(`${base}/API/APS-BADGE`, { method: "POST" })).status, 401);
    assert.equal((await fetch(`${base}/api/aps-badge/abcd1234`, { method: "DELETE" })).status, 401);
    assert.equal((await fetch(`${base}/api/aps-badge/abcd1234/check`, { method: "POST" })).status, 401);

    // Cu cheie: se creează ecusonul.
    const createdResp = await fetch(`${base}/api/aps-badge`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-ap-key": "cheie-secreta-ecuson" },
      body: JSON.stringify({ url: "firma-buna.ro", client: "Firma Bună <script>alert(1)</script>" }),
    });
    assert.equal(createdResp.status, 201);
    const created = (await createdResp.json()) as { badge: ApsBadgeRecord & { embedHtml: string } };
    const id = created.badge.id;
    assert.equal(created.badge.status, "verified");
    assert.ok(created.badge.embedHtml.includes(`/api/aps-badge/${id}.svg`));
    assert.ok(created.badge.embedHtml.includes(`/api/aps-badge/${id}/certificat`));

    // Doar cele două căi publice (GET .svg și GET /certificat) sunt deschise fără cheie!
    const svgResp = await fetch(`${base}/api/aps-badge/${id}.svg`);
    assert.equal(svgResp.status, 200);
    assert.match(svgResp.headers.get("content-type") || "", /image\/svg\+xml/);
    const svgText = await svgResp.text();
    assert.match(svgText, /AccessPower APS/);
    assert.match(svgText, /Verificat/);
    assert.equal(svgText.includes("<script>"), false);

    const certResp = await fetch(`${base}/api/aps-badge/${id}/certificat`);
    assert.equal(certResp.status, 200);
    assert.match(certResp.headers.get("content-type") || "", /text\/html/);
    assert.match(certResp.headers.get("content-security-policy") || "", /default-src 'none'/);
    const certHtml = await certResp.text();
    assert.match(certHtml, /Verificat automat APS/);
    assert.equal(certHtml.includes("<script>alert(1)</script>"), false, "HTML-ul trebuie să escapeze datele clientului");

    // Orice altă cale sau altă metodă HTTP rămâne protejată cu 401 fără cheie!
    assert.equal((await fetch(`${base}/api/aps-badge/${id}`)).status, 401);
    assert.equal((await fetch(`${base}/api/aps-badge/${id}/altceva`)).status, 401);
    assert.equal((await fetch(`${base}/api/aps-badge/${id}.svg`, { method: "POST" })).status, 401);
    assert.equal((await fetch(`${base}/api/aps-badge/${id}/certificat`, { method: "DELETE" })).status, 401);
    assert.equal((await fetch(`${base}/api/aps-badge/${id}`, { method: "DELETE" })).status, 401);
    assert.equal((await fetch(`${base}/api/aps-badge/${id}/check`, { method: "POST" })).status, 401);

    // Ștergerea reușește doar cu cheia de acces.
    const delOk = await fetch(`${base}/api/aps-badge/${id}`, {
      method: "DELETE",
      headers: { "x-ap-key": "cheie-secreta-ecuson" },
    });
    assert.equal(delOk.status, 200);
    assert.equal((await fetch(`${base}/api/aps-badge/${id}.svg`)).status, 404);
    assert.equal((await fetch(`${base}/api/aps-badge/${id}/certificat`)).status, 404);
  } finally {
    srv.close();
    if (prevKey === undefined) delete process.env.AP_ACCESS_KEY;
    else process.env.AP_ACCESS_KEY = prevKey;
  }
});

test("un site care nu răspunde apare „neverificat”, atât la creare cât și la reverificare", async () => {
  const store = memStore();
  let mode: "down" | "issues" | "ok" = "down";
  const app = express();
  app.use(express.json());
  app.use(
    "/api/aps-badge",
    createApsBadgeRouter({
      store,
      audit: async (u) => {
        if (mode === "down") throw new Error("fetch failed");
        if (mode === "issues") {
          return makeAudit({
            url: u,
            host: "magazin.ro",
            findings: [
              {
                id: "img_alt",
                title: "Imagini fără alt",
                criterion: "WCAG 1.1.1",
                severity: "critical",
                count: 4,
                pages: 2,
                samples: ["a.jpg"],
              },
            ],
          });
        }
        return makeAudit({ url: u, host: "magazin.ro", findings: [] });
      },
      now: () => new Date("2026-12-27T12:00:00.000Z"),
    })
  );
  const srv = app.listen(0);
  try {
    const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;

    // 1. Site care nu răspunde la creare -> status "unverified", SVG și pagină spun „Neverificat”.
    const r1 = await fetch(`${base}/api/aps-badge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "magazin.ro", client: "Magazin SRL" }),
    });
    assert.equal(r1.status, 201);
    const { badge: b1 } = (await r1.json()) as { badge: ApsBadgeRecord };
    assert.equal(b1.status, "unverified");
    assert.match(b1.error || "", /nu a răspuns/i);
    assert.match(await (await fetch(`${base}/api/aps-badge/${b1.id}.svg`)).text(), /Neverificat/);
    assert.match(await (await fetch(`${base}/api/aps-badge/${b1.id}/certificat`)).text(), /Neverificat/);

    // 2. Site-ul revine cu probleme -> "issues"
    mode = "issues";
    const r2 = await fetch(`${base}/api/aps-badge/${b1.id}/check`, { method: "POST" });
    assert.equal(r2.status, 200);
    const { badge: b2 } = (await r2.json()) as { badge: ApsBadgeRecord };
    assert.equal(b2.status, "issues");
    assert.equal(b2.findingTypesCount, 1);
    assert.match(await (await fetch(`${base}/api/aps-badge/${b1.id}.svg`)).text(), /1 problemă/);

    // 3. Site-ul este reparat -> "verified"
    mode = "ok";
    const r3 = await fetch(`${base}/api/aps-badge/${b1.id}/check`, { method: "POST" });
    const { badge: b3 } = (await r3.json()) as { badge: ApsBadgeRecord };
    assert.equal(b3.status, "verified");

    // 4. Site-ul cade ulterior -> redevine „Neverificat”, nu rămâne mincinos „Verificat”!
    mode = "down";
    const r4 = await fetch(`${base}/api/aps-badge/${b1.id}/check`, { method: "POST" });
    const { badge: b4 } = (await r4.json()) as { badge: ApsBadgeRecord };
    assert.equal(b4.status, "unverified");
    assert.equal(b4.history.length, 4);
    assert.match(await (await fetch(`${base}/api/aps-badge/${b1.id}.svg`)).text(), /Neverificat/);

    // 5. Adrese invalide sau periculoase sunt respinse cu 400.
    const bad = await fetch(`${base}/api/aps-badge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "javascript:alert(1)" }),
    });
    assert.equal(bad.status, 400);
  } finally {
    srv.close();
  }
});

test("reverificarea periodică (săptămânală) actualizează doar ecusoanele vechi și trece site-ul căzut pe neverificat", async () => {
  const now = new Date("2026-12-27T12:00:00.000Z");
  const recentIso = new Date(now.getTime() - 2 * 24 * 3600_000).toISOString();
  const oldIso = new Date(now.getTime() - BADGE_RECHECK_INTERVAL_MS - 60_000).toISOString();
  const baseBadge = (id: string, host: string, lastCheckedAt: string): ApsBadgeRecord => ({
    id,
    url: `https://${host}/`,
    host,
    client: host,
    createdAt: oldIso,
    updatedAt: lastCheckedAt,
    lastCheckedAt,
    status: "verified",
    findingsCount: 0,
    findingTypesCount: 0,
    criticalCount: 0,
    seriousCount: 0,
    moderateCount: 0,
    pagesChecked: ["/"],
    failedPages: [],
    thin: false,
    findings: [],
    passed: [],
    history: [],
  });

  const store = memStore([
    baseBadge("recent01", "recent.ro", recentIso),
    baseBadge("vechi001", "cazut.ro", oldIso),
  ]);

  const checkedUrls: string[] = [];
  const res = await recheckDueBadges(now, {
    store,
    audit: async (u) => {
      checkedUrls.push(u);
      throw new Error("Site-ul nu a răspuns la timp.");
    },
  });

  assert.deepEqual(checkedUrls, ["https://cazut.ro/"]);
  assert.deepEqual(res, { checked: 1, updated: 1, errors: 1 });
  const after = store.list();
  assert.equal(after.find((b) => b.id === "recent01")?.status, "verified");
  assert.equal(after.find((b) => b.id === "vechi001")?.status, "unverified");
});

test("contracte: server.ts, background-runner.server.ts și OffersView.tsx leagă Certificatul APS viu", () => {
  const root = process.cwd();
  const serverSrc = fs.readFileSync(path.join(root, "server.ts"), "utf8");
  assert.match(serverSrc, /app\.use\("\/api\/aps-badge"/);

  const bgSrc = fs.readFileSync(path.join(root, "src/server/background-runner.server.ts"), "utf8");
  assert.match(bgSrc, /recheckDueBadges/);

  const offersSrc = fs.readFileSync(path.join(root, "src/components/OffersView.tsx"), "utf8");
  assert.match(offersSrc, /Certificate APS vii/);
  assert.match(offersSrc, /\/api\/aps-badge/);
  assert.match(offersSrc, /Neverificat/);
});
