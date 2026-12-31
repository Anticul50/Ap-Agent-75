/** Proba de republicare: serverul pornit cu `npm start` salvează, se oprește, discul se golește, repornește. */
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";

// Ca în aplicația publicată: datele se citesc doar cu cheia.
const KEY = { "x-ap-key": "cheie-proba" };

const PORT = 3977;
const base = `http://127.0.0.1:${PORT}`;

async function start() {
  const child = spawn("npm", ["start"], { env: { ...process.env, PORT: String(PORT), K_SERVICE: "test", AP_ACCESS_KEY: "cheie-proba" }, stdio: ["ignore", "pipe", "pipe"], detached: true });
  let log = "";
  for (const s of [child.stdout, child.stderr]) s.on("data", (d) => (log += d));
  for (let i = 0; i < 120; i++) {
    if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) return child;
    await new Promise((r) => setTimeout(r, 500));
  }
  killAll(child);
  throw new Error(`Serverul n-a pornit:\n${log.slice(-3000)}`);
}

/** Închide și procesele pornite de npm, ca testul să nu rămână agățat. */
function killAll(child) {
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    // deja oprit
  }
}

async function stop(child) {
  const closed = new Promise((r) => child.on("close", r));
  child.kill("SIGTERM"); // doar procesul principal, ca Cloud Run
  const ended = await Promise.race([closed.then(() => true), new Promise((r) => setTimeout(r, 10_000, false))]);
  killAll(child);
  assert.ok(ended, "Serverul nu s-a oprit în 10 s după SIGTERM.");
}

async function gone() {
  for (let i = 0; i < 40 && (await fetch(`${base}/api/health`).then(() => true, () => false)); i++) await new Promise((r) => setTimeout(r, 250));
}

test("datele supraviețuiesc unei republicări", { timeout: 180_000, skip: !process.env.CI && fs.existsSync(".ap-agent-data") ? "există date locale în .ap-agent-data" : false }, async () => {
  let server = await start();
  try {
    const put = await fetch(`${base}/api/tenders/keywords`, { method: "PUT", headers: { "content-type": "application/json", ...KEY }, body: JSON.stringify({ keywords: ["mobilier adaptat"] }) });
    assert.equal(put.status, 200);
    killAll(server); // cădere bruscă imediat după răspuns: datele trebuie să fie deja în Firebase
    await gone();
    fs.rmSync(".ap-agent-data", { recursive: true, force: true });
    server = await start();
    assert.equal((await (await fetch(`${base}/api/storage/status`, { headers: KEY })).json()).mode, "firebase");
    assert.deepEqual((await (await fetch(`${base}/api/tenders`, { headers: KEY })).json()).keywords, ["mobilier adaptat"]);
    await stop(server); // oprirea obișnuită de pe Cloud Run
  } finally {
    killAll(server);
  }
});
