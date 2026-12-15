import { test } from "node:test";
import assert from "node:assert/strict";
import type { IncomingMessage, ServerResponse } from "node:http";
import events, { eventsPipeline } from "../../api/events.ts";
import { DEMO_SCOPE } from "../demo/reset.ts";
import { DEMO_WORKSPACE_ID } from "../product/demo.ts";
import { workspaceScope } from "./scope.ts";

test("#291: a workspace sees its own documents; the demo also owns unstamped ones", () => {
  assert.deepEqual(workspaceScope("ws-a"), { workspaceId: "ws-a" });
  assert.deepEqual(workspaceScope(DEMO_WORKSPACE_ID), DEMO_SCOPE);
  assert.deepEqual(workspaceScope(undefined), {});
  assert.deepEqual(workspaceScope("ws-a", "fullDocument."), { "fullDocument.workspaceId": "ws-a" });
});

test("#291: /api/events filters the change stream to the session's workspace", () => {
  const match = (ws?: string) => eventsPipeline(ws)[0]!.$match as Record<string, unknown>;
  assert.equal(match("ws-a")["fullDocument.workspaceId"], "ws-a");
  assert.equal("fullDocument.workspaceId" in match(undefined), false);
});

test("#291: /api/events answers 401 without a session, before touching the database", async () => {
  let status = 0;
  const res = { writeHead: (s: number) => ((status = s), res), end: () => res } as unknown as ServerResponse;
  await events({ headers: {} } as IncomingMessage, res);
  assert.equal(status, 401);
});
