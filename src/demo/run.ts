/**
 * `npm run demo [-- --offline] [-- --no-atlas]`: reset, seed, warm up, print the checklist,
 * then play the storyline one keypress at a time (q quits).
 */
import { FakeVoyage } from "../adapters/fakes.ts";
import { voyageFromEnv } from "../adapters/voyage.ts";
import { connect } from "../core/db.ts";
import { collections, connect, ensureIndexes } from "../core/db.ts";
import { play, storyline } from "./script.ts";
import { checklist, parseStageArgs, prepareAtlas, stageLanes, type StageStatus } from "./stage.ts";

const opts = parseStageArgs(process.argv.slice(2));
const status: StageStatus = { atlas: "skipped" };
let close = async () => {};

if (opts.atlas) {
  try {
    const { client, db } = await connect(process.env.MONGODB_URI, process.env.MONGODB_DB ?? "mend");
    close = () => client.close();
Object.assign(status, await prepareAtlas(db, voyageFromEnv() ?? new FakeVoyage()));
await ensureIndexes(db);
await reset(db);
const n = await seed(db);
const t = Date.now();
await collections(db).fixes.find({ searchText: /invoice\.subscription/ }).limit(1).toArray(); // warm-up query
Object.assign(status, { atlas: "ok", seeded: n.workflows + n.runs + n.fixes + 1, warmMs: Date.now() - t });
  } catch (err) {
    status.atlas = (err as Error).message;
  }
}

console.log("\nMend stage checklist\n" + checklist(opts, status).join("\n"));

const stdin = process.stdin;
const waitKey = () =>
  new Promise<string>((resolve) => {
    const done = (k: string) => { stdin.off("data", onData); stdin.off("end", onEnd); resolve(k); };
    const onData = (b: Buffer) => done(b.toString() === "\u0003" ? "q" : b.toString());
    const onEnd = () => done("q");
    stdin.once("data", onData).once("end", onEnd);
  });
if (stdin.isTTY) stdin.setRawMode(true);
stdin.resume();
try {
  await play(storyline(stageLanes()), { waitKey, print: (s) => console.log(s) });
} finally {
  stdin.pause();
  if (stdin.isTTY) stdin.setRawMode(false);
  await close();
}
