/**
 * The orchestrator: change → impact analysis → incident agent (memory match,
 * fix and proof, then parked awaiting a person's approval). Every lane sits
 * behind an injected interface, so the server runs with stubs until each lands.
 */
import type { AgentPorts, Decision } from "../agent/ports.ts";
import { incidentThreadId } from "../agent/thread.ts";
import type { Db } from "mongodb";
import { COLLECTIONS } from "../core/db.ts";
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
  write(collection: "matches" | "proofs", doc: { _id: string } & Record<string, unknown>): Promise<void>;
}

/** Wraps the agent's ports so proofs are written as they happen (wire.ts writes the memory matches, one per hit). */
export function stagePorts(inner: AgentPorts, sink: StageSink): AgentPorts {
  return {
    ...inner,
    async prove(fix) {
      const proof = await inner.prove(fix);
      await sink.write("proofs", proof);
      return proof;
    },
  };
}

export class UnknownIncident extends Error {
  override name = "UnknownIncident";
}

/** Where a change's incident thread is recorded: Atlas in production (#514), memory in tests. */
export interface IncidentIndex {
  put(ref: { changeId: string; threadId: string; proofId?: string; workspaceId?: string }): Promise<void>;
  threadOf(changeId: string): Promise<string | undefined>;
  changeForProof(proofId: string): Promise<string | undefined>;
}

export function memoryIncidents(): IncidentIndex {
  const refs = new Map<string, { threadId: string; proofId?: string; workspaceId?: string }>();
  return {
    put: async ({ changeId, ...ref }) => void refs.set(changeId, ref),
    threadOf: async (changeId) => refs.get(changeId)?.threadId,
    changeForProof: async (proofId) => [...refs].find(([, r]) => r.proofId === proofId)?.[0],
  };
}

export function mongoIncidents(db: Db): IncidentIndex {
  const col = db.collection<{ _id: string; threadId: string; proofId?: string; workspaceId?: string; memory?: "state"; at: Date }>(COLLECTIONS.incidents);
  return {
    put: async ({ changeId, ...ref }) => void (await col.replaceOne({ _id: changeId }, { ...ref, memory: "state", at: new Date() }, { upsert: true })),
    threadOf: async (changeId) => (await col.findOne({ _id: changeId }))?.threadId,
    changeForProof: async (proofId) => (await col.findOne({ proofId }, { sort: { at: -1 } }))?._id,
  };
}

export function createOrchestrator(deps: {
  analyze(change: VendorChange): Promise<Impact[]>;
  agent: IncidentAgent;
  log?: Logger;
  incidents?: IncidentIndex;
  /** Runs once an incident is parked for approval, e.g. to post the Slack approval card (#637). */
  onParked?(change: VendorChange, impacts: Impact[], incident: IncidentView): Promise<void>;
}) {
  const log = deps.log ?? silentLog;
  const index = deps.incidents ?? memoryIncidents();

  /** Runs when a change is shipped; returns once the incident is parked for approval. */
  async function onChange(change: VendorChange): Promise<{ impacts: Impact[]; incident?: IncidentView }> {
    const impacts = await deps.analyze(change);
    log("info", "impacts flagged", { changeId: change._id, impacts: impacts.length });
    if (!impacts.length) return { impacts };
    // Tie the thread to its workspace when every impact has the same one, so the checkpoints are exported and deleted with it (#485).
    const owners = new Set(impacts.map((i) => i.workspaceId));
    const workspaceId = owners.size === 1 ? [...owners][0] : undefined;
    const incident = await deps.agent.startIncident(change._id, incidentThreadId(change._id, String(Date.now()), workspaceId));
    const proofId = (incident.state as { proof?: { _id?: string } } | undefined)?.proof?._id;
    await index.put({ changeId: change._id, threadId: incident.threadId, ...(proofId && { proofId }), ...(workspaceId && { workspaceId }) });
    log("info", "incident parked", { changeId: change._id, incidentId: incident.threadId, status: incident.status });
    await deps.onParked?.(change, impacts, incident).catch((err: Error) => log("warn", "approval request not posted", { changeId: change._id, error: err.message }));
    return { impacts, incident };
  }

  const threadOf = async (changeId: string) => {
    const t = await index.threadOf(changeId);
    if (!t) throw new UnknownIncident(`no incident for change ${changeId}`);
    return t;
  };

  return {
    onChange,
    /** The change whose parked incident is waiting on this proof, if any (POST /api/approvals {proofId}). */
    changeForProof: (proofId: string): Promise<string | undefined> => index.changeForProof(proofId),
    incident: async (changeId: string) => deps.agent.getState(await threadOf(changeId)),
    /** The in-app Approve button (backup to Slack) and the phone page land here. */
    decide: async (changeId: string, decision: Decision) => deps.agent.resume(await threadOf(changeId), decision),
  };
}
export type Orchestrator = ReturnType<typeof createOrchestrator>;
