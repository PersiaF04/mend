/**
 * Where an onboarding scan gets its workflows (#357): every workflow a connection can
 * see, listed through that platform's adapter and ingested into Mend's `Workflow` shape.
 * Sample-data connections (the seeded demo) read the recorded fixtures instead, so the
 * demo never needs a live platform account.
 */
import { MakeRest } from "../adapters/make.ts";
import { N8nRest } from "../adapters/n8n.ts";
import { toZapExport, ZapierRest } from "../adapters/zapier.ts";
import { workflows as fixtureWorkflows } from "../core/fixtures.ts";
import type { Connection, Workflow } from "../core/types.ts";
import type { N8nWorkflowShape } from "../ingest/fieldpaths/n8n.ts";
import { fromMake, fromZapier } from "../ingest/importers.ts";
import { fromN8n } from "../ingest/workflow.ts";

/** A scan never ingests more than this many workflows from one connection. */
export const MAX_WORKFLOWS = 500;

export interface WorkflowSource {
  /** "sample" for recorded fixtures, else the platform the adapter talks to. */
  readonly kind: "sample" | Connection["platform"];
  list(): Promise<Workflow[]>;
}

export interface SourceDeps {
  /** The connection's API key, already unsealed. */
  apiKey: string;
  fetch?: typeof fetch;
}

/** True for the seeded "use sample data" connections (src/product/seed.ts). */
export function isSampleConnection(c: Pick<Connection, "secretLast4" | "statusDetail">): boolean {
  return c.secretLast4 === "demo" && (c.statusDetail ?? "").startsWith("Sample data");
}

/** Runs `fn` over `items` with at most `limit` in flight, keeping order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

const scoped = (wfs: Workflow[], workspaceId: string) => wfs.slice(0, MAX_WORKFLOWS).map((w) => ({ ...w, workspaceId }));

/** The source for one connection; `client` is the client's display name, as workflows record it. */
export function sourceFor(c: Connection, client: string, deps: SourceDeps): WorkflowSource {
  const f = deps.fetch ?? fetch;
  if (isSampleConnection(c)) {
    return { kind: "sample", list: async () => scoped(fixtureWorkflows().filter((w) => w.client === client && w.platform === c.platform), c.workspaceId) };
  }
  if (c.platform === "n8n") {
    const n8n = new N8nRest({ baseUrl: c.baseUrl, apiKey: deps.apiKey, fetch: f });
    return { kind: "n8n", list: async () => scoped((await n8n.listWorkflows()).map((d) => fromN8n(d as N8nWorkflowShape & typeof d, client)), c.workspaceId) };
  }
  if (c.platform === "make") {
    const make = new MakeRest({ baseUrl: c.baseUrl, apiToken: deps.apiKey, fetch: f });
    return {
      kind: "make",
      list: async () => {
        const scenarios = await make.listScenarios({ limit: MAX_WORKFLOWS });
        const wfs = await mapLimit(scenarios, 5, async (s) => fromMake({ client, scenarioId: s.id, blueprint: { ...(await make.getBlueprint(s.id)), name: s.name } }));
        return scoped(wfs, c.workspaceId);
      },
    };
  }
  // Zapier's API host is fixed; the connection's baseUrl is the account's web address.
  const zapier = new ZapierRest({ accessToken: deps.apiKey, fetch: f });
  return { kind: "zapier", list: async () => scoped((await zapier.listZaps({ limit: MAX_WORKFLOWS })).map((z) => fromZapier(toZapExport(z, client))), c.workspaceId) };
}
