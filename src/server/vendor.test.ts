import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Db } from "mongodb";
import { ADMIN_HEADER, vendorRoutes } from "./vendor.ts";

/** Just enough of a Db for the vendor: findOne / replaceOne / deleteOne by _id. */
function fakeDb() {
  const data = new Map<string, Map<string, Record<string, unknown>>>();
  const col = (name: string) => {
    const docs = data.get(name) ?? data.set(name, new Map()).get(name)!;
    return {
      findOne: async (q: { _id: string }) => docs.get(q._id) ?? null,
      replaceOne: async (q: { _id: string }, d: Record<string, unknown>) => void docs.set(q._id, { ...d, _id: q._id }),
      deleteOne: async (q: { _id: string }) => void docs.delete(q._id),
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
