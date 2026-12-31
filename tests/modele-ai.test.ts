/** Modelele AI: doar cele aprobate de proprietar. Text: Groq, apoi GPT-6 Luna, apoi Flash-Lite. Imagini: Luna. YouTube: Helium. */
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { calculateCostEur } from "../src/sdk/pricing.config";
import { readChatResponse, ReplyCutError } from "../src/sdk/reply-stream";

/** Ca în aplicația publicată: serverul are cheie, iar aplicația o trimite. */
const KEY = "cheie-proba";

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
  "gemini-decision-2",
  "gemini-4-neon",
  "gemini-embedding-001", // căutarea după sens în notițe; era în cod dinaintea acestei liste
  "gpt-6-luna", // imagini, PDF-uri scanate, rezerva chatului
  // Modele deschise din China, rulate în SUA (23.12.2026):
  "qwen/qwen3.8-27b", // imagini și rezerva chatului, prin Groq
  "deepseek/deepseek-v4.1-flash", // texte lungi
  "moonshotai/kimi-k3.1-pro", // doar când e ales de om
  "baai/bge-m3", // căutarea după sens
];
/** Helium e aprobat numai pentru YouTube. */
const HELIUM_FILES = ["src/modules/ap-google-expansion/gemini-clients.server.ts", "src/sdk/pricing.config.ts"];

test("codul numește doar modele Gemini și OpenAI aprobate, iar Helium doar la YouTube", () => {
  const files = ["server.ts", ...(fs.readdirSync("src", { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).map((f) => path.posix.join("src", f))];
  const bad: string[] = [];
  for (const file of files) {
    for (const m of fs.readFileSync(file, "utf8").match(/(?<=["'`])(?:gemini-(?:\d\.|\d-|embedding|decision|helium|hydrogen)|gpt-\d|o\d-|(?:qwen|deepseek|moonshotai|baai|z-ai|minimax)\/)[\w.-]*(?=["'`])/g) || []) {
      if (!APPROVED.includes(m) && !(m === "gemini-helium" && HELIUM_FILES.includes(file))) bad.push(`${file}: ${m}`);
    }
  }
  assert.deepEqual(bad, []);
  const users = files.filter((f) => /EXPANSION_MODELS\.YOUTUBE/.test(fs.readFileSync(f, "utf8")) && /interactions\.create/.test(fs.readFileSync(f, "utf8")));
  assert.deepEqual(users, ["src/modules/ap-google-expansion/youtube-intelligence.server.ts"]);
});

test("plafonul de cost numără modelul de text Gemini", () => {
  const { costEur, isUnknown } = calculateCostEur("gemini-3.5-flash-lite", 1_000_000, 1_000_000);
  assert.equal(isUnknown, false);
  assert.ok(Math.abs(costEur! - 2.8 * 0.92) < 1e-6);
  // Luna și Groq se numără și ele, și când furnizorul răspunde cu versiunea datată.
  for (const m of ["gpt-6-luna", "gpt-6-luna-2026-09-22", "openai/gpt-oss-120b", "gemini-helium", "gemini-3.5-transcribe"]) assert.ok(calculateCostEur(m, 1000, 1000).costEur! > 0, m);
});

const PORT = 3981;
const base = `http://127.0.0.1:${PORT}`;

/** Pornește serverul cu Groq și Google înlocuite; întoarce lista modelelor chemate. */
async function withServer(groq: "ok" | "cade" | "lipsă", run: (calls: () => string[]) => Promise<void>, extra: NodeJS.ProcessEnv = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ap-modele-"));
  const log = path.join(dir, "apeluri.txt");
  fs.writeFileSync(log, "");
  const preload = path.join(dir, "fals.mjs");
  fs.writeFileSync(
    preload,
    `import fs from "node:fs";
const real = globalThis.fetch;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const slow = (events, note) => new Response(new ReadableStream({
  async pull(c) {
    if (!events.length) return c.close();
    await new Promise((r) => setTimeout(r, 25));
    if (note) fs.appendFileSync(${JSON.stringify(log)}, note + "\\n");
    c.enqueue(new TextEncoder().encode("data: " + JSON.stringify(events.shift()) + "\\n\\n"));
  },
}), { headers: { "content-type": "text/event-stream" } });
globalThis.fetch = async (input, init) => {
  const url = String(input?.url || input);
  if (url.includes("api.groq.com") && url.endsWith("/models")) return json({ data: [{ id: "openai/gpt-oss-120b" }] });
  if (url.includes("api.groq.com") && JSON.parse(init.body).model.startsWith("qwen/")) {
    const b = JSON.parse(init.body);
    if (process.env.QWEN_CADE) return json({ error: "cotă" }, 413);
    if (b.reasoning_effort !== "none") return json({ error: "gândire pornită" }, 400);
    fs.appendFileSync(${JSON.stringify(log)}, b.model + (JSON.stringify(b.messages).includes("image_url") ? "+image_url" : "") + "\\n");
    const text = '{"reply":"de la qwen","actions":[],"rawText":"BON 7"}';
    if (b.stream) return slow([{ choices: [{ delta: { content: text } }] }]);
    return json({ model: b.model, choices: [{ finish_reason: "stop", message: { content: text } }], usage: { prompt_tokens: 1000, completion_tokens: 100 } });
  }
  if (url.includes("openrouter.ai/api/v1/models")) return json({ data: [] });
  if (url.includes("openrouter.ai/api/v1/embeddings")) {
    const b = JSON.parse(init.body);
    fs.appendFileSync(${JSON.stringify(log)}, b.model + " " + b.provider.order + "\\n");
    return json({ data: b.input.map((t, index) => ({ index, embedding: [/câine|animal/.test(t) ? 1 : 0, 0.2] })), usage: { prompt_tokens: 10 } });
  }
  if (url.includes("openrouter.ai")) {
    const b = JSON.parse(init.body);
    fs.appendFileSync(${JSON.stringify(log)}, b.model + " " + JSON.stringify(b.provider) + "\\n");
    return json({ model: b.model, choices: [{ finish_reason: "stop", message: { content: '{"reply":"de la deepseek","actions":[],"action":"chat"}' } }], usage: { prompt_tokens: 1000, completion_tokens: 100 } });
  }
  if (url.includes("api.groq.com")) {
    fs.appendFileSync(${JSON.stringify(log)}, "groq\\n");
    if (${groq === "ok"} && JSON.parse(init.body).stream) return slow([...'{"reply":"Unu doi trei patru cinci șase.","actions":[]}'].map((c) => ({ choices: [{ delta: { content: c } }] })), "groq-bucată");
    return ${groq === "cade"} ? json({ error: "cotă" }, 413) : json({ model: "gpt-oss-120b", choices: [{ finish_reason: "stop", message: { content: '{"reply":"de la groq","actions":[],"action":"chat"}' } }] });
  }
  if (url.includes("api.openai.com")) {
    const b = JSON.parse(init.body);
    if (b.max_tokens !== undefined || b.temperature !== undefined) return json({ error: { message: "Unsupported parameter" } }, 400); // ca la OpenAI
    const parts = b.messages.flatMap((m) => (Array.isArray(m.content) ? m.content.map((p) => p.type) : []));
    if (process.env.LUNA_CADE) return json({ error: { message: "quota" } }, 429);
    fs.appendFileSync(${JSON.stringify(log)}, [b.model, ...parts.filter((t) => t !== "text")].join("+") + "\\n");
    const text = '{"reply":"de la luna","actions":[],"rawText":"FACTURA 12","cui":"RO12345678","shortAlt":"o pisică"}';
    if (b.stream) return slow([{ choices: [{ delta: { content: text } }] }]);
    return json({ model: "gpt-6-luna-2026-09-22", choices: [{ finish_reason: "stop", message: { content: text } }], usage: { prompt_tokens: 1000, completion_tokens: 100 } });
  }
  if (url.includes("youtube.com/oembed")) return json({ title: "Clip de probă", author_name: "Canal" });
  if (url.includes("youtube.com/watch")) return new Response('{"lengthSeconds":"3600"}');
  if (url.includes("/interactions")) {
    const b = JSON.parse(init?.body ?? (await input.text())); // SDK-ul trimite un Request
    if (!b.input?.find?.((p) => p.type === "video")) throw new Error("fără voce în test"); // citirea audio nu ține de alegerea modelului
    fs.appendFileSync(${JSON.stringify(log)}, b.model + " " + JSON.stringify(b.input?.find?.((p) => p.type === "video") || null) + "\\n");
    return json({ id: "i", status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: '{"summary":"Un clip despre rampe.","keyTakeaways":[],"chapters":[],"actionItems":[]}' }] }], outputs: [{ type: "text", text: "{}" }], output_text: '{"summary":"Un clip despre rampe."}', usage: { total_input_tokens: 78000, total_output_tokens: 800 } });
  }
  if (url.includes("bing.com") || url.includes("news.google.com")) return new Response('<rss><channel><item><title>Rampe noi</title><link>https://example.com/a</link><description>Orașul are rampe noi.</description></item></channel></rss>');
  const s = url.match(/models\\/([^:]+):streamGenerateContent/);
  if (s) {
    fs.appendFileSync(${JSON.stringify(log)}, s[1] + "+flux\\n");
    return slow(["Unu ", "doi ", "trei."].map((text) => ({ candidates: [{ content: { role: "model", parts: [{ text }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } })));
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
  const env: NodeJS.ProcessEnv = { ...process.env, PORT: String(PORT), NODE_ENV: "production", GEMINI_API_KEY: "cheie-test", GROQ_API_KEY: groq === "lipsă" ? "" : "cheie-test", AP_ACCESS_KEY: KEY, OPENAI_API_KEY: "", OPENROUTER_API_KEY: "", AP_DAILY_BUDGET_EUR: "5", ...extra };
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
  fetch(base + url, { method: "POST", headers: { "content-type": "application/json", "x-ap-key": KEY }, body: JSON.stringify(body) }).then((r) => r.json() as any);

test("conversația și comenzile merg pe Groq; scanările, pe Qwen", { timeout: 60_000 }, () =>
  withServer("ok", async (calls) => {
    assert.equal((await post("/api/chat", { message: "Spune-mi o vorbă bună." })).reply, "de la groq");
    assert.equal((await post("/api/command", { transcript: "notează ceva" })).reply, "de la groq");
    assert.deepEqual([...new Set(calls())], ["groq"]);
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    assert.equal((await post("/api/scan-document", { imageBase64: png, mimeType: "image/png" })).rawText, "BON 7");
    assert.equal(calls().at(-1), "qwen/qwen3.8-27b+image_url");
  }));

test("sarcinile lungi: planul și scrisul pe Groq, căutarea pe internet pe Flash-Lite", { timeout: 60_000 }, () =>
  withServer("ok", async (calls) => {
    await post("/api/work", { goal: "Compară două variante de birou reglabil." });
    for (let i = 0; i < 60 && calls().length < 4; i++) await new Promise((r) => setTimeout(r, 250));
    assert.ok(calls().includes("groq"));
    assert.deepEqual(calls().filter((c) => c !== "groq" && c !== "gemini-3.5-flash-lite+internet"), []);
  }));

test("când GPT-OSS refuză, chatul trece pe Qwen; fără cheia Groq, pe Flash-Lite", { timeout: 90_000 }, async () => {
  await withServer("cade", async (calls) => {
    assert.equal((await post("/api/chat", { message: "Spune-mi o vorbă bună." })).reply, "de la qwen");
    assert.deepEqual(calls().filter((c) => c.startsWith("gemini")), []);
  });
  await withServer("lipsă", async (calls) => {
    assert.equal((await post("/api/command", { transcript: "notează ceva" })).reply, "de la gemini");
    assert.match((await post("/api/chat", { message: "Spune-mi o vorbă bună." })).reply, /de la gemini/);
    assert.equal(calls().at(-1), "gemini-3.5-flash-lite");
  });
});

const HOSTS = { only: ["deepinfra", "fireworks", "baseten", "together"], zdr: true, data_collection: "deny" };
test("cu cheia OpenRouter: DeepSeek și Kimi doar la gazde din SUA, iar memoria se caută cu BGE", { timeout: 60_000 }, () =>
  withServer("cade", async (calls) => {
    const memory = Array.from({ length: 20 }, (_, i) => ({ key: `nota ${i}`, value: i === 19 ? "câinele are vaccin luni" : "altceva" }));
    assert.equal((await post("/api/chat", { message: "Spune-mi despre animal.", memory })).reply, "de la deepseek");
    assert.ok(calls().includes("baai/bge-m3 deepinfra"));
    const deepseek = calls().find((c) => c.startsWith("deepseek/"))!;
    assert.deepEqual(JSON.parse(deepseek.slice(deepseek.indexOf("{"))), HOSTS);
    assert.ok(!calls().some((c) => c.startsWith("moonshotai/")), "Kimi nu lucrează nechemat");

    const kimi = await post("/api/integrations/open-ecosystem/llm/chat", { provider: "kimi", prompt: "Salut" });
    assert.match(JSON.stringify(kimi), /de la deepseek/); // serverul fals răspunde la fel
    const call = calls().at(-1)!;
    assert.match(call, /^moonshotai\/kimi-k3\.1-pro /);
    assert.deepEqual(JSON.parse(call.slice(call.indexOf("{"))), HOSTS);
  }, { OPENROUTER_API_KEY: "cheie-test", QWEN_CADE: "1" }));

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const LUNA = { OPENAI_API_KEY: "cheie-test" };
const spent = () => fetch(`${base}/api/sdk/budget`, { headers: { "x-ap-key": KEY } }).then((r) => r.json() as any);

test("cu cheia OpenAI: imaginile merg pe Luna, chatul rămâne pe Groq, iar costul se numără", { timeout: 60_000 }, () =>
  withServer("ok", async (calls) => {
    const before = JSON.stringify(await spent());
    const scan = await post("/api/scan-document", { imageBase64: PNG, mimeType: "image/png" });
    assert.equal(scan.rawText, "FACTURA 12");
    assert.equal(scan.cui, "12345678");
    assert.equal(calls().at(-1), "gpt-6-luna+image_url");
    const alt = await post("/api/integrations/google-expansion/media/alt-text", { base64Image: PNG, mimeType: "image/png" });
    assert.equal(alt.result.shortAlt, "o pisică");
    assert.notEqual(JSON.stringify(await spent()), before);
    assert.equal((await post("/api/chat", { message: "Spune-mi o vorbă bună." })).reply, "de la groq");
  }, LUNA));

test("o poză atașată în chat merge pe Luna; dacă Luna cade, pe Qwen", { timeout: 90_000 }, async () => {
  const ask = async () => {
    const form = new FormData();
    form.append("files", new Blob([Buffer.from(PNG, "base64")], { type: "image/png" }), "poza.png");
    const up = (await fetch(`${base}/api/media/ingest`, { method: "POST", headers: { "x-ap-key": KEY }, body: form }).then((r) => r.json())) as any;
    return post("/api/chat", { message: "Ce se vede aici?", attachmentIds: up.attachments.map((a: any) => a.id) });
  };
  await withServer("ok", async (calls) => {
    assert.equal((await ask()).reply, "de la luna");
    assert.equal(calls().at(-1), "gpt-6-luna+image_url");
  }, LUNA);
  await withServer("ok", async (calls) => {
    assert.equal((await ask()).reply, "de la qwen");
    assert.equal(calls().at(-1), "qwen/qwen3.8-27b+image_url");
  }, { ...LUNA, LUNA_CADE: "1" });
});

test("când Groq refuză, chatul trece pe Luna, nu pe Gemini", { timeout: 60_000 }, () =>
  withServer("cade", async (calls) => {
    assert.equal((await post("/api/chat", { message: "Spune-mi o vorbă bună." })).reply, "de la luna");
    assert.deepEqual(calls().filter((c) => c.startsWith("gemini")), []);
  }, LUNA));

test("cercetarea caută pe server și scrie pe Groq; YouTube trimite videoul la Helium", { timeout: 60_000 }, () =>
  withServer("ok", async (calls) => {
    const { result } = await post("/api/integrations/google-expansion/research/grounded", { query: "rampe accesibile", depth: "concis" });
    assert.equal(result.citations[0].url, "https://example.com/a");
    assert.deepEqual([...new Set(calls())], ["groq"]);

    const yt = await post("/api/integrations/google-expansion/youtube/analyze", { url: "https://youtu.be/dQw4w9WgXcQ" });
    assert.match(yt.result?.summary || JSON.stringify(yt), /rampe/);
    assert.match(yt.result.coverage, /primele 20 de minute din 60/);
    const call = calls().at(-1)!;
    assert.match(call, /^gemini-helium /);
    const video = JSON.parse(call.slice("gemini-helium ".length));
    assert.equal(video.uri, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    assert.equal(video.processing.end_offset, "1200s");
  }));

test("backupul serverului cere cheia de acces", { timeout: 60_000 }, async () => {
  const url = `${base}/api/integrations/google-expansion/backup/export`;
  await withServer("lipsă", async () => assert.equal((await fetch(url)).status, 503), { AP_ACCESS_KEY: "" });
  await withServer("lipsă", async () => {
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await fetch(url, { headers: { "x-ap-key": "parola" } })).status, 200);
  }, { AP_ACCESS_KEY: "parola" });
});

/** Trimite un mesaj în flux; `stopAfter` închide conexiunea după atâtea bucăți de text. */
async function stream(message: string, stopAfter = Infinity) {
  const abort = new AbortController();
  const res = await fetch(`${base}/api/chat`, { method: "POST", signal: abort.signal, headers: { "content-type": "application/json", "accept-encoding": "gzip", "x-ap-key": KEY }, body: JSON.stringify({ message, stream: true, includeAudio: false }) });
  const seen: Array<{ text: string; at: number }> = [];
  const data = await readChatResponse(res, (text) => {
    seen.push({ text, at: Date.now() });
    if (seen.length >= stopAfter) abort.abort();
  }).catch((e) => e);
  return { seen, data, end: Date.now() };
}

test("chatul în flux: textul ajunge treptat, iar Stop oprește și modelul", { timeout: 60_000 }, () =>
  withServer("ok", async (calls) => {
    const { seen, data, end } = await stream("Spune-mi o vorbă bună.");
    assert.equal(data.reply, "Unu doi trei patru cinci șase.");
    assert.ok(seen.length >= 5, `doar ${seen.length} bucăți`);
    assert.ok(end - seen[0]!.at > 300, "textul a venit tot odată, la final");

    const before = calls().length;
    const stopped = await stream("Spune-mi altă vorbă bună.", 1);
    assert.ok(stopped.data instanceof ReplyCutError);
    await new Promise((r) => setTimeout(r, 2000));
    const pieces = calls().slice(before).filter((c) => c === "groq-bucată").length;
    assert.ok(pieces < 40, `modelul a scris ${pieces} bucăți după Stop`);
  }));

test("chatul în flux merge și pe Gemini, când Groq lipsește", { timeout: 60_000 }, () =>
  withServer("lipsă", async (calls) => {
    const { data } = await stream("Spune-mi o vorbă bună.");
    assert.equal(data.reply, "Unu doi trei.");
    assert.equal(calls().at(-1), "gemini-3.5-flash-lite+flux");
  }));
