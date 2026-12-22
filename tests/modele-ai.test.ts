/** Modelele AI: doar cele aprobate de proprietar, Groq întâi pentru text, Flash-Lite pentru internet și documente. */
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { calculateCostEur } from "../src/sdk/pricing.config";

/** Un model nou se adaugă aici numai după ce proprietarul l-a cerut. */
const APPROVED = [
  "gemini-4-live", // convorbirea vocală
  "gemini-4-live-translate",
  "gemini-3.5-flash-lite", // internet, documente, rezervă pentru Groq
  "gemini-3.5-transcribe",
  "gemini-3.8-flash-tts",
  "gemini-3.8-flash-lite-tts",
  "gemini-embedding-2",
  "gemini-decision-1",
];

test("serverul cheamă doar modele Gemini aprobate", () => {
  const used = new Set(fs.readFileSync("server.ts", "utf8").match(/(?<=["'`])gemini-(?:\d|embedding|decision)[\w.-]*(?=["'`])/g));
  assert.deepEqual([...used].filter((m) => !APPROVED.includes(m)), []);
  assert.ok(used.has("gemini-4-live"));
});

test("plafonul de cost numără modelul de text Gemini", () => {
  const { costEur, isUnknown } = calculateCostEur("gemini-3.5-flash-lite", 1_000_000, 1_000_000);
  assert.equal(isUnknown, false);
  assert.ok(Math.abs(costEur! - 2.8 * 0.92) < 1e-6);
});

const PORT = 3981;
const base = `http://127.0.0.1:${PORT}`;

/** Pornește serverul cu Groq și Google înlocuite; întoarce lista modelelor chemate. */
async function withServer(groq: "ok" | "cade" | "lipsă", run: (calls: () => string[]) => Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ap-modele-"));
  const log = path.join(dir, "apeluri.txt");
  fs.writeFileSync(log, "");
  const preload = path.join(dir, "fals.mjs");
  fs.writeFileSync(
    preload,
    `import fs from "node:fs";
const real = globalThis.fetch;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (input, init) => {
  const url = String(input?.url || input);
  if (url.includes("api.groq.com") && url.endsWith("/models")) return json({ data: [{ id: "openai/gpt-oss-120b" }] });
  if (url.includes("api.groq.com")) {
    fs.appendFileSync(${JSON.stringify(log)}, "groq\\n");
    return ${groq === "cade"} ? json({ error: "cotă" }, 413) : json({ model: "gpt-oss-120b", choices: [{ finish_reason: "stop", message: { content: '{"reply":"de la groq","actions":[],"action":"chat"}' } }] });
  }
  const m = url.match(/models\\/([^:]+):generateContent/);
  if (m) {
    const search = String(init?.body || "").includes("googleSearch");
    fs.appendFileSync(${JSON.stringify(log)}, m[1] + (search ? "+internet" : "") + "\\n");
    return json({ candidates: [{ content: { role: "model", parts: [{ text: '{"reply":"de la gemini","actions":[],"action":"chat","rawText":"x"}' }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } });
  }
  if (!url.startsWith("http://127.0.0.1")) throw new Error("fără internet în test: " + url);
  return real(input, init);
};
`
  );
  const env: NodeJS.ProcessEnv = { ...process.env, PORT: String(PORT), NODE_ENV: "production", GEMINI_API_KEY: "cheie-test", GROQ_API_KEY: groq === "lipsă" ? "" : "cheie-test", AP_ACCESS_KEY: "" };
  const child = spawn(process.execPath, ["--import", preload, "--import", "tsx", "server.ts"], { env, stdio: "ignore" });
  try {
    for (let i = 0; i < 80 && !(await fetch(`${base}/api/health`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 250));
    await run(() => fs.readFileSync(log, "utf8").split("\n").filter(Boolean));
  } finally {
    const closed = new Promise((r) => child.on("close", r));
    child.kill("SIGKILL");
    await closed;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const post = (url: string, body: unknown) =>
  fetch(base + url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json() as any);

test("conversația și comenzile merg pe Groq; scanările, pe Flash-Lite", { timeout: 60_000 }, () =>
  withServer("ok", async (calls) => {
    assert.equal((await post("/api/chat", { message: "Spune-mi o vorbă bună." })).reply, "de la groq");
    assert.equal((await post("/api/command", { transcript: "notează ceva" })).reply, "de la groq");
    assert.deepEqual([...new Set(calls())], ["groq"]);
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    await post("/api/scan-document", { imageBase64: png, mimeType: "image/png" });
    assert.equal(calls().at(-1), "gemini-3.5-flash-lite");
  }));

test("sarcinile lungi: planul și scrisul pe Groq, căutarea pe internet pe Flash-Lite", { timeout: 60_000 }, () =>
  withServer("ok", async (calls) => {
    await post("/api/work", { goal: "Compară două variante de birou reglabil." });
    for (let i = 0; i < 60 && calls().length < 4; i++) await new Promise((r) => setTimeout(r, 250));
    assert.ok(calls().includes("groq"));
    assert.deepEqual(calls().filter((c) => c !== "groq" && c !== "gemini-3.5-flash-lite+internet"), []);
  }));

for (const state of ["cade", "lipsă"] as const)
  test(`când Groq ${state === "cade" ? "refuză" : "lipsește"}, răspunde Flash-Lite`, { timeout: 60_000 }, () =>
    withServer(state, async (calls) => {
      assert.equal((await post("/api/command", { transcript: "notează ceva" })).reply, "de la gemini");
      assert.match((await post("/api/chat", { message: "Spune-mi o vorbă bună." })).reply, /de la gemini/);
      assert.equal(calls().at(-1), "gemini-3.5-flash-lite");
    }));
