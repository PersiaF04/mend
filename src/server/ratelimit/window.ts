/**
 * Fixed-window counters (#349). In Atlas, one TTL document per key and window, so the
 * count holds across stateless Vercel instances (#88); in memory for tests and local runs.
 */
import type { Db } from "mongodb";
import { PRODUCT } from "../../product/db.ts";

export interface CounterStore {
  /** Adds one to `key` in the window starting at `start`, and returns the new count. */
  incr(key: string, start: number, windowMs: number): Promise<number>;
}

type Counter = { _id: string; count: number; expiresAt: Date };

const indexed = new WeakMap<Db, Promise<unknown>>();

export function mongoCounter(db: Db): CounterStore {
  const col = db.collection<Counter>(PRODUCT.rateLimits);
  return {
    async incr(key, start, windowMs) {
      if (!indexed.has(db)) indexed.set(db, col.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch(() => indexed.delete(db)));
      const doc = await col.findOneAndUpdate(
        { _id: `rl:${key}:${start}` },
        { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(start + windowMs) } },
        { upsert: true, returnDocument: "after" },
      );
      return doc?.count ?? 1;
    },
  };
}

export function memoryCounter(): CounterStore {
  const counts = new Map<string, { count: number; expiresAt: number }>();
  return {
    async incr(key, start, windowMs) {
      for (const [k, v] of counts) if (v.expiresAt <= start) counts.delete(k); // older windows
      const id = `${key}:${start}`;
      const c = counts.get(id) ?? { count: 0, expiresAt: start + windowMs };
      c.count += 1;
      counts.set(id, c);
      return c.count;
    },
  };
}
