/**
 * Semantic Embedding Helper for SamadhanSetu Continuous Learning.
 * - Uses local Ollama/OpenAI-compatible /embeddings when LLM_BASE_URL + EMBEDDING_MODEL are set.
 * - Falls back deterministically to a 384-dim L2-normalized character 3-gram + word projection
 *   supporting English, Hindi, Marathi, and Romanized Hindi/Marathi without external APIs.
 */

export const EMBEDDING_DIM = 384;

function fnv1a32(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function normalizeVector(vec: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i += 1) {
    sumSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(sumSq);
  if (norm === 0) return vec;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

export function computeLocalSemanticVector(text: string): number[] {
  const vec = new Array<number>(EMBEDDING_DIM).fill(0);
  const clean = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return vec;

  const tokens = clean.split(" ").filter((t) => t.length >= 2);
  for (const tok of tokens) {
    const idx = fnv1a32(`w:${tok}`) % EMBEDDING_DIM;
    const sign = (fnv1a32(`s:${tok}`) & 1) === 0 ? 1 : -1;
    vec[idx] += 1.5 * sign;

    // Character 3-grams handle morphology and Devanagari/Romanized variants
    const padded = `^${tok}$`;
    for (let i = 0; i <= padded.length - 3; i += 1) {
      const gram = padded.slice(i, i + 3);
      const gIdx = fnv1a32(`g:${gram}`) % EMBEDDING_DIM;
      const gSign = (fnv1a32(`gs:${gram}`) & 1) === 0 ? 1 : -1;
      vec[gIdx] += 0.65 * gSign;
    }
  }

  for (let i = 0; i < tokens.length - 1; i += 1) {
    const bg = `${tokens[i]}_${tokens[i + 1]}`;
    const bIdx = fnv1a32(`b:${bg}`) % EMBEDDING_DIM;
    vec[bIdx] += 1.2;
  }

  return normalizeVector(vec);
}

export async function computeTextEmbedding(text: string): Promise<{
  vector: number[];
  source: "OLLAMA_EMBEDDING" | "LOCAL_NGRAM_HASH_384";
}> {
  const baseUrl = process.env.LLM_BASE_URL?.trim();
  const embedModel = process.env.EMBEDDING_MODEL?.trim();
  if (baseUrl && embedModel) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const endpoint = `${baseUrl.replace(/\/$/, "")}/embeddings`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: embedModel, input: text.slice(0, 2000) }),
        signal: controller.signal,
      });
      if (res.ok) {
        const json = (await res.json()) as { data?: Array<{ embedding?: number[] }> };
        const raw = json.data?.[0]?.embedding;
        if (Array.isArray(raw) && raw.length === EMBEDDING_DIM) {
          return { vector: normalizeVector(raw), source: "OLLAMA_EMBEDDING" };
        }
      }
    } catch {
      // Fall back cleanly to local deterministic semantic vector
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    vector: computeLocalSemanticVector(text),
    source: "LOCAL_NGRAM_HASH_384",
  };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}
