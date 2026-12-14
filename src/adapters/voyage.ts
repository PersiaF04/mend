/**
 * Voyage embeddings through the Atlas Model API (`https://ai.mongodb.com/v1`).
 * The key is an Atlas Model API key, never committed: `VOYAGE_API_KEY`.
 */
import { timeoutMs } from "../core/timeouts.ts";
import type { EmbeddingAdapter } from "./types.ts";

export const VOYAGE_MODEL = "voyage-3.5";
export const VOYAGE_DIMS = 1024;
export const DEFAULT_VOYAGE_BASE_URL = "https://ai.mongodb.com/v1";

/** "query" when searching, "document" when storing; Voyage tunes the vector to each. */
export type InputType = "query" | "document";

export interface VoyageOptions {
  apiKey: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  /** Abort the request after this long (default `VOYAGE_TIMEOUT_MS`, 15 s). */
  timeoutMs?: number;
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

  constructor(opts: VoyageOptions) {
    this.apiKey = opts.apiKey;
    this.baseUrl = (opts.baseUrl || DEFAULT_VOYAGE_BASE_URL).replace(/\/+$/, "");
    this.fetch = opts.fetch ?? globalThis.fetch;
    this.timeoutMs = opts.timeoutMs ?? timeoutMs("VOYAGE_TIMEOUT_MS");
  }

  async embed(texts: string[], inputType: InputType = "document"): Promise<number[][]> {
    if (texts.length === 0) return [];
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
  return new VoyageEmbedder({ apiKey: env.VOYAGE_API_KEY, baseUrl: env.VOYAGE_BASE_URL });
}
