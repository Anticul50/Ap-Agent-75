/**
 * Căutare vectorială exhaustivă după similaritate cosinus. NU folosește Google ScaNN.
 */

export interface VectorIndexItem<T = any> {
  id: string;
  vector: Float32Array;
  norm: number;
  metadata: T;
  textSnippet: string;
}

export interface VectorSearchResult<T = any> {
  id: string;
  score: number; // 0..1 similarity
  metadata: T;
  textSnippet: string;
}

export interface VectorIndexMetrics {
  totalItems: number;
  dimensions: number;
  lastSearchLatencyMs: number;
  memoryUsageBytes: number;
}

export const VECTOR_DIMENSIONS = 64;

/**
 * Proiecție deterministă locală bazată pe hashing FNV-1a (unigrame/bigrame) și djb2 (trigrame de caractere),
 * normalizată L2 într-un vector de 64 de dimensiuni (fără apeluri de rețea și fără model neuronal).
 */
export function generateLocalEmbedding(text: string, dims = VECTOR_DIMENSIONS): Float32Array {
  const vec = new Float32Array(dims);
  const normalized = text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

  if (!normalized) return vec;

  // 1. Unigram & Bigram word hashing (FNV-1a)
  const words = normalized.split(/[^a-z0-9_]+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    let h1 = 2166136261;
    for (let c = 0; c < w.length; c++) {
      h1 ^= w.charCodeAt(c);
      h1 = Math.imul(h1, 16777619);
    }
    const idx1 = Math.abs(h1) % dims;
    vec[idx1] += 1.0;

    if (i < words.length - 1) {
      const bigram = `${w}_${words[i + 1]}`;
      let h2 = 2166136261;
      for (let c = 0; c < bigram.length; c++) {
        h2 ^= bigram.charCodeAt(c);
        h2 = Math.imul(h2, 16777619);
      }
      const idx2 = Math.abs(h2) % dims;
      vec[idx2] += 1.4;
    }
  }

  // 2. Character trigram hashing (djb2)
  for (let i = 0; i < normalized.length - 2; i++) {
    const tri = normalized.slice(i, i + 3);
    let h3 = 5381;
    for (let c = 0; c < 3; c++) {
      h3 = ((h3 << 5) + h3) + tri.charCodeAt(c);
    }
    const idx3 = Math.abs(h3) % dims;
    vec[idx3] += 0.35;
  }

  // 3. L2 Unit Normalization (sum of squares = 1.0)
  let sumSq = 0;
  for (let i = 0; i < dims; i++) {
    sumSq += vec[i]! * vec[i]!;
  }
  const norm = Math.sqrt(sumSq);
  if (norm > 0) {
    for (let i = 0; i < dims; i++) {
      vec[i] = vec[i]! / norm;
    }
  }

  return vec;
}

/**
 * Index vectorial în memorie cu scanare lineară (exhaustivă) și similaritate cosinus.
 */
export class LocalVectorIndex<T = any> {
  private items: VectorIndexItem<T>[] = [];
  private dimensions: number;
  private lastLatencyMs = 0;

  constructor(dimensions = VECTOR_DIMENSIONS) {
    this.dimensions = dimensions;
  }

  public add(id: string, text: string, metadata: T): void {
    const vector = generateLocalEmbedding(text, this.dimensions);
    this.items = this.items.filter((it) => it.id !== id);
    this.items.push({
      id,
      vector,
      norm: 1.0,
      metadata,
      textSnippet: text.slice(0, 160),
    });
  }

  public addBatch(batch: Array<{ id: string; text: string; metadata: T }>): void {
    for (const b of batch) {
      this.add(b.id, b.text, b.metadata);
    }
  }

  public remove(id: string): void {
    this.items = this.items.filter((it) => it.id !== id);
  }

  public clear(): void {
    this.items = [];
    this.lastLatencyMs = 0;
  }

  public size(): number {
    return this.items.length;
  }

  /**
   * Parcurge exhaustiv toate elementele indexate și calculează produsul scalar (similaritatea cosinus
   * pe vectorii normalizați L2), limitat în intervalul [0, 1]. Nu aplică cuantificare anizotropă.
   */
  public search(
    queryText: string,
    topK = 5,
    minSimilarity = 0.15
  ): { results: VectorSearchResult<T>[]; latencyMs: number } {
    const t0 = performance.now();
    const queryVec = generateLocalEmbedding(queryText, this.dimensions);

    const scored: Array<{ item: VectorIndexItem<T>; score: number }> = [];

    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i]!;
      const itVec = it.vector;
      let dot = 0;

      for (let d = 0; d < this.dimensions; d++) {
        dot += queryVec[d]! * itVec[d]!;
      }

      const cosineScore = Math.max(0, Math.min(1, dot));

      if (cosineScore >= minSimilarity) {
        scored.push({ item: it, score: Number(cosineScore.toFixed(4)) });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    const top = scored.slice(0, topK).map((s) => ({
      id: s.item.id,
      score: s.score,
      metadata: s.item.metadata,
      textSnippet: s.item.textSnippet,
    }));

    const latencyMs = Number((performance.now() - t0).toFixed(3));
    this.lastLatencyMs = latencyMs;

    return { results: top, latencyMs };
  }

  public getMetrics(): VectorIndexMetrics {
    return {
      totalItems: this.items.length,
      dimensions: this.dimensions,
      lastSearchLatencyMs: this.lastLatencyMs,
      memoryUsageBytes: this.items.length * (this.dimensions * 4 + 128),
    };
  }
}
