/**
 * `npm run report [-- --client "Acme Gym"] [--out report.html]`: builds the client proof report
 * from Atlas (MONGODB_URI) and writes a printable HTML page.
 */
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { connect } from "../core/db.ts";
import { renderReportHtml } from "./html.ts";
import { loadReportData } from "./load.ts";
import { buildReport } from "./report.ts";

const { values } = parseArgs({ options: { client: { type: "string" }, out: { type: "string", default: "report.html" }, agency: { type: "string" } } });
const { client, db } = await connect();
try {
  const report = buildReport(await loadReportData(db, values.client), values.client);
  await writeFile(values.out, renderReportHtml(report, values.agency));
  console.log(`${values.out}: ${report.runsWatched} runs, ${report.breaksCaughtBefore} caught early, ${report.badRecordsAfterFix} bad records after fix`);
} finally {
  await client.close();
}
