/** Runs one onboarding scan (#357), writing each stage to the scan document as it happens. */
import type { Impact, VendorChange, Workflow } from "../core/types.ts";
import { matchImpacts, SEVERITIES, touches } from "../impact/match.ts";
import type { WorkflowSource } from "./sources.ts";
import type { AtRisk, Scan, ScanStatus } from "./types.ts";

/** What the runner reads and writes; Mongo-backed in production (./store.ts), in memory in tests. */
export interface ScanRepo {
  /** Merges `patch` into the scan and, with `stage`, appends it to `stages`. */
  update(id: string, patch: Partial<Scan>, stage?: { stage: ScanStatus; message: string }): Promise<void>;
  saveWorkflows(wfs: Workflow[], sample: boolean): Promise<void>;
  changes(): Promise<VendorChange[]>;
  saveImpacts(impacts: Impact[]): Promise<void>;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const rank = (s: AtRisk["severity"]) => SEVERITIES.indexOf(s);

/**
 * One row per (workflow, change) that reads a removed field, so it will break; worst
 * severity first, then by client and name. Reads of merely changed fields are counted
 * as `review` in the scan, not listed here.
 */
export function atRiskOf(impacts: Impact[], wfs: Workflow[], changes: VendorChange[]): AtRisk[] {
  const byWf = new Map(wfs.map((w) => [w._id, w]));
  const byChange = new Map(changes.map((c) => [c._id, c]));
  const rows = new Map<string, AtRisk>();
  for (const i of impacts) {
    if (!byChange.get(i.changeId)?.removedFieldPaths.some((p) => touches(i.fieldPath, p))) continue;
    const key = `${i.workflowId}|${i.changeId}`;
    const row = rows.get(key);
    if (row) {
      if (!row.fieldPaths.includes(i.fieldPath)) row.fieldPaths.push(i.fieldPath);
      if (rank(i.severity) < rank(row.severity)) row.severity = i.severity;
      continue;
    }
    const change = byChange.get(i.changeId);
    rows.set(key, {
      workflowId: i.workflowId, name: byWf.get(i.workflowId)?.name ?? i.workflowId, client: i.client, platform: i.platform,
      changeId: i.changeId, changeTitle: change?.title ?? i.changeId, vendor: change?.vendor ?? "", severity: i.severity, fieldPaths: [i.fieldPath],
    });
  }
  return [...rows.values()].sort((a, b) => rank(a.severity) - rank(b.severity) || a.client.localeCompare(b.client) || a.name.localeCompare(b.name));
}

/** A platform error in plain words, never the platform's response body. */
export function safeError(err: unknown): string {
  const status = /failed: (\d{3})/.exec((err as Error)?.message ?? "")?.[1];
  if (status === "401" || status === "403") return "The platform rejected the API key. Check the connection and try again.";
  if (status) return `The platform answered ${status} while listing workflows.`;
  return "Couldn't list workflows from the platform. Check the connection and try again.";
}

/**
 * Runs the scan `id` to `done` (or `error`). Never throws: a failure is written to the
 * scan, because this runs after the response (waitUntil) where nobody could catch it.
 */
export async function runScan(id: string, workspaceId: string, source: WorkflowSource, repo: ScanRepo, now: () => Date = () => new Date()): Promise<void> {
  const started = now().getTime();
  try {
    await repo.update(id, { status: "listing" }, { stage: "listing", message: "Reading your workflows" });
    let wfs: Workflow[];
    try {
      wfs = await source.list();
    } catch (err) {
      throw Object.assign(new Error(safeError(err)), { safe: true });
    }
    await repo.saveWorkflows(wfs, source.kind === "sample");
    const changes = await repo.changes();
    const counts = { workflows: wfs.length, changes: changes.length, impacts: 0, atRisk: 0, review: 0 };
    await repo.update(id, { status: "analyzing", counts }, { stage: "analyzing", message: `Checking ${plural(wfs.length, "workflow")} against ${plural(changes.length, "vendor change")}` });

    const impacts = changes.flatMap((c) => matchImpacts(c, wfs, now())).map((i) => ({ ...i, workspaceId }));
    await repo.saveImpacts(impacts);
    const atRisk = atRiskOf(impacts, wfs, changes);
    const broken = new Set(atRisk.map((r) => r.workflowId)).size;
    const review = new Set(impacts.map((i) => i.workflowId)).size - broken;
    const finishedAt = now();
    await repo.update(
      id,
      { status: "done", counts: { ...counts, impacts: impacts.length, atRisk: broken, review }, atRisk, finishedAt, ms: finishedAt.getTime() - started },
      { stage: "done", message: broken ? `${plural(broken, "workflow")} will break` : "Nothing will break" },
    );
  } catch (err) {
    const message = (err as { safe?: boolean }).safe ? (err as Error).message : "The scan failed. Try again.";
    if (!(err as { safe?: boolean }).safe) console.error(JSON.stringify({ level: "error", msg: "scan failed", scanId: id, error: (err as Error).message }));
    await repo.update(id, { status: "error", error: message, finishedAt: now() }, { stage: "error", message }).catch(() => {});
  }
}
