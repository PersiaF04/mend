/** npm run seed: loads the demo world into MONGODB_URI. Embeds with Voyage when VOYAGE_API_KEY is set, else FakeVoyage. */
import { FakeVoyage } from "../src/adapters/fakes.ts";
import { voyageFromEnv } from "../src/adapters/voyage.ts";
import { connect } from "../src/core/db.ts";
import { seed } from "../src/core/seed.ts";
import { seedHistory } from "../src/history/seed.ts";
import { DEMO_WORKSPACE_ID } from "../src/product/demo.ts";

const real = voyageFromEnv();
const { client, db } = await connect();
try {
  const result = await seed(db, real ?? new FakeVoyage());
  const history = await seedHistory(db, DEMO_WORKSPACE_ID, new Date(), { reset: true });
  console.log(`seeded ${db.databaseName}:`, { ...result, embeddings: real ? "voyage" : "fake", historyDays: history.runDays });
} finally {
  await client.close();
}
