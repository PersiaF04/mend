import { test } from "node:test";
import assert from "node:assert/strict";
import { appName, previewBlocked } from "../../api/_lib/mongo.ts";

test("preview deployments don't connect to Atlas unless MEND_PREVIEW_DB=1 (M0 caps connections at 500)", () => {
  assert.equal(previewBlocked({ VERCEL_ENV: "preview" }), true);
  assert.equal(previewBlocked({ VERCEL_ENV: "preview", MEND_PREVIEW_DB: "1" }), false);
  assert.equal(previewBlocked({ VERCEL_ENV: "production" }), false);
  assert.equal(previewBlocked({}), false);
});

test("the appName names the deployment, so connections can be traced", () => {
  assert.equal(appName({ VERCEL_ENV: "production", VERCEL_GIT_COMMIT_SHA: "a1b2c3d4e5" }), "mend-production-a1b2c3d");
  assert.equal(appName({}), "mend-local-dev");
});
