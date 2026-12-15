/** Test harness for the product routes: a real HTTP server over a throwaway Atlas Local database. */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Collection, Db } from "mongodb";
import { connect } from "../core/db.ts";
import { productRouter, type ProductDeps } from "../server/routes/product.ts";

export const TEST_URI = process.env.MONGODB_TEST_URI;
export const SECRET_ENV = { MEND_SESSION_SECRET: "t".repeat(40), MEND_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64") };

export interface Reply { status: number; json: any; cookie?: string; cookies: string[]; location?: string }

/** Wraps `db` so every find/findOne/aggregate/countDocuments the routes issue is logged as `collection.op` (round-trip counts, lane V). */
export function spyDb(db: Db): { db: Db; ops: string[] } {
  const ops: string[] = [];
  const READS = new Set(["find", "findOne", "aggregate", "countDocuments"]);
  const wrap = (name: string, coll: Collection) => new Proxy(coll, {
    get: (t, k) => {
      const v = Reflect.get(t, k, t);
      if (typeof v !== "function") return v;
      return (...args: unknown[]) => (READS.has(String(k)) && ops.push(`${name}.${String(k)}`), v.apply(t, args));
    },
  });
  const spied = new Proxy(db, {
    get: (t, k) => {
      if (k === "collection") return (name: string, o?: object) => wrap(name, t.collection(name, o));
      const v = Reflect.get(t, k, t);
      return typeof v === "function" ? v.bind(t) : v;
    },
  });
  return { db: spied, ops };
}

export async function startProduct(opts: Omit<ProductDeps, "db"> = {}) {
  const { client, db: real } = await connect(TEST_URI, `mend_product_${Date.now()}_${Math.floor(Math.random() * 1e6)}`);
  const { db, ops } = spyDb(real);
  const route = productRouter({ env: SECRET_ENV, resolve: async () => ["203.0.113.10"], ...opts, db });
  const server = createServer(async (req, res) => void ((await route(req, res)) || res.writeHead(404).end()));
  await new Promise<void>((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  async function call(method: string, path: string, body?: unknown, cookie?: string, headers: Record<string, string> = {}): Promise<Reply> {
    const r = await fetch(base + path, {
      method, redirect: "manual",
      headers: { ...(body ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}), ...headers },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    const text = await r.text();
    const cookies = r.headers.getSetCookie().map((c) => c.split(";")[0] ?? "");
    const session = cookies.find((c) => c.startsWith("mend_session=")) ?? cookies[0];
    return { status: r.status, json: text ? JSON.parse(text) : null, cookie: session, cookies, location: r.headers.get("location") ?? undefined };
  }
  const close = async () => (server.close(), await real.dropDatabase().catch(() => {}), await client.close());
  return { db: real, ops, call, close };
}

/** A session cookie for `uid` in workspace `ws`, as if they had signed in. */
export async function cookieFor(uid: string, ws = "", login = uid.replace(/^github:/, "")): Promise<string> {
  const { issueSession } = await import("../auth/session.ts");
  return issueSession({ uid, login, ws }, SECRET_ENV.MEND_SESSION_SECRET).split(";")[0] ?? "";
}
