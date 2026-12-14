# Architecture decisions

Short records of the decisions that shape Mend. Each has its context, the decision and its consequences. The diagrams are in [docs/architecture](architecture/README.md); a new decision gets the next number and never rewrites an old one (supersede it instead).

## ADR 1: MongoDB Atlas is the single store

**Context.** Mend keeps runs, workflows, vendor changes, impacts, failures, investigations, fixes, proofs, approvals, embeddings and the agent's paused state. A separate vector database, queue and state store would each need its own client, credentials and failure mode, for a one-day build.

**Decision.** Everything lives in one Atlas database (`src/core/db.ts`): `runs` as a time-series collection, the fix memory in `fixes` with an Atlas Search index and a Vector Search index, and the LangGraph checkpoint through `MongoDBSaver`. Lanes add collections only through `COLLECTIONS` in `src/core/db.ts`.

**Consequences.** One connection string (`MONGODB_URI`) and one backup story. Change streams can drive the UI and the agent from the same writes. Atlas Local runs the same features in CI. The M0 free tier caps us at three search indexes, so `fixes` gets two and nothing else gets one.

## ADR 2: Hybrid search with `$rankFusion`, app-side fusion as the fallback

**Context.** A break is matched by exact tokens (`invoice.subscription`) and by meaning ("subscription id missing on invoice"). Lexical search alone misses paraphrases, and vectors alone miss rare identifiers. `$rankFusion` ran on our M0 cluster (MongoDB 8.0.40, 14 Dec 2026); `$scoreFusion` did not.

**Decision.** `similar()` runs one `$rankFusion` over a `$search` pipeline and a `$vectorSearch` pipeline on `fixes`, with `scoreDetails` shown in the UI ("lexical #1, semantic #2, fused #1"). Where `$rankFusion` is unavailable, Mend runs both pipelines and fuses them in the app with reciprocal rank fusion (`src/memory/rrf.ts`, k = 60), which gives the same ranking.

**Consequences.** The fused rank is explainable on stage. Embeddings are voyage-3.5 (1024 dims) through the Atlas Model API at `ai.mongodb.com`; if `autoEmbed` doesn't work on M0, Mend embeds on write and says so. A new fix must be polled until searchable before the UI reveals it (index lag).

## ADR 3: Replay in Mend's own sandbox, never with customer credentials

**Context.** No automation platform has a true dry run: running a workflow writes real CRM records, sends real emails and charges real cards.

**Decision.** Proofs replay recorded runs in Mend's sandbox. Field mappings and n8n expressions run in a `node:vm` with a time limit, and on n8n a disposable instance re-runs only the changed nodes from recorded data. Make and Zapier are recorded fixtures. Customer credentials are never loaded into the sandbox.

**Consequences.** A proof never creates a real record, and business checks catch runs that succeed with wrong data. The proof is only as good as the recorded runs, so Mend replays the most recent ones and shows how many. We say plainly in Q&A that Make and Zapier are fixtures.

## ADR 4: A person always approves; never auto-apply

**Context.** Mend changes client production workflows. A wrong fix that applies itself breaks the client's business silently, and the platforms already own "self-healing" inside their own walls.

**Decision.** The agent stops at approve with a LangGraph `interrupt()`, its state parked in Atlas, until a person presses Approve in Slack or in the web app. Every decision is written to `approvals` with who, when and through which channel. There is no setting that skips it.

**Consequences.** Mend is change control (predict, prove, approve, deploy), not self-healing. Time to fix includes a human, which the demo shows on a phone. Because the state is in Atlas, the approval can arrive hours later or reach a different process.

## ADR 5: Change streams feed the live UI

**Context.** The demo shows each stage (flagged, matched, proved, approved) the moment it is written. Polling adds lag and load, and couples the UI to every writer.

**Decision.** The API server opens change streams on the stage collections and pushes each insert to browsers over Server-Sent Events. Writers just write to Atlas; they never call the UI.

**Consequences.** Each API instance runs its own change stream, so the server stays stateless and can scale out. SSE reconnects should resume from the last event id (a change-stream resume token). Change streams need a replica set, which Atlas and Atlas Local both are.

## ADR 6: Secrets only in the environment, never in a lane

**Context.** About ten agents build in parallel in a public repository. Any secret in a commit, fixture, log or test is public at once.

**Decision.** Secrets are read only from environment variables (`MONGODB_URI`, `VOYAGE_API_KEY`, `ANTHROPIC_API_KEY`, `N8N_URL`, `N8N_API_KEY`, `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`), and `.env.example` lists the names with no values. Lanes build against recorded responses and fakes; only the demo machine's `.env` holds the real n8n key. Secrets never appear in URLs, logs or error messages.

**Consequences.** Every adapter takes its config from env and works with a fake when it's unset, so CI and the lanes need no secrets. Rotating a key never needs a commit.

## ADR 7: Serverless on Vercel, all state in Atlas

**Context.** Persia decided Mend runs on Vercel (#88): `web/` as static files and the API as Vercel Functions, with no always-on server. Instances share no memory and can stop at any time.

**Decision.** The API is a stateless handler (`src/server`) wrapped by Vercel Functions; `src/server/main.ts` keeps `listen()` for local runs only. Every piece of state, including in-flight work, lives in Atlas. `GET /api/events` opens its own change stream per connection and resumes from `Last-Event-ID`. Failed n8n executions arrive by webhook (`POST /api/ingest/n8n`, shared secret); the poller stays a local script. Slow work (writing the fix, replay, AutoCua) runs after the response as a job recorded in Atlas and claimed once, so a second instance or a killed function neither loses nor repeats it (#155).

**Consequences.** Scaling out is free, and a restart loses nothing. Every external call needs a timeout shorter than the function limit (#160). An in-memory `EventHub` or an in-process change-stream callback only works locally.

## ADR 8: TypeScript end to end on one zod contract

**Context.** About ten lanes write code against the same data, and Mend is becoming a product (#118). Hand-copied types drift: three `Investigation` shapes already exist (#158).

**Decision.** TypeScript (strict, Node 22) everywhere. The zod schemas in `src/core/types.ts` are the contract, imported by the server, the agent and the web app, and changed only by a PR to that file. The web app is Vite + React 19 in `web/`, on the design tokens from `design/mend.css`. Collections are named only in `COLLECTIONS`.

**Consequences.** A change to the contract breaks the build in every lane that disagrees, at compile time rather than on stage. Lanes that need a new field propose it in `src/core/types.ts` instead of redefining a type locally.
