// The auto-fix policy (#658): a close match to an approved fix with a fully green proof
// applies on its own; below the threshold, an incomplete proof, or a fix that was
// rejected or rolled back goes to a person.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEMO_WORKSPACE_ID } from "../product/demo.ts";
import { cookieFor, startProduct, TEST_URI } from "../product/testkit.ts";
import { auditLine, defaultAutoFix, historyOf, matchVerdict, proofVerdict } from "./autofix-policy.ts";

const on = { enabled: true, threshold: 0.85 };
const approved = historyOf([{ decision: "approved" }]);
const runs = (n: number, failed = 0) => Array.from({ length: n }, (_, i) => ({ runId: `r${i}`, passed: i >= failed, checks: [] }));
const proof = (n: number, failed = 0) => ({ runs: runs(n, failed), passed: n - failed, failed, verdict: failed ? ("red" as const) : ("green" as const) });

test("on by default for the demo workspace only, at 0.85", () => {
  assert.deepEqual(defaultAutoFix(DEMO_WORKSPACE_ID), { enabled: true, threshold: 0.85 });
  assert.equal(defaultAutoFix("ws-other").enabled, false);
});

test("a close match to an approved fix with a 50/50 proof applies on its own", () => {
  assert.deepEqual(matchVerdict(on, 0.93, approved), { auto: true });
  assert.deepEqual(proofVerdict(proof(50)), { auto: true });
  assert.equal(auditLine("fix-1", 0.931, proof(50)), "Mend fixed (matched #fix-1, score 0.93, 50/50 proven)");
});

test("below the threshold, or with the policy off, a person decides", () => {
  assert.match((matchVerdict(on, 0.84, approved) as { reason: string }).reason, /0\.84 is below 0\.85/);
  assert.equal(matchVerdict({ ...on, enabled: false }, 0.99, approved).auto, false);
  assert.equal(matchVerdict(on, Number.NaN, approved).auto, false);
});

test("an incomplete proof, or none at all, goes to a person", () => {
  assert.match((proofVerdict(proof(50, 1)) as { reason: string }).reason, /49\/50/);
  assert.equal(proofVerdict({ ...proof(50), passed: 49 }).auto, false, "a green label with a missing pass is still incomplete");
  assert.equal(proofVerdict(proof(0)).auto, false);
});

test("a rolled-back or rejected fix is never reused, however close the match", () => {
  const rolledBack = historyOf([{ decision: "approved", rolledBackAt: new Date() }]);
  assert.match((matchVerdict(on, 0.99, rolledBack) as { reason: string }).reason, /rolled back/);
  assert.equal(matchVerdict(on, 0.99, historyOf([{ decision: "approved" }, { decision: "rejected" }])).auto, false);
  assert.equal(matchVerdict(on, 0.99, historyOf([])).auto, false, "never approved by a person");
});

test("GET/PUT /api/settings/autofix: defaults, save, roles, audited", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const p = await startProduct();
  try {
    const owner = (await p.call("POST", "/api/workspaces", { name: "Northlight" }, await cookieFor("github:1"))).cookie;
    assert.equal((await p.call("GET", "/api/settings/autofix")).status, 401);
    assert.deepEqual((await p.call("GET", "/api/settings/autofix", undefined, owner)).json, { enabled: false, threshold: 0.85 });
    assert.equal((await p.call("PUT", "/api/settings/autofix", { enabled: true, threshold: 0.9 }, owner)).status, 200);
    assert.deepEqual((await p.call("GET", "/api/settings/autofix", undefined, owner)).json, { enabled: true, threshold: 0.9 });
    assert.equal((await p.call("PUT", "/api/settings/autofix", { enabled: true, threshold: 0.2 }, owner)).status, 400);
    assert.equal((await p.call("PUT", "/api/settings/autofix", { enabled: false }, await cookieFor("demo"))).status, 403);
    assert.equal(await p.db.collection("audit_events").countDocuments({ "target.type": "autofix_settings" }), 1);
  } finally {
    await p.close();
  }
});
