/**
 * Retention (#376): raw runs and failure events expire after a configurable number of days.
 * Off by default, so recorded demo runs never expire. The TTLs live in the database, so this
 * runs once per deploy or config change: `node src/product/lifecycle/retention.ts`.
 *
 * - `runs` is time-series: its TTL is the collection's `expireAfterSeconds` (collMod).
 * - `failures` gets a single-field TTL index on `occurredAt` named `retention_ttl`.
 */
import type { Db } from "mongodb";
import { COLLECTIONS } from "../../core/db.ts";

export const RETENTION_ENV = { runs: "MEND_RETENTION_RUNS_DAYS", failures: "MEND_RETENTION_FAILURES_DAYS" } as const;
export const TTL_INDEX = "retention_ttl";
const DAY = 86_400;

export type RetentionDays = { runs: number | null; failures: number | null };

/** null means keep forever (unset, empty or 0). Anything else must be a whole number of days, 1 to 3650. */
export function parseDays(raw: string | undefined, name: string): number | null {
  if (raw === undefined || raw.trim() === "" || raw.trim() === "0") return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 3650) throw new Error(`${name} must be a whole number of days from 1 to 3650, or 0 to keep forever`);
  return n;
}

export const retentionFromEnv = (env: NodeJS.ProcessEnv = process.env): RetentionDays => ({
  runs: parseDays(env[RETENTION_ENV.runs], RETENTION_ENV.runs),
  failures: parseDays(env[RETENTION_ENV.failures], RETENTION_ENV.failures),
});

async function exists(db: Db, name: string): Promise<boolean> {
  return (await db.listCollections({ name }, { nameOnly: true }).toArray()).length > 0;
}

/** Applies (or removes) the TTLs. Idempotent; collections that don't exist yet are skipped. */
export async function applyRetention(db: Db, days: RetentionDays): Promise<RetentionDays> {
  if (await exists(db, COLLECTIONS.runs)) {
    await db.command({ collMod: COLLECTIONS.runs, expireAfterSeconds: days.runs ? days.runs * DAY : "off" });
  }
  if (await exists(db, COLLECTIONS.failures)) {
    const failures = db.collection(COLLECTIONS.failures);
    const has = (await failures.listIndexes().toArray()).some((i) => i.name === TTL_INDEX);
    if (!days.failures) {
      if (has) await failures.dropIndex(TTL_INDEX);
    } else if (has) {
      await db.command({ collMod: COLLECTIONS.failures, index: { name: TTL_INDEX, expireAfterSeconds: days.failures * DAY } });
    } else {
      await failures.createIndex({ occurredAt: 1 }, { name: TTL_INDEX, expireAfterSeconds: days.failures * DAY });
    }
  }
  return days;
}

if (import.meta.main) {
  const { connect } = await import("../../core/db.ts");
  const { client, db } = await connect(process.env.MONGODB_URI, process.env.MONGODB_DB ?? "mend");
  try {
    const d = await applyRetention(db, retentionFromEnv());
    const say = (n: number | null) => (n ? `${n} days` : "kept forever");
    console.log(`retention: runs ${say(d.runs)}, failures ${say(d.failures)}`);
  } finally {
    await client.close();
  }
}
