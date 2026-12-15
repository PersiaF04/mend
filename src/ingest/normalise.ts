import type { N8nExecution } from "../adapters/types.ts";
import type { Failure, Run, RunStep, Workflow } from "../core/types.ts";

/** Ids are keyed on the platform's execution id, so re-ingesting the same execution upserts. */
export const runId = (platform: string, executionId: string) => `run-${platform}-${executionId}`;

type Connections = Record<string, { main?: Array<Array<{ node: string }> | null> }>;

/** The parents of each node, from an n8n definition's connections. */
function parentsOf(definition: unknown): Map<string, string[]> {
  const parents = new Map<string, string[]>();
  const conns = ((definition as { connections?: Connections } | undefined)?.connections ?? {}) as Connections;
  for (const [from, outs] of Object.entries(conns)) {
    for (const branch of outs.main ?? []) for (const { node } of branch ?? []) parents.set(node, [...(parents.get(node) ?? []), from]);
  }
  return parents;
}

/** Looks up `a.b.c` in an object; undefined when any step is missing. */
function dig(obj: unknown, path: string[]): unknown {
  return path.reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k.replace(/\[\]$/, "")] : undefined), obj);
}

/** Vendor payloads sit at the item root, under data.object (events) or body.data.object (webhooks). */
const ENVELOPES = [[], ["data", "object"], ["body"], ["body", "data", "object"]];

/** The first field path whose value the recorded vendor payload no longer has, e.g. `invoice.subscription` on Basil. */
export function missingFieldPath(paths: string[], items: unknown[]): string | undefined {
  return paths.find((p) => {
    const rest = p.split(".").slice(1);
    return items.length > 0 && items.every((item) => ENVELOPES.every((env) => dig(item, [...env, ...rest]) === undefined));
  });
}

export function toRun(exec: N8nExecution, wf: Workflow): Run {
  const parents = parentsOf(wf.definition);
  const steps: RunStep[] = Object.entries(exec.runData).map(([node, output]) => {
    const step: RunStep = { node, input: (parents.get(node) ?? []).flatMap((p) => exec.runData[p] ?? []), output };
    if (exec.error?.node === node) step.error = exec.error.message;
    return step;
  });
  const apiVersion = Object.values(exec.runData).flat().map((i) => dig(i, ["body", "api_version"]) ?? dig(i, ["api_version"])).find((v) => typeof v === "string");
  const run: Run = {
    _id: runId("n8n", exec.id),
    workflowId: wf._id,
    ...(wf.workspaceId && { workspaceId: wf.workspaceId }),
    client: wf.client,
    platform: "n8n",
    startedAt: new Date(exec.startedAt),
    status: exec.status,
    steps,
  };
  if (typeof apiVersion === "string") run.vendorApiVersion = apiVersion;
  if (exec.error) run.error = { ...exec.error };
  return run;
}

/** A failed run as Mend understands it: where it broke, verbatim, and which vendor field went missing. */
export function toFailure(run: Run, wf: Workflow): Failure | undefined {
  if (!run.error) return undefined;
  const ownNode = wf.nodes.find((n) => n.name === run.error!.node);
  const paths = [...(ownNode?.fieldPaths ?? []), ...wf.fieldPaths];
  const firstOutput = run.steps[0]?.output;
  const fieldPath = missingFieldPath(paths, Array.isArray(firstOutput) ? firstOutput : []);
  const vendor = (fieldPath && wf.nodes.find((n) => n.fieldPaths.includes(fieldPath))?.vendor) ?? wf.vendors[0];
  return {
    _id: run._id.replace(/^run-/, "failure-"),
    runId: run._id,
    workflowId: wf._id,
    ...(wf.workspaceId && { workspaceId: wf.workspaceId }),
    client: wf.client,
    platform: run.platform,
    node: run.error.node,
    kind: "error",
    message: run.error.message,
    ...(fieldPath ? { fieldPath } : {}),
    ...(vendor ? { vendor } : {}),
    occurredAt: run.startedAt,
  };
}
