import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEMO_WORKFLOW_ID, workflows } from "../../core/fixtures.ts";
import { ImpactSchema } from "../../core/types.ts";
import { fromMake, fromZapier, type MakeExport, type ZapExport } from "../../ingest/importers.ts";
import { BASIL } from "../fixture.ts";
import { matchImpacts } from "../match.ts";
import { depsOf, hitsFor } from "./index.ts";

const fixture = <T>(p: string) => JSON.parse(readFileSync(new URL(`../../../fixtures/${p}`, import.meta.url), "utf8")) as T;

test("the demo workflow's Basil impact points at the exact node and expression", () => {
  const demo = workflows().find((w) => w._id === DEMO_WORKFLOW_ID)!;
  const impacts = matchImpacts(BASIL, [demo]);
  assert.equal(impacts.length, 1);
  assert.deepEqual(impacts[0]!.hits, [{ nodeId: "Map invoice to deal", nodeName: "Map invoice to deal", fieldPath: "$json.body.data.object.subscription" }]);
  assert.deepEqual(ImpactSchema.parse(impacts[0]).hits, impacts[0]!.hits, "hits survive the contract");
});

test("recorded Make and Zapier workflows get hits with their module or step id", () => {
  const make = fromMake(fixture<MakeExport>("make/110534.json"));
  const zap = fromZapier(fixture<ZapExport>("zapier/155762.json"));
  const hits = matchImpacts(BASIL, [make, zap]).map((i) => [i.platform, i.hits]);
  assert.deepEqual(hits.sort(), [
    ["make", [{ nodeId: "2", nodeName: "Map fields", fieldPath: "1.data.object.subscription" }]],
    ["zapier", [{ nodeId: "2", nodeName: "Map fields", fieldPath: "{{1__subscription}}" }]],
  ]);
});

test("no definition, or a malformed one: no deps, and hits fall back to the node and vendor path", () => {
  assert.deepEqual(depsOf({ platform: "n8n" }), []);
  assert.deepEqual(depsOf({ platform: "make", definition: { flow: [{ id: 1, module: 42 }] } }), []);
  assert.deepEqual(depsOf({ platform: "zapier", definition: "nope" }), []);
  assert.deepEqual(hitsFor([], "Webhook", "invoice.subscription"), [{ nodeId: "Webhook", nodeName: "Webhook", fieldPath: "invoice.subscription" }]);
});
