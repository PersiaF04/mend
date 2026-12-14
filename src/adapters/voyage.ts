/**
 * Voyage embeddings through the Atlas Model API (`https://ai.mongodb.com/v1`).
 * The key is an Atlas Model API key, never committed: `VOYAGE_API_KEY`.
 */
import { createHash } from "node:crypto";
import { timeoutMs } from "../core/timeouts.ts";
import { timedFetch } from "../obs/timing.ts";
import type { EmbeddingAdapter } from "./types.ts";

export const VOYAGE_MODEL = "voyage-3.5";
export const VOYAGE_DIMS = 1024;
export const DEFAULT_VOYAGE_BASE_URL = "https://ai.mongodb.com/v1";
/** Texts per request: well under Voyage's 1,000-text and 320K-token caps for voyage-3.5. */
export const VOYAGE_BATCH = 128;

/** "query" when searching, "document" when storing; Voyage tunes the vector to each. */
export type InputType = "query" | "document";

export interface VoyageOptions {
  apiKey: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  /** Abort the request after this long (default `VOYAGE_TIMEOUT_MS`, 15 s). */
  timeoutMs?: number;
  /** Texts per request (default `VOYAGE_BATCH`). */
  batchSize?: number;
  /** Vectors kept by content hash, least recently used evicted first (default 5,000; 0 turns it off). */
  cacheSize?: number;
}

/** sha256 of model, input type and text: the same text embeds once per instance. */
export function contentHash(text: string, inputType: InputType, model = VOYAGE_MODEL): string {
  return createHash("sha256").update(`${model}\0${inputType}\0${text}`).digest("hex");
}

interface VoyageResponse {
  data: { embedding: number[]; index: number }[];
}

export class VoyageEmbedder implements EmbeddingAdapter {
  readonly dims = VOYAGE_DIMS;
  readonly dimensions = VOYAGE_DIMS;
  readonly model = VOYAGE_MODEL;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetch: typeof fetch;
  private readonly timeoutMs: number;
  private readonly batchSize: number;
  private readonly cacheSize: number;
  private readonly cache = new Map<string, number[]>();
  /** Texts actually sent to Voyage, for tests and logs. */
  sent = 0;

  constructor(opts: VoyageOptions) {
    this.apiKey = opts.apiKey;
    this.baseUrl = (opts.baseUrl || DEFAULT_VOYAGE_BASE_URL).replace(/\/+$/, "");
    this.fetch = opts.fetch ?? globalThis.fetch;
    this.timeoutMs = opts.timeoutMs ?? timeoutMs("VOYAGE_TIMEOUT_MS");
    this.batchSize = Math.max(1, opts.batchSize ?? VOYAGE_BATCH);
    this.cacheSize = opts.cacheSize ?? 5_000;
  }

  /** Embeds in batches, sending each distinct uncached text once. */
  async embed(texts: string[], inputType: InputType = "document"): Promise<number[][]> {
    const keys = texts.map((t) => contentHash(t, inputType));
    const missing = new Map<string, string>();
    keys.forEach((k, i) => { if (!this.cache.has(k)) missing.set(k, texts[i]!); });
    const fresh = new Map<string, number[]>();
    const todo = [...missing];
    for (let i = 0; i < todo.length; i += this.batchSize) {
      const batch = todo.slice(i, i + this.batchSize);
      const vectors = await this.request(batch.map(([, t]) => t), inputType);
      batch.forEach(([k], j) => fresh.set(k, vectors[j]!));
    }
    const out = keys.map((k) => fresh.get(k) ?? this.cache.get(k)!);
    keys.forEach((k, i) => this.remember(k, out[i]!));
    return out;
  }

  private remember(key: string, vector: number[]): void {
    if (this.cacheSize <= 0) return;
    this.cache.delete(key); // re-insert: Map order is recency order
    this.cache.set(key, vector);
    if (this.cache.size > this.cacheSize) this.cache.delete(this.cache.keys().next().value!);
  }

  private async request(texts: string[], inputType: InputType): Promise<number[][]> {
    if (texts.length === 0) return [];
    this.sent += texts.length;
    const res = await this.fetch(`${this.baseUrl}/embeddings`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        input: texts,
        model: VOYAGE_MODEL,
        input_type: inputType,
        output_dimension: VOYAGE_DIMS,
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!res.ok) {
      // Never echo the key; the body is Voyage's own error text.
      throw new Error(`Voyage embeddings failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
    }
    const body = (await res.json()) as VoyageResponse;
    const out = [...body.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);
    if (out.length !== texts.length || out.some((v) => v.length !== VOYAGE_DIMS)) {
      throw new Error(`Voyage returned ${out.length} vectors for ${texts.length} texts, expected ${VOYAGE_DIMS} dims`);
    }
    return out;
  }
}

/** The real Voyage embedder when `VOYAGE_API_KEY` is set, otherwise undefined (use the fake). */
export function voyageFromEnv(env: NodeJS.ProcessEnv = process.env): VoyageEmbedder | undefined {
  if (!env.VOYAGE_API_KEY) return undefined;
  return new VoyageEmbedder({ apiKey: env.VOYAGE_API_KEY, baseUrl: env.VOYAGE_BASE_URL, fetch: timedFetch("embed") });
}
