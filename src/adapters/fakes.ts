/** In-memory fakes for every adapter. The demo path runs end to end on these. */
import type { Investigation } from "../core/types.ts";
import type {
  ApprovalEvent, ApprovalRequest, AutoCuaAdapter, EmbeddingAdapter, N8nAdapter, N8nExecution, N8nWorkflow, SlackAdapter,
} from "./types.ts";

/** Decides what a pinned run does. Default: succeed, echoing the pinned data as each node's output. */
export type FakeExecutor = (workflow: N8nWorkflow, pinData: Record<string, unknown[]>) => Pick<N8nExecution, "status" | "runData" | "error">;

export class FakeN8n implements N8nAdapter {
  readonly updates: N8nWorkflow[] = [];
  private seq = 0;
  private readonly workflows: Map<string, N8nWorkflow>;
  private readonly executions: N8nExecution[];
  private readonly executor: FakeExecutor;
  constructor(
    workflows: N8nWorkflow[] = [],
    executions: N8nExecution[] = [],
    executor: FakeExecutor = (_wf, pinData) => ({ status: "success", runData: pinData }),
  ) {
    this.workflows = new Map(workflows.map((w) => [w.id, w]));
    this.executions = executions;
    this.executor = executor;
  }
  async listWorkflows() { return [...this.workflows.values()]; }
  async getWorkflow(id: string) {
    const wf = this.workflows.get(id);
    if (!wf) throw new Error(`n8n workflow ${id} not found`);
    return wf;
  }
  async listExecutions(opts: { workflowId?: string; status?: N8nExecution["status"]; limit?: number } = {}) {
    return this.executions
      .filter((e) => (!opts.workflowId || e.workflowId === opts.workflowId) && (!opts.status || e.status === opts.status))
      .slice(0, opts.limit ?? Infinity);
  }
  async runWithPinnedData(workflow: N8nWorkflow, pinData: Record<string, unknown[]>): Promise<N8nExecution> {
    const result = this.executor(workflow, pinData);
    return { id: `fake-exec-${++this.seq}`, workflowId: workflow.id, startedAt: new Date().toISOString(), ...result };
  }
  async updateWorkflow(id: string, workflow: N8nWorkflow) {
    await this.getWorkflow(id);
    this.workflows.set(id, workflow);
    this.updates.push(workflow);
    return workflow;
  }
}

export class FakeSlack implements SlackAdapter {
  readonly posted: Array<ApprovalRequest & { ts: string }> = [];
  private readonly handlers: Array<(e: ApprovalEvent) => void | Promise<void>> = [];
  async postApprovalRequest(req: ApprovalRequest) {
    const ts = `${Date.now()}.${String(this.posted.length).padStart(6, "0")}`;
    this.posted.push({ ...req, ts });
    return { channel: "C-FAKE-APPROVALS", ts };
  }
  onApprove(handler: (e: ApprovalEvent) => void | Promise<void>) { this.handlers.push(handler); }
  /** Simulates a person pressing Approve on a posted message. */
  async approve(ts: string, by = "Persia") {
    const msg = this.posted.find((m) => m.ts === ts);
    if (!msg) throw new Error(`no Slack message ${ts}`);
    for (const h of this.handlers) await h({ fixId: msg.fixId, proofId: msg.proofId, by, ts });
  }
}

export const RECORDED_BASIL_INVESTIGATION: Omit<Investigation, "_id" | "question" | "foundAt"> = {
  answer:
    "Stripe API 2025-03-31.basil removed invoice.subscription. The subscription id now lives at invoice.parent.subscription_details.subscription, present only when invoice.parent.type is \"subscription_details\".",
  replacementFieldPath: "invoice.parent.subscription_details.subscription",
  // TODO(lane 0): confirm the exact Basil changelog entry URL; docs.stripe.com is not reachable from the build sandbox.
  sourceUrl: "https://docs.stripe.com/changelog/basil",
  via: "recorded",
};

export class FakeAutoCua implements AutoCuaAdapter {
  private seq = 0;
  private readonly recorded: typeof RECORDED_BASIL_INVESTIGATION;
  constructor(recorded = RECORDED_BASIL_INVESTIGATION) {
    this.recorded = recorded;
  }
  async investigate(req: { question: string; url: string; failureId?: string }): Promise<Investigation> {
    return { _id: `inv-fake-${++this.seq}`, question: req.question, failureId: req.failureId, foundAt: new Date(), ...this.recorded };
  }
}

/** Deterministic feature-hashed vectors: same text, same vector; shared tokens raise cosine similarity. */
export class FakeVoyage implements EmbeddingAdapter {
  readonly dimensions = 1024;
  async embed(texts: string[]) { return texts.map((t) => this.vector(t)); }
  vector(text: string): number[] {
    const v = new Array<number>(this.dimensions).fill(0);
    for (const token of text.toLowerCase().match(/[a-z0-9_.]+/g) ?? []) {
      let h = 0x811c9dc5;
      for (let i = 0; i < token.length; i++) h = Math.imul(h ^ token.charCodeAt(i), 0x01000193) >>> 0;
      v[h % this.dimensions]! += h & 0x80000000 ? -1 : 1;
    }
    const norm = Math.hypot(...v) || 1;
    return v.map((x) => x / norm);
  }
}
