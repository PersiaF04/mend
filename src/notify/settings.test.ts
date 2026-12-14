import { test } from "node:test";
import assert from "node:assert/strict";
import { NotificationSettingsInputSchema } from "../core/types.ts";
import { cookieFor, startProduct, TEST_URI } from "../product/testkit.ts";
import { defaultSettings } from "./settings.ts";

test("settings default to a weekly digest with break alerts on and nowhere to send", () => {
  const d = defaultSettings("ws-1");
  assert.deepEqual([d._id, d.digest, d.breakAlerts, d.emailRecipients, d.slackChannel], ["ws-1", "weekly", true, [], undefined]);
});

test("the input schema accepts channel names and ids, and rejects junk", () => {
  for (const slackChannel of ["#client-alerts", "mend", "C0123ABCD9"]) assert.ok(NotificationSettingsInputSchema.safeParse({ slackChannel }).success, slackChannel);
  for (const slackChannel of ["", "#Has Spaces", "<!channel>"]) assert.equal(NotificationSettingsInputSchema.safeParse({ slackChannel }).success, false, slackChannel);
  assert.equal(NotificationSettingsInputSchema.safeParse({ emailRecipients: ["not-an-email"] }).success, false);
  assert.equal(NotificationSettingsInputSchema.safeParse({ digest: "hourly" }).success, false);
});

test("GET/PUT /api/settings/notifications: defaults, save, scoped, roles, audited", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const p = await startProduct();
  try {
    const owner = (await p.call("POST", "/api/workspaces", { name: "Northlight" }, await cookieFor("github:1"))).cookie;
    assert.equal((await p.call("GET", "/api/settings/notifications")).status, 401);
    assert.equal((await p.call("GET", "/api/settings/notifications", undefined, owner)).json.digest, "weekly");

    const body = { slackChannel: "#client-alerts", emailRecipients: ["Ops@Northlight.example", "ops@northlight.example"], digest: "daily", breakAlerts: false };
    const saved = await p.call("PUT", "/api/settings/notifications", body, owner);
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.json.emailRecipients, ["ops@northlight.example"], "lower-cased and de-duplicated");
    const got = (await p.call("GET", "/api/settings/notifications", undefined, owner)).json;
    assert.deepEqual([got.slackChannel, got.digest, got.breakAlerts, got.updatedBy], ["#client-alerts", "daily", false, "github:1"]);
    assert.equal((await p.call("PUT", "/api/settings/notifications", { digest: "hourly" }, owner)).json.error.code, "invalid_body");

    // Another workspace sees only its own defaults; the demo user can't change anything.
    const other = (await p.call("POST", "/api/workspaces", { name: "Elsewhere" }, await cookieFor("github:2"))).cookie;
    assert.equal((await p.call("GET", "/api/settings/notifications", undefined, other)).json.slackChannel, undefined);
    assert.equal((await p.call("PUT", "/api/settings/notifications", body, await cookieFor("demo"))).status, 403);

    const audit = await p.db.collection("audit_events").find({ "target.type": "notification_settings" }).toArray();
    assert.equal(audit.length, 1);
  } finally {
    await p.close();
  }
});
