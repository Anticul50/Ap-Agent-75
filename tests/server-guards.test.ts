/**
 * Teste de arhitectură și integrare pentru server (audit decembrie 2026):
 * - AP Cost Guard: fiecare apel AI plătit din server.ts e precedat de verificarea bugetului.
 * - Pornirea reală a serverului: cheia de acces, CORS doar pentru aplicația Android, chat fără chei = răspuns onest.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const SERVER = path.join(process.cwd(), "server.ts");

test("Cost Guard: niciun apel AI plătit fără verificarea bugetului înainte", () => {
  const lines = fs.readFileSync(SERVER, "utf8").split("\n");
  const callRe = /ai\.models\.(generateContent|embedContent|generateContentStream)\(|v1betaAi\.decisions\.create\(/;
  const fnRe = /(app\.(get|post|put|delete)\("([^"]+)"|function (\w+)|const (\w+) = async)/;
  const unguarded: string[] = [];
  lines.forEach((l, i) => {
    if (!callRe.test(l)) return;
    let j = i;
    let name = "?";
    for (; j > Math.max(0, i - 160); j--) {
      const m = lines[j].match(fnRe);
      if (m) {
        name = m[3] || m[4] || m[5];
        break;
      }
    }
    const body = lines.slice(j, i + 1).join("\n");
    if (!/assertAiBudget\(|canSpend\(/.test(body)) unguarded.push(`${i + 1}: ${name}`);
  });
  assert.deepEqual(unguarded, [], `apeluri fără Cost Guard: ${unguarded.join(", ")}`);
});

function startServer(env: Record<string, string>): Promise<{ port: number; stop: () => void }> {
  const port = 3700 + Math.floor(Math.random() * 200);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--import", "tsx", SERVER], {
      env: { ...process.env, PORT: String(port), NODE_ENV: "development", GEMINI_API_KEY: "", GROQ_API_KEY: "", OPENROUTER_API_KEY: "", ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const stop = () => child.kill("SIGKILL");
    const deadline = Date.now() + 60_000;
    const poll = async () => {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/api/health`);
        if (r.status === 200) return resolve({ port, stop });
      } catch {}
      if (Date.now() > deadline) {
        stop();
        return reject(new Error("serverul nu a pornit în 60 s"));
      }
      setTimeout(poll, 500);
    };
    child.on("exit", (code) => code && reject(new Error(`serverul s-a oprit (${code})`)));
    setTimeout(poll, 1500);
  });
}

test("Server: cheia de acces, CORS și chat fără chei", { timeout: 120_000 }, async () => {
  const { port, stop } = await startServer({ AP_ACCESS_KEY: "cheie-test" });
  const base = `http://127.0.0.1:${port}`;
  try {
    assert.equal((await fetch(`${base}/api/health`)).status, 200, "health e deschis");
    assert.equal((await fetch(`${base}/api/skills`)).status, 401, "fără cheie: 401");
    assert.equal((await fetch(`${base}/api/skills`, { headers: { "x-ap-key": "gresita" } })).status, 401);
    assert.equal((await fetch(`${base}/api/skills`, { headers: { "x-ap-key": "cheie-test" } })).status, 200);

    fs.mkdirSync(".ap-agent-data", { recursive: true });
    for (const p of ["/.ap-agent-data/budget-ledger.json", "/%2eap-agent-data/budget-ledger.json", `/@fs${process.cwd()}/.ap-agent-data/budget-ledger.json`, "/.env", "/.git/config"])
      assert.equal((await fetch(base + p)).status, 404, `${p}: datele serverului nu se descarcă`);

    const pre = await fetch(`${base}/api/chat`, { method: "OPTIONS", headers: { Origin: "https://appassets.androidplatform.net", "Access-Control-Request-Method": "POST" } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get("access-control-allow-origin"), "https://appassets.androidplatform.net");
    const evil = await fetch(`${base}/api/chat`, { method: "OPTIONS", headers: { Origin: "https://evil.example" } });
    assert.equal(evil.headers.get("access-control-allow-origin"), null, "alte origini nu primesc CORS");

    const chat = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-ap-key": "cheie-test" },
      body: JSON.stringify({ message: "Salut, ce poți face?", history: [] }),
    });
    assert.equal(chat.status, 200);
    const j: any = await chat.json();
    assert.match(String(j.provider || ""), /ap-local-rules|deterministic/i, "fără chei: răspunsul onest local");
    assert.ok(String(j.reply || "").length > 0);
    assert.doesNotMatch(String(j.reply), /Riscuri detectate/, "fără șablonul vechi înșelător");

    const work = await fetch(`${base}/api/work`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-ap-key": "cheie-test" },
      body: JSON.stringify({ goal: "test" }),
    });
    assert.ok([400, 503].includes(work.status), "lucrul în fundal fără cheie refuză clar");
  } finally {
    stop();
  }
});
