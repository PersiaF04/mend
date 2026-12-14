/**
 * Property tests for GET /api/audit's cursor pagination (#149, #539): however the
 * events tie on `at` and whatever the page size, walking every page returns each
 * event exactly once, newest first, and a filtered walk returns exactly the matches.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import { decodeCursor, encodeCursor, recordAudit } from "./audit.ts";
import { productCollections } from "./db.ts";
import { cookieFor, startProduct, TEST_URI } from "./testkit.ts";

const iso = fc.date({ min: new Date("2000-01-01T00:00:00Z"), max: new Date("2099-12-31T23:59:59Z"), noInvalidDate: true }).map((d) => d.toISOString());

test("property: any cursor round-trips, and decoding junk never throws", () => {
  fc.assert(fc.property(iso, fc.string({ unit: "binary" }), (at, id) => assert.deepEqual(decodeCursor(encodeCursor({ at, id })), { at, id })));
  fc.assert(fc.property(fc.string({ unit: "binary" }), (raw) => void decodeCursor(raw)));
});

/** Events in a few shared seconds, so most of them tie on `at`. */
const events = fc.array(
  fc.record({ second: fc.nat(3), action: fc.constantFrom<"approve" | "apply" | "reject">("approve", "apply", "reject") }),
  { minLength: 0, maxLength: 25 },
);

test("property: paging the audit log never repeats or skips an event under ties", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const p = await startProduct();
  try {
    const made = await p.call("POST", "/api/workspaces", { name: "Paging Agency" }, await cookieFor("github:7"));
    const ws: string = made.json._id;
    const audit = productCollections(p.db).audit;
    await fc.assert(
      fc.asyncProperty(events, fc.integer({ min: 1, max: 7 }), fc.option(fc.constantFrom("approve", "apply", "reject")), async (evs, limit, only) => {
        await audit.deleteMany({ workspaceId: ws });
        const base = Date.parse("2026-12-14T12:00:00Z");
        for (const [i, e] of evs.entries())
          await recordAudit(p.db, { workspaceId: ws, actor: "slack:U1", action: e.action, target: { type: "fix", id: `fix-${i}` } }, new Date(base + e.second * 1000));
        const expected = (await audit.find({ workspaceId: ws, ...(only ? { action: only } : {}) }).toArray())
          .sort((a, b) => b.at.getTime() - a.at.getTime() || (a._id < b._id ? 1 : a._id > b._id ? -1 : 0))
          .map((e) => e._id);

        const seen: string[] = [];
        let cursor: string | null = "";
        for (let pages = 0; cursor !== null; pages++) {
          assert.ok(pages <= expected.length + 1, "the walk must end");
          const q = new URLSearchParams({ limit: String(limit), ...(cursor ? { cursor } : {}), ...(only ? { action: only } : {}) });
          const page = await p.call("GET", `/api/audit?${q}`, undefined, made.cookie);
          assert.equal(page.status, 200);
          assert.ok(page.json.events.length <= limit);
          seen.push(...page.json.events.map((e: { _id: string }) => e._id));
          cursor = page.json.nextCursor;
        }
        assert.deepEqual(seen, expected, "every event once, newest first, ties broken by _id");
      }),
      { numRuns: 30 },
    );
  } finally {
    await p.close();
  }
});
