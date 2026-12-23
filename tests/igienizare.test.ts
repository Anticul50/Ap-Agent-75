import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { AddressInfo } from "node:net";
import { accessGuard } from "../src/lib/access-guard.server";
import { markdownToDocx, safeFileName } from "../src/lib/doc-export";
import { sanitizeForAi } from "../src/lib/privacy-filter";
import { CostBudgetGuard } from "../src/sdk/security-cost-guard";

test("parola de acces nu se ocolește scriind adresa cu litere mari", async () => {
  process.env.AP_ACCESS_KEY = "parola-de-proba";
  const app = express();
  app.use(accessGuard);
  app.get("/api/secret", (_req, res) => res.json({ ok: true }));
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    for (const path of ["/api/secret", "/API/secret", "/Api/Secret", "/api/secret/"]) {
      assert.equal((await fetch(base + path)).status, 401, path);
      assert.equal((await fetch(base + path, { headers: { "x-ap-key": "parola-de-proba" } })).status, 200, path);
    }
  } finally {
    server.close();
    delete process.env.AP_ACCESS_KEY;
  }
});

test("facturile: clientul corect, nimic la întâmplare și niciun „Notat” fără salvare", async () => {
  const store = new Map<string, string>();
  let full = false;
  const before = { ls: (globalThis as any).localStorage, w: (globalThis as any).window };
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (full) throw new Error("QuotaExceededError");
        store.set(k, v);
      },
    },
  });
  try {
    const f = await import("../src/lib/finance");
    f.addFinance({ kind: "factura", amount: "1500", party: "Banana SRL" });
    assert.equal(f.markInvoicePaid("Ana"), null, "„Ana” nu e „Banana”");
    assert.equal(f.markInvoicePaid(""), null, "fără nume nu se încasează nimic");
    f.addFinance({ kind: "factura", amount: "900", party: "Ana Pop" });
    f.addFinance({ kind: "factura", amount: "400", party: "Ana Pop" });
    assert.equal(f.matchUnpaidInvoices("ana").length, 2);
    assert.equal(f.markInvoicePaid("ana"), null, "două facturi: întreabă, nu alege");
    assert.equal(f.markInvoicePaid("ana", "400 lei")?.amount, 400);
    assert.equal(f.markInvoicePaid("ana")?.amount, 900);
    assert.equal(f.financeTotals().monthIncome, 1300);
    full = true;
    assert.throws(() => f.addFinance({ kind: "cheltuiala", amount: "77", party: "Test" }), /Nu am putut salva/);
    assert.throws(() => f.markInvoicePaid("Banana"), /Nu am putut salva/);
    full = false;
    assert.equal(f.loadFinance().filter((e) => e.amount === 77).length, 0);
    assert.equal(f.matchUnpaidInvoices("banana").length, 1);
  } finally {
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: before.ls });
  }
});

test("cheile din text sunt ascunse, plafonul nu crește fără acord, exportul Word merge", async () => {
  const clean = sanitizeForAi("Cheie Groq gsk_1234567890abcdef și AIzaSyAbcdefghijklmnopqrstuvwxyz12");
  assert.ok(clean.redactedCount >= 2);
  const guard = new CostBudgetGuard({ monthlyCeilingEur: 6, maxApprovedMonthlyCeilingEur: 10, maxLiveVoiceSecondsPerDay: 600 });
  assert.equal(guard.approveMonthlyCeiling(25, false).ok, false);
  assert.equal(guard.getSnapshot().monthlyCeilingEur, 6);
  assert.ok((await markdownToDocx("Titlu", "# Titlu\n- Element")).size > 0);
  assert.equal(safeFileName("Raport: AURA/019"), "Raport AURA 019");
});
