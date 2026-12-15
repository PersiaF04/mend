import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

// The product, auth and route-owning layers sit below the server: importing src/server
// from them made an import cycle through src/server/routes/product.ts (#293). Test helpers may.
test("src/product, src/auth, src/notify and src/scan never import src/server, subfolders included", () => {
  const offenders: string[] = [];
  for (const dir of ["product", "auth", "notify", "scan"]) {
    const base = new URL(`../${dir}/`, import.meta.url);
    for (const name of readdirSync(base, { recursive: true }) as string[]) {
      if (!name.endsWith(".ts") || name.endsWith(".test.ts") || /(^|\/)testkit\.ts$/.test(name)) continue;
      if (/from "(\.\.\/)+server\//.test(readFileSync(new URL(name, base), "utf8"))) offenders.push(`src/${dir}/${name}`);
    }
  }
  assert.deepEqual(offenders, []);
});
