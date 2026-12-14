/**
 * `npm run changelog`: adds VERSION's section to CHANGELOG.md from the commits since the last tag.
 * `node src/release/cli.ts notes <version>`: prints that version's notes (the release workflow uses it).
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { addSection, releaseNotes, sectionNotes } from "./notes.ts";

const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();
const [cmd, arg] = process.argv.slice(2);
const changelog = readFileSync("CHANGELOG.md", "utf8");

if (cmd === "notes") {
  const notes = sectionNotes(changelog, arg ?? "");
  if (!notes) {
    console.error(`CHANGELOG.md has no section for ${arg}; run npm run changelog in the release-prep PR`);
    process.exit(1);
  }
  process.stdout.write(notes);
} else {
  const version = readFileSync("VERSION", "utf8").trim();
  let prev = "";
  try { prev = git("describe", "--tags", "--abbrev=0", "--match", "v*"); } catch { /* first release */ }
  const subjects = git("log", "--no-merges", "--format=%s", ...(prev ? [`${prev}..HEAD`] : [])).split("\n").filter(Boolean);
  writeFileSync("CHANGELOG.md", addSection(changelog, version, new Date().toISOString().slice(0, 10), releaseNotes(subjects)));
  console.log(`CHANGELOG.md: [${version}] from ${subjects.length} commits${prev ? ` since ${prev}` : ""}`);
}
