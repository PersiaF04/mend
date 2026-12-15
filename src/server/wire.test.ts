import { test } from "node:test";
import assert from "node:assert/strict";
import { FakeVoyage } from "../adapters/fakes.ts";
import { stubPorts } from "../agent/ports.ts";
import { connect, ensureIndexes, waitForSearchIndexes } from "../core/db.ts";
import { rememberFix } from "../memory/remember.ts";
import { BASIL, WORKFLOWS } from "../impact/fixture.ts";
import { wire } from "./wire.ts";

// Runs against Atlas Local in CI (services: mongo). Set MONGODB_TEST_URI to run locally.
const uri = process.env.MONGODB_TEST_URI;
test("shipped change → parked incident → approve by proof id → approval recorded", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 90_000 }, async () => {
  const dbName = `mend_wire_${Date.now()}`;
  const { client, db } = await connect(uri, dbName);
  const wired = await wire(db, { uri, dbName, log: () => {}, env: {} });
  try {
    // Fresh search indexes answer INITIAL_SYNC errors until built; the orchestrator searches at once.
    if ((await ensureIndexes(db)).search) await waitForSearchIndexes(db);
    await db.collection("workflows").insertMany(WORKFLOWS as never[]);
    // A past break in another workflow, so the incident matches it from memory (#161).
    const past = await stubPorts.fix((await stubPorts.investigate("chg-past", [])), [], []);
    await rememberFix({ ...past, _id: "fix-past-bloom", workflowId: "wf-bloom" }, { fixes: db.collection("fixes"), embedder: new FakeVoyage(), timeoutMs: 30_000 });
    const { impacts, incident } = await wired.orchestrator.onChange(BASIL);
    assert.equal(impacts.length, 7);
    assert.equal(incident?.status, "waiting_for_approval");
    const match = await db.collection("matches").findOne({ fixId: "fix-past-bloom" });
    assert.ok(match, "memory match not written");
    assert.equal(match.changeId, BASIL._id);
    assert.match(String(match.label), /fused #1/);
    const proofId = (incident?.pending as { proof: { _id: string } }).proof._id;
    assert.ok(await db.collection("proofs").findOne({ _id: proofId as never }), "proof not written");

    const approval = (await wired.services.approve!({ proofId, by: "e2e" })) as { fixId: string; decision: string };
    assert.equal(approval.decision, "approved");
    assert.ok(approval.fixId);
    assert.equal((await wired.services.approvals!()).length, 1);
    assert.equal(((await wired.services.incident!(BASIL._id)) as { status: string }).status, "applied");

    // Over HTTP: a red proof can't be approved; a green one is, and its fix is remembered.
    const naive = (await wired.services.prove!({ workflowId: "wf-acme-n8n-send-invoice", fix: "naive" })) as { _id: string };
    await assert.rejects(wired.services.approve!({ proofId: naive._id, by: "e2e" }), /green/);
    const green = (await wired.services.prove!({ workflowId: "wf-acme-n8n-send-invoice", fix: "structural" })) as { _id: string; passed: number };
    assert.equal(green.passed, 50);
    const second = (await wired.services.approve!({ proofId: green._id, by: "e2e" })) as { fixId: string };
    assert.ok(await db.collection("fixes").findOne({ _id: second.fixId as never }), "approved fix not remembered");
    const indexed = await db.collection("stage_events").findOne({ kind: "memory_indexed", fixId: second.fixId });
    assert.ok(indexed, "no memory_indexed event once the index returned the fix (#707)");
    assert.deepEqual([indexed.vendor, typeof indexed.waitedMs], ["stripe", "number"]);

    // The flywheel: a second, similar break matches the remembered fix from memory.
    const { failureId, autofix } = (await wired.services.secondBreak!()) as { failureId: string; autofix: { status: string; line?: string; approvalId?: string } };
    const matches = (await wired.services.failureMatches!(failureId)) as { _id: string; scoreDetails: object }[];
    assert.ok(matches.some((m) => m._id === second.fixId), "second break did not match the approved fix");
    assert.equal(typeof matches[0]?.scoreDetails, "object");

    // The closer (#658): the demo workspace's policy is on, so Mend proves it on Bloom's own runs and applies it itself.
    assert.equal(autofix.status, "auto-applied", JSON.stringify(autofix));
    assert.match(autofix.line!, /^Mend fixed \(matched #.+, score 0\.\d\d, 50\/50 proven\)$/);
    const steps = await db.collection("autofix_events").find({ failureId }).toArray();
    assert.deepEqual(steps.map((e) => e.step).sort(), ["auto-applied", "matched", "proving"]);
    const auto = await db.collection("approvals").findOne({ _id: autofix.approvalId as never });
    assert.deepEqual([auto?.by, auto?.channel, Boolean(auto?.appliedAt)], ["mend", "auto", true]);
    // The safety gate (#729), every check real: on the SSE autofix doc and on GET /api/incidents/:id.
    const applied = steps.find((e) => e.step === "auto-applied");
    assert.deepEqual([applied?.autoApply, applied?.blockedBy, applied?.gate], [true, [], {
      sameVendor: true, sameFieldSignature: true, priorFixApprovedBy: "e2e", priorFixApprovedAt: applied?.gate.priorFixApprovedAt, proofOnThisWorkflow: "50/50", undoReady: true,
    }]);
    const parked = (await wired.services.incident!(BASIL._id)) as { gate?: unknown; autoApply?: boolean; autofix?: { step: string } };
    assert.deepEqual([parked.gate, parked.autoApply, parked.autofix?.step], [applied?.gate, true, "auto-applied"]);
    assert.equal(await db.collection("audit_events").countDocuments({ "detail.text": autofix.line }), 1);
  } finally {
    await wired.close();
    await db.dropDatabase().catch(() => {});
    await client.close();
  }
});

test("a fix proved on one instance is approved on another (#292)", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 60_000 }, async () => {
  const dbName = `mend_wire2_${Date.now()}`;
  const { client, db } = await connect(uri, dbName);
  // Two Vercel instances: same database, no shared memory.
  const [a, b] = [await wire(db, { uri, dbName, log: () => {}, env: {} }), await wire(db, { uri, dbName, log: () => {}, env: {} })];
  await ensureIndexes(db);
  const green = (await a.services.prove!({ workflowId: "wf-acme-n8n-send-invoice", fix: "structural" })) as { _id: string; fixId: string };
  const approval = (await b.services.approve!({ proofId: green._id, by: "e2e" })) as { fixId: string; decision: string };
  assert.equal(approval.fixId, green.fixId);
  assert.equal(await db.collection("proposed_fixes").countDocuments(), 0, "the proposal is cleared once approved");
  await Promise.all([a.close(), b.close()]);
  await db.dropDatabase().catch(() => {});
  await client.close();
});

test("Slack interactions are wired when SLACK_SIGNING_SECRET is set, and refuse a bad signature (#299)", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 60_000 }, async () => {
  const dbName = `mend_wire_slack_${Date.now()}`;
  const { client, db } = await connect(uri, dbName);
  const closed = await wire(db, { uri, dbName, log: () => {}, env: {} });
  const open = await wire(db, { uri, dbName, log: () => {}, env: { SLACK_SIGNING_SECRET: "s".repeat(32), MEND_SLACK_APPROVERS: "U1" } });
  assert.equal(closed.services.slackInteractions, undefined, "closed without a signing secret");
  const { Readable } = await import("node:stream");
  const req = Object.assign(Readable.from(["payload=%7B%7D"]), { headers: { "x-slack-signature": "v0=bad", "x-slack-request-timestamp": String(Math.floor(Date.now() / 1000)) } });
  let status = 0;
  const res = { writeHead: (s: number) => ((status = s), res), end: () => res };
  await open.services.slackInteractions!(req as never, res as never);
  assert.equal(status, 401);
  await Promise.all([closed.close(), open.close()]);
  await db.dropDatabase().catch(() => {});
  await client.close();
});
