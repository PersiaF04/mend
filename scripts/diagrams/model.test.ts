import { test } from "node:test";
import assert from "node:assert/strict";
import { elements, loadModel } from "./model.ts";

const tiny = (rel: string) => `system: {id: mend, name: M, description: d}
people: []
external: []
containers: []
stores: []
context: [${rel}]
containers_rel: []
flow: []
overview: {title: t, note: n, bands: [], arrows: []}`;

test("the model rejects a relation to an unknown element", () => {
  assert.throws(() => loadModel(tiny("{from: mend, to: ghost, label: calls, tech: x}")), /unknown relation endpoint ghost/);
});

test("architecture.yaml loads and names every lane's container", () => {
  const all = elements(loadModel());
  for (const id of ["web", "api", "events", "product", "approve", "tools", "ingest", "agent", "replay", "runs", "fixes", "checkpoints", "tenancy", "audit"]) assert.ok(all.has(id), id);
});

test("every arrow label reads `verb phrase [technology]`", () => {
  const m = loadModel();
  for (const r of [...m.context, ...m.containers_rel]) {
    assert.match(r.label, /^[a-z]/, `${r.from} -> ${r.to}: label starts with a verb`);
    assert.ok(r.tech, `${r.from} -> ${r.to}: has a technology`);
  }
});

test("every container's path exists, so the model can't point at code that moved", async () => {
  const { existsSync } = await import("node:fs");
  const root = new URL("../../", import.meta.url);
  const missing = loadModel().containers.flatMap((c) => (c.path ?? "").split(",").map((p) => p.trim()).filter(Boolean).filter((p) => !existsSync(new URL(p, root))).map((p) => `${c.id}: ${p}`));
  assert.deepEqual(missing, []);
});
