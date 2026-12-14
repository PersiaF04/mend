// The approvals endpoint: in-app decisions default to channel "app"; a phone
// decision must carry a signed phone link and the endpoint trusts the link's
// fix/proof ids, not the body's. Bad links → 401, bad JSON → 400, unknown fix → 404.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Approval, Fix } from "../core/types.ts";
import type { Approver, DecideInput } from "./approve.ts";
import { approveHttpHandler } from "./endpoint.ts";
import { issuePhoneLink, memoryNonces } from "./phoneLink.ts";
import type { WhoIs } from "./endpoint.ts";

const KEY = "test-signing-key";
const engineer: WhoIs = async () => ({ login: "persia", role: "engineer" });

const fix: Fix = {
  _id: "fix-1",
  workflowId: "wf-1",
  kind: "structural",
  summary: "Read the subscription id from its new home.",
  searchText: "stripe basil invoice.subscription",
  patches: [{ node: "Set deal", before: "invoice.subscription", after: "invoice.parent.subscription_details.subscription" }],
  createdAt: new Date(),
};

const approval: Approval = {
  _id: "ap-1",
  fixId: fix._id,
  proofId: "proof-1",
  decision: "approved",
  by: "persia",
  channel: "app",
  decidedAt: new Date("2025-12-15T09:00:00Z"),
};

function fakeApprover() {
  const decided: DecideInput[] = [];
  const rolledBack: [Approval, Fix][] = [];
  const approver: Approver = {
    async decide(input) {
      decided.push(input);
      return { approval: { ...approval, channel: input.channel }, applied: [{ platform: "n8n", ok: true }] };
    },
    async rollback(a, f) {
      rolledBack.push([a, f]);
      return [{ platform: "n8n", ok: true }];
    },
  };
  return { approver, decided, rolledBack };
}

async function serve(handler: ReturnType<typeof approveHttpHandler>) {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (path: string, payload: unknown) =>
    fetch(`${base}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof payload === "string" ? payload : JSON.stringify(payload),
    });
  return { server, post };
}

test("in-app approve calls decide with channel 'app' and returns the approval", async () => {
  const { approver, decided } = fakeApprover();
  const { server, post } = await serve(approveHttpHandler({ approver, getFix: async () => fix, whoIs: engineer }));
  try {
    const res = await post("/api/approvals", { decision: "approved", fixId: "fix-1", proofId: "proof-1", by: "someone-else" });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { approval: Approval };
    assert.equal(body.approval._id, "ap-1");
    assert.equal(decided[0].channel, "app");
    assert.equal(decided[0].fix._id, "fix-1");
    assert.equal(decided[0].by, "persia"); // the session's login, not the body's
  } finally {
    server.close();
  }
});

test("a phone decision verifies the signed link and trusts its fix/proof ids", async () => {
  const { approver, decided } = fakeApprover();
  const getFix = async (id: string) => ({ ...fix, _id: id });
  const { server, post } = await serve(approveHttpHandler({ approver, key: KEY, getFix, nonces: memoryNonces() }));
  try {
    const link = issuePhoneLink({ fixId: "fix-phone", proofId: "proof-phone", baseUrl: "https://mend.example", key: KEY });
    const res = await post("/api/approvals", {
      decision: "approved", fixId: "fix-body", proofId: "proof-body", by: "persia", channel: "phone", link,
    });
    assert.equal(res.status, 200);
    assert.equal(decided[0].channel, "phone");
    assert.equal(decided[0].fix._id, "fix-phone"); // the link's id, not the body's "fix-body"
    assert.equal(decided[0].proofId, "proof-phone");
    // #205: the same link a second time is refused, and decide isn't called again.
    const again = await post("/api/approvals", { decision: "rejected", by: "persia", channel: "phone", link });
    assert.equal(again.status, 409);
    assert.equal(decided.length, 1);
  } finally {
    server.close();
  }
});

test("a tampered phone link is rejected with 401 and decide is never called", async () => {
  const { approver, decided } = fakeApprover();
  const { server, post } = await serve(approveHttpHandler({ approver, key: KEY, getFix: async () => fix }));
  try {
    const link = issuePhoneLink({ fixId: "fix-1", proofId: "proof-1", baseUrl: "https://mend.example", key: KEY })
      .replace(/&t=\d+/, "&t=9999999999999"); // future expiry, but the signature no longer matches
    const res = await post("/api/approvals", { decision: "approved", fixId: "fix-1", proofId: "proof-1", by: "p", link });
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), { error: "link expired or invalid" });
    assert.equal(decided.length, 0);
  } finally {
    server.close();
  }
});

test("an expired phone link is rejected with 401", async () => {
  const { approver, decided } = fakeApprover();
  const { server, post } = await serve(approveHttpHandler({ approver, key: KEY, getFix: async () => fix }));
  try {
    const link = issuePhoneLink({
      fixId: "fix-1", proofId: "proof-1", baseUrl: "https://mend.example", key: KEY,
      now: () => new Date(Date.now() - 60 * 60_000), // issued an hour ago, past the 15-min ttl
    });
    const res = await post("/api/approvals", { decision: "approved", fixId: "f", proofId: "p", by: "p", channel: "phone", link });
    assert.equal(res.status, 401);
    assert.equal(decided.length, 0);
  } finally {
    server.close();
  }
});

test("rollback looks up the approval and fix, then calls approver.rollback", async () => {
  const { approver, rolledBack } = fakeApprover();
  const { server, post } = await serve(approveHttpHandler({
    approver,
    getFix: async (id) => (id === fix._id ? fix : undefined),
    getApproval: async (id) => (id === approval._id ? approval : undefined),
    whoIs: engineer,
  }));
  try {
    const res = await post("/api/approvals/rollback", { approvalId: "ap-1", fixId: "fix-1", by: "persia" });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { applied: [{ platform: "n8n", ok: true }] });
    assert.equal(rolledBack[0][0]._id, "ap-1");
    assert.equal(rolledBack[0][1]._id, "fix-1");
  } finally {
    server.close();
  }
});

test("malformed JSON gets a 400", async () => {
  const { approver } = fakeApprover();
  const { server, post } = await serve(approveHttpHandler({ approver, getFix: async () => fix }));
  try {
    const res = await post("/api/approvals", "this is not json");
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: "bad json" });
  } finally {
    server.close();
  }
});

test("an unknown fix gets a 404", async () => {
  const { approver } = fakeApprover();
  const { server, post } = await serve(approveHttpHandler({ approver, getFix: async () => undefined, whoIs: engineer }));
  try {
    const res = await post("/api/approvals", { decision: "approved", fixId: "nope", proofId: "proof-1", by: "persia" });
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: "unknown fix" });
  } finally {
    server.close();
  }
});

test("#205: in-app approve and rollback need a session with the engineer role", async () => {
  const { approver, decided, rolledBack } = fakeApprover();
  const cases: [WhoIs | undefined, number][] = [
    [undefined, 401],
    [async () => null, 401],
    [async () => ({ login: "v", role: "viewer" }), 403],
    [async () => ({ login: "x" }), 403],
  ];
  for (const [whoIs, status] of cases) {
    const { server, post } = await serve(approveHttpHandler({ approver, getFix: async () => fix, getApproval: async () => approval, whoIs }));
    try {
      assert.equal((await post("/api/approvals", { decision: "approved", fixId: "fix-1", proofId: "proof-1", by: "p" })).status, status);
      assert.equal((await post("/api/approvals/rollback", { approvalId: "ap-1", fixId: "fix-1" })).status, status);
    } finally {
      server.close();
    }
  }
  assert.equal(decided.length + rolledBack.length, 0);
});

test("#205: a phone link is refused when no nonce store is wired, and oversized bodies get a 400", async () => {
  const { approver, decided } = fakeApprover();
  const { server, post } = await serve(approveHttpHandler({ approver, key: KEY, getFix: async () => fix }));
  try {
    const link = issuePhoneLink({ fixId: "fix-1", proofId: "proof-1", baseUrl: "https://mend.example", key: KEY });
    assert.equal((await post("/api/approvals", { decision: "approved", by: "p", link })).status, 401);
    assert.equal((await post("/api/approvals", { by: "x".repeat(70_000) })).status, 400);
    assert.equal(decided.length, 0);
  } finally {
    server.close();
  }
});
