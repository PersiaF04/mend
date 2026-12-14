# src/agent: the incident agent (lane 9)

One incident runs as a LangGraph graph:
investigate → match → fix → prove → **approve** (`interrupt()`) → decide → remember (approved only).

At `approve` the run stops and its state is parked in the checkpointer. With
`MONGODB_URI` set that is Atlas (`MongoDBSaver`, collections `checkpoints` and
`checkpoint_writes` in db `mend`), so the incident can be approved from another
process or after a restart. Without it, `MemorySaver` keeps state in-process.

## Calling it (server, lane 8; approve, src/approve)

```ts
import { startIncident, resume, getState, closeAgent } from "./agent/default.ts";

startIncident(changeId: string, threadId?: string): Promise<IncidentView>
resume(threadId: string, decision: Decision): Promise<IncidentView>
getState(threadId: string): Promise<IncidentView>
closeAgent(): Promise<void> // closes the Mongo connection, e.g. on shutdown
```

```ts
// The approvals doc's own fields (src/core/types.ts), so the agent and src/approve share one model.
type Decision = Pick<Approval, "decision" | "by" | "channel"> & { note?: string };
// The HTTP body stays { approved: boolean, by? }: toDecision() maps it.

interface IncidentView {
  threadId: string;
  status: "running" | "waiting_for_approval" | "applied" | "rejected" | "unknown";
  pending?: ApprovalRequest; // set while waiting: what Slack / the in-app button shows
  state: Partial<Incident>;  // impacts, investigation, matches, patch, proof, decision, applied
}

interface ApprovalRequest { changeId: string; patch: Fix; proof: Proof } // Fix, Proof: src/core/types.ts
```

- `startIncident` runs up to the approval step and returns with
  `status: "waiting_for_approval"`. Keep the `threadId`: put it in the Slack
  button's value.
- `resume` throws if the incident isn't waiting for approval, so a double
  click on Approve can't apply twice.
- Both outcomes go through the `decide` port, which in production is
  `makeApprover().decide()` (src/server/wire.ts): one path records the
  `approvals` doc and, only when approved, applies the patch. A rejection ends
  the incident with `status: "rejected"` and applies nothing.

## Wiring real lanes

`defaultAgent(ports)` takes an `AgentPorts` (see `ports.ts`), typed with the core contract (`Impact`, `Investigation`, `Fix`, `Proof`).
It defaults to `demoPorts` (`demo-ports.ts`) over lane 0's demo world: impacts
from `src/impact`, the investigation from `src/investigate`'s recorded AutoCua
run, the fix from `src/fix` (`generateFix`) and the proof from `src/proof`
(`prove`, over recorded runs reshaped to Basil). The server's composition root,
`src/server/wire.ts`, overrides impacts, memory and decide with the real lanes
over Atlas. Change ids: `change-stripe-basil` (lane 0) or
`chg-stripe-basil` (impact fixture). For your
own checkpointer, use `createAgent(ports, checkpointer)` from `agent.ts`.

## Tests

`npm test` runs the graph and API on `MemorySaver`. `default.test.ts` parks an
incident in one child process and approves it from a fresh one through Mongo:
it uses `MONGODB_URI` (or `MONGODB_TEST_URI`), an in-memory mongod when `CI`
is set, and skips otherwise.
