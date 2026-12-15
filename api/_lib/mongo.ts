/**
 * One MongoClient per Vercel instance. Fluid compute reuses an instance across
 * requests, so the client is cached on the module and shared by every request.
 */
import { attachDatabasePool } from "@vercel/functions";
import { MongoClient, type Db } from "mongodb";

let client: Promise<MongoClient> | undefined;

/** Atlas M0 caps the cluster at 500 connections. attachDatabasePool lets Vercel close idle sockets before it suspends an instance, so suspended instances stop holding connections. */
function connectPooled(uri: string): Promise<MongoClient> {
  const c = new MongoClient(uri, { maxPoolSize: 5, minPoolSize: 0, maxIdleTimeMS: 10_000, serverSelectionTimeoutMS: 5_000, monitorCommands: true });
  attachDatabasePool(c);
  return c.connect();
}

export function db(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) return Promise.reject(new Error("MONGODB_URI is not set"));
  client ??= connectPooled(uri)
    .catch((err: unknown) => {
      client = undefined; // let the next request retry
      throw err;
    });
  return client.then((c) => c.db(process.env.MONGODB_DB ?? "mend"));
}
