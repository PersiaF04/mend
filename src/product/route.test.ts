import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

// The product and auth layers sit below the server: importing src/server from them
// made an import cycle through src/server/routes/product.ts (#293). Test helpers may.
test("src/product and src/auth never import src/server", () => {
  const offenders: string[] = [];
  for (const dir of ["product", "auth"]) {
    const base = new URL(`../${dir}/`, import.meta.url);
    for (const name of readdirSync(base)) {
      if (!name.endsWith(".ts") || name.endsWith(".test.ts") || name === "testkit.ts") continue;
      if (/from "\.\.\/server\//.test(readFileSync(new URL(name, base), "utf8"))) offenders.push(`src/${dir}/${name}`);
    }
  }
  assert.deepEqual(offenders, []);
});
