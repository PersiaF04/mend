/**
 * `npm run digest`: sends every workspace's due digest (daily ones each run, weekly ones on
 * Mondays UTC). Reads MONGODB_URI (and MONGODB_DB); without RESEND_API_KEY / SLACK_BOT_TOKEN
 * it dry-runs and logs redacted previews. Run it once a day from a scheduler.
 */
import { connect } from "../core/db.ts";
import { sendDueDigests } from "./digest-send.ts";

const { client, db } = await connect(process.env.MONGODB_URI, process.env.MONGODB_DB || "mend");
try {
  const sent = await sendDueDigests(db);
  console.log(JSON.stringify({ level: "info", msg: "digests done", count: sent.length, sent }));
} finally {
  await client.close();
}
