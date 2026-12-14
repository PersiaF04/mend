/**
 * Atomic resume (#156). Before the graph continues, the thread is claimed once:
 * a unique insert keyed on the thread id, so a double tap, Slack plus the in-app
 * button, or two instances can't apply the same fix twice. The loser gets
 * `AlreadyDecided`, which the server answers with 409.
 */
import type { Collection } from "mongodb";

export class AlreadyDecided extends Error {
  override name = "AlreadyDecided";
  readonly status = 409;
}

/** One decided (or deciding) incident thread. */
export interface ResumeClaim {
  _id: string; // the thread id
  by?: string;
  at: Date;
}

export interface ResumeClaims {
  /** True for exactly one caller per thread; false when it is already claimed. */
  claim(threadId: string, by?: string): Promise<boolean>;
  /** Frees a claim whose resume failed, so the person can try again. */
  release(threadId: string): Promise<void>;
}

/** In-process claims: enough for one server, and the default for tests. */
export function memoryClaims(): ResumeClaims {
  const held = new Set<string>();
  return {
    async claim(threadId) {
      if (held.has(threadId)) return false;
      held.add(threadId);
      return true;
    },
    async release(threadId) {
      held.delete(threadId);
    },
  };
}

/** Claims in Atlas: `_id` is unique, so the second insert fails with E11000 on every instance. */
export function mongoClaims(coll: Collection<ResumeClaim>): ResumeClaims {
  return {
    async claim(threadId, by) {
      try {
        await coll.insertOne({ _id: threadId, ...(by ? { by } : {}), at: new Date() });
        return true;
      } catch (err) {
        if ((err as { code?: number }).code === 11000) return false;
        throw err;
      }
    },
    async release(threadId) {
      await coll.deleteOne({ _id: threadId });
    },
  };
}
