import { test } from "node:test";
import assert from "node:assert/strict";
import type { Db } from "mongodb";
import { decodeCursor, encodeCursor, recordAudit, tryRecordAudit } from "./audit.ts";
import { cookieFor, startProduct, TEST_URI } from "./testkit.ts";

test("cursors round-trip and junk is rejected", () => {
  const c = { at: "2026-12-14T12:00:00.000Z", id: "ev_1" };
  assert.deepEqual(decodeCursor(encodeCursor(c)), c);
  assert.equal(decodeCursor("not-a-cursor"), null);
});

test("tryRecordAudit never throws, so approvals can't break on an audit hiccup", async () => {
  const broken = { collection: () => ({ insertOne: async () => { throw new Error("atlas down"); } }) } as unknown as Db;
  assert.equal(await tryRecordAudit(broken, { workspaceId: "ws-1", actor: "slack:U1", action: "approve", target: { type: "fix", id: "fix-1" } }), null);
  await assert.rejects(recordAudit(broken, { workspaceId: "ws-1", actor: "x", action: "approve", target: { type: "fix", id: "f" } }));
});

test("GET /api/audit pages newest first, filters, and stays in the workspace", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const p = await startProduct();
  try {
    const made = await p.call("POST", "/api/workspaces", { name: "Agency A" }, await cookieFor("github:1"));
    const ws = made.json._id;
    const same = new Date("2026-12-14T12:00:00Z"); // ties on `at` must not drop or repeat rows
    for (let i = 0; i < 5; i++) await recordAudit(p.db, { workspaceId: ws, actor: "slack:U1", action: "approve", target: { type: "fix", id: `fix-${i}` } }, same);
    await recordAudit(p.db, { workspaceId: "ws-other", actor: "x", action: "reject", target: { type: "fix", id: "theirs" } });

    const seen: string[] = [];
    let cursor: string | null = "";
    while (cursor !== null) {
      const page = await p.call("GET", `/api/audit?limit=2${cursor ? `&cursor=${cursor}` : ""}`, undefined, made.cookie);
      assert.ok(page.json.events.length <= 2);
      seen.push(...page.json.events.map((e: { _id: string }) => e._id));
      cursor = page.json.nextCursor;
    }
    assert.equal(seen.length, 6, "5 approvals + the workspace create");
    assert.equal(new Set(seen).size, 6, "no repeats across pages");
    const approvals = await p.call("GET", "/api/audit?action=approve", undefined, made.cookie);
    assert.equal(approvals.json.events.length, 5);
    assert.equal((await p.call("GET", "/api/audit?limit=500", undefined, made.cookie)).status, 400);
    assert.equal((await p.call("GET", "/api/audit?cursor=junk", undefined, made.cookie)).json.error.code, "invalid_cursor");
  } finally {
    await p.close();
  }
});
