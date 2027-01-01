/**
 * Rutele motorului vocal hibrid. server.ts le înregistrează cu o singură linie.
 *
 *   GET  /api/voice/status  — ce componente sunt disponibile acum (pentru diagnoză)
 *   POST /api/voice/tts     — { text } -> { audioBase64, mimeType, provider, ttsUnavailable }
 *   POST /api/voice/stt     — { audio (base64), mimeType, interim? } -> { text, provider }
 *                             interim: true = text provizoriu, doar Groq (fără rezervă Gemini)
 *   GET|PUT|DELETE /api/voice/owner, POST …/clip, …/test — vocea stăpânului („răspunde doar mie”)
 *   POST /api/voice/wake    — { audio (WAV scurt) } -> { wake, rest, heard } pentru ascultarea în fundal
 */
import type { Express } from "express";
import { sttOrder, ttsOrder } from "../config";
import { groqAvailable, groqWithinBudget, transcribeGroq } from "./groq-stt";
import { hybridSpeak, hybridTranscribe } from "./hybrid";
import { prepareWhisper, transcribeSherpaLocal, whisperFilesPresent, whisperStatus } from "./sherpa-stt";
import { piperFilesPresent, piperStatus, preparePiper, synthesizePiper } from "./piper-tts";
import { ownerSpoke, registerSpeakerRoutes } from "./speaker.server";
import { matchWakePhrase } from "../wake-phrase";
import { serverVoiceLiveOnly } from "../voice-mode";
import { analyzeComplexVoiceCommand } from "../../sdk/voice-nlp-engine";

export type GeminiVoiceDeps = {
  /** TTS Gemini existent; întoarce audio base64 sau null. */
  geminiTts: (text: string) => Promise<string | null>;
  /** Transcriere Gemini existentă; întoarce text sau null. */
  geminiStt: (audioBase64: string, mime: string) => Promise<string | null>;
};

export function makeTtsProviders(deps: GeminiVoiceDeps) {
  return {
    "piper-mihai": async (text: string) => {
      const st = piperStatus();
      // Prima dată sau în timp ce se descarcă (~64 MB), pornim pregătirea în fundal și cedăm imediat către rezervă/browser.
      if (!piperFilesPresent() || st.status === "downloading" || st.status === "loading") {
        void preparePiper();
        return null;
      }
      return synthesizePiper(text);
    },
    gemini: deps.geminiTts,
  };
}

export function makeSttProviders(deps: GeminiVoiceDeps) {
  return {
    "groq-whisper": (audio: Buffer, mime: string) => transcribeGroq(audio, mime),
    "sherpa-local": async (audio: Buffer, mime: string) => {
      const st = whisperStatus();
      // Prima dată, modelul (~208 MB) se descarcă în fundal, iar cererea trece imediat la rezervă fără timeout de 10s.
      if (!whisperFilesPresent() || st.status === "downloading" || st.status === "loading") {
        void prepareWhisper();
        return null;
      }
      return transcribeSherpaLocal(audio, mime);
    },
    gemini: (audio: Buffer, mime: string) => deps.geminiStt(audio.toString("base64"), mime),
  };
}

export function registerVoiceHybridRoutes(app: Express, deps: GeminiVoiceDeps): void {
  // Modelele locale nu se încarcă la pornirea serverului: se pregătesc la prima folosire sau din /api/voice/prepare-local.
  registerSpeakerRoutes(app);

  app.get("/api/voice/status", (_req, res) => {
    const liveOnly = serverVoiceLiveOnly();
    res.json({
      activeEngine: liveOnly ? "live" : "local",
      sttOrder: sttOrder(!liveOnly),
      ttsOrder: ttsOrder(!liveOnly),
      piper: piperStatus(),
      groq: { configured: groqAvailable() },
      whisperLocal: whisperStatus(),
      gemini: { configured: Boolean(process.env.GEMINI_API_KEY) },
    });
  });

  /** Pornește pregătirea modelelor locale (Piper Mihai + Whisper local) în fundal fără a bloca cererea. */
  app.post("/api/voice/prepare-local", (_req, res) => {
    // Pe rând, nu deodată: fiecare verifică întâi dacă mai e loc în memorie.
    void preparePiper().then(prepareWhisper);
    res.json({
      ok: true,
      piper: piperStatus(),
      whisperLocal: whisperStatus(),
    });
  });

  app.post("/api/voice/tts", async (req, res) => {
    const text = typeof req.body?.text === "string" ? req.body.text : "";
    if (!text.trim()) return res.status(400).json({ error: "Textul lipsește." });
    const preferLocal = req.body?.preferLocal === true;
    const result = await hybridSpeak(text, makeTtsProviders(deps), ttsOrder(preferLocal));
    res.json(result);
  });

  /**
   * POST /api/voice/wake — { audio (base64 WAV, fraze scurte), mimeType } -> { wake, rest, heard }
   * Folosit de ascultarea în fundal (Android, desktop): doar Groq, fără rezervă (cost mic, rapid).
   * Textul auzit NU se păstrează pe server.
   */
  app.post("/api/voice/wake", async (req, res) => {
    const audio = typeof req.body?.audio === "string" ? req.body.audio : "";
    const mime = typeof req.body?.mimeType === "string" ? req.body.mimeType : "audio/wav";
    const clean = audio.includes(",") ? audio.split(",").pop() || "" : audio;
    const bytes = Buffer.from(clean, "base64");
    if (bytes.length < 512) return res.status(400).json({ error: "Fragment prea scurt." });
    // ~4 s de WAV 16 kHz mono = 128 KB; peste ~7 s nu e o frază de trezire.
    if (bytes.length > 240_000) return res.status(413).json({ error: "Fragment prea lung pentru trezire." });
    if (!groqAvailable()) {
      return res.status(503).json({ error: "Ascultarea în fundal are nevoie de GROQ_API_KEY.", wake: false, rest: "" });
    }
    if (!groqWithinBudget()) return res.status(503).json({ error: "S-a atins limita de cost stabilită, deci ascultarea cu mâinile libere e oprită.", wake: false, rest: "" });
    // „Răspunde doar mie”: verificăm vocea aici, înainte ca sunetul să plece la Groq. Vocea altcuiva nu iese de pe server.
    const owner = await ownerSpoke(clean);
    if (owner !== "da") return res.json({ wake: false, rest: "", heard: "", owner });
    const providers = makeSttProviders(deps);
    const result = await hybridTranscribe(bytes, mime, { "groq-whisper": providers["groq-whisper"] }, ["groq-whisper"], 4000);
    const heard = String(result.text || "").trim();
    const m = matchWakePhrase(heard);
    // Textul care NU e frază de trezire nu se întoarce și nu se jurnalizează.
    res.json({ wake: m.matched, rest: m.rest, heard: m.matched ? heard : "", provider: result.provider });
  });

  app.post("/api/voice/stt", async (req, res) => {
    const audio = typeof req.body?.audio === "string" ? req.body.audio : "";
    const mime = typeof req.body?.mimeType === "string" ? req.body.mimeType : "audio/webm";
    const preferLocal = req.body?.preferLocal === true;
    const clean = audio.includes(",") ? audio.split(",").pop() || "" : audio;
    const bytes = Buffer.from(clean.trim(), "base64");
    if (bytes.length < 512) return res.status(400).json({ error: "Înregistrarea audio e prea scurtă." });
    const providers = makeSttProviders(deps);
    // Transcriere provizorie (text afișat în timp ce vorbești): doar Groq, rapid, fără rezervă plătită.
    const result =
      req.body?.interim === true
        ? await hybridTranscribe(bytes, mime, { "groq-whisper": providers["groq-whisper"] }, ["groq-whisper"], 4000)
        : await hybridTranscribe(bytes, mime, providers, sttOrder(preferLocal));

    if (req.body?.includeNlp && result.text) {
      const nlp = analyzeComplexVoiceCommand(result.text, {
        tasks: Array.isArray(req.body?.tasks) ? req.body.tasks : [],
        reminders: Array.isArray(req.body?.reminders) ? req.body.reminders : [],
        routines: Array.isArray(req.body?.routines) ? req.body.routines : [],
        customCommands: Array.isArray(req.body?.customCommands) ? req.body.customCommands : [],
      });
      return res.json({ ...result, nlp });
    }

    res.json(result);
  });

  /**
   * POST /api/voice/nlp-analyze — rulează motorul NLP de procesare a comenzilor complexe
   * { text, tasks?, reminders?, routines?, customCommands? } -> ComplexVoiceCommandAnalysis
   */
  app.post("/api/voice/nlp-analyze", (req, res) => {
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!text) return res.status(400).json({ error: "Textul lipsește pentru analiza NLP." });

    const analysis = analyzeComplexVoiceCommand(text, {
      tasks: Array.isArray(req.body?.tasks) ? req.body.tasks : [],
      reminders: Array.isArray(req.body?.reminders) ? req.body.reminders : [],
      routines: Array.isArray(req.body?.routines) ? req.body.routines : [],
      customCommands: Array.isArray(req.body?.customCommands) ? req.body.customCommands : [],
    });

    res.json(analysis);
  });
}
