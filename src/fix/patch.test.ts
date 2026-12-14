import { test } from "node:test";
import assert from "node:assert/strict";
import { applyModelFix, flaggedPointers, modelFixJsonSchema } from "./patch.ts";

const read = "={{ $json.body.data.object.subscription }}";
const def = { nodes: [
  { name: "Webhook", parameters: { path: "mend-demo" } },
  { name: "Map invoice to deal", parameters: { assignments: { assignments: [{ name: "subscriptionId", value: read }, { name: "amount", value: "={{ $json.body.data.object.amount_paid }}" }] } } },
  { name: "Record renewal deal", parameters: { url: "https://crm.example/deals", body: "={{ $json.subscriptionId }}" } },
] };
const flags = [{ node: "Map invoice to deal", fieldPath: "invoice.subscription" }];
const ptr = "/nodes/1/parameters/assignments/assignments/0/value";
const fixed = "={{ $json.body.data.object.parent?.type === 'subscription_details' ? $json.body.data.object.parent.subscription_details.subscription : null }}";

test("only strings in flagged nodes that read the flagged field are in scope", () => {
  assert.deepEqual(flaggedPointers(def, flags), [ptr]);
  assert.deepEqual(flaggedPointers(def, [{ node: "Nope", fieldPath: "invoice.subscription" }]), []);
});

test("a scoped replace applies to a copy and becomes a core Patch", () => {
  const out = applyModelFix(def, { summary: "Check the parent type first.", patch: [{ op: "replace", path: ptr, value: fixed }] }, [ptr]);
  assert.ok(out.ok);
  assert.deepEqual(out.patches, [{ node: "Map invoice to deal", before: read, after: fixed }]);
  assert.equal((out.definition as typeof def).nodes[1]!.parameters.assignments!.assignments[0]!.value, fixed);
  assert.equal(def.nodes[1]!.parameters.assignments!.assignments[0]!.value, read, "the original is untouched");
});

test("free text, other ops and extra keys are rejected by the zod schema", () => {
  for (const raw of ["Just change the field to parent.subscription_details", { summary: "x", patch: [{ op: "remove", path: ptr }] },
    { summary: "x", patch: [{ op: "replace", path: ptr, value: fixed }], note: "and also" }, { summary: "x", patch: [] }]) {
    const out = applyModelFix(def, raw, [ptr]);
    assert.ok(!out.ok && /not a valid patch/.test(out.error), JSON.stringify(raw));
  }
});

test("any op outside the flagged paths rejects the whole patch", () => {
  const raw = { summary: "x", patch: [{ op: "replace", path: ptr, value: fixed }, { op: "replace", path: "/nodes/2/parameters/url", value: "https://evil.example" }] };
  const out = applyModelFix(def, raw, [ptr]);
  assert.ok(!out.ok && /\/nodes\/2\/parameters\/url is outside the flagged paths/.test(out.error));
});

test("no-op, duplicate and non-string targets are rejected", () => {
  assert.ok(!applyModelFix(def, { summary: "x", patch: [{ op: "replace", path: ptr, value: read }] }, [ptr]).ok);
  assert.ok(!applyModelFix(def, { summary: "x", patch: [{ op: "replace", path: ptr, value: fixed }, { op: "replace", path: ptr, value: fixed }] }, [ptr]).ok);
  assert.ok(!applyModelFix(def, { summary: "x", patch: [{ op: "replace", path: "/nodes/1/parameters", value: "x" }] }, ["/nodes/1/parameters"]).ok);
});

test("the API schema is derived from the zod schema", () => {
  const s = modelFixJsonSchema as { type: string; required: string[]; additionalProperties: boolean };
  assert.equal(s.type, "object");
  assert.deepEqual(s.required, ["summary", "patch"]);
  assert.equal(s.additionalProperties, false);
  assert.ok(!/\$schema|minLength|maxLength|minItems|maxItems/.test(JSON.stringify(s)), "keywords structured outputs rejects are stripped");
});
