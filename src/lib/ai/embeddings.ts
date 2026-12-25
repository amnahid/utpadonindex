import { GoogleGenAI } from "@google/genai";

/**
 * Generates a 768-dim embedding using Gemini text-embedding-004 when GEMINI_API_KEY
 * is set; otherwise produces a deterministic 768-dim hashed n-gram vector so cosine
 * similarity works seamlessly in Demo Mode.
 */
export async function generateEmbedding(text: string): Promise<number[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey && apiKey.length > 10) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const res = await ai.models.embedContent({
        model: "text-embedding-004",
        contents: text.slice(0, 6000),
      });
      const values = res.embeddings?.[0]?.values;
      if (Array.isArray(values) && values.length === 768) {
        return values;
      }
    } catch (err) {
      console.warn("[embeddings] Gemini API fallback to deterministic vector:", err);
    }
  }
  return deterministicEmbedding(text, 768);
}

export function deterministicEmbedding(text: string, dims = 768): number[] {
  const vec = new Array<number>(dims).fill(0);
  const normalized = text.toLowerCase().replace(/[^a-z0-9\s]+/g, " ").trim();
  const tokens = normalized.split(/\s+/).filter((t) => t.length > 1);

  for (const token of tokens) {
    const h1 = fnv1a(token) % dims;
    const h2 = fnv1a(token + "#2") % dims;
    vec[h1] += 1.0;
    vec[h2] += 0.5;
    if (token.length >= 4) {
      const stem = token.slice(0, 4);
      vec[fnv1a("stem:" + stem) % dims] += 0.65;
    }
  }

  for (let i = 0; i < tokens.length - 1; i++) {
    const bg = `${tokens[i]}_${tokens[i + 1]}`;
    vec[fnv1a(bg) % dims] += 0.8;
  }

  let mag = 0;
  for (let i = 0; i < dims; i++) mag += vec[i] * vec[i];
  const norm = Math.sqrt(mag) || 1;
  for (let i = 0; i < dims; i++) vec[i] = vec[i] / norm;
  return vec;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  if (denom === 0) return 0;
  return dot / denom;
}

function fnv1a(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
