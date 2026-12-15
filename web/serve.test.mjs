// The static server (#1): serves the built app (web/dist; build first) at / and at every React
// route, types its assets, refuses paths that escape dist/, and reports a LAN address for the phone page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { lanAddress, makeHandler } from "./serve.ts";

const handler = makeHandler();

const get = (base, path) => fetch(base + path).then(async (r) => ({ status: r.status, type: r.headers.get("content-type"), body: await r.text() }));

test("serve.ts serves the screens and refuses traversal", async () => {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const home = await get(base, "/");
    assert.equal(home.status, 200);
    assert.match(home.body, /Mend/);
    const ship = await get(base, "/ship");
    assert.equal(ship.status, 200);
    assert.equal(ship.body, home.body, "React routes get the app shell");
    const cssHref = /href="(\/assets\/[^"]+\.css)"/.exec(home.body)?.[1];
    assert.ok(cssHref, "the shell links its built stylesheet");
    const css = await get(base, cssHref);
    assert.equal(css.status, 200);
    assert.match(css.type, /text\/css/);
    // traversal can never escape web/: normalize() collapses .. inside the root and the
    // startsWith guard refuses anything left over - either way no outside file is served.
    const traversal = await get(base, "/%2e%2e/package.json");
    assert.notEqual(traversal.status, 200);
    assert.doesNotMatch(traversal.body, /devDependencies/);
    assert.equal((await get(base, "/missing.html")).status, 404);
  } finally {
    server.close();
  }
});

test("lanAddress returns an http URL on the given port", () => {
  assert.match(lanAddress(8020), /^http:\/\/[\d.]+:8020$|^http:\/\/localhost:8020$/);
});

test("/api/* proxies to MEND_API_URL and injects the trigger token on POST", async () => {
  let seen = {};
  const upstream = createServer((req, res) => {
    if (req.url === "/api/events") {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end("event: flagged\ndata: {}\n\n");
      return;
    }
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      seen = { auth: req.headers.authorization, body: raw };
      res.writeHead(202, { "content-type": "application/json" }).end('{"id":"c1"}');
    });
  });
  await new Promise((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  const apiBase = `http://127.0.0.1:${upstream.address().port}`;
  const front = createServer(makeHandler({ apiBase, triggerToken: "sekrit" }));
  await new Promise((resolve) => front.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${front.address().port}`;
  try {
    const post = await fetch(`${base}/api/changes`, { method: "POST", body: '{"vendor":"stripe"}' });
    assert.equal(post.status, 202);
    assert.equal(seen.auth, "Bearer sekrit");
    assert.equal(seen.body, '{"vendor":"stripe"}');
    const sse = await fetch(`${base}/api/events`);
    assert.equal(sse.status, 200);
    assert.match(await sse.text(), /event: flagged/);
    const off = createServer(makeHandler({ apiBase: "", triggerToken: "" }));
    await new Promise((resolve) => off.listen(0, "127.0.0.1", resolve));
    const miss = await fetch(`http://127.0.0.1:${off.address().port}/api/impacts`);
    assert.equal(miss.status, 502);
    off.close();
  } finally {
    front.close();
    upstream.close();
  }
});
