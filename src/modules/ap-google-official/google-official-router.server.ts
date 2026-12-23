/**
 * AP Official Google Integrations Router
 * Mounted at `/api/integrations/google-official` inside `ecosystem-integrations-router.ts`.
 *
 * Includes ONLY genuine official Google SDKs & REST APIs (zero substitutes, zero mock data):
 * - Google ADK (`@google/adk` — LlmAgent, FunctionTool, InMemoryRunner)
 * - Google Books API (`https://www.googleapis.com/books/v1/volumes`)
 * - Google Safe Browsing API v4 (requires GOOGLE_SAFE_BROWSING_API_KEY)
 * - Google Knowledge Graph Search API (requires GOOGLE_KNOWLEDGE_GRAPH_API_KEY)
 * - Google Fact Check Tools API (requires GOOGLE_FACT_CHECK_API_KEY)
 */
import { Router } from "express";
import { assertAiBudget, BudgetExceededError, trackAi } from "../../lib/ai.server";

export const apGoogleOfficialRouter = Router();

const ADK_MODEL = process.env.AP_ADK_MODEL?.trim() || "gemini-3.5-flash-lite";

function getGeminiKey(): string {
  return (
    process.env.GOOGLE_GENAI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    ""
  );
}

function getBooksKey(): string {
  return process.env.GOOGLE_BOOKS_API_KEY?.trim() || "";
}

function getSafeBrowsingKey(): string {
  return process.env.GOOGLE_SAFE_BROWSING_API_KEY?.trim() || "";
}

function getKnowledgeGraphKey(): string {
  return process.env.GOOGLE_KNOWLEDGE_GRAPH_API_KEY?.trim() || "";
}

function getFactCheckKey(): string {
  return process.env.GOOGLE_FACT_CHECK_API_KEY?.trim() || "";
}

function getStatusPayload() {
  return {
    adk: {
      package: "@google/adk",
      model: ADK_MODEL,
      configured: Boolean(getGeminiKey()),
      tools: ["get_server_time_ro", "check_official_google_status", "search_google_books"],
    },
    books: {
      api: "https://www.googleapis.com/books/v1/volumes",
      keyConfigured: Boolean(getBooksKey()),
    },
    safeBrowsing: {
      api: "Google Safe Browsing API v4",
      configured: Boolean(getSafeBrowsingKey()),
      envVar: "GOOGLE_SAFE_BROWSING_API_KEY",
    },
    knowledgeGraph: {
      api: "Google Knowledge Graph Search API",
      configured: Boolean(getKnowledgeGraphKey()),
      envVar: "GOOGLE_KNOWLEDGE_GRAPH_API_KEY",
    },
    factCheck: {
      api: "Google Fact Check Tools API",
      configured: Boolean(getFactCheckKey()),
      envVar: "GOOGLE_FACT_CHECK_API_KEY",
    },
  };
}

async function fetchGoogleBooks(query: string, maxResults = 6) {
  const params = new URLSearchParams({
    q: query,
    maxResults: String(Math.max(1, Math.min(20, maxResults))),
  });
  const key = getBooksKey();
  if (key) params.set("key", key);

  const resp = await fetch(`https://www.googleapis.com/books/v1/volumes?${params.toString()}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(10000),
  });
  if (resp.status === 429) {
    return {
      ok: false as const,
      status: 429,
      error:
        "Google Books API a limitat cota partajată fără cheie (HTTP 429). Configurează opțional GOOGLE_BOOKS_API_KEY în Secrets pentru cotă dedicată.",
    };
  }
  if (!resp.ok) {
    return {
      ok: false as const,
      status: 502,
      error: `Google Books API a răspuns cu HTTP ${resp.status}.`,
    };
  }
  const data = (await resp.json()) as {
    totalItems?: number;
    items?: Array<{
      id?: string;
      volumeInfo?: {
        title?: string;
        authors?: string[];
        publishedDate?: string;
        publisher?: string;
        language?: string;
        infoLink?: string;
        description?: string;
      };
    }>;
  };
  const items = (data.items || []).map((item) => ({
    id: item.id || "",
    title: item.volumeInfo?.title || "Fără titlu",
    authors: item.volumeInfo?.authors || [],
    publishedDate: item.volumeInfo?.publishedDate || "",
    publisher: item.volumeInfo?.publisher || "",
    language: item.volumeInfo?.language || "",
    infoLink: item.volumeInfo?.infoLink || "",
    snippet: (item.volumeInfo?.description || "").slice(0, 220),
  }));
  return { ok: true as const, totalItems: data.totalItems || items.length, items };
}

async function createAdkRunner() {
  const [{ z }, { FunctionTool, InMemoryRunner, LlmAgent }] = await Promise.all([
    import("zod"),
    import("@google/adk"),
  ]);

  const timeTool = new FunctionTool({
    name: "get_server_time_ro",
    description: "Returnează data și ora curentă pe server în fusul orar Europe/Bucharest.",
    parameters: z.object({}),
    execute: async () => {
      const now = new Date();
      return {
        iso: now.toISOString(),
        bucharest: now.toLocaleString("ro-RO", { timeZone: "Europe/Bucharest" }),
      };
    },
  });

  const statusTool = new FunctionTool({
    name: "check_official_google_status",
    description: "Verifică starea reală de configurare a integrărilor oficiale Google de pe server.",
    parameters: z.object({}),
    execute: async () => getStatusPayload(),
  });

  const booksTool = new FunctionTool({
    name: "search_google_books",
    description: "Caută cărți reale în Google Books API după titlu, autor sau subiect.",
    parameters: z.object({
      query: z.string().min(2).max(120).describe("Termenul de căutare în Google Books."),
    }),
    execute: async ({ query }) => fetchGoogleBooks(query, 4),
  });

  const agent = new LlmAgent({
    name: "ap_official_adk_assistant",
    model: ADK_MODEL,
    description: "Agent oficial Google ADK (TypeScript) cu instrumente reale conectate la AP Agent.",
    instruction:
      "Ești agentul oficial Google ADK al aplicației AP Agent. Răspunde scurt, clar și onest în limba română. Folosește uneltele disponibile când este util. Nu inventa niciodată rezultate dacă un serviciu nu e configurat sau e limitat.",
    tools: [timeTool, statusTool, booksTool],
  });

  return new InMemoryRunner({ agent, appName: "ap-agent-adk" });
}

// ============================================================================
// GET /status — Honest status of all official Google backend integrations
// ============================================================================

apGoogleOfficialRouter.get("/status", (_req, res) => {
  return res.json(getStatusPayload());
});

// ============================================================================
// Google ADK (`@google/adk`) — Real LlmAgent + FunctionTool + InMemoryRunner
// ============================================================================

apGoogleOfficialRouter.get("/adk/agents", (_req, res) => {
  return res.json({
    runtime: "@google/adk",
    model: ADK_MODEL,
    configured: Boolean(getGeminiKey()),
    agent: {
      name: "ap_official_adk_assistant",
      tools: [
        {
          name: "get_server_time_ro",
          description: "Returnează data și ora curentă pe server (Europe/Bucharest).",
        },
        {
          name: "check_official_google_status",
          description: "Verifică starea reală a integrărilor oficiale Google de pe server.",
        },
        {
          name: "search_google_books",
          description: "Caută cărți reale în Google Books API.",
        },
      ],
    },
  });
});

apGoogleOfficialRouter.post("/adk/run", async (req, res) => {
  if (!getGeminiKey()) {
    return res.status(503).json({
      configured: false,
      error: "Lipsește GEMINI_API_KEY pe server pentru rularea @google/adk.",
    });
  }
  const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim().slice(0, 1500) : "";
  if (!prompt) {
    return res.status(400).json({ error: "Introdu o întrebare pentru agentul ADK." });
  }

  try {
    assertAiBudget(0.002, "google-adk-run");
  } catch (err) {
    if (err instanceof BudgetExceededError) {
      return res.status(402).json({ error: err.message, budgetBlocked: true });
    }
    throw err;
  }

  // Consumul adevărat, adunat de la fiecare pas (și instrucțiunile, și uneltele se plătesc), chiar dacă rularea se oprește cu eroare.
  let tokensIn = 0;
  let tokensOut = 0;
  try {
    const runner = await createAdkRunner();
    const toolCalls: string[] = [];
    const textChunks: string[] = [];
    for await (const event of runner.runEphemeral({
      userId: "ap-user",
      newMessage: { role: "user", parts: [{ text: prompt }] },
      runConfig: { maxLlmCalls: 6 }, // implicit ar fi 500 de apeluri plătite la o singură întrebare
    })) {
      const used = event.usageMetadata;
      tokensIn += used?.promptTokenCount || 0;
      tokensOut += (used?.candidatesTokenCount || 0) + (used?.thoughtsTokenCount || 0);
      const parts = (event as any)?.content?.parts;
      if (Array.isArray(parts)) {
        for (const p of parts) {
          if (p?.functionCall?.name) {
            toolCalls.push(String(p.functionCall.name));
          }
          if (typeof p?.text === "string" && p.text.trim()) {
            textChunks.push(p.text.trim());
          }
        }
      }
    }

    const reply = textChunks.join("\n").trim();
    return res.json({
      runtime: "@google/adk",
      model: ADK_MODEL,
      toolCalls: Array.from(new Set(toolCalls)),
      reply: reply || "Agentul ADK a finalizat execuția fără text suplimentar.",
    });
  } catch (err: any) {
    return res.status(502).json({
      error: err?.message || "Eroare la execuția agentului @google/adk.",
    });
  } finally {
    if (tokensIn || tokensOut) trackAi(ADK_MODEL, { tokensIn, tokensOut }, "google-adk-run");
  }
});

// ============================================================================
// Google Books API (official REST endpoint)
// ============================================================================

apGoogleOfficialRouter.get("/books", async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120) : "";
  if (q.length < 2) {
    return res.status(400).json({ error: "Introdu cel puțin 2 caractere pentru căutarea în Google Books." });
  }
  try {
    const result = await fetchGoogleBooks(q, 8);
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }
    return res.json(result);
  } catch {
    return res.status(502).json({ error: "Nu am putut contacta Google Books API." });
  }
});

// ============================================================================
// Google Safe Browsing API v4 (requires GOOGLE_SAFE_BROWSING_API_KEY)
// ============================================================================

apGoogleOfficialRouter.post("/safe-browsing", async (req, res) => {
  const key = getSafeBrowsingKey();
  if (!key) {
    return res.status(503).json({
      configured: false,
      error: "Configurează GOOGLE_SAFE_BROWSING_API_KEY în variabilele serverului (.env / Secrets).",
    });
  }
  const rawUrl = typeof req.body?.url === "string" ? req.body.url.trim() : "";
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error("bad protocol");
    }
  } catch {
    return res.status(400).json({ error: "Introdu un URL http(s) valid pentru verificare." });
  }

  try {
    const resp = await fetch(
      `https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(key)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client: { clientId: "ap-agent", clientVersion: "1.0.0" },
          threatInfo: {
            threatTypes: [
              "MALWARE",
              "SOCIAL_ENGINEERING",
              "UNWANTED_SOFTWARE",
              "POTENTIALLY_HARMFUL_APPLICATION",
            ],
            platformTypes: ["ANY_PLATFORM"],
            threatEntryTypes: ["URL"],
            threatEntries: [{ url: parsed.toString() }],
          },
        }),
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!resp.ok) {
      return res.status(502).json({ error: `Safe Browsing API a răspuns cu HTTP ${resp.status}.` });
    }
    const data = (await resp.json()) as { matches?: Array<{ threatType?: string; platformType?: string }> };
    const matches = data.matches || [];
    return res.json({
      url: parsed.toString(),
      safe: matches.length === 0,
      matches: matches.map((m) => ({
        threatType: m.threatType || "UNKNOWN",
        platformType: m.platformType || "ANY_PLATFORM",
      })),
    });
  } catch {
    return res.status(502).json({ error: "Nu am putut interoga Google Safe Browsing API." });
  }
});

// ============================================================================
// Google Knowledge Graph Search API (requires GOOGLE_KNOWLEDGE_GRAPH_API_KEY)
// ============================================================================

apGoogleOfficialRouter.get("/knowledge-graph", async (req, res) => {
  const key = getKnowledgeGraphKey();
  if (!key) {
    return res.status(503).json({
      configured: false,
      error: "Configurează GOOGLE_KNOWLEDGE_GRAPH_API_KEY în variabilele serverului (.env / Secrets).",
    });
  }
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120) : "";
  if (q.length < 2) {
    return res.status(400).json({ error: "Introdu cel puțin 2 caractere." });
  }
  try {
    const params = new URLSearchParams({ query: q, limit: "6", key });
    const resp = await fetch(
      `https://kgsearch.googleapis.com/v1/entities:search?${params.toString()}`,
      { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10000) }
    );
    if (!resp.ok) {
      return res.status(502).json({ error: `Knowledge Graph API a răspuns cu HTTP ${resp.status}.` });
    }
    const data = (await resp.json()) as {
      itemListElement?: Array<{
        resultScore?: number;
        result?: {
          "@id"?: string;
          name?: string;
          description?: string;
          "@type"?: string[];
          url?: string;
        };
      }>;
    };
    const items = (data.itemListElement || []).map((el) => ({
      id: el.result?.["@id"] || "",
      name: el.result?.name || "",
      description: el.result?.description || "",
      types: el.result?.["@type"] || [],
      url: el.result?.url || "",
      score: el.resultScore || 0,
    }));
    return res.json({ items });
  } catch {
    return res.status(502).json({ error: "Nu am putut interoga Google Knowledge Graph API." });
  }
});

// ============================================================================
// Google Fact Check Tools API (requires GOOGLE_FACT_CHECK_API_KEY)
// ============================================================================

apGoogleOfficialRouter.get("/fact-check", async (req, res) => {
  const key = getFactCheckKey();
  if (!key) {
    return res.status(503).json({
      configured: false,
      error: "Configurează GOOGLE_FACT_CHECK_API_KEY în variabilele serverului (.env / Secrets).",
    });
  }
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 160) : "";
  if (q.length < 3) {
    return res.status(400).json({ error: "Introdu cel puțin 3 caractere." });
  }
  try {
    const params = new URLSearchParams({ query: q, pageSize: "6", key });
    const resp = await fetch(
      `https://factchecktools.googleapis.com/v1alpha1/claims:search?${params.toString()}`,
      { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10000) }
    );
    if (!resp.ok) {
      return res.status(502).json({ error: `Fact Check Tools API a răspuns cu HTTP ${resp.status}.` });
    }
    const data = (await resp.json()) as {
      claims?: Array<{
        text?: string;
        claimant?: string;
        claimReview?: Array<{
          publisher?: { name?: string };
          url?: string;
          title?: string;
          textualRating?: string;
        }>;
      }>;
    };
    const claims = (data.claims || []).map((c) => ({
      text: c.text || "",
      claimant: c.claimant || "",
      review: c.claimReview?.[0]
        ? {
            publisher: c.claimReview[0].publisher?.name || "",
            url: c.claimReview[0].url || "",
            title: c.claimReview[0].title || "",
            rating: c.claimReview[0].textualRating || "",
          }
        : null,
    }));
    return res.json({ claims });
  } catch {
    return res.status(502).json({ error: "Nu am putut interoga Google Fact Check Tools API." });
  }
});
