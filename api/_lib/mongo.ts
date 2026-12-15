/**
 * One MongoClient per Vercel instance. Fluid compute reuses an instance across
 * requests, so the client is cached on the module and shared by every request.
 */
import { MongoClient, type Db } from "mongodb";

let client: Promise<MongoClient> | undefined;

export function db(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) return Promise.reject(new Error("MONGODB_URI is not set"));
  client ??= new MongoClient(uri, { maxPoolSize: 5, minPoolSize: 0, maxIdleTimeMS: 30_000, serverSelectionTimeoutMS: 5_000, monitorCommands: true })
    .connect()
    .catch((err: unknown) => {
      client = undefined; // let the next request retry
      throw err;
    });
  return client.then((c) => c.db(process.env.MONGODB_DB ?? "mend"));
}
