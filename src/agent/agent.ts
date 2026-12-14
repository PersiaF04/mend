/** The agent API over buildGraph: start an incident, resume it with a decision, read its state. */
import { randomUUID } from "node:crypto";
import { Command, type BaseCheckpointSaver } from "@langchain/langgraph";
import { AlreadyDecided, memoryClaims, type ResumeClaims } from "./claims.ts";
import { buildGraph, type ApprovalRequest, type Incident } from "./graph.ts";
import type { AgentPorts, Decision } from "./ports.ts";

export type IncidentStatus = "running" | "waiting_for_approval" | "applied" | "apply_failed" | "rejected" | "unknown";

export interface IncidentView {
  threadId: string;
  status: IncidentStatus;
  /** Set while waiting: what the Slack / in-app Approve should show. */
  pending?: ApprovalRequest;
  state: Partial<Incident>;
}

export function createAgent(ports: AgentPorts, checkpointer: BaseCheckpointSaver, claims: ResumeClaims = memoryClaims()) {
  const graph = buildGraph(ports, checkpointer);
  const config = (threadId: string) => ({ configurable: { thread_id: threadId } });

  async function getState(threadId: string): Promise<IncidentView> {
    const snap = await graph.getState(config(threadId));
    const state = (snap.values ?? {}) as Partial<Incident>;
    const pending = snap.tasks.flatMap((t) => t.interrupts ?? [])[0]?.value as ApprovalRequest | undefined;
    let status: IncidentStatus = "unknown";
    if (pending) status = "waiting_for_approval";
    else if (state.remembered) status = "applied";
    else if (state.decision?.decision === "rejected") status = "rejected";
    else if (state.applied && !state.applied.applied) status = "apply_failed"; // approved, but the platform refused: see applied.detail
    else if (state.changeId) status = "running";
    return { threadId, status, pending, state };
  }

  /** Runs the incident up to the approval step and parks it there. */
  async function startIncident(changeId: string, threadId = `incident-${changeId}-${randomUUID().slice(0, 8)}`) {
    await graph.invoke({ changeId }, config(threadId));
    return getState(threadId);
  }

  /**
   * Continues a parked incident with a person's decision; works from any process.
   * The thread is claimed atomically first, so only one of two concurrent decisions
   * runs; the other throws `AlreadyDecided` (409). A failed resume frees the claim.
   */
  async function resume(threadId: string, decision: Decision) {
    const before = await getState(threadId);
    if (before.status !== "waiting_for_approval") throw new AlreadyDecided(`incident ${threadId} is not waiting for approval (${before.status})`);
    if (!(await claims.claim(threadId, decision.by))) throw new AlreadyDecided(`incident ${threadId} was already decided`);
    try {
      await graph.invoke(new Command({ resume: decision }), config(threadId));
    } catch (err) {
      await claims.release(threadId);
      throw err;
    }
    return getState(threadId);
  }

  return { startIncident, resume, getState, graph };
}
export type Agent = ReturnType<typeof createAgent>;
