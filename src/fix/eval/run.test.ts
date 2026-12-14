import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evaluate, table } from "./run.ts";

test("the recorded eval scores 9/10, and only the stuck-on-a-rename break fails", async () => {
  const scores = await evaluate();
  assert.equal(scores.length, 10);
  assert.deepEqual(scores.filter((s) => !s.passed).map((s) => s.id), ["b10"]);
  assert.deepEqual(scores.filter((s) => s.firstTry).map((s) => s.id), ["b1", "b3", "b4", "b6"]);
  assert.match(scores.find((s) => s.id === "b9")!.attempts[0]!.error!, /\/nodes\/2\/parameters\/url is outside the flagged paths/);
  assert.match(scores.find((s) => s.id === "b8")!.attempts[0]!.error!, /still reads the removed field/);
});

test("docs/AGENT-EVAL.md carries the current table", async () => {
  const doc = readFileSync(new URL("../../../docs/AGENT-EVAL.md", import.meta.url), "utf8");
  const [rate, , ...rows] = table(await evaluate()).split("\n");
  assert.ok(doc.includes(rows.join("\n")), "re-run npm run eval:fix and paste the table");
  const [, pass, first] = /Pass rate: (\S+ \S+); first try: (\S+ \S+)/.exec(rate!)!;
  assert.ok(doc.includes(`**Pass rate: ${pass}**`) && doc.includes(`**${first}** on the first try`));
});
