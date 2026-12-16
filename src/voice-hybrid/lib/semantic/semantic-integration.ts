import { semanticEngine } from "./semantic-engine";

export function cosineSimilarity(
  a: Float32Array,
  b: Float32Array
): number {
  if (!a.length || a.length !== b.length) {
    throw new Error("Incompatible vectors");
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) {
      throw new Error("Invalid vector");
    }

    dot += a[i] * b[i];
    normA += a[i] ** 2;
    normB += b[i] ** 2;
  }

  const denominator = Math.sqrt(normA * normB);

  return denominator
    ? Math.max(-1, Math.min(1, dot / denominator))
    : 0;
}

export interface SemanticRecord {
  id: string;
  content: string;
  embedding: Float32Array;
}

export async function createSemanticRecord(
  id: string,
  content: string,
  signal: AbortSignal
): Promise<SemanticRecord> {
  const [embedding] = await semanticEngine.embed(
    [content], signal
  );

  return { id, content, embedding };
}

export async function semanticSearch(
  query: string,
  records: SemanticRecord[],
  signal: AbortSignal,
  limit = 5
) {
  const [embedding] = await semanticEngine.embed(
    [query], signal
  );

  signal.throwIfAborted();

  return records.map(record => ({
    id: record.id,
    content: record.content,
    relevance: cosineSimilarity(embedding, record.embedding)
  }))
  .sort((a, b) => b.relevance - a.relevance)
  .slice(0, Math.max(0, Math.min(20, limit)));
}

export async function detectIntent(
  message: string,
  intents: { id: string; description: string }[],
  signal: AbortSignal
) {
  if (!intents.length || intents.length > 7) {
    throw new Error("Invalid candidate count");
  }

  const [query, ...vectors] = await semanticEngine.embed(
    [message, ...intents.map(intent => intent.description)],
    signal
  );

  return intents.map((intent, index) => ({
    id: intent.id,
    similarity: cosineSimilarity(query, vectors[index])
  }))
  .sort((a, b) => b.similarity - a.similarity);
}

export async function validateRomanianSemantics(
  signal: AbortSignal
) {
  const started = performance.now();

  const [a, b, c] = await semanticEngine.embed([
    "Vreau să dezvolt o platformă accesibilă.",
    "Doresc să construiesc o aplicație accesibilă.",
    "Am cumpărat mere și cartofi."
  ], signal);

  const related = cosineSimilarity(a, b);
  const unrelated = cosineSimilarity(a, c);

  if (related <= unrelated) {
    throw new Error("Romanian semantic validation failed");
  }

  return {
    passed: true,
    language: "ro-RO",
    dimensions: a.length,
    relatedSimilarity: related,
    unrelatedSimilarity: unrelated,
    durationMs: performance.now() - started
  };
}
