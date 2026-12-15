# Mend

[![ci](https://github.com/PersiaF04/mend/actions/workflows/ci.yml/badge.svg)](https://github.com/PersiaF04/mend/actions/workflows/ci.yml)
[![version](https://img.shields.io/github/v/release/PersiaF04/mend?label=version)](https://github.com/PersiaF04/mend/releases)

**Your automations say ✓. Some send garbage.** Mend reads the message every run actually sent, not just the success tick. When a vendor change breaks a workflow quietly (a renewal alert that now says "Renewal due: undefined"), Mend catches it, proves a fix on the workflow's own past runs and waits for a person to approve. MongoDB Atlas remembers every approved fix, so when the same break comes back Mend can apply the fix itself, once it proves 100% green on that workflow's past runs (the auto-fix setting: on in the demo workspace, off by default elsewhere).

**Live:** [mend-lovat-nu.vercel.app](https://mend-lovat-nu.vercel.app) (press **or try the demo**) · **Trailer:** [74 seconds](docs/media/mend-trailer.mp4), [vertical cut](docs/media/mend-trailer-9x16.mp4)

[![Mend trailer: the projector reads Verified after a judge broke the vendor from their phone](docs/media/trailer-poster.jpg)](docs/media/mend-trailer.mp4)

## The live demo

1. Put **/stage** on the projector. It watches the live n8n workflow "Renewal alerts" and shows its last good message.
2. A judge scans the QR code on **/stage/qr**, types their name on **/stage/break** and presses **Change how the billing app names the customer**. The fake vendor renames one field. Nothing errors.
3. The workflow's next run still reports success to n8n, but the alert now says `undefined`. The projector shows **Problem detected**, then the fix being tested on past runs, then **Waiting for** the judge.
4. Approve on the phone (or in Slack). Mend patches the workflow in n8n, reads it back and checks the next run: **Verified**. Undo stays open for 10 minutes.
5. Break it again. This time Mend finds the approved fix in Atlas, proves it again on past runs and, with auto-fix on, applies it without asking. The projector shows both times side by side: first fix with approval, second fix from memory.

<p>
  <img src="docs/screens/stage-break-390.png" width="22%" alt="The judge's phone page: Break it live, a name field and the button that renames the vendor field">
  <img src="docs/screens/stage-phone-done-390.png" width="22%" alt="The phone after the tap: Field renamed, with a checklist that ticks as Mend catches, proves and fixes the break">
</p>

**The break, the proof and the fix on the projector** (from the trailer):

<img src="docs/media/live-demo.gif" width="100%" alt="The projector page moving from Problem detected, with the alert reading Renewal due: undefined while n8n says success, to Waiting for Ava, then Verified with the customer name back">

| Problem detected | Waiting for a person | Verified |
|---|---|---|
| <img src="docs/screens/stage-detected-1440.png" alt="Problem detected: a field went missing. What the client just got reads Renewal due: undefined, and n8n says success"> | <img src="docs/screens/stage-approval-1440.png" alt="Waiting for Ava: approve on the phone, undo for 10 minutes, with a QR code to approve and the Atlas writes listed on the right"> | <img src="docs/screens/stage-verified-1440.png" alt="Verified: the renewal alert says Acme Gym again, with each pipeline step ticked"> |

## Around the app

| Home | Clients | Activity |
|---|---|---|
| <img src="docs/screens/home-1440.png" alt="Home: Evening. Everything ran fine today. Recent runs with the message each one sent, and a live rail of what Mend is watching"> | <img src="docs/screens/clients-live-1440.png" alt="Clients: each client with its automations on n8n, Make and Zapier, each marked healthy"> | <img src="docs/screens/activity-1440.png" alt="Activity: a dated trail of every fix applied and approved, with fix chains on the right"> |

<img src="docs/screens/landing-1440.png" width="100%" alt="Mend's landing page: Your automations say tick. Some send garbage. A live proof card and a button to try breaking the demo vendor">

## The problem

An agency runs hundreds of client automations on n8n, Make and Zapier. When a vendor changes its API (Stripe's Basil version removed `invoice.subscription`, for example), dozens of those workflows break at once. Nobody notices until a client does. Each platform only fixes its own workflows, and only after a run has already failed.

## What Mend does

1. **Flags** every client workflow that reads the changed field, across all three platforms, before any of them fails.
2. **Matches** the break to past breaks and the fixes that worked.
3. **Writes the fix.** For Stripe that is a structural change, not a field rename.
4. **Proves it** by replaying recorded runs in Mend's own sandbox: the old version goes red, the fix goes green, and business checks catch runs that "succeed" with bad data. No real records are created.
5. **Waits for a person.** You approve in Slack, on your phone or in the web app. Nothing is applied without that.

<p>
  <img src="docs/screens/break-1440.png" width="74%" alt="Mend on a laptop: a client's renewal alerts have said undefined since Tuesday, the fix tested on the last 20 alerts, all 20 now right, with Approve fix and Not now">
  <img src="docs/screens/break-390.png" width="22%" alt="The same Mend screen on a phone, with Approve fix at the bottom">
</p>

## The product

- **Workspaces** for an agency, with members (owner, engineer, viewer) and invite links that expire after 7 days. Sign in with GitHub, or try the demo workspace.
- **Clients**, each with a contact and a report email.
- **Connections** to n8n, Make and Zapier per client. Keys are encrypted before they are stored and never sent back; you only ever see the last 4 characters. **Test connection** checks the key works.
- **Approvals** in Slack (before and after, one Approve button), from a single-use phone link, or in the app. Only signed-in members with the right role can approve, and a workspace can require two people.
- **An audit log** of who approved, applied, rejected, connected and invited, and when. It is append-only.
- **A client proof report:** one page per client with runs watched, breaks caught and bad records after the fix.

## Quick start

You need Node 22.18 or later. Docker is only needed for a local database.

```sh
npm ci
npm run demo -- --offline --no-atlas   # the whole story from recorded data: no database, no network
```

With a database (MongoDB Atlas Local in Docker, or your Atlas cluster in `MONGODB_URI`):

```sh
cp .env.example .env          # keep the local default, or paste your Atlas URI
docker compose up -d          # Atlas Local, with Search and Vector Search
npm run seed                  # the Stripe break, 3 clients x 3 platforms, 50 recorded runs, 90 days of history
npm run demo                  # step through the story live; add --no-atlas to skip the database
npm run report -- --client "Acme Gym"   # writes report.html, the client proof report
```

Run the API and the web app:

```sh
node src/server/main.ts       # API on http://localhost:3000; it reads what npm run seed wrote
npm run dev -w web            # web app on http://localhost:5173
```

`npm test` runs the server tests, and `npm test -w web` runs the web app's tests.

## Use it from your own tools

- **CLI:** `node src/cli/index.ts scan | impacts | prove <workflowId> | approve <proofId> | report`. Set `MEND_URL` and `MEND_TRIGGER_TOKEN`.
- **OpenAPI:** [docs/api/openapi.yaml](docs/api/openapi.yaml) is generated from the shared schemas, and CI fails if it is out of date. `src/client` is a typed client for it.
- **MCP:** `npm run mcp` starts an MCP server on stdio (set `MEND_URL` and `MEND_TRIGGER_TOKEN`). It gives an assistant four tools: `list_impacts`, `search_fixes`, `get_proof` (read-only) and `request_approval`. An assistant can ask for approval, but only a person can approve.

## How it is built

TypeScript end to end (#118). One set of zod schemas in [`src/core/types.ts`](src/core/types.ts) is shared by the API, the web app and the OpenAPI spec.

| Part | What |
|---|---|
| Web app | Vite, React 19 and React Router in [`web/`](web), plain CSS on the design tokens |
| API | a stateless request handler in [`src/server`](src/server), run as Vercel Functions |
| Agent | LangGraph JS; it parks its state in Atlas while it waits for a person |
| Database | MongoDB Atlas holds every piece of state |
| Tests | `node --test`, Vitest, a Playwright storyline e2e and a quality gate at 390 and 1440 px |

Mend runs on **Vercel** (#88): `web/` as static files and `api/` as functions, with no always-on server. Live updates come from Atlas change streams, so any instance can serve them. To deploy your own, follow [docs/DEPLOY.md](docs/DEPLOY.md).

## Architecture

<!-- Generated by `npm run diagrams` from docs/architecture/architecture.yaml; edit the yaml, not this section. -->
![Hand-drawn overview of Mend in four bands. People: Developer or AI assistant, MCP server, Web app, Agency engineer, Client, Slack, Stripe changelog. Sources: GitHub, Make, n8n, Zapier, Voyage via Atlas, Anthropic API, AutoCua and its browser. Mend core: Product API, Pipeline API, Live events, Ingest, Replay sandbox, Orchestrator agent, Approvals, Client report. MongoDB Atlas: workspaces and clients, audit_events, workflows, runs, proofs and approvals, fixes, changes and impacts, checkpoints, failures and investigations. Arrows: Agency engineer signs in and watches the blast radius in Web app; Developer or AI assistant runs MCP server; Web app signs in and manages clients and connections Product API; Web app ships a vendor change Pipeline API; Live events pushes stage events Web app (event); Product API signs the engineer in with GitHub; Product API reads and writes workspace data workspaces and clients; Product API appends who did what audit_events; n8n posts failed executions Ingest (event); proofs and approvals streams every stage Live events (event); Orchestrator agent replays recorded runs Replay sandbox; Replay sandbox reruns changed nodes n8n; Replay sandbox stores red and green results proofs and approvals; Orchestrator agent applies the approved fix n8n; Orchestrator agent asks what replaced the field AutoCua and its browser; AutoCua and its browser reads the changelog Stripe changelog; Orchestrator agent embeds the failure Voyage via Atlas; Orchestrator agent asks for a patched workflow Anthropic API; Orchestrator agent matches past breaks fixes; Orchestrator agent writes the fix back as memory fixes; Orchestrator agent parks state at approve checkpoints; Approvals posts before and after Slack; Slack sends the button click Approvals (event). On Vercel (cdg1): static web plus stateless Functions; every piece of state is in Atlas. Replay uses recorded data, never client credentials. Nothing applies without a person.](docs/architecture/overview.svg)

The drawing is generated from [architecture.yaml](docs/architecture/architecture.yaml), the single source of truth for every diagram. Open the editable [overview.excalidraw](docs/architecture/overview.excalidraw) at [excalidraw.com](https://excalidraw.com); `npm run diagrams` regenerates it, and `npm run diagrams -- --svg` renders the SVG (each PR run of the diagrams workflow also uploads it as the `overview-svg` artifact). Why it is built this way: [docs/decisions.md](docs/decisions.md).

<details>
<summary>C4 views: system context, containers and the demo flow</summary>

### System context

```mermaid
flowchart TB
  engineer["<b>Agency engineer</b><br/><i>[person]</i><br/>Signs in, connects platforms, watches the blast radius, approves fixes"]:::person
  client["<b>Client</b><br/><i>[person]</i><br/>Owns the workflows; reads the monthly proof report"]:::person
  dev["<b>Developer or AI assistant</b><br/><i>[person]</i><br/>Drives Mend from a terminal, a script or an MCP host"]:::person
  mend["<b>Mend</b><br/><i>[software system]</i><br/>Tells agencies which client workflows a vendor change will break, and proves the fix on recorded runs. Runs on Vercel (region cdg1); all state in Atlas"]:::system
  stripe["<b>Stripe changelog</b><br/><i>[external system]</i><br/>Vendor change: API version Basil drops invoice.subscription"]:::external
  n8n["<b>n8n</b><br/><i>[external system]</i><br/>Client workflows, failed executions, the disposable replay instance"]:::external
  make["<b>Make</b><br/><i>[external system]</i><br/>Client scenarios over REST API v2 (recorded fixtures in the demo)"]:::external
  zapier["<b>Zapier</b><br/><i>[external system]</i><br/>Client zaps over REST v2, export/import to update (recorded in the demo)"]:::external
  autocua["<b>AutoCua and its browser</b><br/><i>[external system]</i><br/>Browser agent that reads the changelog and returns the answer with its source URL"]:::external
  anthropic["<b>Anthropic API</b><br/><i>[external system]</i><br/>Claude writes the patched workflow JSON"]:::external
  voyage["<b>Voyage via Atlas</b><br/><i>[external system]</i><br/>voyage-3.5 embeddings, 1024 dims, from ai.mongodb.com"]:::external
  slack["<b>Slack</b><br/><i>[external system]</i><br/>Before and after, Approve and Reject buttons"]:::external
  github["<b>GitHub</b><br/><i>[external system]</i><br/>Sign in with GitHub (OAuth app)"]:::external
  stripe -.->|"publishes API changes to [HTTPS]"| mend
  n8n -.->|"posts failed executions to [webhook]"| mend
  mend -->|"reads workflows and applies approved fixes in [REST]"| n8n
  mend -->|"reads scenarios and applies fixes in [REST v2]"| make
  mend -->|"reads zaps and applies fixes in [REST v2, export/import]"| zapier
  mend -->|"asks what replaced a field [CLI JSON]"| autocua
  autocua -->|"reads the changelog [browser]"| stripe
  mend -->|"asks for a patched workflow [HTTPS]"| anthropic
  mend -->|"embeds failures and fixes [HTTPS]"| voyage
  mend -->|"asks for approval [Web API]"| slack
  slack -.->|"sends the button click to [signed webhook]"| mend
  mend -->|"signs engineers in with [OAuth 2.0]"| github
  engineer -->|"signs in [HTTPS]"| mend
  engineer -->|"presses Approve in [Slack]"| slack
  client -->|"reads the proof report from [HTTPS]"| mend
  dev -->|"lists impacts and requests approvals through [CLI, MCP, HTTPS]"| mend
  classDef person fill:#08427b,stroke:#052e56,color:#fff
  classDef system fill:#1168bd,stroke:#0b4884,color:#fff
  classDef external fill:#8a8a8a,stroke:#6b6b6b,color:#fff
  classDef container fill:#438dd5,stroke:#2e6295,color:#fff
  classDef store fill:#00684a,stroke:#023430,color:#fff
```

### Containers

```mermaid
flowchart TB
  engineer["<b>Agency engineer</b><br/><i>[person]</i><br/>Signs in, connects platforms, watches the blast radius, approves fixes"]:::person
  client["<b>Client</b><br/><i>[person]</i><br/>Owns the workflows; reads the monthly proof report"]:::person
  dev["<b>Developer or AI assistant</b><br/><i>[person]</i><br/>Drives Mend from a terminal, a script or an MCP host"]:::person
  stripe["<b>Stripe changelog</b><br/><i>[external system]</i><br/>Vendor change: API version Basil drops invoice.subscription"]:::external
  n8n["<b>n8n</b><br/><i>[external system]</i><br/>Client workflows, failed executions, the disposable replay instance"]:::external
  make["<b>Make</b><br/><i>[external system]</i><br/>Client scenarios over REST API v2 (recorded fixtures in the demo)"]:::external
  zapier["<b>Zapier</b><br/><i>[external system]</i><br/>Client zaps over REST v2, export/import to update (recorded in the demo)"]:::external
  autocua["<b>AutoCua and its browser</b><br/><i>[external system]</i><br/>Browser agent that reads the changelog and returns the answer with its source URL"]:::external
  anthropic["<b>Anthropic API</b><br/><i>[external system]</i><br/>Claude writes the patched workflow JSON"]:::external
  voyage["<b>Voyage via Atlas</b><br/><i>[external system]</i><br/>voyage-3.5 embeddings, 1024 dims, from ai.mongodb.com"]:::external
  slack["<b>Slack</b><br/><i>[external system]</i><br/>Before and after, Approve and Reject buttons"]:::external
  github["<b>GitHub</b><br/><i>[external system]</i><br/>Sign in with GitHub (OAuth app)"]:::external
  subgraph mend["Mend [software system]"]
    web["<b>Web app</b><br/><i>[container: Vite, React 19, CSS Modules + tokens; static on Vercel]</i><br/>Sign-in, onboarding, clients, blast radius map, proofs, phone approve page"]:::container
    tools["<b>MCP server</b><br/><i>[container: TypeScript client from OpenAPI 3.1]</i><br/>mend CLI, MCP tools (list_impacts, search_fixes, get_proof, request_approval)"]:::container
    product["<b>Product API</b><br/><i>[container: Vercel Function, cdg1; HMAC session cookie]</i><br/>GitHub OAuth and the demo workspace; workspaces, members, invites, clients, connections, audit; rate limits"]:::container
    api["<b>Pipeline API</b><br/><i>[container: Vercel Function, cdg1, Fluid; stateless]</i><br/>Ships changes and flags impacts in the request; search, proofs, approvals, incidents"]:::container
    events["<b>Live events</b><br/><i>[container: Vercel Function, 300 s; SSE]</i><br/>One change stream per connection; frame id = resume token, Last-Event-ID resumes"]:::container
    ingest["<b>Ingest</b><br/><i>[container: webhook on Vercel (#300); poller locally]</i><br/>Takes failed executions, imports workflows and runs, parses field paths"]:::container
    agent["<b>Orchestrator agent</b><br/><i>[container: LangGraph JS, MongoDBSaver]</i><br/>investigate, match, fix, prove, approve (interrupt), apply, remember"]:::container
    approve["<b>Approvals</b><br/><i>[container: Slack interactivity, signed phone links]</i><br/>Approve or reject from Slack, the phone or the app; quorum, expiry, rollback"]:::container
    replay["<b>Replay sandbox</b><br/><i>[container: safe evaluator, disposable n8n]</i><br/>Replays recorded runs with business checks; never customer credentials"]:::container
    report["<b>Client report</b><br/><i>[container: HTML from Atlas]</i><br/>One page per client: runs watched, breaks caught, zero bad records"]:::container
    subgraph atlas["MongoDB Atlas"]
      runs[("<b>runs</b><br/><i>[data store: time series]</i><br/>Every run, its error and workflow version")]:::store
      workflows[("<b>workflows</b><br/><i>[data store: collection]</i><br/>Workflow JSON and the vendor field paths each one reads")]:::store
      changes[("<b>changes and impacts</b><br/><i>[data store: collection]</i><br/>vendor_changes and the workflows each change breaks")]:::store
      failures[("<b>failures and investigations</b><br/><i>[data store: collection]</i><br/>What broke and why, with the source URL")]:::store
      fixes[("<b>fixes</b><br/><i>[data store: Atlas Search + Vector Search]</i><br/>Fix memory; hybrid search with $rankFusion")]:::store
      proofs[("<b>proofs and approvals</b><br/><i>[data store: collection]</i><br/>Red then green replay results; who approved what, and when")]:::store
      checkpoints[("<b>checkpoints</b><br/><i>[data store: MongoDBSaver: checkpoints, checkpoint_writes]</i><br/>LangGraph state parked while waiting for a person")]:::store
      tenancy[("<b>workspaces and clients</b><br/><i>[data store: collections, scoped by workspaceId]</i><br/>workspaces, members, invites, clients, connections (keys sealed AES-256-GCM), rate_limits")]:::store
      audit[("<b>audit_events</b><br/><i>[data store: append-only collection]</i><br/>Who connected, approved, applied or invited, and when")]:::store
    end
  end
  engineer -->|"signs in and watches the blast radius in [HTTPS]"| web
  web -->|"signs in and manages clients and connections [/api/auth, /api/clients [cookie]]"| product
  product -->|"signs the engineer in with [OAuth 2.0, CSRF state]"| github
  product -->|"reads and writes workspace data [find, scoped by workspaceId]"| tenancy
  product -->|"stores platform keys sealed [AES-256-GCM envelope]"| tenancy
  product -->|"tests a connection [GET /workflows?limit=1]"| n8n
  product -->|"appends who did what [insertOne]"| audit
  dev -->|"runs [mend CLI, MCP stdio]"| tools
  tools -->|"lists impacts and requests approval [HTTPS, OpenAPI 3.1]"| api
  web -->|"ships a vendor change [POST /api/changes]"| api
  api -->|"records the change [replaceOne]"| changes
  api -->|"finds workflows reading the field [find]"| workflows
  api -->|"flags each impact in the request [bulkWrite upsert]"| changes
  api -->|"starts an incident [orchestrator; Atlas job (#155)]"| agent
  n8n -.->|"posts failed executions [POST /api/ingest/n8n, shared secret]"| ingest
  ingest -->|"imports scenarios and runs from [REST v2]"| make
  ingest -->|"imports zaps and runs from [REST v2]"| zapier
  ingest -->|"stores the run and error [insertOne]"| runs
  ingest -->|"records the failure [upsert]"| failures
  agent -->|"asks what replaced the field [CLI JSON]"| autocua
  autocua -->|"reads the changelog [browser]"| stripe
  agent -->|"saves the answer and source URL [updateOne]"| failures
  agent -->|"embeds the failure [HTTPS, voyage-3.5]"| voyage
  agent -->|"matches past breaks [$rankFusion]"| fixes
  agent -->|"asks for a patched workflow [Messages API]"| anthropic
  agent -->|"replays recorded runs [in process]"| replay
  replay -->|"reads yesterday's runs [find]"| runs
  replay -->|"reruns changed nodes [POST /rest/workflows/{id}/run]"| n8n
  replay -->|"stores red and green results [insertOne]"| proofs
  agent -->|"parks state at approve [interrupt(), MongoDBSaver]"| checkpoints
  agent -->|"asks a person [in process]"| approve
  approve -->|"posts before and after [chat.postMessage]"| slack
  engineer -->|"presses Approve [Slack]"| slack
  slack -.->|"sends the button click [signed webhook (#299)]"| approve
  web -->|"approves from the phone [HMAC-signed link]"| approve
  approve -->|"records the approval [insertOne]"| proofs
  approve -->|"appends the decision [insertOne]"| audit
  approve -->|"resumes the graph [Command(resume), threadId]"| agent
  agent -->|"applies the approved fix [PUT /api/v1/workflows/{id}]"| n8n
  agent -->|"applies the approved fix [PATCH blueprint (recorded)]"| make
  agent -->|"applies the approved fix [export/import (recorded)]"| zapier
  agent -->|"writes the fix back as memory [insertOne]"| fixes
  proofs -.->|"streams every stage [change stream, resumeAfter]"| events
  changes -.->|"streams flagged impacts [change stream, resumeAfter]"| events
  events -.->|"pushes stage events [SSE, id = resume token]"| web
  client -->|"reads the proof report [HTTPS]"| report
  report -->|"counts runs watched and breaks caught [aggregate]"| runs
  classDef person fill:#08427b,stroke:#052e56,color:#fff
  classDef system fill:#1168bd,stroke:#0b4884,color:#fff
  classDef external fill:#8a8a8a,stroke:#6b6b6b,color:#fff
  classDef container fill:#438dd5,stroke:#2e6295,color:#fff
  classDef store fill:#00684a,stroke:#023430,color:#fff
```

### The demo flow

```mermaid
sequenceDiagram
  autonumber
  actor engineer as Agency engineer
  participant web as Web app
  participant product as Product API
  participant tenancy as workspaces and clients
  participant api as Pipeline API
  participant changes as changes and impacts
  participant workflows as workflows
  participant events as Live events
  participant agent as Orchestrator agent
  participant autocua as AutoCua and its browser
  participant stripe as Stripe changelog
  participant failures as failures and investigations
  participant voyage as Voyage via Atlas
  participant fixes as fixes
  participant anthropic as Anthropic API
  participant replay as Replay sandbox
  participant runs as runs
  participant n8n as n8n
  participant proofs as proofs and approvals
  participant checkpoints as checkpoints
  participant approve as Approvals
  participant slack as Slack
  participant audit as audit_events
  participant make as Make
  participant zapier as Zapier
  Note over engineer,web: sign in
  engineer->>web: signs in and watches the blast radius in [HTTPS]
  web->>product: signs in and manages clients and connections [/api/auth, /api/clients [cookie]]
  product->>tenancy: reads and writes workspace data [find, scoped by workspaceId]
  Note over web,api: change
  web->>api: ships a vendor change [POST /api/changes]
  api->>changes: records the change [replaceOne]
  Note over api,workflows: impact
  api->>workflows: finds workflows reading the field [find]
  api->>changes: flags each impact in the request [bulkWrite upsert]
  changes--)events: streams flagged impacts [change stream, resumeAfter]
  events--)web: pushes stage events [SSE, id = resume token]
  api->>agent: starts an incident [orchestrator#59; Atlas job (#155)]
  Note over agent,autocua: match
  agent->>autocua: asks what replaced the field [CLI JSON]
  autocua->>stripe: reads the changelog [browser]
  agent->>failures: saves the answer and source URL [updateOne]
  agent->>voyage: embeds the failure [HTTPS, voyage-3.5]
  agent->>fixes: matches past breaks [$rankFusion]
  Note over agent,anthropic: fix
  agent->>anthropic: asks for a patched workflow [Messages API]
  Note over agent,replay: prove
  agent->>replay: replays recorded runs [in process]
  replay->>runs: reads yesterday's runs [find]
  replay->>n8n: reruns changed nodes [POST /rest/workflows/{id}/run]
  replay->>proofs: stores red and green results [insertOne]
  proofs--)events: streams every stage [change stream, resumeAfter]
  Note over agent,checkpoints: approve
  agent->>checkpoints: parks state at approve [interrupt(), MongoDBSaver]
  agent->>approve: asks a person [in process]
  approve->>slack: posts before and after [chat.postMessage]
  engineer->>slack: presses Approve [Slack]
  slack--)approve: sends the button click [signed webhook (#299)]
  approve->>proofs: records the approval [insertOne]
  approve->>audit: appends the decision [insertOne]
  approve->>agent: resumes the graph [Command(resume), threadId]
  Note over agent,n8n: apply
  agent->>n8n: applies the approved fix [PUT /api/v1/workflows/{id}]
  agent->>make: applies the approved fix [PATCH blueprint (recorded)]
  agent->>zapier: applies the approved fix [export/import (recorded)]
  Note over agent,fixes: remember
  agent->>fixes: writes the fix back as memory [insertOne]
  events--)web: pushes stage events [SSE, id = resume token]
```

Key and details: [docs/architecture](docs/architecture/README.md).

</details>

## Why MongoDB Atlas

| Feature | Why Mend uses it |
|---|---|
| **Hybrid search with `$rankFusion`** | An error has exact words (`invoice.subscription`) and a meaning. Atlas Search finds the words, Vector Search finds the meaning, and `$rankFusion` merges the two lists. If a cluster lacks it, Mend runs both searches and merges them in the app. |
| **Voyage embeddings through Atlas** | Failures and fixes are embedded with `voyage-3.5` from Atlas's model endpoint, so there is no separate embedding service. |
| **Change streams** | Every stage (flagged, matched, proved, approved) reaches the screen the moment it is written, with no polling. Serverless instances share no memory, so each live connection opens its own stream and resumes after a reconnect. |
| **Time-series collection** | Recorded runs are append-only and read by time window, which is what time series are for. |
| **Agent state in Atlas** | The agent's checkpoint is saved in Atlas while it waits, so an approval hours later carries on where it stopped, on any instance. |
| **TTL index** | Rate-limit counters delete themselves when they expire. |
| **Fix memory** | Every approved fix is written back, so the next similar break is matched in seconds. |

## Security

- Secrets live only in environment variables, never in git. [`.env.example`](.env.example) and [docs/DEPLOY.md](docs/DEPLOY.md) list the names.
- Platform keys are sealed with AES-256-GCM (`MEND_ENCRYPTION_KEY`, with key rotation) and never returned by the API.
- Sessions are signed httpOnly cookies (`MEND_SESSION_SECRET`). Shipping a change, approving and the demo routes need `MEND_TRIGGER_TOKEN`. The n8n webhook checks a shared secret, and Slack requests are verified with Slack's signing secret.
- Replay uses recorded data in Mend's own sandbox, never a client's credentials. Workflow expressions are evaluated by a restricted parser, not by running code.
- Slack decisions come only from allowlisted people, must be fresh and count once. Phone approve links work once.
- Request bodies are checked against the zod schemas, and changes are rate-limited.
- Nothing is applied without a person.

Known gaps and their issues are in the [threat model](docs/security/THREAT-MODEL.md). User-facing notes: [docs/guide/security.md](docs/guide/security.md).

## Versioning and releases

[`VERSION`](VERSION) is the single source of truth, and CI fails if `package.json` doesn't match it. `GET /api/version` returns `mend <version> (<git sha>)`. Mend follows [Semantic Versioning](https://semver.org/).

To release, bump `VERSION` and `package.json` and run `npm run changelog` in one PR. It writes the version's section in CHANGELOG.md from the Conventional Commits since the last tag. Merge it, then tag main: `git tag v0.1.0 && git push origin v0.1.0`. The [release workflow](.github/workflows/release.yml) publishes that section as the GitHub Release. Past releases: [CHANGELOG.md](CHANGELOG.md).

## More

- [Getting started](docs/guide/getting-started.md), and connecting [n8n](docs/guide/connecting-n8n.md), [Make](docs/guide/connecting-make.md) and [Zapier](docs/guide/connecting-zapier.md)
- [How proofs work](docs/guide/how-proofs-work.md) and [approvals](docs/guide/approvals.md)
- [Design decisions](docs/decisions.md) and the [quality bar](docs/QUALITY.md)

Make and Zapier are recorded fixtures in the demo, not live connections. n8n is live when `N8N_URL` and `N8N_API_KEY` are set.

## Contributing

Keep pull requests to 50-150 changed lines, never over 200, each green on its own. Write [Conventional Commits](https://www.conventionalcommits.org/); the release notes are built from them. Add a test with every change, and a regression test with every bug fix.

## License

[MIT](LICENSE). Built for Buildathon London by MongoDB & HYPE, 15 December 2026.
