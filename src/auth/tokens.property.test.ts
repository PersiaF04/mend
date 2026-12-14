/**
 * Property tests for the signed tokens behind invite links and sessions (#149, #539):
 * any payload round-trips, and any one-character change, another token type or
 * another secret is refused.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import { sign, verify, type TokenType } from "./session.ts";

const SECRET = "s".repeat(40);
const TYPES: TokenType[] = ["session", "oauth_state", "invite"];
const payload = fc.record({ inv: fc.string(), ws: fc.string(), exp: fc.integer({ min: 0, max: 4_102_444_800 }) }, { noNullPrototype: true });
const B64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.";

test("property: a signed token verifies as its own type and payload only", () => {
  fc.assert(
    fc.property(payload, fc.constantFrom(...TYPES), fc.constantFrom(...TYPES), (body, typ, other) => {
      const token = sign(body, SECRET, typ);
      assert.deepEqual(verify(token, SECRET, typ), body);
      if (other !== typ) assert.equal(verify(token, SECRET, other), null, `${typ} token accepted as ${other}`);
      assert.equal(verify(token, "x".repeat(40), typ), null);
    }),
  );
});

test("property: changing any one character of a token is refused", () => {
  fc.assert(
    fc.property(payload, fc.constantFrom(...TYPES), fc.nat(), fc.constantFrom(...B64URL), (body, typ, at, ch) => {
      const token = sign(body, SECRET, typ);
      const i = at % token.length;
      fc.pre(token[i] !== ch);
      const forged = token.slice(0, i) + ch + token.slice(i + 1);
      const got = verify(forged, SECRET, typ);
      // A changed last char can decode to the same bytes (unused base64url bits); never a different payload.
      assert.ok(got === null || JSON.stringify(got) === JSON.stringify(body), `forged ${forged}`);
    }),
    { numRuns: 1000 },
  );
});

test("property: verify never throws on junk", () => {
  fc.assert(fc.property(fc.string({ unit: "binary" }), fc.constantFrom(...TYPES), (junk, typ) => void verify(junk, SECRET, typ)));
});
