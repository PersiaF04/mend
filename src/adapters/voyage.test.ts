import { test } from "node:test";
import assert from "node:assert/strict";
import { VOYAGE_DIMS, VoyageEmbedder, voyageFromEnv } from "./voyage.ts";

const vec = (x: number) => Array(VOYAGE_DIMS).fill(x);

function fakeFetch(reply: (url: string, init: RequestInit) => Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return reply(url, init);
  }) as unknown as typeof fetch;
  return { f, calls };
}

test("posts to the Atlas endpoint with the key and voyage-3.5", async () => {
  const { f, calls } = fakeFetch(() =>
    Response.json({ data: [{ index: 1, embedding: vec(2) }, { index: 0, embedding: vec(1) }] }),
  );
  const out = await new VoyageEmbedder({ apiKey: "k", fetch: f }).embed(["a", "b"], "query");
  assert.equal(calls[0].url, "https://ai.mongodb.com/v1/embeddings");
  assert.equal((calls[0].init.headers as Record<string, string>).authorization, "Bearer k");
  assert.deepEqual(JSON.parse(calls[0].init.body as string), {
    input: ["a", "b"],
    model: "voyage-3.5",
    input_type: "query",
    output_dimension: 1024,
  });
  assert.equal(out[0][0], 1, "sorted back into input order");
  assert.equal(out[1][0], 2);
});

test("honours VOYAGE_BASE_URL and trims a trailing slash", async () => {
  const { f, calls } = fakeFetch(() => Response.json({ data: [{ index: 0, embedding: vec(0) }] }));
  await new VoyageEmbedder({ apiKey: "k", baseUrl: "http://x/v1/", fetch: f }).embed(["a"]);
  assert.equal(calls[0].url, "http://x/v1/embeddings");
});

test("throws on an HTTP error or the wrong dimensions", async () => {
  const err = fakeFetch(() => new Response("bad key", { status: 401 }));
  await assert.rejects(new VoyageEmbedder({ apiKey: "k", fetch: err.f }).embed(["a"]), /401 bad key/);
  const short = fakeFetch(() => Response.json({ data: [{ index: 0, embedding: [1, 2] }] }));
  await assert.rejects(new VoyageEmbedder({ apiKey: "k", fetch: short.f }).embed(["a"]), /1024 dims/);
});

test("switches on only when VOYAGE_API_KEY is set", () => {
  assert.equal(voyageFromEnv({}), undefined);
  assert.ok(voyageFromEnv({ VOYAGE_API_KEY: "k" }) instanceof VoyageEmbedder);
});

test("a stalled endpoint aborts after timeoutMs instead of hanging (#160)", async () => {
  // Holds the event loop open the way a real stalled socket does; only the abort ends it.
  const hang = (async (_url: string, init: RequestInit) => new Promise((_, reject) => {
    const socket = setTimeout(() => reject(new Error("never aborted")), 5_000);
    init.signal!.addEventListener("abort", () => { clearTimeout(socket); reject(init.signal!.reason); });
  })) as unknown as typeof fetch;
  const started = Date.now();
  await assert.rejects(new VoyageEmbedder({ apiKey: "k", fetch: hang, timeoutMs: 20 }).embed(["a"]), /TimeoutError|timed out|aborted/i);
  assert.ok(Date.now() - started < 2_000);
});

/** Replies with one vector per input text, whose first value is the text's length. */
const echo = () =>
  fakeFetch((_u, init) => {
    const input = JSON.parse(init.body as string).input as string[];
    return Response.json({ data: input.map((t, index) => ({ index, embedding: vec(t.length) })) });
  });

test("batches large inputs and keeps the output in input order", async () => {
  const { f, calls } = echo();
  const texts = Array.from({ length: 300 }, (_, i) => "x".repeat(i + 1));
  const out = await new VoyageEmbedder({ apiKey: "k", fetch: f, batchSize: 128 }).embed(texts);
  assert.deepEqual(calls.map((c) => JSON.parse(c.init.body as string).input.length), [128, 128, 44]);
  assert.deepEqual(out.map((v) => v[0]), texts.map((t) => t.length));
});

test("sends each distinct text once and serves repeats from the content-hash cache", async () => {
  const { f, calls } = echo();
  const v = new VoyageEmbedder({ apiKey: "k", fetch: f });
  const first = await v.embed(["ab", "abc", "ab"]);
  assert.deepEqual(first.map((x) => x[0]), [2, 3, 2]);
  assert.deepEqual(JSON.parse(calls[0]!.init.body as string).input, ["ab", "abc"]);
  await v.embed(["abc", "ab"]);
  assert.equal(calls.length, 1, "all cached");
  await v.embed(["ab"], "query");
  assert.equal(calls.length, 2, "query and document vectors are cached apart");
  assert.equal(v.sent, 3);
});

test("evicts the least recently used vector, and cacheSize 0 turns caching off", async () => {
  const { f, calls } = echo();
  const v = new VoyageEmbedder({ apiKey: "k", fetch: f, cacheSize: 2 });
  await v.embed(["a", "b"]);
  await v.embed(["a"]); // a is now most recent
  await v.embed(["c"]); // evicts b
  await v.embed(["a"]);
  assert.equal(calls.length, 2);
  await v.embed(["b"]);
  assert.equal(calls.length, 3);
  const off = echo();
  const none = new VoyageEmbedder({ apiKey: "k", fetch: off.f, cacheSize: 0 });
  await none.embed(["a"]);
  await none.embed(["a"]);
  assert.equal(off.calls.length, 2);
});
