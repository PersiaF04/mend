/**
 * Mend's API server: `node src/server/main.ts`.
 * Env: PORT (3000), MONGODB_URI, MONGODB_DB (mend), MEND_TRIGGER_TOKEN (unset keeps
 * shipping closed), CORS_ORIGIN (*), MEND_SEED_FIXTURE=1 seeds the Basil blast-radius workflows.
 */
import { createServer } from "node:http";
import { collections, connect, ensureIndexes } from "../core/db.ts";
import { analyzeChange, blastRadius } from "../impact/analyze.ts";
import { WORKFLOWS } from "../impact/fixture.ts";
import { versionLine } from "../version.ts";
import { createHandler } from "./app.ts";
import { jsonLog as log } from "./log.ts";
import { EventHub } from "./sse.ts";
import { mongoStore } from "./store.ts";
import { watchStages } from "./streams.ts";

const env = process.env;
console.log(versionLine());

const { client, db } = await connect(env.MONGODB_URI, env.MONGODB_DB ?? "mend");
const indexes = await ensureIndexes(db);
if (!indexes.search) log("warn", "no Atlas Search on this server; hybrid search falls back", { reason: indexes.reason });
if (env.MEND_SEED_FIXTURE === "1") {
  const { workflows } = collections(db);
  await workflows.bulkWrite(WORKFLOWS.map((w) => ({ replaceOne: { filter: { _id: w._id }, replacement: w, upsert: true } })));
  log("info", "seeded fixture workflows", { count: WORKFLOWS.length });
}

const hub = new EventHub();
const stream = watchStages(db, {
  hub,
  log,
  async onChange(change) {
    const impacts = await analyzeChange(db, change);
    log("info", "impacts flagged", { changeId: change._id, ...blastRadius(impacts) });
  },
});

const triggerToken = env.MEND_TRIGGER_TOKEN || undefined;
if (!triggerToken) log("warn", "MEND_TRIGGER_TOKEN unset: shipping changes over HTTP is closed");
const server = createServer(createHandler({ store: mongoStore(db), hub, triggerToken, corsOrigin: env.CORS_ORIGIN, log }));
const port = Number(env.PORT ?? 3000);
server.listen(port, () => log("info", "listening", { port }));

async function shutdown(signal: string): Promise<void> {
  log("info", "shutting down", { signal });
  server.closeAllConnections();
  server.close();
  await stream.close().catch(() => {});
  await client.close();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
