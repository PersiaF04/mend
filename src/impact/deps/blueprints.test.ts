import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { makeDeps, zapierDeps } from "./blueprints.ts";

const dir = (p: string) => new URL(`../../../fixtures/${p}/`, import.meta.url);
const all = <T>(p: string) => readdirSync(dir(p)).map((f) => JSON.parse(readFileSync(new URL(f, dir(p)), "utf8")) as T);

test("every Make fixture: module 2 reads invoice.subscription from module 1's invoice.paid event", () => {
  const blueprints = all<{ blueprint: Parameters<typeof makeDeps>[0] }>("make");
  assert.ok(blueprints.length >= 2);
  for (const { blueprint } of blueprints) {
    const deps = makeDeps(blueprint);
    assert.deepEqual(deps.find((d) => d.fieldPath === "invoice.subscription"), {
      vendor: "stripe", source: "invoice.paid", nodeId: "2", nodeName: "Map fields",
      fieldPath: "invoice.subscription", expr: "1.data.object.subscription",
    });
    assert.deepEqual(deps.map((d) => d.fieldPath).sort(), ["invoice.amount_paid", "invoice.id", "invoice.subscription"]);
  }
});

test("every Zapier fixture: step 2 reads invoice.subscription; later steps' own outputs are not vendor fields", () => {
  const zaps = all<{ zap: Parameters<typeof zapierDeps>[0] }>("zapier");
  assert.ok(zaps.length >= 3);
  for (const { zap } of zaps) {
    const deps = zapierDeps(zap);
    assert.deepEqual(deps.find((d) => d.fieldPath === "invoice.subscription"), {
      vendor: "stripe", source: "invoice.paid", nodeId: "2", nodeName: "Map fields",
      fieldPath: "invoice.subscription", expr: "{{1__subscription}}",
    });
    assert.ok(deps.every((d) => d.nodeId === "2" && d.vendor === "stripe"));
  }
});

test("Make routers are walked, and a non-event module is labelled by its module", () => {
  const deps = makeDeps({
    flow: [
      { id: 1, module: "stripe:getInvoice" },
      { id: 9, module: "builtin:BasicRouter", routes: [{ flow: [{ id: 4, module: "slack:post", label: "Ping", mapper: { t: "{{1.lines.data[2].price.id}}" } }] }] },
    ],
  });
  assert.deepEqual(deps, [
    { vendor: "stripe", source: "stripe:getInvoice", nodeId: "4", nodeName: "Ping", fieldPath: "invoice.lines.data[].price.id", expr: "1.lines.data[2].price.id" },
  ]);
});
