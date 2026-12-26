/**
 * Memoria după sens (server). Alege amintirile relevante pentru o replică după înțeles,
 * nu după cuvinte comune: „locuință” găsește „casă”, „bani” găsește „buget”.
 *
 * Lanț hibrid, ca la voce:
 *   0. bge    — BGE-M3 prin OpenRouter, dacă există cheia: cel mai bun în română (proba din 23.12.2026).
 *   1. local  — model multilingv mic (paraphrase-multilingual-MiniLM-L12-v2) rulat pe server
 *               cu Transformers.js; gratuit, fără API. Se descarcă o singură dată (~120 MB).
 *   2. gemini — gemini-embedding-2 (cu cache: aceeași frază nu se plătește de două ori).
 *   3. null   — dacă niciunul nu merge, apelantul păstrează selecția pe cuvinte de până acum.
 *
 * Vectorii nu se amestecă între furnizori: o căutare folosește un singur furnizor.
 */
import { embedBge, openRouterKey } from "../lib/openrouter.server";
import { createHash } from "node:crypto";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";

export const LOCAL_EMBED_MODEL = "Xenova/paraphrase-multilingual-MiniLM-L12-v2";
const RETRY_AFTER_FAILURE_MS = 10 * 60 * 1000;
export const SEMANTIC_TIMEOUT_MS = 1200;
const LOCAL_EMBED_BATCH_SIZE = 8;
const MAX_UNCACHED_GEMINI_EMBEDS = 24;
const GEMINI_EMBED_CONCURRENCY = 5;
const MIN_FREE_RAM_MB_FOR_LOCAL_EMBED = 1600;
const MAX_RSS_MB_FOR_LOCAL_EMBED = 520;
const DISK_CACHE_MAX_ENTRIES = 2500;
const DISK_CACHE_FILE = path.join(
  process.env.AP_DATA_DIR || path.join(process.cwd(), ".ap-agent-data"),
  "semantic-vectors.json"
);

const SHORT_ACK_RE =
  /^(salut|sal|buna|bună|buna ziua|bună ziua|buna seara|bună seara|buna dimineata|bună dimineața|neata|neața|hei|hey|hi|hello|alo|mersi|multumesc|mulțumesc|multumesc mult|mulțumesc mult|ms|thanks|thank you|ok|okay|bine|super|perfect|gata|inteles|înțeles|da|nu|pa|la revedere|ciao|noapte buna|noapte bună|de acord|sigur|cu placere|cu plăcere|npc|n-ai pentru ce)[!.?,…\s]*$/i;

/** Mesaje scurte conversaționale („salut”, „mulțumesc”, „ok”) pentru care sărim peste căutarea după sens. */
export function isShortConversationalQuery(query: string): boolean {
  const q = String(query || "").trim();
  if (!q) return true;
  if (SHORT_ACK_RE.test(q)) return true;
  const words = q.replace(/[^\p{L}\p{N}\s'-]/gu, " ").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  if (words.length <= 1 && q.length <= 12) return true;
  return false;
}

function hasEnoughRamForLocalEmbed(): { ok: boolean; reason?: string } {
  if (process.env.AP_FORCE_LOCAL_EMBED === "1") return { ok: true };
  if (process.env.AP_DISABLE_LOCAL_EMBED === "1") {
    return { ok: false, reason: "dezactivat prin AP_DISABLE_LOCAL_EMBED" };
  }
  const freeMb = Math.round(os.freemem() / (1024 * 1024));
  const rssMb = Math.round(process.memoryUsage().rss / (1024 * 1024));
  if (freeMb < MIN_FREE_RAM_MB_FOR_LOCAL_EMBED || rssMb > MAX_RSS_MB_FOR_LOCAL_EMBED) {
    return {
      ok: false,
      reason: `protecție OOM (RAM liber ${freeMb} MB, RSS ${rssMb} MB) — se folosește selecția rapidă`,
    };
  }
  return { ok: true };
}

type Provider = "local" | "bge" | "gemini";

const state = {
  local: { status: "idle" as "idle" | "loading" | "ready" | "failed", error: "", failedAt: 0 },
  lastProvider: "" as Provider | "lexical" | "",
  lastLatencyMs: 0,
};

let extractor: any = null;
let loadingPromise: Promise<boolean> | null = null;
const vectorCache = new Map<string, number[]>(); // cheie: furnizor + hash text
let diskCacheLoaded = false;
let skillVectorsPrepared = false;
let skillVectorsPromise: Promise<{ prepared: number; provider: Provider | "disk" | "none" }> | null = null;
let saveDiskTimer: ReturnType<typeof setTimeout> | null = null;

function cacheKey(provider: Provider, text: string): string {
  return `${provider}:${createHash("sha256").update(text).digest("hex")}`;
}

function loadDiskCacheOnce(): void {
  if (diskCacheLoaded) return;
  diskCacheLoaded = true;
  try {
    if (!fs.existsSync(DISK_CACHE_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(DISK_CACHE_FILE, "utf8"));
    if (!raw || typeof raw !== "object") return;
    const entries = Object.entries(raw as Record<string, unknown>);
    for (const [k, v] of entries.slice(-DISK_CACHE_MAX_ENTRIES)) {
      if (Array.isArray(v) && v.length > 0 && typeof v[0] === "number") {
        vectorCache.set(k, v as number[]);
      }
    }
  } catch {
    // ignorăm cache-ul corupt de pe disc
  }
}

function scheduleSaveDiskCache(providerPrefix?: Provider): void {
  if (saveDiskTimer) return;
  saveDiskTimer = setTimeout(() => {
    saveDiskTimer = null;
    try {
      const dir = path.dirname(DISK_CACHE_FILE);
      fs.mkdirSync(dir, { recursive: true });
      const out: Record<string, number[]> = {};
      let count = 0;
      for (const [k, v] of vectorCache.entries()) {
        if (count >= DISK_CACHE_MAX_ENTRIES) break;
        if (!providerPrefix || k.startsWith(`${providerPrefix}:`) || k.includes(":")) {
          out[k] = v;
          count++;
        }
      }
      fs.writeFileSync(DISK_CACHE_FILE, JSON.stringify(out), "utf8");
    } catch {
      // nu blocăm serverul dacă discul nu e disponibil
    }
  }, 500);
  saveDiskTimer.unref?.();
}

function remember(key: string, vec: number[]) {
  if (vectorCache.size > 20000) vectorCache.delete(vectorCache.keys().next().value as string);
  vectorCache.set(key, vec);
}

loadDiskCacheOnce();

export function semanticMemoryStatus() {
  return {
    local: { ...state.local, model: LOCAL_EMBED_MODEL },
    lastProvider: state.lastProvider,
    lastLatencyMs: state.lastLatencyMs,
    cachedVectors: vectorCache.size,
  };
}

async function loadLocal(): Promise<boolean> {
  if (state.local.status === "ready") return true;
  if (state.local.status === "failed" && Date.now() - state.local.failedAt < RETRY_AFTER_FAILURE_MS) return false;
  const ramCheck = hasEnoughRamForLocalEmbed();
  if (!ramCheck.ok) {
    state.local.status = "failed";
    state.local.failedAt = Date.now();
    state.local.error = ramCheck.reason || "Memorie insuficientă pentru modelul local.";
    console.warn(`[memorie] Model local amânat: ${state.local.error}`);
    return false;
  }
  if (loadingPromise) return loadingPromise;
  loadingPromise = (async () => {
    try {
      state.local.status = "loading";
      const tf: any = await import("@huggingface/transformers");
      tf.env.cacheDir =
        process.env.AP_HF_CACHE_DIR || path.join(process.cwd(), ".ap-agent-models", "hf-cache");
      extractor = await tf.pipeline("feature-extraction", LOCAL_EMBED_MODEL, { dtype: "q8" });
      state.local.status = "ready";
      state.local.error = "";
      return true;
    } catch (err: any) {
      state.local.status = "failed";
      state.local.failedAt = Date.now();
      state.local.error = String(err?.message || err).slice(0, 300);
      console.warn(`[memorie] Model local indisponibil: ${state.local.error}`);
      return false;
    } finally {
      loadingPromise = null;
    }
  })();
  return loadingPromise;
}

/** Încărcare la cerere (lazy), fără a bloca pornirea serverului sau a consuma memorie la cold start. */
export function warmUpSemanticMemory(): void {
  // Modelul este încărcat lazy la primul apel direct în embedLocal().
}

async function embedLocal(texts: string[]): Promise<number[][] | null> {
  if (!(await loadLocal()) || !extractor) return null;
  const missing = texts.filter((t) => !vectorCache.has(cacheKey("local", t)));
  if (missing.length > 0) {
    for (let offset = 0; offset < missing.length; offset += LOCAL_EMBED_BATCH_SIZE) {
      const batch = missing.slice(offset, offset + LOCAL_EMBED_BATCH_SIZE);
      const out = await extractor(batch, { pooling: "mean", normalize: true });
      const rows: number[][] = typeof out?.tolist === "function" ? out.tolist() : [];
      if (rows.length !== batch.length) return null;
      batch.forEach((t, i) => remember(cacheKey("local", t), rows[i]!));
    }
  }
  return texts.map((t) => vectorCache.get(cacheKey("local", t))!);
}

async function embedWithBge(texts: string[]): Promise<number[][] | null> {
  if (!openRouterKey()) return null;
  const missing = [...new Set(texts.filter((t) => !vectorCache.has(cacheKey("bge", t))))].slice(0, 200);
  const rows = missing.length ? await embedBge(missing, "memory-search") : [];
  if (!rows) return null;
  missing.forEach((t, i) => remember(cacheKey("bge", t), rows[i]!));
  const all = texts.map((t) => vectorCache.get(cacheKey("bge", t)));
  return all.every(Boolean) ? (all as number[][]) : null;
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const idx = nextIdx++;
      if (idx >= items.length) return;
      results[idx] = await worker(items[idx]!, idx);
    }
  });
  await Promise.all(workers);
  return results;
}

async function embedWith(
  embedOne: (text: string) => Promise<number[]>,
  texts: string[],
  maxUncached = MAX_UNCACHED_GEMINI_EMBEDS
): Promise<number[][] | null> {
  loadDiskCacheOnce();
  const missingUnique = [...new Set(texts.filter((t) => !vectorCache.has(cacheKey("gemini", t))))];
  if (missingUnique.length > maxUncached) {
    return null;
  }
  if (missingUnique.length > 0) {
    let failed = false;
    await runWithConcurrency(missingUnique, GEMINI_EMBED_CONCURRENCY, async (t) => {
      if (failed) return;
      try {
        const v = await embedOne(t);
        if (!v || v.length === 0) {
          failed = true;
          return;
        }
        remember(cacheKey("gemini", t), v);
      } catch {
        failed = true;
      }
    });
    if (failed) return null;
  }
  const vecs = texts.map((t) => vectorCache.get(cacheKey("gemini", t)));
  return vecs.every(Boolean) ? (vecs as number[][]) : null;
}

/**
 * Pregătește o singură dată după pornire vectorii competențelor și îi salvează pe disc.
 * Dacă sunt deja în cache-ul de pe disc, nu mai face apeluri de rețea.
 */
export async function prepareSkillVectors(
  texts: string[],
  geminiEmbed?: (text: string) => Promise<number[]>
): Promise<{ prepared: number; provider: Provider | "disk" | "none" }> {
  if (skillVectorsPrepared) return { prepared: 0, provider: "disk" };
  if (skillVectorsPromise) return skillVectorsPromise;
  loadDiskCacheOnce();
  const unique = [...new Set(texts.map((t) => t.trim()).filter(Boolean))];
  if (unique.length === 0) {
    skillVectorsPrepared = true;
    return { prepared: 0, provider: "none" };
  }
  skillVectorsPromise = (async () => {
    try {
      const missingBge = unique.filter((t) => !vectorCache.has(cacheKey("bge", t)));
      const missingLocal = unique.filter((t) => !vectorCache.has(cacheKey("local", t)));
      const missingGemini = unique.filter((t) => !vectorCache.has(cacheKey("gemini", t)));
      if (missingBge.length === 0 || missingLocal.length === 0 || missingGemini.length === 0) {
        skillVectorsPrepared = true;
        return { prepared: 0, provider: "disk" as const };
      }

      if (openRouterKey()) {
        const vecs = await embedWithBge(unique);
        if (vecs) {
          scheduleSaveDiskCache("bge");
          skillVectorsPrepared = true;
          return { prepared: missingBge.length, provider: "bge" as const };
        }
      }

      const localVecs = await withTimeout(embedLocal(unique), 8000);
      if (localVecs) {
        scheduleSaveDiskCache("local");
        skillVectorsPrepared = true;
        return { prepared: missingLocal.length, provider: "local" as const };
      }

      if (geminiEmbed) {
        const gemVecs = await embedWith(geminiEmbed, unique, Math.max(MAX_UNCACHED_GEMINI_EMBEDS, unique.length));
        if (gemVecs) {
          scheduleSaveDiskCache("gemini");
          skillVectorsPrepared = true;
          return { prepared: missingGemini.length, provider: "gemini" as const };
        }
      }
      return { prepared: 0, provider: "none" as const };
    } finally {
      skillVectorsPromise = null;
    }
  })();
  return skillVectorsPromise;
}

function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      () => {
        clearTimeout(t);
        resolve(null);
      }
    );
  });
}

export type MemoryLike = { key?: unknown; value?: unknown; priority?: unknown };

function memoryText(m: MemoryLike): string {
  return `${String(m.key ?? "")}: ${String(m.value ?? "")}`.slice(0, 600);
}

/**
 * Alege cele mai relevante `limit` amintiri după sens. Amintirile cu prioritate 1 rămân mereu incluse.
 * Întoarce null dacă nu s-a putut face căutarea după sens (apelantul păstrează selecția veche).
 */
export async function selectMemoryBySense<T extends MemoryLike>(
  query: string,
  items: T[],
  limit: number,
  geminiEmbed?: (text: string) => Promise<number[]>,
  timeoutMs = SEMANTIC_TIMEOUT_MS
): Promise<{ items: T[]; provider: Provider } | null> {
  const q = query.trim();
  if (!q || isShortConversationalQuery(q) || !Array.isArray(items) || items.length <= limit) return null;
  const t0 = Date.now();
  const deadline = t0 + timeoutMs;
  const remaining = () => Math.max(0, deadline - Date.now());
  const texts = items.map(memoryText);

  let provider: Provider = "bge";
  let vecs = remaining() > 50 ? await withTimeout(embedWithBge([q, ...texts]), remaining()) : null;
  if (!vecs && remaining() > 50) {
    provider = "local";
    vecs = await withTimeout(embedLocal([q, ...texts]), remaining());
  }
  if (!vecs && geminiEmbed && remaining() > 50) {
    provider = "gemini";
    vecs = await withTimeout(embedWith(geminiEmbed, [q, ...texts]), remaining());
  }
  if (!vecs) {
    state.lastProvider = "lexical";
    return null;
  }

  const [qv, ...iv] = vecs;
  const scored = items.map((item, i) => ({ item, score: cosine(qv!, iv[i]!) }));
  const pinned = scored.filter((s) => Number(s.item.priority) === 1);
  const rest = scored.filter((s) => Number(s.item.priority) !== 1).sort((a, b) => b.score - a.score);
  const chosen = [...pinned, ...rest].slice(0, Math.max(limit, pinned.length)).map((s) => s.item);

  state.lastProvider = provider;
  state.lastLatencyMs = Date.now() - t0;
  return { items: chosen, provider };
}


/**
 * Asemănarea după sens dintre o cerere și o listă de texte (0..1 aprox.).
 * bge/local -> Gemini, în limita de timp; null dacă niciunul nu e disponibil.
 */
export async function rankTextsBySense(
  query: string,
  texts: string[],
  geminiEmbed?: (text: string) => Promise<number[]>,
  timeoutMs = SEMANTIC_TIMEOUT_MS
): Promise<number[] | null> {
  const q = query.trim();
  if (!q || isShortConversationalQuery(q) || texts.length === 0) return null;
  const deadline = Date.now() + timeoutMs;
  const remaining = () => Math.max(0, deadline - Date.now());
  let vecs = remaining() > 50 ? await withTimeout(embedWithBge([q, ...texts]), remaining()) : null;
  if (!vecs && remaining() > 50) vecs = await withTimeout(embedLocal([q, ...texts]), remaining());
  if (!vecs && geminiEmbed && remaining() > 50) {
    vecs = await withTimeout(embedWith(geminiEmbed, [q, ...texts]), remaining());
  }
  if (!vecs) return null;
  const [qv, ...iv] = vecs;
  return iv.map((v) => cosine(qv!, v));
}
