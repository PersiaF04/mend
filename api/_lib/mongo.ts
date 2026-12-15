/**
 * One MongoClient per Vercel instance. Fluid compute reuses an instance across
 * requests, so the client is cached on the module and shared by every request.
 */
import { attachDatabasePool } from "@vercel/functions";
import { MongoClient, type Db } from "mongodb";

let client: Promise<MongoClient> | undefined;

/**
 * Atlas M0 caps the whole cluster at 500 connections, and every deployment's instances hold
 * their own (3 monitor sockets each, plus the pool). Preview deployments don't connect unless
 * MEND_PREVIEW_DB=1, so a dozen open PRs can't use up production's connections.
 */
export function previewBlocked(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.VERCEL_ENV === "preview" && env.MEND_PREVIEW_DB !== "1";
}

/** Names the deployment in every handshake and log: mend-production-a1b2c3d. */
export function appName(env: NodeJS.ProcessEnv = process.env): string {
  return `mend-${env.VERCEL_ENV ?? "local"}-${(env.VERCEL_GIT_COMMIT_SHA ?? "dev").slice(0, 7)}`;
}

/** attachDatabasePool lets idle pooled sockets close before Vercel suspends an instance. */
function connectPooled(uri: string): Promise<MongoClient> {
  const c = new MongoClient(uri, { appName: appName(), maxPoolSize: 5, minPoolSize: 0, maxIdleTimeMS: 5_000, serverSelectionTimeoutMS: 5_000, monitorCommands: true });
  attachDatabasePool(c);
  return c.connect();
}

export function db(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) return Promise.reject(new Error("MONGODB_URI is not set"));
  if (previewBlocked()) return Promise.reject(new Error("preview deployments don't connect to Atlas (set MEND_PREVIEW_DB=1 to allow)"));
  client ??= connectPooled(uri)
    .catch((err: unknown) => {
      client = undefined; // let the next request retry
      throw err;
    });
  return client.then((c) => c.db(process.env.MONGODB_DB ?? "mend"));
}
