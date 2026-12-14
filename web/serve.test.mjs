// The static server (#1): serves the screens at / and by name, types them, refuses paths that
// escape web/, and reports a LAN address for the phone page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { handler, lanAddress } from "./serve.ts";

const get = (base, path) => fetch(base + path).then(async (r) => ({ status: r.status, type: r.headers.get("content-type"), body: await r.text() }));

test("serve.ts serves the screens and refuses traversal", async () => {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const home = await get(base, "/");
    assert.equal(home.status, 200);
    assert.match(home.body, /Mend/);
    const css = await get(base, "/mend.css");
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
