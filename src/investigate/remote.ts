import { randomUUID } from "node:crypto";
import { InvestigationSchema } from "../core/types.ts";
import { extractQuote } from "./autocua.ts";
import { AutocuaRawResultSchema, type AutocuaInvestigation } from "./types.ts";

/** The worker kills its crawl at 120 s; Mend waits a little longer for the reply (#951). */
export const REMOTE_TIMEOUT_MS = 130_000;

export type RemoteErrorReason = "unset" | "timeout" | "network" | "http" | "parse" | "failed";

/** Why the worker gave no answer. Messages never carry the token or the request body. */
export class RemoteInvestigationError extends Error {
  readonly reason: RemoteErrorReason;
  readonly status?: number;
  constructor(reason: RemoteErrorReason, message: string, status?: number) {
    super(message);
    this.name = "RemoteInvestigationError";
    this.reason = reason;
    if (status !== undefined) this.status = status;
  }
}

export interface RemoteCrawlInput {
  task: string;
  url: string;
  /** The field that broke; the answer's replacement path is any other dotted path. */
  fieldPath?: string;
  failureId?: string;
}

export interface RemoteOptions {
  fetch?: typeof fetch;
  env?: Record<string, string | undefined>;
  timeoutMs?: number;
}

const hostOf = (u: string) => { try { return new URL(u).host; } catch { return ""; } };

/** The last page the crawl visited on the changelog's host, else the changelog itself. */
export function pickRemoteSourceUrl(visited: string[], seedUrl: string): string {
  const host = hostOf(seedUrl);
  return visited.filter((u) => host && hostOf(u) === host).at(-1) ?? seedUrl;
}

/** The dotted field path the answer names as the replacement, preferring one under the broken field's root. */
export function findReplacementFieldPath(answer: string, fieldPath?: string): string | undefined {
  const text = answer.replace(/https?:\/\/\S+/g, " ");
  const paths = [...text.matchAll(/(?<![\w.-])[a-z_][a-z0-9_]*(?:\.[a-z_][a-z0-9_]*)+(?![\w-])/gi)]
    .map((m) => m[0])
    .filter((p) => p !== fieldPath && !/\.(com|org|net|io|dev|ai|co|js)$/i.test(p) && p.split(".").some((s) => s.length > 1)); // not "e.g" or a host
  const root = fieldPath?.split(".")[0];
  const sameRoot = paths.filter((p) => p.split(".")[0] === root);
  const pool = sameRoot.length > 0 ? sameRoot : paths;
  return pool.reduce<string | undefined>((best, p) => (!best || p.length > best.length ? p : best), undefined);
}

/** Ask the AutoCua worker (#950) to read the changelog. One attempt: no retries at this layer. */
export async function investigateRemote(input: RemoteCrawlInput, options: RemoteOptions = {}): Promise<AutocuaInvestigation> {
  const env = options.env ?? process.env;
  const base = env.AUTOCUA_URL?.trim();
  const token = env.AUTOCUA_TOKEN?.trim();
  if (!base || !token) throw new RemoteInvestigationError("unset", "AUTOCUA_URL or AUTOCUA_TOKEN is not set");
  const timeoutMs = options.timeoutMs ?? REMOTE_TIMEOUT_MS;
  let res: Response;
  try {
    res = await (options.fetch ?? fetch)(`${base.replace(/\/+$/, "")}/crawl`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ task: input.task, url: input.url }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const name = (err as Error).name;
    if (name === "TimeoutError" || name === "AbortError") throw new RemoteInvestigationError("timeout", `autocua worker timed out after ${timeoutMs}ms`);
    throw new RemoteInvestigationError("network", `autocua worker unreachable: ${(err as Error).message}`);
  }
  let body: unknown;
  try { body = await res.json(); } catch { body = undefined; }
  if (res.status !== 200 && res.status !== 422) {
    throw new RemoteInvestigationError("http", `autocua worker answered ${res.status}`, res.status);
  }
  const raw = AutocuaRawResultSchema.safeParse(body);
  if (!raw.success) throw new RemoteInvestigationError("parse", "autocua worker reply is not a crawl result", res.status);
  if (!raw.data.ok || !raw.data.answer?.trim()) {
    throw new RemoteInvestigationError("failed", `autocua crawl failed: ${raw.data.error ?? "no answer returned"}`, res.status);
  }
  const answer = raw.data.answer.trim();
  const replacementFieldPath = findReplacementFieldPath(answer, input.fieldPath);
  return InvestigationSchema.parse({
    _id: `inv-${randomUUID()}`,
    ...(input.failureId && { failureId: input.failureId }),
    question: input.task,
    answer,
    ...(replacementFieldPath && { replacementFieldPath }),
    sourceUrl: pickRemoteSourceUrl(raw.data.url_visited, input.url),
    quote: extractQuote(answer),
    via: "autocua",
    foundAt: new Date(),
  }) as AutocuaInvestigation;
}
