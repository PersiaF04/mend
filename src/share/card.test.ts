import { test } from "node:test";
import assert from "node:assert/strict";
import { CARD, cardTree, renderCardSvg, type ProvenCard } from "./card.ts";

const card: ProvenCard = {
  client: "Acme Gym",
  workflow: "Send invoice <script>",
  summary: "Read the subscription from invoice.parent.subscription_details after checking invoice.parent.type",
  replayed: 50,
  passed: 50,
  approvedBy: "Priya Shah",
  approvedAt: new Date("2026-12-14T10:00:00Z"),
};
const texts = (n: unknown): string[] => {
  if (typeof n === "string") return [n];
  if (Array.isArray(n)) return n.flatMap(texts);
  return n && typeof n === "object" ? texts((n as { props: { children?: unknown } }).props.children) : [];
};

test("the card says what was proven, by whom, and clips long text", () => {
  const t = texts(cardTree({ ...card, workflow: "w".repeat(200) }));
  assert.ok(t.includes("FIX PROVEN"));
  assert.ok(t.includes("50/50 recorded runs passed"));
  assert.ok(t.includes("Approved by Priya Shah, 14 Dec 2026"));
  assert.ok(t.some((s) => s.length === 48 && s.endsWith("…")), "workflow clipped to 48");
  assert.ok(texts(cardTree({ ...card, passed: 41 })).includes("FIX NOT PROVEN"));
});

test("satori renders a 1200x630 SVG with the text as paths", async () => {
  const svg = await renderCardSvg(card);
  assert.match(svg, /^<svg[^>]+width="1200"[^>]+height="630"/);
  assert.equal(CARD.width, 1200);
  assert.ok(svg.includes("<path"), "glyphs drawn as paths");
  assert.ok(!svg.includes("<script"), "no markup from the data");
});
