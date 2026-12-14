import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadStripeBasilFixture } from "../../src/investigate/autocua.ts";
import { buildDisplayTitle, toEvidenceView } from "../../src/investigate/evidence-view.ts";

const sample = JSON.parse(await readFile(new URL("./fixtures/evidence-sample.json", import.meta.url), "utf8"));

test("toEvidenceView shapes a completed InvestigationWithEvidence into web JSON", () => {
  const view = toEvidenceView(sample);
  assert.deepEqual(Object.keys(view).sort(), ["answer", "capturedAt", "displayTitle", "quote", "screenshotPath", "sourceUrl"]);
  assert.equal(view.answer, sample.answer);
  assert.equal(view.sourceUrl, sample.sourceUrl);
  assert.equal(view.quote, sample.quote);
  assert.equal(view.screenshotPath, sample.evidence.screenshotPath);
  assert.equal(view.capturedAt, sample.evidence.capturedAt);
  assert.equal(view.displayTitle, sample.question);
  assert.deepEqual(JSON.parse(JSON.stringify(view)), view);
});

test("toEvidenceView combines an autocua Investigation with an EvidenceBundle and derives displayTitle", () => {
  const inv = loadStripeBasilFixture();
  const bundle = { ...inv, evidence: { url: inv.sourceUrl, capturedAt: "2026-12-14T18:05:00.000Z" } };
  const view = toEvidenceView(inv, bundle);
  assert.equal(view.answer, inv.answer);
  assert.equal(view.sourceUrl, "https://docs.stripe.com/changelog/basil");
  assert.equal(view.quote, inv.quote);
  assert.equal(view.screenshotPath, null);
  assert.equal(view.capturedAt, "2026-12-14T18:05:00.000Z");
  assert.equal(view.displayTitle, "Find what replaced invoice.subscription in Stripe's Basil changelog", "titled by its question (#158)");
});

test("toEvidenceView merges a Core Investigation with a separate EvidenceBundle and custom title", () => {
  const coreInv = { _id: sample._id, question: sample.question, answer: sample.answer, sourceUrl: sample.sourceUrl, via: "recorded", foundAt: new Date(sample.foundAt) };
  const bundle = { answer: sample.answer, sourceUrl: sample.sourceUrl, quote: sample.quote, evidence: sample.evidence };
  const view = toEvidenceView(coreInv, bundle, { displayTitle: "Stripe Basil invoice change" });
  assert.equal(view.displayTitle, "Stripe Basil invoice change");
  assert.equal(view.quote, sample.quote);
  assert.equal(view.screenshotPath, sample.evidence.screenshotPath);
});

test("buildDisplayTitle truncates long titles cleanly", () => {
  const longQ = "find what replaced invoice.subscription across every single Stripe Basil changelog section and migration guide";
  const title = buildDisplayTitle("https://docs.stripe.com/changelog/basil", longQ, { maxTitleLength: 40 });
  assert.ok(title.length <= 40 && title.startsWith("Find what replaced") && title.endsWith("…"));
});

test("toEvidenceView rejects missing evidence, quote, answer, or invalid timestamp/url", () => {
  assert.throws(() => toEvidenceView({ answer: sample.answer, sourceUrl: sample.sourceUrl, quote: sample.quote }), /Evidence is required/);
  assert.throws(() => toEvidenceView({ ...sample, quote: "   " }), /quote is required/i);
  assert.throws(() => toEvidenceView({ ...sample, answer: "" }), /answer is required/i);
  assert.throws(() => toEvidenceView({ ...sample, sourceUrl: "ftp://docs.stripe.com/x" }), /http or https/i);
  assert.throws(() => toEvidenceView({ ...sample, evidence: { ...sample.evidence, capturedAt: "not-a-date" } }), /valid timestamp/i);
});
