import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { generate, stale } from "./index.ts";
import { spliceReadme } from "./readme.ts";

test("generated diagrams match architecture.yaml", () => {
  assert.deepEqual(stale(), [], "run `npm run diagrams` and commit the result");
});

test("the overview is hand-drawn: Virgil text, rough strokes, one band per layer", () => {
  const scene = JSON.parse(generate()["overview.excalidraw"]);
  const texts = scene.elements.filter((e: { type: string }) => e.type === "text");
  assert.ok(texts.every((t: { fontFamily: number }) => t.fontFamily === 1), "Virgil is fontFamily 1");
  assert.ok(scene.elements.every((e: { roughness: number }) => e.roughness >= 1 && e.roughness <= 2));
  const bands = texts.filter((t: { id: string }) => /^band-\d-label$/.test(t.id)).map((t: { text: string }) => t.text.replace("\n", " "));
  assert.deepEqual(bands, ["People", "Sources", "Mend core", "MongoDB Atlas"]);
});

test("the README's Architecture section is replaced and nothing else", () => {
  const readme = "# Mend\n\nintro\n\n## Architecture\n\nold picture\n\n## License\n\nMIT\n";
  assert.equal(spliceReadme(readme, "## Architecture\n\nnew\n\n"), "# Mend\n\nintro\n\n## Architecture\n\nnew\n\n## License\n\nMIT\n");
  assert.throws(() => spliceReadme("# Mend\n", "x"), /no ## Architecture/);
});

test("overview.svg was rendered from the current overview.excalidraw", () => {
  const scene = generate()["overview.excalidraw"];
  const svg = readFileSync(new URL("../../docs/architecture/overview.svg", import.meta.url), "utf8");
  const want = `sha256:${createHash("sha256").update(scene).digest("hex")}`;
  assert.ok(svg.startsWith(`<!-- overview.excalidraw ${want} -->`), "run `npm run diagrams -- --svg` (or commit the overview-svg artifact) and commit overview.svg");
});
