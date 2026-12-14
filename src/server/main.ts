/**
 * Mend's API server: `node src/server/main.ts`.
 * Env: PORT (3000), MONGODB_URI, MONGODB_DB (mend), MEND_TRIGGER_TOKEN (unset keeps
 * shipping closed), CORS_ORIGIN (*). The server never seeds: it reads what `npm run seed` wrote (#162).
 */
import { createServer } from "node:http";
import { connect, ensureIndexes } from "../core/db.ts";
import { versionLine } from "../version.ts";
import { createHandler } from "./app.ts";
import { jsonLog as log } from "./log.ts";
import { EventHub } from "./sse.ts";
import { productRouter } from "./routes/product.ts";
import { mongoStore } from "./store.ts";
import { watchStages } from "./streams.ts";
import { wire } from "./wire.ts";

const env = process.env;
console.log(versionLine());

const dbName = env.MONGODB_DB ?? "mend";
const { client, db } = await connect(env.MONGODB_URI, dbName);
const indexes = await ensureIndexes(db);
if (!indexes.search) log("warn", "no Atlas Search on this server; hybrid search falls back", { reason: indexes.reason });
if (!(await db.collection("workflows").estimatedDocumentCount())) log("warn", "no workflows in this database: run `npm run seed` first");

const hub = new EventHub();
const wired = await wire(db, { uri: env.MONGODB_URI, dbName, log });
// A shipped change → impacts → memory match → fix and proof → parked for approval.
const stream = watchStages(db, { hub, log, onChange: async (change) => void (await wired.orchestrator.onChange(change)) });

const triggerToken = env.MEND_TRIGGER_TOKEN || undefined;
if (!triggerToken) log("warn", "MEND_TRIGGER_TOKEN unset: shipping changes over HTTP is closed");
const server = createServer(createHandler({ store: mongoStore(db), hub, triggerToken, corsOrigin: env.CORS_ORIGIN, log, services: wired.services, product: productRouter({ db }) }));
const port = Number(env.PORT ?? 3000);
server.listen(port, () => log("info", "listening", { port }));

async function shutdown(signal: string): Promise<void> {
  log("info", "shutting down", { signal });
  server.closeAllConnections();
  server.close();
  await stream.close().catch(() => {});
  await wired.close();
  await client.close();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
