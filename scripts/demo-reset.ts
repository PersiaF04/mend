/** npm run demo:reset -- --yes: restores the demo workspace in MONGODB_URI to the pre-show state (#351). */
import { FakeVoyage } from "../src/adapters/fakes.ts";
import { voyageFromEnv } from "../src/adapters/voyage.ts";
import { connect } from "../src/core/db.ts";
import { confirmed, resetDemo } from "../src/demo/reset.ts";

if (!confirmed(process.argv)) {
  console.error("demo:reset clears the demo workspace's impacts, proofs and approvals. Run: npm run demo:reset -- --yes");
  process.exit(2);
}
const { client, db } = await connect(process.env.MONGODB_URI, process.env.MONGODB_DB ?? "mend");
try {
  const r = await resetDemo(db, voyageFromEnv() ?? new FakeVoyage());
  console.log(`demo reset in ${r.ms} ms: ${r.workflows} workflows, ${r.runs} runs, ${r.fixes} fixes, cleared ${r.cleared} docs, search ${r.searchable ? "ready" : "NOT ready"}`);
  if (r.ms > 10_000 || !r.searchable) process.exitCode = 1;
} finally {
  await client.close();
}
