/**
 * Ten recorded breaks for the fix eval, modelled on Stripe's Basil moves into typed
 * `parent` objects, across the node layouts agencies use (Set v3, Set v2, HTTP body).
 * Each carries the model replies recorded for it, in order, including the usual ways a
 * model goes wrong: a naive rename, free text, the old schema, a partial patch and an
 * edit outside the flagged paths. ANTHROPIC_API_KEY is optional, so these replies are
 * the default; `npm run eval:fix -- --live` asks the real model instead.
 */
import type { Run, VendorChange } from "../../core/types.ts";
import type { Flag } from "../patch.ts";

export interface Break { id: string; title: string; workflow: { _id: string; name: string; definition: unknown }; change: VendorChange; flags: Flag[]; runs: Run[]; replies: string[] }

type Move = { obj: string; key: string; type: string; tail: string };
const SUB: Move = { obj: "invoice", key: "subscription", type: "subscription_details", tail: "subscription" };
const QUOTE: Move = { obj: "invoice", key: "quote", type: "quote_details", tail: "quote" };
const ITEM: Move = { obj: "invoiceitem", key: "subscription", type: "subscription_details", tail: "subscription" };
const LINE: Move = { obj: "line_item", key: "subscription_item", type: "subscription_item_details", tail: "subscription_item" };

const read = (b: string, m: Move) => `={{ ${b}.${m.key} }}`;
const naive = (b: string, m: Move) => `={{ ${b}.parent.${m.type}.${m.tail} }}`;
const good = (b: string, m: Move) => `={{ ${b}.parent?.type === '${m.type}' ? ${b}.parent.${m.type}.${m.tail} : null }}`;
const reply = (summary: string, ...ops: [string, string][]) => JSON.stringify({ summary, patch: ops.map(([path, value]) => ({ op: "replace", path, value })) });

const layouts = {
  setV3: (fields: [string, string][]) => ({ assignments: { assignments: fields.map(([name, value]) => ({ name, value, type: "string" })) } }),
  setV2: (fields: [string, string][]) => ({ values: { string: fields.map(([name, value]) => ({ name, value })) } }),
  http: (fields: [string, string][]) => ({ method: "POST", url: "https://crm.example/deals", sendBody: true, bodyParameters: { parameters: fields.map(([name, value]) => ({ name, value })) } }),
};
const ptr = { setV3: (j: number) => `/nodes/1/parameters/assignments/assignments/${j}/value`, setV2: (j: number) => `/nodes/1/parameters/values/string/${j}/value`, http: (j: number) => `/nodes/1/parameters/bodyParameters/parameters/${j}/value` };

function build(n: number, title: string, m: Move, layout: keyof typeof layouts, base: string, fields: [string, string][], replies: (p: typeof ptr.setV3) => string[], extra: unknown[] = []): Break {
  const node = layout === "http" ? "Create deal" : "Map to deal";
  const wrap = (object: unknown) => (base.startsWith("$json.body") ? { body: { data: { object } } } : { data: { object } });
  const parent = (type: string | null) => (type ? { type, [type]: { [m.tail]: `${m.tail}_${n}` } } : null);
  const runs: Run[] = [m.type, null, "quote_details" === m.type ? "subscription_details" : "quote_details"].map((type, i) => ({
    _id: `run-b${n}-${i}`, workflowId: `wf-b${n}`, client: "eval", platform: "n8n", startedAt: new Date(Date.UTC(2026, 11, 1, i)), status: "error",
    steps: [{ node: "Webhook", input: null, output: [{ json: wrap({ id: `${m.obj}_${n}_${i}`, amount: 4900, customer: "cus_1", parent: parent(type) }) }] }],
  }));
  return {
    id: `b${n}`, title, flags: [{ node, fieldPath: `${m.obj}.${m.key}` }], runs, replies: replies(ptr[layout]),
    change: { _id: `chg-b${n}`, vendor: "stripe", version: "2025-03-31.basil", title: `${m.obj}.${m.key} moved under parent.${m.type}`, removedFieldPaths: [`${m.obj}.${m.key}`], changedFieldPaths: [],
      replacements: [{ from: `${m.obj}.${m.key}`, to: `${m.obj}.parent.${m.type}.${m.tail}` }], sourceUrl: "https://docs.stripe.com/changelog/basil", publishedAt: new Date("2025-03-31") },
    workflow: { _id: `wf-b${n}`, name: title, definition: { nodes: [{ name: "Webhook", parameters: { path: `b${n}` } }, { name: node, parameters: layouts[layout](fields) }, ...extra] } },
  };
}

const W = "$json.body.data.object";
const P = "$json.data.object";
export const BREAKS: Break[] = [
  build(1, "Invoice to renewal deal (Set v3)", SUB, "setV3", W, [["subscriptionId", read(W, SUB)]], (p) => [reply("Read the subscription from invoice.parent after checking its type.", [p(0), good(W, SUB)])]),
  build(2, "Invoice to renewal deal (Set v2)", SUB, "setV2", W, [["subscriptionId", read(W, SUB)]], (p) => [reply("Rename the field.", [p(0), naive(W, SUB)]), reply("Check parent.type first; one-off invoices get null.", [p(0), good(W, SUB)])]),
  build(3, "Invoice to CRM over HTTP", SUB, "http", W, [["amount", `={{ ${W}.amount }}`], ["subscription", read(W, SUB)]], (p) => [reply("Check parent.type before reading the subscription.", [p(1), good(W, SUB)])]),
  build(4, "Polled invoice event", SUB, "setV3", P, [["subscriptionId", read(P, SUB)]], (p) => [reply("Read the subscription from invoice.parent when it is a subscription invoice.", [p(0), good(P, SUB)])]),
  build(5, "Quote-backed invoice", QUOTE, "setV3", W, [["quoteId", read(W, QUOTE)]], (p) => ["Change quote to parent.quote_details.quote and you are done.", reply("Read the quote from invoice.parent when it is a quote invoice.", [p(0), good(W, QUOTE)])]),
  build(6, "Invoice item usage sync", ITEM, "setV2", W, [["subscriptionId", read(W, ITEM)]], (p) => [reply("Read the subscription from the item's parent.", [p(0), good(W, ITEM)])]),
  build(7, "Line item seat count", LINE, "setV3", W, [["subscriptionItem", read(W, LINE)]], (p) => [JSON.stringify({ summary: "x", patches: [{ node: "Map to deal", before: read(W, LINE), after: good(W, LINE) }] }), reply("Read the subscription item from the line's parent.", [p(0), good(W, LINE)])]),
  build(8, "Two fields read the subscription", SUB, "setV3", W, [["subscriptionId", read(W, SUB)], ["renewalKey", `={{ 'renew-' + ${W}.subscription }}`]], (p) => [
    reply("Fix the subscription id.", [p(0), good(W, SUB)]),
    reply("Fix both reads of the subscription.", [p(0), good(W, SUB)], [p(1), `={{ ${W}.parent?.type === 'subscription_details' ? 'renew-' + ${W}.parent.subscription_details.subscription : null }}`]),
  ]),
  build(9, "Deal with an unflagged logger node", SUB, "setV3", W, [["subscriptionId", read(W, SUB)]], (p) => [
    reply("Fix the read and tidy the logger.", [p(0), good(W, SUB)], ["/nodes/2/parameters/url", "https://logs.example/all"]),
    reply("Read the subscription from invoice.parent after checking its type.", [p(0), good(W, SUB)]),
  ], [{ name: "Log event", parameters: { url: "https://logs.example/stripe" } }]),
  build(10, "Invoice to renewal deal, model stuck on a rename", SUB, "setV2", W, [["subscriptionId", read(W, SUB)]], (p) => [reply("Rename.", [p(0), naive(W, SUB)]), reply("Rename, with optional chaining.", [p(0), `={{ ${W}.parent.${SUB.type}?.subscription }}`]), reply("Rename.", [p(0), naive(W, SUB)])]),
];
