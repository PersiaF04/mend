/**
 * Adapter interfaces. Fakes live in ./fakes.ts; real adapters (other lanes) implement the same
 * interfaces, so callers never need to know which one they hold.
 */
import type { Investigation } from "../core/types.ts";

/** The subset of n8n's public API shapes Mend uses. */
export interface N8nWorkflow {
  id: string;
  name: string;
  active: boolean;
  nodes: Array<{ name: string; type: string; parameters: Record<string, unknown> }>;
  connections: Record<string, unknown>;
}

export interface N8nExecution {
  id: string;
  workflowId: string;
  status: "success" | "error";
  startedAt: string; // ISO
  /** Per-node output, keyed by node name (n8n's runData, simplified to items). */
  runData: Record<string, unknown[]>;
  error?: { node: string; message: string };
}

export interface N8nAdapter {
  listWorkflows(): Promise<N8nWorkflow[]>;
  getWorkflow(id: string): Promise<N8nWorkflow>;
  listExecutions(opts?: { workflowId?: string; status?: N8nExecution["status"]; limit?: number }): Promise<N8nExecution[]>;
  /** Runs a workflow with pinned node data on a disposable instance, never with customer credentials. */
  runWithPinnedData(workflow: N8nWorkflow, pinData: Record<string, unknown[]>): Promise<N8nExecution>;
  updateWorkflow(id: string, workflow: N8nWorkflow): Promise<N8nWorkflow>;
}

export interface ApprovalRequest {
  fixId: string;
  proofId: string;
  title: string; // e.g. "Acme Gym · Send invoice"
  summary: string; // plain words
  before: string; // what the workflow reads now
  after: string; // what it will read
}

export interface ApprovalEvent {
  fixId: string;
  proofId: string;
  by: string;
  ts: string; // the Slack message the button was on
}

export interface SlackAdapter {
  postApprovalRequest(req: ApprovalRequest): Promise<{ channel: string; ts: string }>;
  onApprove(handler: (event: ApprovalEvent) => void | Promise<void>): void;
}

export interface AutoCuaAdapter {
  /** Asks the browser agent a question about a page; answers with its source URL. */
  investigate(req: { question: string; url: string; failureId?: string }): Promise<Investigation>;
}

export interface EmbeddingAdapter {
  readonly dimensions: number; // 1024 for voyage-3.5
  embed(texts: string[], inputType?: "document" | "query"): Promise<number[][]>;
}
