/**
 * The orchestrator: change → impact analysis → incident agent (memory match,
 * fix and proof, then parked awaiting a person's approval). Every lane sits
 * behind an injected interface, so the server runs with stubs until each lands.
 */
import type { AgentPorts, Decision, Json } from "../agent/ports.ts";
import type { Impact, VendorChange } from "../core/types.ts";
import { silentLog, type Logger } from "./log.ts";

/** The slice of lane 9's agent (src/agent) the server drives. */
export interface IncidentView {
  threadId: string;
  status: string;
  pending?: unknown;
  state?: unknown;
}
export interface IncidentAgent {
  startIncident(changeId: string, threadId?: string): Promise<IncidentView>;
  resume(threadId: string, decision: Decision): Promise<IncidentView>;
  getState(threadId: string): Promise<IncidentView>;
}

/** Where stage documents land; in production a Mongo upsert, so change streams announce them. */
export interface StageSink {
  write(collection: "matches" | "proofs", doc: Json & { _id: string }): Promise<void>;
}

/** Wraps the agent's ports so memory matches and proofs are written as they happen. */
export function stagePorts(inner: AgentPorts, sink: StageSink): AgentPorts {
  return {
    ...inner,
    async similar(investigation) {
      const matches = await inner.similar(investigation);
      const changeId = String(investigation.changeId ?? "unknown");
      await sink.write("matches", { _id: `match-${changeId}`, changeId, matches, matchedAt: new Date() });
      return matches;
    },
    async prove(fix) {
      const proof = await inner.prove(fix);
      const _id = String(proof._id ?? `proof-${fix.changeId ?? "unknown"}-${fix.workflowId ?? "unknown"}`);
      await sink.write("proofs", { ...proof, _id });
      return { ...proof, _id };
    },
  };
}

export class UnknownIncident extends Error {
  override name = "UnknownIncident";
}

export function createOrchestrator(deps: { analyze(change: VendorChange): Promise<Impact[]>; agent: IncidentAgent; log?: Logger }) {
  const log = deps.log ?? silentLog;
  const threads = new Map<string, string>(); // changeId → latest incident thread

  /** Runs when a change is shipped; returns once the incident is parked for approval. */
  async function onChange(change: VendorChange): Promise<{ impacts: Impact[]; incident?: IncidentView }> {
    const impacts = await deps.analyze(change);
    log("info", "impacts flagged", { changeId: change._id, impacts: impacts.length });
    if (!impacts.length) return { impacts };
    const incident = await deps.agent.startIncident(change._id, `incident-${change._id}-${Date.now()}`);
    threads.set(change._id, incident.threadId);
    log("info", "incident parked", { changeId: change._id, threadId: incident.threadId, status: incident.status });
    return { impacts, incident };
  }

  const threadOf = (changeId: string) => {
    const t = threads.get(changeId);
    if (!t) throw new UnknownIncident(`no incident for change ${changeId}`);
    return t;
  };

  return {
    onChange,
    incident: async (changeId: string) => deps.agent.getState(threadOf(changeId)),
    /** The in-app Approve button (backup to Slack) and the phone page land here. */
    decide: async (changeId: string, decision: Decision) => deps.agent.resume(threadOf(changeId), decision),
  };
}
export type Orchestrator = ReturnType<typeof createOrchestrator>;
