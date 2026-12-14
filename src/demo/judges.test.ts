import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEADLINES } from "../vendors/deadlines.ts";

const judges = readFileSync(new URL("../../docs/JUDGES.md", import.meta.url), "utf8");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

test("JUDGES.md: every why-now date is a known deadline for that vendor", () => {
  const rows = [...judges.matchAll(/^\| (\d{1,2}) (\w{3}) (\d{4}) \| (\w+) \|/gm)];
  assert.equal(rows.length, 4);
  for (const [, d, m, y, vendor] of rows) {
    const iso = `${y}-${String(MONTHS.indexOf(m!) + 1).padStart(2, "0")}-${d!.padStart(2, "0")}`;
    assert.ok(DEADLINES.some((x) => x.vendor === vendor && x.deadline === iso), `${vendor} ${iso} is in src/vendors/deadlines.ts`);
  }
});

test("JUDGES.md: covers each MongoDB feature on the demo path, and the honest autoEmbed status", () => {
  for (const f of ["$rankFusion", "scoreDetails", "autoEmbed", "Change streams", "Time-series", "MongoDBSaver", "interrupt()"]) assert.ok(judges.includes(f), f);
  assert.ok(judges.includes("src/memory/probe-autoembed.ts"));
});
