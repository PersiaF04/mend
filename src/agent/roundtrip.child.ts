// Run by default.test.ts in a fresh process: `start <changeId> <threadId>` or `resume <threadId>`.
import { closeAgent, resume, startIncident } from "./default.ts";

const [cmd, a, b] = process.argv.slice(2);
const view = cmd === "start" ? await startIncident(a!, b) : await resume(a!, { decision: "approved", by: "persia", channel: "app" });
await closeAgent();
console.log(JSON.stringify({ status: view.status, pending: view.pending, applied: view.state.applied }));
