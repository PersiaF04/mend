import { test } from "node:test";
import assert from "node:assert/strict";
import { renderStatus } from "../../test/e2e/harness.ts";
import { main, parseStatus, render } from "./check.ts";

test("reads the storyline's STATUS.md back as pass, fail and pending lines", () => {
  const md = renderStatus([
    { title: "Ship the Basil change", status: "pass" },
    { title: "Naive rename: 41/50", status: "fail", note: "42 !== 41" },
    { title: "Flywheel", status: "pending", note: "pending: waiting on the approve step" },
  ]);
  assert.deepEqual(parseStatus(md), [
    { mark: "pass", title: "Ship the Basil change" },
    { mark: "fail", title: "Naive rename: 41/50", note: "42 !== 41" },
    { mark: "pending", title: "Flywheel", note: "pending: waiting on the approve step" },
  ]);
});

test("READY only when every step passes", () => {
  assert.match(render([{ mark: "pass", title: "a" }, { mark: "pass", title: "b" }], "http://x"), /READY: 2\/2 steps pass/);
  const out = render([{ mark: "pass", title: "a" }, { mark: "fail", title: "b", note: "why" }], "http://x");
  assert.match(out, /NOT READY: 1\/2/);
  assert.match(out, /\[FAIL\] b\n\s+why/);
});

test("exits 2 with a plain message when no server answers", async () => {
  const logs: string[] = [];
  const log = console.log;
  console.log = (s: string) => void logs.push(s);
  try {
    assert.equal(await main(["http://127.0.0.1:9"], {}), 2);
  } finally {
    console.log = log;
  }
  assert.match(logs.join("\n"), /no Mend server answering at http:\/\/127\.0\.0\.1:9/);
});
