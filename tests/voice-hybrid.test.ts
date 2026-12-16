import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeWavPcm16, cleanTextForSpeech } from "../src/voice-hybrid/server/wav";
import { hybridSpeak, hybridTranscribe } from "../src/voice-hybrid/server/hybrid";
import { transcribeGroq } from "../src/voice-hybrid/server/groq-stt";

test("voice-hybrid: WAV PCM16 are antet și lungime corecte", () => {
  const wav = encodeWavPcm16(new Float32Array([0, 0.5, -0.5, 1]), 22050);
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.toString("ascii", 8, 12), "WAVE");
  assert.equal(wav.readUInt32LE(24), 22050);
  assert.equal(wav.readUInt32LE(40), 8);
  assert.equal(wav.length, 44 + 8);
  assert.equal(wav.readInt16LE(44 + 6), 0x7fff);
});

test("voice-hybrid: textul pentru voce nu conține markdown sau linkuri", () => {
  const t = cleanTextForSpeech("**Salut**! Vezi [aici](https://x.ro) și https://y.ro `cod`");
  assert.ok(!/[*`\[\]]|https?:/.test(t), t);
});

test("voice-hybrid: Piper eșuează -> răspunde Gemini TTS", async () => {
  const r = await hybridSpeak("Bună ziua", {
    "piper-mihai": async () => { throw new Error("model lipsă"); },
    gemini: async () => "QUJD",
  }, ["piper-mihai", "gemini", "browser"]);
  assert.equal(r.provider, "gemini");
  assert.equal(r.audioBase64, "QUJD");
  assert.equal(r.attempts[0].ok, false);
});

test("voice-hybrid: niciun TTS de server -> clientul folosește vocea browserului", async () => {
  const r = await hybridSpeak("Bună", { "piper-mihai": async () => null }, ["piper-mihai", "gemini", "browser"]);
  assert.equal(r.provider, "browser");
  assert.equal(r.ttsUnavailable, true);
});

test("voice-hybrid: Piper lent -> timeout și trecere pe Gemini", async () => {
  const r = await hybridSpeak("Bună", {
    "piper-mihai": () => new Promise((res) => setTimeout(() => res("LENT"), 200)),
    gemini: async () => "RAPID",
  }, ["piper-mihai", "gemini"], 50);
  assert.equal(r.provider, "gemini");
});

test("voice-hybrid: Groq STT eșuează -> transcrie Gemini", async () => {
  const r = await hybridTranscribe(Buffer.alloc(1024), "audio/webm", {
    "groq-whisper": async () => null,
    gemini: async () => "salut agent",
  }, ["groq-whisper", "gemini"]);
  assert.equal(r.provider, "gemini");
  assert.equal(r.text, "salut agent");
});

test("voice-hybrid: fără GROQ_API_KEY, Groq e sărit fără apel în rețea", async () => {
  const saved = process.env.GROQ_API_KEY;
  delete process.env.GROQ_API_KEY;
  let called = false;
  const out = await transcribeGroq(Buffer.alloc(1024), "audio/webm", {
    fetchImpl: (async () => { called = true; throw new Error("nu trebuia"); }) as any,
  });
  if (saved !== undefined) process.env.GROQ_API_KEY = saved;
  assert.equal(out, null);
  assert.equal(called, false);
});

test("voice-hybrid: Groq alege un model whisper din lista reală și trimite limba română", async () => {
  process.env.GROQ_API_KEY = "test";
  delete process.env.GROQ_STT_MODEL;
  let sentModel = "", sentLang = "";
  const fake = (async (url: string, init?: any) => {
    if (url.endsWith("/models")) {
      return new Response(JSON.stringify({ data: [{ id: "llama-x" }, { id: "whisper-large-v3-turbo" }, { id: "whisper-large-v3" }] }));
    }
    const form = init.body as FormData;
    sentModel = String(form.get("model"));
    sentLang = String(form.get("language"));
    return new Response(JSON.stringify({ text: " bună ziua " }));
  }) as any;
  const out = await transcribeGroq(Buffer.alloc(1024), "audio/webm", { fetchImpl: fake });
  delete process.env.GROQ_API_KEY;
  assert.equal(out, "bună ziua");
  assert.equal(sentModel, "whisper-large-v3");
  assert.equal(sentLang, "ro");
});
