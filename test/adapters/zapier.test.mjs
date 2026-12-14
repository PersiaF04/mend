import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ZAPIER_CAPABILITIES, ZapierRest, exportPatchedZap, importZapExport, toZapExport } from "../../src/adapters/zapier.ts";

const fx = (name) => JSON.parse(readFileSync(new URL(`./fixtures/zapier/${name}`, import.meta.url), "utf8"));

function recorded(routes) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const method = init.method ?? "GET";
    calls.push({ method, url, headers: init.headers, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const hit = routes[`${method} ${new URL(url).pathname}`];
    if (hit === undefined) return new Response("not found", { status: 404 });
    return hit === 204 ? new Response(null, { status: 204 }) : Response.json(hit);
  };
  return { fetch, calls };
}

test("capabilities document what Zapier REST v2 allows vs fallback", () => {
  assert.deepEqual([ZAPIER_CAPABILITIES.listZaps, ZAPIER_CAPABILITIES.listRuns, ZAPIER_CAPABILITIES.updateZap, ZAPIER_CAPABILITIES.dryRunReplay], ["api", "api", "export-import", "unsupported"]);
});

test("lists Zaps and Zap runs from recorded v2 REST fixtures", async () => {
  const r = recorded({ "GET /v2/zaps": fx("zaps-v2.json"), "GET /v2/zap-runs": fx("zap-runs-v2.json") });
  const api = new ZapierRest({ accessToken: "fake-oauth-token", baseUrl: "https://api.zapier.test/", fetch: r.fetch });
  const [zap] = await api.listZaps({ expand: "steps.action", limit: 10 });
  assert.equal(r.calls[0].headers.Authorization, "Bearer fake-oauth-token");
  assert.deepEqual([zap.id, zap.enabled, zap.steps.length], ["155762", true, 2]);
  assert.equal(zap.editorUrl, "https://zapier.com/editor/155762");

  const runs = await api.listRuns({ zapId: "155762", statuses: ["error", "halted"], limit: 10 });
  assert.equal(new URL(r.calls[1].url).searchParams.get("statuses"), "error,halted");
  assert.deepEqual(runs.map((x) => [x.id, x.status]), [["run-zap-9001", "error"], ["run-zap-9002", "halted"]]);
});

test("replaceZap creates a replacement via POST /v2/zaps and disables the old Zap", async () => {
  const createdRaw = { ...fx("zaps-v2.json")[0].data[0], id: "999001", title: "Member churn alert (Basil fix)" };
  const r = recorded({ "POST /v2/zaps": createdRaw, "POST /v2/zaps/155762/disable": 204 });
  const api = new ZapierRest({ accessToken: "fake-tok", baseUrl: "https://api.zapier.test", fetch: r.fetch });
  const res = await api.replaceZap("155762", { title: createdRaw.title, steps: createdRaw.steps });
  assert.deepEqual([res.created.id, res.disabledId], ["999001", "155762"]);
  assert.deepEqual(r.calls.map((c) => `${c.method} ${new URL(c.url).pathname}`), ["POST /v2/zaps", "POST /v2/zaps/155762/disable"]);
  await assert.rejects(api.setZapEnabled("missing", true), /POST \/v2\/zaps\/missing\/enable failed: 404/);
});

test("export/import fallback round-trips Mend fixture and patched bundle", () => {
  const mendFixture = JSON.parse(readFileSync(new URL("../../fixtures/zapier/155762.json", import.meta.url), "utf8"));
  const wf = importZapExport(mendFixture);
  assert.deepEqual([wf.id, wf.source, wf.steps[1].inputs.subscription_id], ["155762", "export", "{{1__subscription}}"]);
  const bundle = exportPatchedZap(wf, { client: "Acme Gym" });
  assert.deepEqual([bundle.format, bundle.applyMode], ["mend-zapier-export/v1", "manual-import"]);
  assert.deepEqual(importZapExport(bundle).steps, wf.steps);
  assert.equal(toZapExport(wf, "Acme Gym").zap.steps[0].app, "StripeCLIAPI");
  assert.throws(() => importZapExport({ bad: true }), /unrecognised shape/);
});

test("normalises expanded steps.action, enforces numeric zap_id, and rolls back failed replaceZap", async () => {
  const expanded = [{ data: [{ id: "00000000-0000-c000-8000-000000012345", title: "Expanded", is_enabled: true, links: { html_editor: "https://zapier.com/editor/7481?x=1" }, steps: [{ id: "12345", action: { id: "uag:abc", app: { slug: "stripe" } }, inputs: {} }] }] }];
  const r = recorded({ "GET /v2/zaps": expanded, "POST /v2/zaps": { id: "new-9", title: "New", steps: [] }, "POST /v2/zaps/new-9/disable": 204 });
  const api = new ZapierRest({ accessToken: "tok", baseUrl: "https://api.zapier.test", fetch: r.fetch });
  const [wf] = await api.listZaps({ expand: "steps.action" });
  assert.deepEqual([wf.numericId, wf.steps[0].id, wf.steps[0].action, wf.steps[0].app], ["7481", "12345", "uag:abc", "stripe"]);
  assert.equal(toZapExport(wf, "Acme").zap.steps[0].app, "stripe");
  await assert.rejects(api.listRuns({ zapId: wf.id }), /numeric zap_id/);
  await assert.rejects(api.replaceZap("old-1", { title: "New", steps: [] }), /created new-9 but failed to disable old-1/);
  assert.ok(r.calls.some((c) => c.method === "POST" && new URL(c.url).pathname === "/v2/zaps/new-9/disable"));
});
