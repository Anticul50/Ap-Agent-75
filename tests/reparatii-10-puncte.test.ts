import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  ALPHACODE_SANDBOX_ATTR,
  ALPHACODE_SANDBOX_CSP,
  buildAlphaCodeSandboxHtml,
} from "../src/lib/alphacode-browser-sandbox";
import { evaluateAlphaCodeVariants } from "../src/server/alpha-systems-engine.server";
import {
  isPreviewStale,
  julesRouter,
  registerPendingPreviewForTest,
  safeResolveSrcFile,
} from "../src/server/jules-router.server";
import { parseExactCopyCommand } from "../src/sdk/copy-command";
import {
  extractBearerToken,
  fetchGooglePhotoViaServer,
  validateAndResizeGooglePhotoUrl,
} from "../src/lib/google-photos-proxy.server";
import { durableFile, startDurableData, waitForDurableData, setDurableStartupPromise } from "../src/lib/durable-data.server";
import { accessGuard } from "../src/lib/access-guard.server";
import {
  POMELO_INTERNAL_LABEL,
  addPomeloTransactionForTest,
  pomeloRouter,
  verifyPomeloRawSignature,
} from "../src/server/pomelo-router.server";

function invokeRouter(
  router: any,
  method: string,
  url: string,
  body: unknown,
  opts: { headers?: Record<string, string>; rawBody?: Buffer } = {}
): Promise<{ status: number; body: any }> {
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(opts.headers || {})) {
    headers[k.toLowerCase()] = v;
  }
  return new Promise((resolve) => {
    const req: any = {
      method,
      url,
      originalUrl: url,
      path: url.split("?")[0],
      body,
      rawBody: opts.rawBody,
      headers,
      socket: { remoteAddress: "127.0.0.1" },
      get: (name: string) => headers[name.toLowerCase()],
    };
    const res: any = {
      statusCode: 200,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(payload: any) {
        resolve({ status: this.statusCode, body: payload });
        return this;
      },
    };
    router.handle(req, res, () => resolve({ status: 404, body: {} }));
  });
}

test("1. AlphaCode nu folosește node:vm, blochează accesul la process.env și folosește iframe sandbox fără allow-same-origin", () => {
  const engineSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/server/alpha-systems-engine.server.ts"),
    "utf8"
  );
  assert.equal(/node:vm/.test(engineSrc), false);
  assert.equal(ALPHACODE_SANDBOX_ATTR, "allow-scripts");
  assert.equal(ALPHACODE_SANDBOX_ATTR.includes("allow-same-origin"), false);
  assert.equal(
    ALPHACODE_SANDBOX_CSP,
    "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:;"
  );

  const html = buildAlphaCodeSandboxHtml("function solve(x) { return x; }", [{ input: 1, expected: 1 }], "nonce-1");
  assert.ok(html.includes(ALPHACODE_SANDBOX_CSP));
  assert.ok(html.includes("new Worker(workerUrl)"));
  assert.ok(html.includes("worker.terminate()"));
  assert.ok(html.includes("URL.revokeObjectURL(workerUrl)"));
  const breakHtml = buildAlphaCodeSandboxHtml("</script><script>alert(1)</script>", [{ input: 1, expected: 1 }], "n2");
  assert.equal(breakHtml.includes("</script><script>alert(1)"), false);

  const secretKey = "SUPER_SECRET_ENV_VALUE_FOR_TEST";
  process.env.ALPHACODE_LEAK_CHECK = secretKey;
  try {
    const results = evaluateAlphaCodeVariants(
      [
        {
          approach: "Escape prin constructor",
          code: "function solve(input) { return input.constructor.constructor('return process.env')(); }",
        },
      ],
      [{ input: { a: 1 }, expected: "anything" }]
    );
    assert.equal(results[0]?.executionMode, "blocked");
    assert.equal(JSON.stringify(results).includes(secretKey), false);
  } finally {
    delete process.env.ALPHACODE_LEAK_CHECK;
  }
});

test("2. Jules protejează cele 8 fișiere noi și refuză /apply cu 409 dacă fișierul s-a schimbat după previzualizare", async () => {
  const protectedPaths = [
    "src/sdk/action-policy.ts",
    "src/lib/live-voice-guard.ts",
    "src/server/unified-mcp-router.server.ts",
    "src/lib/pick-match.ts",
    "src/lib/whatsapp-cloud.server.ts",
    "src/server/pomelo-router.server.ts",
    "src/lib/alphacode-browser-sandbox.ts",
    "server.ts",
    "src/App.tsx",
  ];
  for (const p of protectedPaths) {
    assert.equal(safeResolveSrcFile(p).ok, false, `Ar trebui blocat: ${p}`);
  }

  assert.equal(isPreviewStale("const a = 2;", "const a = 1;"), true);
  assert.equal(isPreviewStale("const a = 1;", "const a = 1;"), false);

  const relTemp = `src/components/__tmp_jules_stale_test_${Date.now()}.ts`;
  const absTemp = path.resolve(process.cwd(), relTemp);
  const prevKey = process.env.AP_ACCESS_KEY;
  process.env.AP_ACCESS_KEY = "test-jules-key";
  try {
    fs.writeFileSync(absTemp, "export const v = 2;\n", "utf8");
    const previewId = `prev-stale-${Date.now()}`;
    registerPendingPreviewForTest({
      id: previewId,
      filePath: relTemp,
      before: "export const v = 1;\n",
      after: "export const v = 3;\n",
      createdAt: new Date().toISOString(),
    });
    const res = await invokeRouter(
      julesRouter,
      "POST",
      "/apply",
      { previewId },
      { headers: { "x-ap-key": "test-jules-key" } }
    );
    assert.equal(res.status, 409);
    assert.equal(fs.readFileSync(absTemp, "utf8"), "export const v = 2;\n");
  } finally {
    if (fs.existsSync(absTemp)) fs.unlinkSync(absTemp);
    if (prevKey === undefined) delete process.env.AP_ACCESS_KEY;
    else process.env.AP_ACCESS_KEY = prevKey;
  }
});

test("3. Comanda Copiază se activează doar când tot mesajul este comanda", () => {
  assert.equal(parseExactCopyCommand("copiază ultimul răspuns"), "reply");
  assert.equal(parseExactCopyCommand("Copiază promptul!"), "prompt");
  assert.equal(parseExactCopyCommand("te rog copiază răspunsul"), "reply");
  assert.equal(parseExactCopyCommand("copy prompt"), "prompt");

  assert.equal(parseExactCopyCommand("Copiază mesajul lui Ion în notițe"), null);
  assert.equal(
    parseExactCopyCommand("Scrie-i lui Ion un mesaj și pune-l pe contabil în copie, textul să fie politicos"),
    null
  );
  assert.equal(parseExactCopyCommand("Poți să-mi explici ce înseamnă copywriting?"), null);
});

test("4. Google Foto proxy acceptă doar https googleusercontent.com, cere max 1600 px și blochează redirect extern", async () => {
  const resized = validateAndResizeGooglePhotoUrl("https://lh3.googleusercontent.com/abc123=w4000-h3000");
  assert.ok(resized.startsWith("https://lh3.googleusercontent.com/abc123=w1600-h1600"));

  assert.throws(() => validateAndResizeGooglePhotoUrl("http://lh3.googleusercontent.com/abc"), /https/i);
  assert.throws(() => validateAndResizeGooglePhotoUrl("https://evil.example.com/photo.jpg"), /googleusercontent\.com/i);
  assert.throws(() => validateAndResizeGooglePhotoUrl("https://user:pass@lh3.googleusercontent.com/a"), /creden/i);
  assert.equal(extractBearerToken("Bearer secret-token-123"), "secret-token-123");
  assert.equal(extractBearerToken("Basic abc"), null);

  await assert.rejects(
    () =>
      fetchGooglePhotoViaServer(
        "https://lh3.googleusercontent.com/photo-1",
        "tok-never-saved",
        async () =>
          new Response(null, {
            status: 302,
            headers: { location: "https://evil.example.com/steal" },
          })
      ),
    /Redirecționare blocată/i
  );
});

test("5. Date la pornire: o scriere făcută la pornire nu înlocuiește datele din Firebase și bariera așteaptă startup", async () => {
  const prevCwd = process.cwd();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ap-startup-test-"));
  try {
    process.chdir(tmpDir);
    const storeName = `startup-guard-${Date.now()}.json`;
    const file = durableFile(storeName);
    file.write(JSON.stringify({ source: "local-empty-at-startup" }));

    let writeCalled = false;
    const remoteContent = JSON.stringify({ source: "firebase-existing", items: ["real-1"] });
    const fakeBackend = {
      async read(id: string) {
        if (id === storeName.replace(/\.json$/, "")) {
          return { rev: 5, text: remoteContent };
        }
        return null;
      },
      async write() {
        writeCalled = true;
        return { ok: true as const, rev: 6 };
      },
    };

    const startup = startDurableData(fakeBackend);
    setDurableStartupPromise(startup);
    const waited = await waitForDurableData(1000);
    assert.equal(waited, true);
    assert.equal(writeCalled, false, "Scrierea de la pornire NU trebuie să suprascrie Firebase");
    assert.equal(fs.readFileSync(file.path, "utf8"), remoteContent);

    // După ce așteptarea a expirat o dată, cererile următoare NU mai așteaptă
    let releaseSlow: (() => void) | undefined;
    const slowTimer = setTimeout(() => releaseSlow?.(), 500);
    setDurableStartupPromise(new Promise<void>((resolve) => { releaseSlow = resolve; }));
    try {
      const t0 = Date.now();
      const first = await waitForDurableData(40);
      const d1 = Date.now() - t0;
      assert.equal(first, false);
      assert.ok(d1 >= 30);

      const t1 = Date.now();
      const second = await waitForDurableData(5000);
      const d2 = Date.now() - t1;
      assert.equal(second, false);
      assert.ok(d2 < 100, `A doua cerere nu trebuie să aștepte (a așteptat ${d2} ms)`);
    } finally {
      clearTimeout(slowTimer);
      releaseSlow?.();
      setDurableStartupPromise(Promise.resolve());
    }
  } finally {
    process.chdir(prevCwd);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("6. Pomelo: verificare semnătură pe corpul brut, cale exactă în access-guard, potrivire după pomeloPaymentId și etichetă internă", async () => {
  const prevAccessKey = process.env.AP_ACCESS_KEY;
  const prevPomeloKey = process.env.POMELO_API_KEY;
  const prevWebhookSecret = process.env.POMELO_WEBHOOK_SECRET;
  const prevSigHeader = process.env.POMELO_WEBHOOK_SIGNATURE_HEADER;

  try {
    process.env.AP_ACCESS_KEY = "guard-secret";
    delete process.env.POMELO_API_KEY;
    process.env.POMELO_WEBHOOK_SECRET = "wh-secret-test";
    delete process.env.POMELO_WEBHOOK_SIGNATURE_HEADER;

    const callGuard = (reqPath: string) =>
      new Promise<"next" | number>((resolve) => {
        const req: any = {
          method: "POST",
          path: reqPath,
          originalUrl: reqPath,
          headers: {},
          socket: { remoteAddress: "127.0.0.1" },
          get: () => undefined,
        };
        const res: any = {
          status(code: number) {
            return { json: () => resolve(code) };
          },
        };
        accessGuard(req, res, () => resolve("next"));
      });

    assert.equal(await callGuard("/api/integrations/pomelo/webhook"), "next");
    assert.equal(await callGuard("/api/integrations/pomelo/webhook/extra"), 401);
    assert.equal(await callGuard("/api/integrations/pomelo/transactions"), 401);

    // Fără POMELO_API_KEY -> înregistrare internă, fără paymentUrl
    const createRes = await invokeRouter(pomeloRouter, "POST", "/create-payment-link", {
      amount: 100,
      currency: "RON",
      reference: "INV-LOCAL-TEST-1",
      description: "Test intern",
    });
    assert.equal(createRes.status, 200);
    assert.equal(createRes.body.transaction.paymentUrl, "");
    assert.equal(createRes.body.transaction.recordLabel, POMELO_INTERNAL_LABEL);

    // Cu POMELO_API_KEY setat -> neconfigurat, NU trimite cerere externă
    process.env.POMELO_API_KEY = "dummy-pomelo-key";
    const statusRes = await invokeRouter(pomeloRouter, "GET", "/status", undefined);
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.pomelo.status, "neconfigurat");

    const unconfRes = await invokeRouter(pomeloRouter, "POST", "/create-payment-link", {
      amount: 100,
      currency: "RON",
      reference: "INV-UNCONF-1",
      description: "Nu trebuie trimisă",
    });
    assert.equal(unconfRes.status, 503);
    assert.equal(unconfRes.body.status, "neconfigurat");
    assert.match(String(unconfRes.body.error || ""), /neconfigurat/i);
    delete process.env.POMELO_API_KEY;

    // Webhook fără rawBody -> 400
    const noRawRes = await invokeRouter(pomeloRouter, "POST", "/webhook", { id: "pm_123", status: "CONFIRMED" });
    assert.equal(noRawRes.status, 400);

    // Semnătură pe corpul brut
    const raw = Buffer.from('{"id":"pm_match_99","status":"CONFIRMED"}', "utf8");
    const validSig = crypto.createHmac("sha256", "wh-secret-test").update(raw).digest("hex");
    assert.equal(verifyPomeloRawSignature(raw, validSig, "wh-secret-test"), true);
    assert.equal(verifyPomeloRawSignature(raw, "bad-sig", "wh-secret-test"), false);

    addPomeloTransactionForTest({
      id: "local-tx-99",
      pomeloPaymentId: "pm_match_99",
      amount: 250,
      currency: "RON",
      reference: "REF-OTHER-99",
      description: "Match după pomeloPaymentId",
      status: "PENDING",
      mode: "live_pomelo",
      paymentUrl: "",
      createdAt: new Date().toISOString(),
    });

    const badSigRes = await invokeRouter(
      pomeloRouter,
      "POST",
      "/webhook",
      { id: "pm_match_99", status: "CONFIRMED" },
      { rawBody: raw, headers: { "x-pomelo-signature": "invalid" } }
    );
    assert.equal(badSigRes.status, 401);

    const okRes = await invokeRouter(
      pomeloRouter,
      "POST",
      "/webhook",
      { id: "pm_match_99", status: "CONFIRMED" },
      { rawBody: raw, headers: { "x-pomelo-signature": validSig } }
    );
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.matched, true);
    assert.equal(okRes.body.transactionId, "local-tx-99");
  } finally {
    if (prevAccessKey === undefined) delete process.env.AP_ACCESS_KEY;
    else process.env.AP_ACCESS_KEY = prevAccessKey;
    if (prevPomeloKey === undefined) delete process.env.POMELO_API_KEY;
    else process.env.POMELO_API_KEY = prevPomeloKey;
    if (prevWebhookSecret === undefined) delete process.env.POMELO_WEBHOOK_SECRET;
    else process.env.POMELO_WEBHOOK_SECRET = prevWebhookSecret;
    if (prevSigHeader === undefined) delete process.env.POMELO_WEBHOOK_SIGNATURE_HEADER;
    else process.env.POMELO_WEBHOOK_SIGNATURE_HEADER = prevSigHeader;
  }
});
