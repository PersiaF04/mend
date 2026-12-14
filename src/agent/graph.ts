/**
 * Mend's pipeline for one incident as a LangGraph graph:
 * investigate → match → fix → prove → approve (interrupt) → apply → remember.
 *
 * `approve` calls interrupt(), so the run stops and its state sits in the
 * checkpointer (MongoDBSaver: Atlas) until `resume(threadId, decision)`.
 */
import { Annotation, END, START, StateGraph, interrupt, type BaseCheckpointSaver } from "@langchain/langgraph";
import { FixSchema, ImpactSchema, InvestigationSchema, ProofSchema, type Fix, type Impact, type Investigation, type Proof } from "../core/types.ts";
import type { AgentPorts, Applied, Decision } from "./ports.ts";

// State may come back from a checkpoint with Dates as strings: re-parse before a port sees it.
const inv = (v: unknown) => InvestigationSchema.parse(v);
const fix = (v: unknown) => FixSchema.parse(v);
const proof = (v: unknown) => ProofSchema.parse(v);

const value = <T>() => Annotation<T | undefined>({ reducer: (_old, next) => next, default: () => undefined });

export const IncidentState = Annotation.Root({
  changeId: Annotation<string>(),
  impacts: value<Impact[]>(),
  investigation: value<Investigation>(),
  matches: value<Fix[]>(),
  patch: value<Fix>(),
  proof: value<Proof>(),
  decision: value<Decision>(),
  applied: value<Applied>(),
  remembered: value<boolean>(),
});
export type Incident = typeof IncidentState.State;

/** What the approver sees while the agent waits. */
export interface ApprovalRequest {
  changeId: string;
  patch: Fix;
  proof: Proof;
}

export function buildGraph(ports: AgentPorts, checkpointer: BaseCheckpointSaver) {
  return new StateGraph(IncidentState)
    .addNode("investigate", async (s) => {
      const impacts = await ports.impacts(s.changeId);
      return { impacts, investigation: await ports.investigate(s.changeId, impacts) };
    })
    .addNode("match", async (s) => ({ matches: await ports.similar(inv(s.investigation)) }))
    .addNode("fix", async (s) => ({ patch: await ports.fix(inv(s.investigation), (s.matches ?? []).map(fix), (s.impacts ?? []).map((i) => ImpactSchema.parse(i))) }))
    .addNode("prove", async (s) => ({ proof: await ports.prove(fix(s.patch)) }))
    // Re-runs from the top on resume, so it must stay free of side effects.
    .addNode("approve", (s) => {
      const request: ApprovalRequest = { changeId: s.changeId, patch: s.patch!, proof: s.proof! };
      return { decision: interrupt<ApprovalRequest, Decision>(request) };
    })
    // Both outcomes are recorded (one approvals doc per decision); only "approved" applies.
    .addNode("decide", async (s) => ({ applied: await ports.decide(fix(s.patch), proof(s.proof), s.decision!) }))
    .addNode("remember", async (s) => {
      await ports.remember(fix(s.patch), proof(s.proof));
      return { remembered: true };
    })
    .addEdge(START, "investigate")
    .addEdge("investigate", "match")
    .addEdge("match", "fix")
    .addEdge("fix", "prove")
    .addEdge("prove", "approve")
    .addEdge("approve", "decide")
    // Only a patch that is live on the platform enters the memory flywheel (#380).
    .addConditionalEdges("decide", (s) => (s.decision?.decision === "approved" && s.applied?.applied ? "remember" : END), ["remember", END])
    .addEdge("remember", END)
    .compile({ checkpointer });
}
