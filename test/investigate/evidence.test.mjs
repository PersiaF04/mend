import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { captureEvidence, persistEvidence } from "../../src/investigate/evidence.ts";

const sample = JSON.parse(await readFile(new URL("./fixtures/evidence-sample.json", import.meta.url), "utf8"));

test("persistEvidence records quote, URL, and screenshot path and attaches evidence", async () => {
  const dir = await mkdtemp(join(tmpdir(), "mend-evidence-"));
  try {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const result = await persistEvidence(
      { _id: sample._id, answer: sample.answer, sourceUrl: sample.sourceUrl, quote: sample.quote },
      dir,
      { captureOptions: { screenshotBytes: pngBytes }, now: () => new Date(sample.evidence.capturedAt) },
    );
    const expectedShot = join(dir, "screenshot.png");
    assert.equal(result.evidence.url, sample.sourceUrl);
    assert.equal(result.evidence.capturedAt, sample.evidence.capturedAt);
    assert.equal(result.evidence.screenshotPath, expectedShot);

    const saved = JSON.parse(await readFile(join(dir, "evidence.json"), "utf8"));
    assert.equal(saved.quote, sample.quote);
    assert.equal(saved.sourceUrl, sample.sourceUrl);
    assert.equal(saved.evidence.screenshotPath, expectedShot);
    assert.deepEqual(new Uint8Array(await readFile(expectedShot)), pngBytes);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("persistEvidence rejects missing or blank quote", async () => {
  const dir = await mkdtemp(join(tmpdir(), "mend-evidence-"));
  try {
    await assert.rejects(() => persistEvidence({ answer: sample.answer, sourceUrl: sample.sourceUrl, quote: "" }, dir), /quote is required/i);
    await assert.rejects(() => persistEvidence({ answer: sample.answer, sourceUrl: sample.sourceUrl, quote: "   " }, dir), /quote is required/i);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("captureEvidence supports caller path, injectable runner, and missing autocua", async () => {
  assert.equal(await captureEvidence(sample.sourceUrl, "/tmp/unused.png", { screenshotPath: sample.evidence.screenshotPath }), sample.evidence.screenshotPath);
  const dir = await mkdtemp(join(tmpdir(), "mend-evidence-"));
  try {
    const calls = [];
    const out = join(dir, "shot.png");
    assert.equal(await captureEvidence(sample.sourceUrl, out, { runner: async (cmd, args) => { calls.push([cmd, ...args]); } }), out);
    assert.deepEqual(calls, [["autocua", "screenshot", sample.sourceUrl, "--out", out]]);
    assert.equal(await captureEvidence(sample.sourceUrl, out, { runner: async () => { throw Object.assign(new Error("no bin"), { code: "ENOENT" }); } }), undefined);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
