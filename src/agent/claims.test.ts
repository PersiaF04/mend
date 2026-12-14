import { test } from "node:test";
import assert from "node:assert/strict";
import { MemorySaver } from "@langchain/langgraph";
import { MongoClient } from "mongodb";
import { createAgent } from "./agent.ts";
import { AlreadyDecided, memoryClaims, mongoClaims, type ResumeClaim } from "./claims.ts";
import { stubPorts, type AgentPorts } from "./ports.ts";

test("a double click resumes once: the second decision gets AlreadyDecided (409) (#156)", async () => {
  let applied = 0;
  const ports: AgentPorts = {
    ...stubPorts,
    async apply(fix, decision) {
      applied++;
      await new Promise((r) => setTimeout(r, 20)); // both clicks pass the status check meanwhile
      return stubPorts.apply(fix, decision);
    },
  };
  const agent = createAgent(ports, new MemorySaver());
  await agent.startIncident("chg-stripe-basil", "t-double");
  const results = await Promise.allSettled([
    agent.resume("t-double", { approved: true, by: "slack" }),
    agent.resume("t-double", { approved: true, by: "in-app" }),
  ]);
  assert.equal(applied, 1);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
  assert.ok(lost.reason instanceof AlreadyDecided);
  assert.equal(lost.reason.status, 409);
  await assert.rejects(agent.resume("t-double", { approved: true }), AlreadyDecided, "a later decision is refused too");
});

test("a failed resume frees the claim so the person can retry", async () => {
  let fail = true;
  const ports: AgentPorts = { ...stubPorts, async apply(fix, d) { if (fail) throw new Error("n8n down"); return stubPorts.apply(fix, d); } };
  const claims = memoryClaims();
  const agent = createAgent(ports, new MemorySaver(), claims);
  await agent.startIncident("chg-stripe-basil", "t-retry");
  await assert.rejects(agent.resume("t-retry", { approved: true }), /n8n down/);
  fail = false;
  assert.equal(await claims.claim("t-retry"), true, "released after the failure");
  await claims.release("t-retry");
});

// Two instances share the claim through Atlas. Runs in CI (services: mongo).
const uri = process.env.MONGODB_TEST_URI;
test("mongoClaims: exactly one of two concurrent claims wins", { skip: !uri && "MONGODB_TEST_URI not set" }, async () => {
  const client = await new MongoClient(uri!).connect();
  try {
    const coll = client.db("mend_test_claims").collection<ResumeClaim>("resume_claims");
    await coll.deleteMany({});
    const a = mongoClaims(coll), b = mongoClaims(coll);
    const won = await Promise.all([a.claim("t-1", "slack"), b.claim("t-1", "in-app")]);
    assert.deepEqual(won.sort(), [false, true]);
    await a.release("t-1");
    assert.equal(await b.claim("t-1"), true);
  } finally {
    await client.close();
  }
});
