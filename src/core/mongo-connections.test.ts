import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import type { MongoClient } from "mongodb";
import { logConnections } from "../../api/_lib/mongo.ts";

test("#780: pool connections created and closed are logged once a minute with the appName", (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const client = new EventEmitter();
  const lines: string[] = [];
  const stop = logConnections(client as unknown as MongoClient, "mend-production-a1b2c3d", (l: string) => lines.push(l));
  for (let i = 0; i < 3; i++) client.emit("connectionCreated");
  client.emit("connectionClosed");
  t.mock.timers.tick(59_999);
  assert.deepEqual(lines, [], "nothing before the minute");
  t.mock.timers.tick(1);
  assert.deepEqual(lines, ["[mongo] mend-production-a1b2c3d connections created=3 closed=1 open=2"]);
  stop();
  t.mock.timers.tick(60_000);
  assert.equal(lines.length, 1, "stopped");
});
