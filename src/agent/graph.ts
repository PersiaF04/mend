/**
 * Mend's pipeline for one incident as a LangGraph graph:
 * investigate → match → fix → prove → approve (interrupt) → apply → remember.
 *
 * `approve` calls interrupt(), so the run stops and its state sits in the
 * checkpointer (MongoDBSaver: Atlas) until `resume(threadId, decision)`.
 */
import { Annotation, END, START, StateGraph, interrupt, type BaseCheckpointSaver } from "@langchain/langgraph";
import type { AgentPorts, Decision, Json } from "./ports.ts";

const value = <T>() => Annotation<T | undefined>({ reducer: (_old, next) => next, default: () => undefined });

export const IncidentState = Annotation.Root({
  changeId: Annotation<string>(),
  impacts: value<Json[]>(),
  investigation: value<Json>(),
  matches: value<Json[]>(),
  patch: value<Json>(),
  proof: value<Json>(),
  decision: value<Decision>(),
  applied: value<Json>(),
  remembered: value<boolean>(),
});
export type Incident = typeof IncidentState.State;

/** What the approver sees while the agent waits. */
export interface ApprovalRequest {
  changeId: string;
  patch: Json;
  proof: Json;
}

export function buildGraph(ports: AgentPorts, checkpointer: BaseCheckpointSaver) {
  return new StateGraph(IncidentState)
    .addNode("investigate", async (s) => {
      const impacts = await ports.impacts(s.changeId);
      return { impacts, investigation: await ports.investigate(s.changeId, impacts) };
    })
    .addNode("match", async (s) => ({ matches: await ports.similar(s.investigation!) }))
    .addNode("fix", async (s) => ({ patch: await ports.fix(s.investigation!, s.matches ?? []) }))
    .addNode("prove", async (s) => ({ proof: await ports.prove(s.patch!) }))
    // Re-runs from the top on resume, so it must stay free of side effects.
    .addNode("approve", (s) => {
      const request: ApprovalRequest = { changeId: s.changeId, patch: s.patch!, proof: s.proof! };
      return { decision: interrupt<ApprovalRequest, Decision>(request) };
    })
    .addNode("apply", async (s) => ({ applied: await ports.apply(s.patch!, s.decision!) }))
    .addNode("remember", async (s) => {
      await ports.remember(s.patch!, s.proof!);
      return { remembered: true };
    })
    .addEdge(START, "investigate")
    .addEdge("investigate", "match")
    .addEdge("match", "fix")
    .addEdge("fix", "prove")
    .addEdge("prove", "approve")
    .addConditionalEdges("approve", (s) => (s.decision?.approved ? "apply" : END), ["apply", END])
    .addEdge("apply", "remember")
    .addEdge("remember", END)
    .compile({ checkpointer });
}
