/**
 * Timeouts for every external call (#160). On stage a dead dependency must fail in
 * seconds so the fallback can take over; on Vercel a hung call burns the function budget.
 * Each default can be overridden from env in milliseconds.
 */
import type { MongoClientOptions } from "mongodb";

export const TIMEOUT_DEFAULTS = {
  VOYAGE_TIMEOUT_MS: 15_000,
  N8N_TIMEOUT_MS: 15_000,
  MONGO_TIMEOUT_MS: 5_000,
  CLAUDE_TIMEOUT_MS: 60_000,
} as const;

export type TimeoutName = keyof typeof TIMEOUT_DEFAULTS;

/** The env override when it is a positive number, else the default. */
export function timeoutMs(name: TimeoutName, env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env[name]);
  return Number.isFinite(n) && n > 0 ? n : TIMEOUT_DEFAULTS[name];
}

/** Options for every MongoClient Mend opens: fail fast when Atlas is unreachable. */
export function mongoClientOptions(env: NodeJS.ProcessEnv = process.env): MongoClientOptions {
  const ms = timeoutMs("MONGO_TIMEOUT_MS", env);
  // monitorCommands feeds the Server-Timing `db` figure (src/obs/timing.ts).
  // Atlas M0 allows 500 connections in all. Every Vercel instance holds its own pools, so keep
  // them small and close idle sockets instead of parking 100 per client (#atlas-connections).
  return { serverSelectionTimeoutMS: ms, connectTimeoutMS: ms, appName: "mend", monitorCommands: true, maxPoolSize: 5, minPoolSize: 0, maxIdleTimeMS: 10_000 };
}
