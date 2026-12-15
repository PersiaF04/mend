import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Db } from "mongodb";
import { ADMIN_HEADER, breakerName, vendorRoutes } from "./vendor.ts";
import { stageOf } from "./streams.ts";

/** Just enough of a Db for the vendor: findOne / replaceOne / deleteOne by _id. */
function fakeDb() {
  const data = new Map<string, Map<string, Record<string, unknown>>>();
  const col = (name: string) => {
    const docs = data.get(name) ?? data.set(name, new Map()).get(name)!;
    return {
      findOne: async (q: { _id: string }) => docs.get(q._id) ?? null,
      replaceOne: async (q: { _id: string }, d: Record<string, unknown>) => void docs.set(q._id, { ...d, _id: q._id }),
      deleteOne: async (q: { _id: string }) => void docs.delete(q._id),
      insertOne: async (d: Record<string, unknown>) => void docs.set(String(d._id), d),
    };
  };
  return { db: { collection: col } as unknown as Db, data };
}

async function serve(env: NodeJS.ProcessEnv) {
  const { db, data } = fakeDb();
  const routes = vendorRoutes({ db, env });
  const server = createServer(async (req, res) => void ((await routes(req, res)) || res.writeHead(418).end()));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const admin = (body: unknown, token?: string) =>
    fetch(`${base}/api/vendor/admin`, { method: "POST", headers: token ? { [ADMIN_HEADER]: token } : {}, body: JSON.stringify(body) });
  return { base, data, admin, close: () => (server.closeAllConnections(), new Promise((r) => server.close(r))) };
}

test("the demo vendor serves v1 until the admin switches it to v2, which records the change", async () => {
  const s = await serve({ MEND_VENDOR_ADMIN_TOKEN: "adm1n" });
  try {
    const v1 = await fetch(`${s.base}/api/vendor/renewals`);
    assert.equal(v1.headers.get("x-mend-demo-vendor"), "true");
    const [first] = (await v1.json()) as Array<Record<string, unknown>>;
    assert.equal(first!.customer_name, "Acme Gym");

    assert.equal((await s.admin({ version: "v2" }, "adm1n")).status, 200);
    const [after] = (await (await fetch(`${s.base}/api/vendor/renewals`)).json()) as Array<Record<string, unknown>>;
    assert.equal(after!.customer_name, undefined);
    assert.deepEqual(after!.customer, { display_name: "Acme Gym" });
    const change = s.data.get("vendor_changes")?.get("chg-mend-demo-vendor-v2");
    assert.deepEqual(change?.replacements, [{ from: "renewal.customer_name", to: "renewal.customer.display_name" }]);

    assert.equal((await s.admin({ version: "v1" }, "adm1n")).status, 200);
    assert.equal(s.data.get("vendor_changes")?.size, 0, "reset forgets the change");
    assert.equal((await (await fetch(`${s.base}/api/vendor/admin`, { headers: { [ADMIN_HEADER]: "adm1n" } })).json() as { version: string }).version, "v1");
    assert.equal((await s.admin({ version: "v3" }, "adm1n")).status, 400);
    assert.equal((await fetch(`${s.base}/api/other`)).status, 418, "other paths are not the vendor's");
  } finally {
    await s.close();
  }
});

test("GET /api/vendor/changelog is public: v2 shows scheduled until the switch, released after (#949)", async () => {
  const s = await serve({ MEND_VENDOR_ADMIN_TOKEN: "adm1n" });
  try {
    const cl = async () => (await (await fetch(`${s.base}/api/vendor/changelog`)).json()) as { vendor: string; entries: Array<Record<string, unknown>> };
    const before = await cl();
    assert.equal(before.entries.length, 3, "v2, an unrelated entry and v1 — newest first");
    assert.deepEqual(before.entries.map((e) => e.version), ["v2", "v1.1", "v1"]);
    assert.equal(before.entries[0]!.status, "scheduled");
    assert.equal(before.entries[0]!.date, null);
    assert.equal(before.entries[0]!.removed, "renewal.customer_name", "the AutoCua contract: both field paths travel in the entry");
    assert.equal(before.entries[0]!.replacement, "renewal.customer.display_name");

    assert.equal((await s.admin({ version: "v2" }, "adm1n")).status, 200);
    const after = await cl();
    assert.equal(after.entries[0]!.status, "released");
    assert.ok(after.entries[0]!.date, "released entries carry the registration date");

    assert.equal((await s.admin({ version: "v1" }, "adm1n")).status, 200, "a rehearsal reset puts v2 back on the schedule");
    assert.equal((await cl()).entries[0]!.status, "scheduled");
  } finally {
    await s.close();
  }
});

test("the admin toggle needs its token and is closed when none is set", async () => {
  const closed = await serve({});
  try {
    assert.equal((await closed.admin({ version: "v2" }, "anything")).status, 401);
  } finally {
    await closed.close();
  }
  const s = await serve({ MEND_VENDOR_ADMIN_TOKEN: "adm1n" });
  try {
    assert.equal((await s.admin({ version: "v2" })).status, 401);
    assert.equal((await s.admin({ version: "v2" }, "wrong")).status, 401);
    assert.equal(s.data.get("vendor_changes")?.size ?? 0, 0);
  } finally {
    await s.close();
  }
});

test("the judge's break carries a plain name and lands as a `break` stage event (#706)", async () => {
  assert.equal(breakerName("  Alex  "), "Alex");
  assert.equal(breakerName("<b>Alex</b>\u0007"), "bAlex/b");
  assert.equal(breakerName("A".repeat(40))?.length, 24);
  assert.equal(breakerName("   "), null);
  assert.equal(breakerName(undefined), null);
  const s = await serve({ MEND_VENDOR_ADMIN_TOKEN: "adm1n" });
  try {
    const body = (await (await s.admin({ version: "v2", by: " Alex " }, "adm1n")).json()) as { break: { by: string; at: string; version: string } };
    assert.equal(body.break.by, "Alex");
    assert.equal(body.break.version, "v2");
    const [ev] = [...(s.data.get("stage_events")?.values() ?? [])];
    assert.equal(ev?.kind, "break");
    assert.equal(ev?.by, "Alex");
    assert.equal((ev?.at as Date).toISOString(), body.break.at);
    assert.equal(stageOf("stage_events", ev), "break");
    assert.equal(stageOf("stage_events", { kind: "other" }), undefined);
    assert.equal(stageOf("proofs", {}), "proved");
    const reset = (await (await s.admin({ version: "v1" }, "adm1n")).json()) as Record<string, unknown>;
    assert.equal(reset.break, undefined, "a reset is not a break");
  } finally {
    await s.close();
  }
});
