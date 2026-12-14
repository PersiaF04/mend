/**
 * Property tests for signed phone-approve links (#205, #539): a link verifies
 * with its own ids until it expires, and changing any part of it, or the key,
 * makes it fail. verifyPhoneLink never throws on junk.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import { issuePhoneLink, verifyPhoneLink } from "./phoneLink.ts";

const KEY = "k".repeat(32);
const T0 = Date.parse("2026-12-15T20:15:00Z");
const id = fc.string({ unit: fc.constantFrom(..."abc-_:&=?/ é1"), minLength: 1, maxLength: 12 });
const at = (ms: number) => () => new Date(ms);

function link(fixId: string, proofId: string, ttlMs: number): URLSearchParams {
  return new URL(issuePhoneLink({ fixId, proofId, baseUrl: "https://mend.test", key: KEY, ttlMs, now: at(T0) })).searchParams;
}

test("property: a link verifies with its own ids until it expires, then never", () => {
  fc.assert(
    fc.property(id, id, fc.integer({ min: 1, max: 3_600_000 }), fc.integer({ min: -1_000, max: 7_200_000 }), (f, p, ttl, later) => {
      const check = verifyPhoneLink(link(f, p, ttl), KEY, at(T0 + later));
      if (later < ttl) assert.deepEqual([check.ok, check.fixId, check.proofId, check.expires], [true, f, p, T0 + ttl]);
      else assert.deepEqual(check, { ok: false, reason: "expired" });
    }),
  );
});

test("property: changing any field of a link, or the key, breaks its signature", () => {
  const field = fc.constantFrom("f", "p", "t", "n", "s");
  fc.assert(
    fc.property(id, id, field, fc.string({ minLength: 1, maxLength: 12 }), (f, p, name, value) => {
      const q = link(f, p, 60_000);
      fc.pre(q.get(name) !== value && !(name === "t" && Number(value) === Number(q.get("t"))));
      q.set(name, value);
      const check = verifyPhoneLink(q, KEY, at(T0));
      assert.equal(check.ok, false, `${name}=${value} still verified`);
      assert.ok(check.reason === "bad-signature" || check.reason === "malformed");
      assert.equal(verifyPhoneLink(link(f, p, 60_000), "z".repeat(32), at(T0)).reason, "bad-signature");
    }),
    { numRuns: 500 },
  );
});

test("property: moving text across the ':' between fix id and proof id breaks the signature", () => {
  fc.assert(
    fc.property(id, id, id, (a, b, c) => {
      const q = link(`${a}:${b}`, c, 60_000);
      q.set("f", a);
      q.set("p", `${b}:${c}`);
      assert.equal(verifyPhoneLink(q, KEY, at(T0)).ok, false, `link for (${a}:${b}, ${c}) verified as (${a}, ${b}:${c})`);
    }),
  );
});

test("property: verifyPhoneLink never throws on any query", () => {
  const query = fc.dictionary(fc.constantFrom("f", "p", "t", "n", "s", "x"), fc.option(fc.string(), { nil: undefined }));
  fc.assert(fc.property(query, (q) => void assert.equal(typeof verifyPhoneLink(q, KEY, at(T0)).ok, "boolean")));
});
