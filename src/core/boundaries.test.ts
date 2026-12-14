import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const SRC = new URL("../", import.meta.url);
const files = (readdirSync(SRC, { recursive: true }) as string[]).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
const read = (f: string) => readFileSync(new URL(f, SRC), "utf8");

// ADR 1: collections are named only in the db modules, so every handle is typed (#294).
test("no collection is opened by a string literal outside the db modules", () => {
  const hits = files.filter((f) => !/(^|\/)db\.ts$/.test(f) && /\.collection(<[^>]*>)?\("/.test(read(f)));
  assert.deepEqual(hits, []);
});

// src/core is the contract: it imports nothing from the layers built on it (#294).
test("src/core imports no other src layer", () => {
  const hits = files.filter((f) => f.startsWith("core/") && /from "\.\.\/(?!core\/)[\w-]+\//.test(read(f)));
  assert.deepEqual(hits, []);
});
