/**
 * Release notes from Conventional Commit subjects, and the CHANGELOG section that carries them.
 * `npm run changelog` adds the section for VERSION to CHANGELOG.md in the release-prep PR, because
 * main's ruleset declines pushes from CI; the release workflow then publishes the same notes.
 */
const SECTIONS: [string, RegExp][] = [
  ["Breaking", /^[a-z]+(\([^)]*\))?!: /],
  ["Added", /^feat(\([^)]*\))?: /],
  ["Fixed", /^fix(\([^)]*\))?: /],
  ["Changed", /^(refactor|perf|docs|chore|ci|build|test|style)(\([^)]*\))?: /],
];

const bullet = (s: string) => `- ${s.replace(/^[a-z]+\(([^)]*)\)!?: /, "**$1:** ").replace(/^[a-z]+!?: /, "")}`;

/** Groups commit subjects into Breaking, Added, Fixed and Changed; a breaking change is listed only there. */
export function releaseNotes(subjects: readonly string[]): string {
  const out: string[] = [];
  const used = new Set<string>();
  for (const [title, re] of SECTIONS) {
    const lines = subjects.filter((s) => re.test(s) && !used.has(s));
    lines.forEach((s) => used.add(s));
    if (lines.length) out.push(`### ${title}`, "", ...lines.map(bullet), "");
  }
  return out.length ? out.join("\n") : "No notable changes.\n";
}

export const hasSection = (changelog: string, version: string) =>
  changelog.split("\n").some((l) => l.startsWith(`## [${version}]`));

/** Inserts `## [version] - date` and its notes under `## [Unreleased]`; unchanged if the section exists. */
export function addSection(changelog: string, version: string, date: string, notes: string): string {
  if (hasSection(changelog, version)) return changelog;
  const marker = "## [Unreleased]";
  const at = changelog.indexOf(marker);
  if (at < 0) throw new Error(`CHANGELOG.md has no "${marker}" heading`);
  const end = at + marker.length;
  const rest = changelog.slice(end).replace(/^\n+/, "");
  return `${changelog.slice(0, end)}\n\n## [${version}] - ${date}\n\n${notes.trimEnd()}\n\n${rest}`.trimEnd() + "\n";
}

/** The notes for `version` as written in the changelog, without its heading. */
export function sectionNotes(changelog: string, version: string): string | undefined {
  const lines = changelog.split("\n");
  const start = lines.findIndex((l) => l.startsWith(`## [${version}]`));
  if (start < 0) return undefined;
  const next = lines.findIndex((l, i) => i > start && l.startsWith("## ["));
  return lines.slice(start + 1, next < 0 ? undefined : next).join("\n").trim() + "\n";
}
