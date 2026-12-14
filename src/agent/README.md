# src/agent: the incident agent (lane 9)

One incident runs as a LangGraph graph:
investigate → match → fix → prove → **approve** (`interrupt()`) → apply → remember.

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
interface Decision { approved: boolean; by?: string; note?: string }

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
- A rejection ends the incident with `status: "rejected"` and applies nothing.

## Wiring real lanes

`defaultAgent(ports)` takes an `AgentPorts` (see `ports.ts`), typed with the core contract (`Impact`, `Investigation`, `Fix`, `Proof`). Until the impact,
investigate, memory and proof lanes land, `stubPorts` returns the Stripe Basil
demo answers. For your own checkpointer, use
`createAgent(ports, checkpointer)` from `agent.ts`.

## Tests

`npm test` runs the graph and API on `MemorySaver`. `default.test.ts` parks an
incident in one child process and approves it from a fresh one through Mongo:
it uses `MONGODB_URI` (or `MONGODB_TEST_URI`), an in-memory mongod when `CI`
is set, and skips otherwise.
