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
import path from "node:path";

export const LOCAL_EMBED_MODEL = "Xenova/paraphrase-multilingual-MiniLM-L12-v2";
const RETRY_AFTER_FAILURE_MS = 10 * 60 * 1000;
const SEMANTIC_TIMEOUT_MS = 6000;
const LOCAL_EMBED_BATCH_SIZE = 8;
const MAX_UNCACHED_GEMINI_EMBEDS = 24;
const MIN_FREE_RAM_MB_FOR_LOCAL_EMBED = 1600;
const MAX_RSS_MB_FOR_LOCAL_EMBED = 520;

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

function cacheKey(provider: Provider, text: string): string {
  return `${provider}:${createHash("sha256").update(text).digest("hex")}`;
}

function remember(key: string, vec: number[]) {
  if (vectorCache.size > 20000) vectorCache.delete(vectorCache.keys().next().value as string);
  vectorCache.set(key, vec);
}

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

async function embedWith(
  embedOne: (text: string) => Promise<number[]>,
  texts: string[]
): Promise<number[][] | null> {
  const uncachedCount = texts.reduce((n, t) => n + (vectorCache.has(cacheKey("gemini", t)) ? 0 : 1), 0);
  if (uncachedCount > MAX_UNCACHED_GEMINI_EMBEDS) {
    return null;
  }
  const vecs: number[][] = [];
  for (const t of texts) {
    const key = cacheKey("gemini", t);
    let v = vectorCache.get(key);
    if (!v) {
      v = await embedOne(t);
      if (!v || v.length === 0) return null;
      remember(key, v);
    }
    vecs.push(v);
  }
  return vecs;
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
  geminiEmbed?: (text: string) => Promise<number[]>
): Promise<{ items: T[]; provider: Provider } | null> {
  const q = query.trim();
  if (!q || !Array.isArray(items) || items.length <= limit) return null;
  const t0 = Date.now();
  const texts = items.map(memoryText);

  let provider: Provider = "bge";
  let vecs = await embedWithBge([q, ...texts]);
  if (!vecs) {
    provider = "local";
    vecs = await withTimeout(embedLocal([q, ...texts]), SEMANTIC_TIMEOUT_MS);
  }
  if (!vecs && geminiEmbed) {
    provider = "gemini";
    vecs = await withTimeout(embedWith(geminiEmbed, [q, ...texts]), SEMANTIC_TIMEOUT_MS);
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
 * Model local -> Gemini; null dacă niciunul nu e disponibil.
 */
export async function rankTextsBySense(
  query: string,
  texts: string[],
  geminiEmbed?: (text: string) => Promise<number[]>
): Promise<number[] | null> {
  const q = query.trim();
  if (!q || texts.length === 0) return null;
  let vecs = await withTimeout(embedLocal([q, ...texts]), SEMANTIC_TIMEOUT_MS);
  if (!vecs && geminiEmbed) vecs = await withTimeout(embedWith(geminiEmbed, [q, ...texts]), SEMANTIC_TIMEOUT_MS);
  if (!vecs) return null;
  const [qv, ...iv] = vecs;
  return iv.map((v) => cosine(qv!, v));
}
