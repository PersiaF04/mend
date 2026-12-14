import { test } from "node:test";
import assert from "node:assert/strict";
import { AuditEventSchema, ConnectionSchema, ConnectionViewSchema, MemberSchema, RunSchema, WorkspaceSchema } from "./types.ts";

const sealed = { v: 1, iv: "aXY=", tag: "dGFn", data: "ZGF0YQ==" };
const connection = { _id: "conn-1", workspaceId: "ws-northlight", clientId: "cl-acme", platform: "n8n", baseUrl: "https://acme.app.n8n.cloud", secret: sealed, secretLast4: "9f2a", createdAt: "2026-12-14T10:00:00Z" };

test("Workspace defaults plan and demo, and rejects a bad slug", () => {
  const ws = WorkspaceSchema.parse({ _id: "ws-1", name: "Northlight Automation", slug: "northlight", createdAt: new Date() });
  assert.equal(ws.plan, "free");
  assert.equal(ws.demo, false);
  assert.throws(() => WorkspaceSchema.parse({ ...ws, slug: "Not A Slug" }));
});

test("Member needs a known role", () => {
  const m = { _id: "m-1", workspaceId: "ws-1", userId: "github:1", login: "persia", role: "owner", joinedAt: new Date() };
  assert.equal(MemberSchema.parse(m).role, "owner");
  assert.throws(() => MemberSchema.parse({ ...m, role: "admin" }));
});

test("Connection defaults to untested; the view drops the sealed secret", () => {
  assert.equal(ConnectionSchema.parse(connection).status, "untested");
  const view = ConnectionViewSchema.parse(connection);
  assert.equal("secret" in view, false);
  assert.equal(view.secretLast4, "9f2a");
  assert.throws(() => ConnectionSchema.parse({ ...connection, secretLast4: "too-long" }));
});

test("AuditEvent records actor, action and target", () => {
  const ev = { _id: "a-1", workspaceId: "ws-1", actor: "github:1", action: "approve", target: { type: "fix", id: "fix-1" }, at: "2026-12-14T10:00:00Z" };
  assert.ok(AuditEventSchema.parse(ev).at instanceof Date);
  assert.throws(() => AuditEventSchema.parse({ ...ev, action: "hack" }));
});

test("existing schemas accept an optional workspaceId", () => {
  const run = { _id: "run-1", workflowId: "wf-1", client: "Acme Gym", platform: "n8n", startedAt: new Date(), status: "success", steps: [] };
  assert.equal(RunSchema.parse(run).workspaceId, undefined);
  assert.equal(RunSchema.parse({ ...run, workspaceId: "ws-1" }).workspaceId, "ws-1");
});
