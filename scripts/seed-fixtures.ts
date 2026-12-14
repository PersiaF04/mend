/** Regenerates fixtures/workflows.json from the seeded generator in src/core/fixtures.ts. */
import { writeFileSync } from "node:fs";
import { AGENCY, CLIENTS, workflows } from "../src/core/fixtures.ts";

const out = { agency: { name: AGENCY, clients: [...CLIENTS] }, workflows: workflows() };
for (const [name, data] of Object.entries(out)) {
  writeFileSync(new URL(`../fixtures/${name}.json`, import.meta.url), JSON.stringify(data, null, 2) + "\n");
}
