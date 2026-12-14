// The Slack interactivity route: a properly signed Approve/Reject click reaches
// decide() as an "approved"/"rejected" decision on channel "slack"; forged,
// replayed and unparseable requests are turned away; a missing fix answers
// honestly instead of deciding.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Fix } from "../../core/types.ts";
import type { DecideInput } from "../../approve/approve.ts";
import { interactivityHandler } from "./interactivity.ts";

const SECRET = "test-signing-secret";

const fix: Fix = {
  _id: "fix-1",
  workflowId: "wf-1",
  kind: "structural",
  summary: "Read the subscription id from its new home.",
  searchText: "stripe basil invoice.subscription",
  patches: [{ node: "Set deal", before: "invoice.subscription", after: "invoice.parent.subscription_details.subscription" }],
  createdAt: new Date(),
};

const sign = (secret: string, ts: number, body: string): string =>
  "v0=" + createHmac("sha256", secret).update(`v0:${ts}:${body}`).digest("hex");

const body = (payload: unknown): string => `payload=${encodeURIComponent(JSON.stringify(payload))}`;

const buttonPayload = (over: Record<string, unknown> = {}) => ({
  type: "block_actions",
  callback_id: "proof-1",
  user: { id: "U123", username: "persia", name: "Persia" },
  actions: [{ action_id: "mend_approve", value: "fix-1", type: "button" }],
  ...over,
});

async function withServer(
  deps: {
    decide?: (input: DecideInput) => Promise<unknown>;
    getFix?: (fixId: string) => Promise<Fix | undefined>;
  },
  fn: (base: string) => Promise<void>,
): Promise<void> {
  const server: Server = createServer(
    interactivityHandler({
      approver: { decide: deps.decide ?? (async () => ({})) },
      secret: SECRET,
      getFix: deps.getFix ?? (async () => fix),
    }),
  );
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
}

/** POSTs `rawBody`, signed with the real Slack scheme unless `opts.sign` is false. */
function post(
  base: string,
  rawBody: string,
  opts: { secret?: string; ts?: number; sign?: boolean } = {},
): Promise<Response> {
  const ts = opts.ts ?? Math.floor(Date.now() / 1000);
  const headers: Record<string, string> = { "content-type": "application/x-www-form-urlencoded" };
  if (opts.sign !== false) {
    headers["x-slack-signature"] = sign(opts.secret ?? SECRET, ts, rawBody);
    headers["x-slack-request-timestamp"] = String(ts);
  }
  return fetch(`${base}/interactivity`, { method: "POST", headers, body: rawBody });
}

test("a signed mend_approve click reaches decide as approved on channel slack", async () => {
  const calls: DecideInput[] = [];
  await withServer({ decide: async (i) => void calls.push(i) }, async (base) => {
    const res = await post(base, body(buttonPayload()));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { text: "Approved — Mend is applying the fix." });
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].decision, "approved");
  assert.equal(calls[0].channel, "slack");
  assert.equal(calls[0].by, "persia");
  assert.equal(calls[0].proofId, "proof-1");
  assert.equal(calls[0].fix._id, "fix-1");
});

test("a bad signature gets a 401 and decide is never called", async () => {
  const calls: DecideInput[] = [];
  await withServer({ decide: async (i) => void calls.push(i) }, async (base) => {
    const res = await post(base, body(buttonPayload()), { secret: "wrong-secret" });
    assert.equal(res.status, 401);
  });
  assert.equal(calls.length, 0);
});

test("a request timestamped 10 minutes ago is a replay and gets a 401", async () => {
  const calls: DecideInput[] = [];
  await withServer({ decide: async (i) => void calls.push(i) }, async (base) => {
    const res = await post(base, body(buttonPayload()), { ts: Math.floor(Date.now() / 1000) - 600 });
    assert.equal(res.status, 401);
  });
  assert.equal(calls.length, 0);
});

test("mend_reject maps to a rejected decision", async () => {
  const calls: DecideInput[] = [];
  await withServer({ decide: async (i) => void calls.push(i) }, async (base) => {
    const res = await post(
      base,
      body(buttonPayload({ actions: [{ action_id: "mend_reject", value: "fix-1", type: "button" }] })),
    );
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { text: "Rejected — nothing was changed." });
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].decision, "rejected");
});

test("an unknown fix id answers honestly and skips decide", async () => {
  const calls: DecideInput[] = [];
  await withServer(
    { decide: async (i) => void calls.push(i), getFix: async () => undefined },
    async (base) => {
      const res = await post(base, body(buttonPayload()));
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { text: "Couldn't find that fix — nothing was changed." });
    },
  );
  assert.equal(calls.length, 0);
});

test("an unparseable payload gets a 400 and decide is never called", async () => {
  const calls: DecideInput[] = [];
  await withServer({ decide: async (i) => void calls.push(i) }, async (base) => {
    const res = await post(base, "payload=not-json{{{");
    assert.equal(res.status, 400);
  });
  assert.equal(calls.length, 0);
});
