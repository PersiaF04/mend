import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { RemoteInvestigationError, findReplacementFieldPath, investigateRemote } from "./remote.ts";

const BASIL = JSON.parse(readFileSync(new URL("../../fixtures/investigate/stripe-basil.json", import.meta.url), "utf8"));
const ENV = { AUTOCUA_URL: "https://worker.example/", AUTOCUA_TOKEN: "t0k" };
const INPUT = { task: "What replaced invoice.subscription in the Stripe API?", url: "https://docs.stripe.com/changelog", fieldPath: "invoice.subscription", failureId: "f-1" };

function fakeFetch(status: number, body: unknown, calls: { url: string; init: RequestInit }[] = []): typeof fetch {
  return (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

const rejects = (p: Promise<unknown>, reason: string) =>
  assert.rejects(p, (e: unknown) => e instanceof RemoteInvestigationError && e.reason === reason && !e.message.includes("t0k"));

test("investigateRemote posts the crawl once with the bearer token and maps the answer", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const inv = await investigateRemote(INPUT, { env: ENV, fetch: fakeFetch(200, BASIL, calls) });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.url, "https://worker.example/crawl");
  assert.equal((calls[0]!.init.headers as Record<string, string>).authorization, "Bearer t0k");
  assert.deepEqual(JSON.parse(String(calls[0]!.init.body)), { task: INPUT.task, url: INPUT.url });
  assert.equal(inv.via, "autocua");
  assert.equal(inv.failureId, "f-1");
  assert.equal(inv.sourceUrl, "https://docs.stripe.com/changelog/basil");
  assert.equal(inv.replacementFieldPath, "invoice.parent.subscription_details.subscription");
  assert.match(inv.quote, /subscription field from the Invoice object/);
});

test("sourceUrl is the last visited page on the changelog's host", async () => {
  const body = { ...BASIL, url_visited: ["https://docs.stripe.com/changelog/basil", "https://evil.example/x"] };
  const inv = await investigateRemote(INPUT, { env: ENV, fetch: fakeFetch(200, body) });
  assert.equal(inv.sourceUrl, "https://docs.stripe.com/changelog/basil");
  const none = await investigateRemote(INPUT, { env: ENV, fetch: fakeFetch(200, { ...BASIL, url_visited: [] }) });
  assert.equal(none.sourceUrl, INPUT.url);
});

test("investigateRemote fails with a reason and never leaks the token", async () => {
  await rejects(investigateRemote(INPUT, { env: {}, fetch: fakeFetch(200, BASIL) }), "unset");
  await rejects(investigateRemote(INPUT, { env: ENV, fetch: fakeFetch(503, { error: "autocua environment missing" }) }), "http");
  await rejects(investigateRemote(INPUT, { env: ENV, fetch: fakeFetch(422, { ok: false, answer: null, url_visited: [], steps: 3, duration_s: 9, error: "gave up" }) }), "failed");
  await rejects(investigateRemote(INPUT, { env: ENV, fetch: fakeFetch(200, { nope: 1 }) }), "parse");
  const down = (async () => { throw new TypeError("fetch failed"); }) as typeof fetch;
  await rejects(investigateRemote(INPUT, { env: ENV, fetch: down }), "network");
  // AbortSignal.timeout's timer is unref'd, so the hang holds a ref'd timer until the abort fires.
  const hang = ((_u: string, init: RequestInit) => new Promise((_r, reject) => {
    const keep = setTimeout(() => {}, 5_000);
    init.signal!.addEventListener("abort", () => { clearTimeout(keep); reject(init.signal!.reason); });
  })) as typeof fetch;
  await rejects(investigateRemote(INPUT, { env: ENV, fetch: hang, timeoutMs: 20 }), "timeout");
});

test("findReplacementFieldPath skips the broken field and hostnames", () => {
  assert.equal(findReplacementFieldPath("customer.email moved to customer.contact.email (see docs.stripe.com)", "customer.email"), "customer.contact.email");
  assert.equal(findReplacementFieldPath("Nothing changed on https://docs.stripe.com/changelog.", "invoice.subscription"), undefined);
  assert.equal(findReplacementFieldPath("See the Node.js notes, e.g. the guide.", "invoice.subscription"), undefined);
});
