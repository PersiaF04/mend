import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const demo = readFileSync(new URL("../../docs/DEMO.md", import.meta.url), "utf8");
const secs = (t: string) => Number(t.split(":")[0]) * 60 + Number(t.split(":")[1]);

test("DEMO.md: the beats run back to back and end at 3:00", () => {
  const beats = [...demo.matchAll(/^\| (\d:\d\d)–(\d:\d\d) \| .+ \| "(.+)" \|$/gm)].map((m) => [secs(m[1]!), secs(m[2]!), m[3]!] as const);
  assert.ok(beats.length >= 8, `found ${beats.length} beats`);
  assert.equal(beats[0]![0], 0);
  beats.forEach(([from, to], i) => {
    assert.ok(to > from, `beat ${i + 1} has a length`);
    if (i) assert.equal(from, beats[i - 1]![1], `beat ${i + 1} starts where beat ${i} ends`);
  });
  assert.equal(beats.at(-1)![1], 180);
});

test("DEMO.md: a fallback for no wifi, Atlas down and LLM down, and the numbers match the storyline", () => {
  for (const f of ["| No wifi |", "| Atlas down |", "| LLM down", "--offline --no-atlas", "demo:reset -- --yes"]) assert.ok(demo.includes(f), f);
  for (const n of ["41 of 50", "50 of 50", "Seven workflows", "90 seconds"]) assert.ok(demo.includes(n), n);
});
