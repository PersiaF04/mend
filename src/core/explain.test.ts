/**
 * The hot queries must use an index: explain() fails the test on a COLLSCAN, or an in-memory
 * SORT where the index gives the order. Atlas Local in CI (MONGODB_TEST_URI), else an
 * in-memory mongod when CI is set, else skipped. The query shapes copy the call sites.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { Db, MongoClient } from "mongodb";
import { FakeVoyage } from "../adapters/fakes.ts";
import { PRODUCT } from "../product/db.ts";
import { COLLECTIONS, connect } from "./db.ts";
import { planProblems } from "./explain.ts";
import { seed } from "./seed.ts";

const skip = !process.env.MONGODB_TEST_URI && !process.env.CI && "no MONGODB_TEST_URI and not CI";
const WS = "ws-explain";
let db: Db;
let client: MongoClient;
let stop = async (): Promise<unknown> => undefined;

before(async () => {
  if (skip) return;
  let uri = process.env.MONGODB_TEST_URI;
  if (!uri) {
    const { MongoMemoryServer } = await import("mongodb-memory-server-core");
    const server = await MongoMemoryServer.create();
    uri = server.getUri();
    stop = () => server.stop();
  }
  ({ client, db } = await connect(uri, `mend_explain_${Date.now()}`));
  await seed(db, new FakeVoyage()); // ensureIndexes, then the demo world
  const at = (i: number) => new Date(Date.UTC(2026, 11, 1, 0, i));
  const n = Array.from({ length: 40 }, (_, i) => i);
  await db.collection(COLLECTIONS.impacts).insertMany(n.map((i) => ({ _id: `imp-${i}`, workspaceId: WS, changeId: `chg-${i % 4}`, workflowId: `wf-${i}`, detectedAt: at(i) }) as never));
  await db.collection(COLLECTIONS.approvals).insertMany(n.map((i) => ({ _id: `apr-${i}`, workspaceId: WS, proofId: `prf-${i % 5}`, fixId: `fix-${i}`, decidedAt: at(i) }) as never));
  await db.collection(PRODUCT.clients).insertMany(n.map((i) => ({ _id: `cl-${i}`, workspaceId: `ws-${i % 3}`, name: `Client ${i}` }) as never));
  await db.collection(PRODUCT.invites).insertMany(n.map((i) => ({ _id: `inv-${i}`, workspaceId: `ws-${i % 3}`, expiresAt: at(i), ...(i % 4 ? {} : { acceptedBy: "github:1" }) }) as never));
  await db.collection(PRODUCT.audit).insertMany(n.map((i) => ({ _id: `ev-${i}`, workspaceId: `ws-${i % 3}`, action: i % 2 ? "approve" : "connect", at: at(i) }) as never));
});

after(async () => {
  if (skip) return;
  await db.dropDatabase();
  await client.close();
  await stop();
});

const ok = async (label: string, cursor: { explain(v: "queryPlanner"): Promise<unknown> }, opts?: { allowSort?: boolean }) =>
  assert.deepEqual(planProblems(await cursor.explain("queryPlanner"), opts), [], label);

test("impacts: one change's blast radius, and every impact, in detectedAt order", { skip }, async () => {
  const c = db.collection<{ _id: string }>(COLLECTIONS.impacts);
  await ok("by change", c.find({ changeId: "chg-1" }).sort({ detectedAt: 1, _id: 1 }));
  await ok("all", c.find({}).sort({ detectedAt: 1, _id: 1 }));
  await ok("workspace", c.find({ workspaceId: WS, changeId: "chg-1" }).sort({ detectedAt: 1, _id: 1 }));
});

test("clients: a workspace's clients by name, and one client", { skip }, async () => {
  const c = db.collection<{ _id: string }>(PRODUCT.clients);
  await ok("list", c.find({ workspaceId: "ws-1" }).sort({ name: 1 }).limit(500));
  await ok("one", c.find({ _id: "cl-4" as never, workspaceId: "ws-1" }));
});

test("audit: first page, next page by cursor, and filtered by action", { skip }, async () => {
  const c = db.collection<{ _id: string }>(PRODUCT.audit);
  const at = new Date(Date.UTC(2026, 11, 1, 0, 20));
  const page = { $or: [{ at: { $lt: at } }, { at, _id: { $lt: "ev-20" } }] };
  await ok("first", c.find({ workspaceId: "ws-1" }).sort({ at: -1, _id: -1 }).limit(51));
  await ok("cursor", c.find({ workspaceId: "ws-1", ...page }).sort({ at: -1, _id: -1 }).limit(51));
  await ok("action", c.find({ workspaceId: "ws-1", action: "approve", ...page }).sort({ at: -1, _id: -1 }).limit(51));
});

test("runs (time-series): by workflow and time window", { skip }, async () => {
  const c = db.collection<{ _id: string }>(COLLECTIONS.runs);
  // Time-series unpacks buckets, so the final sort is allowed; the bucket scan must use the index.
  await ok("by workflow", c.find({ workflowId: "wf-acme-n8n-send-invoice" }).sort({ startedAt: 1 }), { allowSort: true });
  const since = { $gte: new Date(Date.UTC(2026, 0, 1)) };
  await ok("window", c.find({ workflowId: "wf-acme-n8n-send-invoice", startedAt: since }).sort({ startedAt: -1 }).limit(5), { allowSort: true });
});

test("approvals: latest decision on a proof, and the list newest first", { skip }, async () => {
  const c = db.collection<{ _id: string }>(COLLECTIONS.approvals);
  await ok("by proof", c.find({ proofId: "prf-2" }).sort({ decidedAt: -1 }).limit(1));
  await ok("list", c.find({}).sort({ decidedAt: -1 }));
  await ok("by fix", c.find({ fixId: "fix-3" }));
});

test("ingest: n8n execution to workflow", { skip }, async () => {
  await ok("externalId", db.collection(COLLECTIONS.workflows).find({ platform: "n8n", externalId: "3uYBw1cQvJGTzd5G" }));
});

test("invites: a workspace's open invites, latest expiry first", { skip }, async () => {
  const open = { workspaceId: "ws-1", acceptedBy: { $exists: false }, expiresAt: { $gt: new Date(Date.UTC(2026, 11, 1, 0, 5)) } };
  await ok("open", db.collection<{ _id: string }>(PRODUCT.invites).find(open).sort({ expiresAt: -1 }).limit(100));
});
