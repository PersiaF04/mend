/** Regenerates fixtures/*.json from the seeded generator in src/core/fixtures-runs.ts. */
import { writeFileSync } from "node:fs";
import { generateFixtures } from "../src/core/fixtures-runs.ts";

for (const [name, data] of Object.entries(generateFixtures())) {
  writeFileSync(new URL(`../fixtures/${name}.json`, import.meta.url), JSON.stringify(data, null, 2) + "\n");
}
