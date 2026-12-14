import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { createClient, resolveBaseUrl, type FetchLike, type FixKind } from "./client.ts";

export interface CliDeps {
  fetch?: FetchLike;
  env?: NodeJS.ProcessEnv;
  stdout?: (line: string) => void;
  stderr?: (line: string) => void;
}

const USAGE = [
  "Usage: mend <command> [args] [options]",
  "Commands: scan [changeId] | impacts [changeId] | prove <workflowId> [--fix naive|structural] | approve <proofId> [--by <name>] | report [changeId]",
  "Options:  --url <url> (env MEND_URL, default http://localhost:3000), --token <token> (env MEND_TRIGGER_TOKEN), -h/--help",
].join("\n");

const need = (val: string | undefined, name: string): string => {
  if (!val) throw new Error(`missing required argument: <${name}>`);
  return val;
};

export async function runCli(argv: string[], deps: CliDeps = {}): Promise<number> {
  const env = deps.env ?? process.env;
  const out = deps.stdout ?? ((line) => process.stdout.write(`${line}\n`));
  const err = deps.stderr ?? ((line) => process.stderr.write(`${line}\n`));
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: { url: { type: "string" }, token: { type: "string" }, fix: { type: "string" }, by: { type: "string" }, help: { type: "boolean", short: "h", default: false } },
    });
    const [cmd, arg] = positionals;
    if (values.help) return (out(USAGE), 0);
    if (!cmd) return (err(USAGE), 1);
    const client = createClient({ baseUrl: resolveBaseUrl(env, values.url), token: values.token ?? env.MEND_TRIGGER_TOKEN, fetch: deps.fetch });
    let result: unknown;
    switch (cmd) {
      case "scan": result = await client.scan(arg); break;
      case "impacts": result = await client.impacts(arg); break;
      case "prove": {
        const fix = (values.fix ?? "structural") as FixKind;
        if (fix !== "naive" && fix !== "structural") throw new Error("--fix must be naive or structural");
        result = await client.prove(need(arg, "workflowId"), fix);
        break;
      }
      case "approve": result = await client.approve(need(arg, "proofId"), values.by); break;
      case "report": result = await client.report(arg); break;
      default: return (err(`unknown command: ${cmd}\n${USAGE}`), 1);
    }
    out(JSON.stringify(result, null, 2));
    return 0;
  } catch (e) {
    err(e instanceof Error ? e.message : String(e));
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runCli(process.argv.slice(2));
}
