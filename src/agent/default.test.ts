import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const child = fileURLToPath(new URL("./roundtrip.child.ts", import.meta.url));

/** MONGODB_URI, else the CI Atlas Local, else an in-memory mongod when CI is set. */
async function mongo(): Promise<{ uri?: string; stop(): Promise<unknown> }> {
  const uri = process.env.MONGODB_URI ?? process.env.MONGODB_TEST_URI;
  if (uri || !process.env.CI) return { uri, stop: async () => {} };
  const { MongoMemoryServer } = await import("mongodb-memory-server-core");
  const server = await MongoMemoryServer.create();
  return { uri: server.getUri(), stop: () => server.stop() };
}

const skip = !process.env.MONGODB_URI && !process.env.MONGODB_TEST_URI && !process.env.CI && "no MONGODB_URI and not CI";

test("an incident parked by one process is approved by a fresh one, through Mongo", { skip, timeout: 180_000 }, async () => {
  const db = await mongo();
  try {
    const env = { ...process.env, MONGODB_URI: db.uri };
    const threadId = `t-roundtrip-${Date.now()}`;
    const exec = async (...args: string[]) => JSON.parse((await run(process.execPath, [child, ...args], { env })).stdout);

    const parked = await exec("start", "chg-stripe-basil", threadId);
    assert.equal(parked.status, "waiting_for_approval");
    assert.equal(parked.pending.changeId, "chg-stripe-basil");

    const done = await exec("resume", threadId);
    assert.equal(done.status, "applied");
    assert.deepEqual(done.applied, { workflowId: "wf-acme-n8n-send-invoice", applied: true });
  } finally {
    await db.stop();
  }
});

test("without MONGODB_URI the default agent runs in memory", async () => {
  const saved = process.env.MONGODB_URI;
  delete process.env.MONGODB_URI;
  const { openCheckpointer } = await import("./default.ts");
  const { checkpointer, close } = await openCheckpointer();
  assert.equal(checkpointer.constructor.name, "MemorySaver");
  await close();
  if (saved !== undefined) process.env.MONGODB_URI = saved;
});
