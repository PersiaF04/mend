/**
 * POST /api/proofs: propose a naive or structural Basil fix for a workflow and prove it
 * on its recorded runs with lane 4's side-effect-free replay. The naive rename goes red
 * on one-off invoices (no parent subscription); the structural fix goes green.
 */
import { toBasil } from "../agent/demo-ports.ts";
import { NEW_PATH, OLD_PATH } from "../core/fixtures.ts";
import { ProofSchema, type Fix, type Proof, type Run } from "../core/types.ts";
import { NAIVE, STRUCTURAL, recordedInvoices } from "../demo/proof.ts";
import { BASIL } from "../demo/seed.ts";
import { replay, type RecordedInput } from "../proof/replay.ts";

export type FixKind = "naive" | "structural";

const OBJ = "$json.body.data.object";
const AFTER: Record<FixKind, string> = {
  naive: `={{ ${OBJ}.${NEW_PATH.slice("invoice.".length)} }}`,
  structural: `={{ ${OBJ}.parent?.type === 'subscription_details' ? ${OBJ}.parent.subscription_details.subscription : null }}`,
};
const SUMMARY: Record<FixKind, string> = {
  naive: `Rename ${OLD_PATH} to ${NEW_PATH}.`,
  structural: "Read the subscription id from invoice.parent after checking parent.type; route one-off invoices to a one-off sale.",
};

/**
 * What memory indexes for the fix: the break it fixes (vendor, version, the error a
 * Basil invoice raises) and the cure, so the next break of the same kind finds it.
 */
export const searchText = () =>
  `stripe ${BASIL.version} ${OLD_PATH} is undefined on invoice; the subscription id can't be read -> ${NEW_PATH} invoice.parent.type subscription_details one-off invoice`;

export function proposeFix(workflowId: string, kind: FixKind, now = new Date(), workspaceId?: string): Fix {
  return {
    _id: `fix-${workflowId}-${kind}-${now.getTime()}`,
    workflowId,
    ...(workspaceId && { workspaceId }),
    kind,
    summary: SUMMARY[kind],
    searchText: searchText(),
    patches: [{ node: "Map invoice to deal", before: `={{ ${OBJ}.subscription }}`, after: AFTER[kind] }],
    createdAt: now,
  };
}

/**
 * Each recorded run's invoice as Basil sends it (`{ invoice }`), from the trigger's
 * webhook body; lane 7's 50 recorded invoices when the workflow has no runs stored.
 */
export function inputsFrom(runs: Run[]): RecordedInput[] {
  if (!runs.length) return recordedInvoices();
  return runs.map((r) => {
    const out = toBasil(r.steps[0]?.output) as { body?: { data?: { object?: unknown } }; invoice?: unknown } | undefined;
    return { runId: r._id, input: { invoice: out?.body?.data?.object ?? out?.invoice } };
  });
}

const isOneOff = (input: unknown) => (input as { invoice?: { parent?: unknown } })?.invoice?.parent == null;

export function proveFix(fix: Fix, inputs: RecordedInput[], now = new Date()) {
  const results = replay(fix.kind === "naive" ? NAIVE : STRUCTURAL, inputs);
  const runs = results.map((r) => ({ runId: r.runId, passed: r.status === "success", ...(r.error && { error: r.error }), checks: [] }));
  const passed = runs.filter((r) => r.passed).length;
  const proof: Proof = ProofSchema.parse({
    _id: `proof-${fix._id}`, fixId: fix._id, workflowId: fix.workflowId, ...(fix.workspaceId && { workspaceId: fix.workspaceId }), mode: "offline", runs,
    passed, failed: runs.length - passed, verdict: passed === runs.length ? "green" : "red", createdAt: now,
  });
  const red = results.flatMap((r, i) => (r.status === "error" ? [{ runId: r.runId, oneOff: isOneOff(inputs[i]?.input), error: r.error }] : []));
  return { ...proof, total: runs.length, red };
}
