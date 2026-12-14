import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { z } from "zod";

const raw = readFileSync(new URL("../../../docs/integrations/n8n-error-trigger.json", import.meta.url), "utf8");

/** The workflow shape n8n's "Import from file" accepts. */
const Node = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  type: z.string().regex(/^n8n-nodes-base\.\w+$/),
  typeVersion: z.number().positive(),
  position: z.tuple([z.number(), z.number()]),
  parameters: z.record(z.string(), z.unknown()),
}).loose();
const Link = z.object({ node: z.string(), type: z.literal("main"), index: z.number().int().nonnegative() });
const Workflow = z.object({
  name: z.string().min(1),
  nodes: z.array(Node).min(1),
  connections: z.record(z.string(), z.object({ main: z.array(z.array(Link)) })),
  settings: z.object({ executionOrder: z.literal("v1") }).loose(),
}).loose();

const wf = Workflow.parse(JSON.parse(raw));
const byName = new Map(wf.nodes.map((n) => [n.name, n]));
const node = (type: string) => wf.nodes.find((n) => n.type === `n8n-nodes-base.${type}`)!;

test("the importable workflow matches the n8n workflow shape", () => {
  assert.equal(byName.size, wf.nodes.length, "node names are unique");
  assert.equal(new Set(wf.nodes.map((n) => n.id)).size, wf.nodes.length, "node ids are unique");
  for (const [from, { main }] of Object.entries(wf.connections)) {
    assert.ok(byName.has(from), `connection from unknown node ${from}`);
    for (const l of main.flat()) assert.ok(byName.has(l.node), `connection to unknown node ${l.node}`);
  }
});

test("it is one chain: Error Trigger, prepare, sign, post", () => {
  const order: string[] = [node("errorTrigger").name];
  for (let next = wf.connections[order[0]!]; next; next = wf.connections[order.at(-1)!]) order.push(next.main[0]![0]!.node);
  assert.deepEqual(order.map((n) => byName.get(n)!.type.split(".")[1]), ["errorTrigger", "code", "crypto", "httpRequest"]);
});

test("it posts the raw body to /api/ingest/n8n with the signature headers and no secret in the file", () => {
  const p = node("httpRequest").parameters as Record<string, any>;
  assert.equal(p.method, "POST");
  assert.match(p.url, /\/api\/ingest\/n8n$/);
  assert.equal(p.contentType, "raw");
  assert.equal(p.body, "={{ $json.body }}");
  assert.deepEqual(p.headerParameters.parameters.map((h: { name: string }) => h.name), ["x-mend-signature", "x-mend-timestamp", "x-mend-nonce"]);
  assert.equal(p.genericAuthType, "httpHeaderAuth", "a credential carries x-mend-webhook-secret for the shared-secret check");
  const c = node("crypto").parameters as Record<string, string>;
  assert.deepEqual([c.action, c.type, c.encoding], ["hmac", "SHA256", "hex"]);
  assert.equal(c.secret, "={{ $env.N8N_WEBHOOK_SECRET }}");
  assert.doesNotMatch(raw, /[0-9a-f]{32,}/i, "no hex secret committed");
});

test("the Code node signs `timestamp.nonce.body` over the exact bytes it posts", () => {
  const code = (node("code").parameters as { jsCode: string }).jsCode;
  const event = { execution: { id: "6214", error: { message: "Cannot read properties of undefined (reading 'subscription')" } }, workflow: { id: "3uYBw1cQvJGTzd5G" } };
  const run = new Function("$input", code) as ($input: { all(): { json: unknown }[] }) => { json: Record<string, string> }[];
  const [out] = run({ all: () => [{ json: event }] });
  const { body, timestamp, nonce, toSign } = out!.json as Record<string, string>;
  assert.deepEqual(JSON.parse(body!), event);
  assert.ok(Math.abs(Number(timestamp) * 1000 - Date.now()) < 5000);
  assert.match(nonce!, /^n8n-6214-[a-z0-9]+$/);
  assert.equal(toSign, `${timestamp}.${nonce}.${body}`);
  // What the Crypto node computes, in the header format the server expects.
  const sig = `sha256=${createHmac("sha256", "s").update(toSign!).digest("hex")}`;
  assert.match(sig, /^sha256=[0-9a-f]{64}$/);
});
