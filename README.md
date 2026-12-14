# Mend

[![ci](https://github.com/PersiaF04/mend/actions/workflows/ci.yml/badge.svg)](https://github.com/PersiaF04/mend/actions/workflows/ci.yml)
[![version](https://img.shields.io/github/v/release/PersiaF04/mend?label=version)](https://github.com/PersiaF04/mend/releases)

**Mend tells automation agencies which client workflows a vendor change will break, before it breaks, and proves the fix on yesterday's real runs before anyone presses Approve.**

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

**What to press:** open the app, press **See the fix Mend tested** to see the red and green replay, then press **Approve fix**. On stage, a judge scans a QR code and presses **Ship the Stripe change** on their phone.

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
![Hand-drawn overview of Mend in four bands. People: Agency engineer, Web UI, Slack, Client. Sources: Make, Zapier, n8n, Anthropic API, AutoCua and its browser, Stripe changelog. Mend core: Ingest, API, Orchestrator agent, Replay sandbox, Client report. MongoDB Atlas: runs, workflows, changes and impacts, failures and investigations, fixes, Voyage via Atlas, checkpoints, proofs, approvals. Arrows: Agency engineer watches the blast radius in Web UI; Web UI ships a vendor change API; API pushes stage events Web UI (event); n8n posts failed executions Ingest (event); Ingest stores the run and error runs; changes and impacts wakes on a new change API (event); API starts an incident Orchestrator agent; Orchestrator agent asks what replaced the field AutoCua and its browser; AutoCua and its browser reads the changelog Stripe changelog; Orchestrator agent matches past breaks fixes; Orchestrator agent embeds the failure Voyage via Atlas; Orchestrator agent asks for a patched workflow Anthropic API; Orchestrator agent replays recorded runs Replay sandbox; Replay sandbox reruns changed nodes n8n; Replay sandbox stores red and green results proofs; Orchestrator agent asks for approval Slack; Slack sends the button click API (event); Orchestrator agent applies the approved fix n8n; Orchestrator agent writes the fix back as memory fixes; Orchestrator agent parks state at approve checkpoints. Replay uses recorded data in Mend's own sandbox, never client credentials. Nothing applies without a person.](docs/architecture/overview.svg)

The drawing is generated from [architecture.yaml](docs/architecture/architecture.yaml), the single source of truth for every diagram. Open the editable [overview.excalidraw](docs/architecture/overview.excalidraw) at [excalidraw.com](https://excalidraw.com); `npm run diagrams` regenerates it, and `npm run diagrams -- --svg` renders the SVG (each PR run of the diagrams workflow also uploads it as the `overview-svg` artifact). Why it is built this way: [docs/decisions.md](docs/decisions.md).

<details>
<summary>C4 views: system context, containers and the demo flow</summary>

### System context

```mermaid
flowchart TB
  engineer["<b>Agency engineer</b><br/><i>[person]</i><br/>Watches the blast radius, reviews proofs, approves fixes"]:::person
  client["<b>Client</b><br/><i>[person]</i><br/>Owns the workflows; reads the monthly proof report"]:::person
  mend["<b>Mend</b><br/><i>[software system]</i><br/>Tells agencies which client workflows a vendor change will break, and proves the fix on recorded runs"]:::system
  stripe["<b>Stripe changelog</b><br/><i>[external system]</i><br/>Vendor change: API version Basil drops invoice.subscription"]:::external
  n8n["<b>n8n</b><br/><i>[external system]</i><br/>Client workflows, failed executions, the disposable replay instance"]:::external
  make["<b>Make</b><br/><i>[external system]</i><br/>Client scenarios (recorded fixtures in the demo)"]:::external
  zapier["<b>Zapier</b><br/><i>[external system]</i><br/>Client zaps (recorded fixtures in the demo)"]:::external
  autocua["<b>AutoCua and its browser</b><br/><i>[external system]</i><br/>Browser agent that reads the changelog and returns the answer with its source URL"]:::external
  anthropic["<b>Anthropic API</b><br/><i>[external system]</i><br/>Claude writes the patched workflow JSON"]:::external
  voyage["<b>Voyage via Atlas</b><br/><i>[external system]</i><br/>voyage-3.5 embeddings, 1024 dims, from ai.mongodb.com"]:::external
  slack["<b>Slack</b><br/><i>[external system]</i><br/>Before and after, one Approve button"]:::external
  stripe -.->|"publishes API changes to [HTTPS]"| mend
  mend -->|"reads runs and applies approved fixes in [REST]"| n8n
  mend -->|"imports recorded runs from [fixtures]"| make
  mend -->|"imports recorded runs from [fixtures]"| zapier
  mend -->|"asks what replaced a field [CLI JSON]"| autocua
  autocua -->|"reads the changelog [browser]"| stripe
  mend -->|"asks for a patched workflow [HTTPS]"| anthropic
  mend -->|"embeds failures and fixes [HTTPS]"| voyage
  mend -->|"asks for approval [Web API]"| slack
  engineer -->|"watches and approves in [HTTPS]"| mend
  engineer -->|"presses Approve in [Slack]"| slack
  client -->|"reads the proof report from [HTTPS]"| mend
  classDef person fill:#08427b,stroke:#052e56,color:#fff
  classDef system fill:#1168bd,stroke:#0b4884,color:#fff
  classDef external fill:#8a8a8a,stroke:#6b6b6b,color:#fff
  classDef container fill:#438dd5,stroke:#2e6295,color:#fff
  classDef store fill:#00684a,stroke:#023430,color:#fff
```

### Containers

```mermaid
flowchart TB
  engineer["<b>Agency engineer</b><br/><i>[person]</i><br/>Watches the blast radius, reviews proofs, approves fixes"]:::person
  client["<b>Client</b><br/><i>[person]</i><br/>Owns the workflows; reads the monthly proof report"]:::person
  stripe["<b>Stripe changelog</b><br/><i>[external system]</i><br/>Vendor change: API version Basil drops invoice.subscription"]:::external
  n8n["<b>n8n</b><br/><i>[external system]</i><br/>Client workflows, failed executions, the disposable replay instance"]:::external
  make["<b>Make</b><br/><i>[external system]</i><br/>Client scenarios (recorded fixtures in the demo)"]:::external
  zapier["<b>Zapier</b><br/><i>[external system]</i><br/>Client zaps (recorded fixtures in the demo)"]:::external
  autocua["<b>AutoCua and its browser</b><br/><i>[external system]</i><br/>Browser agent that reads the changelog and returns the answer with its source URL"]:::external
  anthropic["<b>Anthropic API</b><br/><i>[external system]</i><br/>Claude writes the patched workflow JSON"]:::external
  voyage["<b>Voyage via Atlas</b><br/><i>[external system]</i><br/>voyage-3.5 embeddings, 1024 dims, from ai.mongodb.com"]:::external
  slack["<b>Slack</b><br/><i>[external system]</i><br/>Before and after, one Approve button"]:::external
  subgraph mend["Mend [software system]"]
    web["<b>Web UI</b><br/><i>[container: Vite, React, static on Vercel]</i><br/>Home, break and fixed screens, blast radius map, phone trigger page"]:::container
    api["<b>API</b><br/><i>[container: Vercel Functions, Node]</i><br/>Stateless; ships changes, flags impacts, streams stages over SSE"]:::container
    ingest["<b>Ingest</b><br/><i>[container: Vercel Function; poller locally]</i><br/>Takes failed executions, imports recorded runs, parses field paths"]:::container
    agent["<b>Orchestrator agent</b><br/><i>[container: LangGraph JS, background job]</i><br/>investigate, match, fix, prove, approve (interrupt), apply, remember"]:::container
    report["<b>Client report</b><br/><i>[container: HTML from Atlas]</i><br/>One page per client: runs watched, breaks caught, zero bad records"]:::container
    replay["<b>Replay sandbox</b><br/><i>[container: Node vm, disposable n8n]</i><br/>Replays recorded runs with business checks; never customer credentials"]:::container
    subgraph atlas["MongoDB Atlas"]
      runs[("<b>runs</b><br/><i>[data store: time series]</i><br/>Every run, its error and workflow version")]:::store
      workflows[("<b>workflows</b><br/><i>[data store: collection]</i><br/>Workflow JSON and the vendor field paths each one reads")]:::store
      changes[("<b>changes and impacts</b><br/><i>[data store: collection]</i><br/>vendor_changes and the workflows each change breaks")]:::store
      failures[("<b>failures and investigations</b><br/><i>[data store: collection]</i><br/>What broke and why, with the source URL")]:::store
      fixes[("<b>fixes</b><br/><i>[data store: Atlas Search + Vector Search]</i><br/>Fix memory; hybrid search with $rankFusion")]:::store
      proofs[("<b>proofs</b><br/><i>[data store: collection]</i><br/>Red then green replay results")]:::store
      approvals[("<b>approvals</b><br/><i>[data store: collection]</i><br/>Who approved what, and when")]:::store
      checkpoints[("<b>checkpoints</b><br/><i>[data store: MongoDBSaver: checkpoints, checkpoint_writes]</i><br/>LangGraph state parked while waiting for a person")]:::store
    end
  end
  engineer -->|"watches the blast radius in [HTTPS]"| web
  web -->|"ships a vendor change [POST /api/changes]"| api
  api -->|"records the change [replaceOne]"| changes
  changes -.->|"wakes on a new change [change stream]"| api
  api -->|"finds workflows reading the field [find]"| workflows
  api -->|"flags each impact [bulkWrite upsert]"| changes
  api -->|"starts an incident [job, waitUntil]"| agent
  n8n -.->|"posts failed executions [webhook, shared secret]"| ingest
  ingest -->|"imports recorded runs from [fixtures]"| make
  ingest -->|"imports recorded runs from [fixtures]"| zapier
  ingest -->|"stores the run and error [insertOne]"| runs
  ingest -->|"records the failure [upsert]"| failures
  agent -->|"asks what replaced the field [CLI JSON]"| autocua
  autocua -->|"reads the changelog [browser]"| stripe
  agent -->|"saves the answer and source URL [updateOne]"| failures
  agent -->|"embeds the failure [HTTPS, voyage-3.5]"| voyage
  agent -->|"matches past breaks [$rankFusion]"| fixes
  agent -->|"asks for a patched workflow [Messages API]"| anthropic
  agent -->|"replays recorded runs [job]"| replay
  replay -->|"reads yesterday's runs [find]"| runs
  replay -->|"reruns changed nodes [POST /rest/workflows/{id}/run]"| n8n
  replay -->|"stores red and green results [insertOne]"| proofs
  agent -->|"parks state at approve [MongoDBSaver]"| checkpoints
  agent -->|"asks for approval [chat.postMessage]"| slack
  engineer -->|"presses Approve [Slack]"| slack
  slack -.->|"sends the button click [signed webhook]"| api
  api -->|"records the approval [insertOne]"| approvals
  api -->|"resumes the graph [resume(threadId)]"| agent
  agent -->|"applies the approved fix [PUT /api/v1/workflows/{id}]"| n8n
  agent -->|"writes the fix back as memory [insertOne]"| fixes
  proofs -.->|"streams every stage [change stream per SSE connection]"| api
  api -.->|"pushes stage events [SSE]"| web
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
  participant web as Web UI
  participant api as API
  participant changes as changes and impacts
  participant workflows as workflows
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
  participant proofs as proofs
  participant checkpoints as checkpoints
  participant slack as Slack
  actor engineer as Agency engineer
  participant approvals as approvals
  Note over web,api: change
  web->>api: ships a vendor change [POST /api/changes]
  api->>changes: records the change [replaceOne]
  changes--)api: wakes on a new change [change stream]
  Note over api,workflows: impact
  api->>workflows: finds workflows reading the field [find]
  api->>changes: flags each impact [bulkWrite upsert]
  api--)web: pushes stage events [SSE]
  api->>agent: starts an incident [job, waitUntil]
  Note over agent,autocua: match
  agent->>autocua: asks what replaced the field [CLI JSON]
  autocua->>stripe: reads the changelog [browser]
  agent->>failures: saves the answer and source URL [updateOne]
  agent->>voyage: embeds the failure [HTTPS, voyage-3.5]
  agent->>fixes: matches past breaks [$rankFusion]
  Note over agent,anthropic: fix
  agent->>anthropic: asks for a patched workflow [Messages API]
  Note over agent,replay: prove
  agent->>replay: replays recorded runs [job]
  replay->>runs: reads yesterday's runs [find]
  replay->>n8n: reruns changed nodes [POST /rest/workflows/{id}/run]
  replay->>proofs: stores red and green results [insertOne]
  Note over agent,checkpoints: approve
  agent->>checkpoints: parks state at approve [MongoDBSaver]
  agent->>slack: asks for approval [chat.postMessage]
  engineer->>slack: presses Approve [Slack]
  slack--)api: sends the button click [signed webhook]
  api->>approvals: records the approval [insertOne]
  api->>agent: resumes the graph [resume(threadId)]
  Note over agent,n8n: apply
  agent->>n8n: applies the approved fix [PUT /api/v1/workflows/{id}]
  Note over agent,fixes: remember
  agent->>fixes: writes the fix back as memory [insertOne]
  api--)web: pushes stage events [SSE]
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
