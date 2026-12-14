import assert from "node:assert/strict";
import { test } from "node:test";
import { addSection, hasSection, releaseNotes, sectionNotes } from "./notes.ts";

const HEAD = "# Changelog\n\nIntro.\n\n## [Unreleased]\n";

test("groups subjects and puts a breaking change only under Breaking", () => {
  const notes = releaseNotes(["feat(web)!: new routes", "feat(memory): hybrid search", "fix: seed order", "docs(readme): rewrite", "Merge branch x"]);
  assert.equal(notes, "### Breaking\n\n- **web:** new routes\n\n### Added\n\n- **memory:** hybrid search\n\n### Fixed\n\n- seed order\n\n### Changed\n\n- **readme:** rewrite\n");
  assert.equal(releaseNotes([]), "No notable changes.\n");
});

test("adds the section under Unreleased once, and reads it back", () => {
  const once = addSection(HEAD, "0.1.0", "2026-12-15", "### Added\n\n- x\n");
  assert.equal(once, "# Changelog\n\nIntro.\n\n## [Unreleased]\n\n## [0.1.0] - 2026-12-15\n\n### Added\n\n- x\n");
  assert.equal(addSection(once, "0.1.0", "2026-12-16", "other"), once);
  assert.ok(hasSection(once, "0.1.0") && !hasSection(once, "0.1"));
  const twice = addSection(once, "0.2.0", "2027-01-01", "### Fixed\n\n- y");
  assert.equal(sectionNotes(twice, "0.2.0"), "### Fixed\n\n- y\n");
  assert.equal(sectionNotes(twice, "0.1.0"), "### Added\n\n- x\n");
  assert.equal(sectionNotes(twice, "9.9.9"), undefined);
});

// Regression for #266: the release must not depend on pushing to main, which the ruleset declines.
test("the release workflow never pushes to main", async () => {
  const { readFile } = await import("node:fs/promises");
  const wf = await readFile(new URL("../../.github/workflows/release.yml", import.meta.url), "utf8");
  assert.doesNotMatch(wf, /git push/);
  assert.match(wf, /src\/release\/cli\.ts notes/);
});

test("throws without an Unreleased heading", () => {
  assert.throws(() => addSection("# Changelog\n", "0.1.0", "d", "n"), /Unreleased/);
});
