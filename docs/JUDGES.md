# Judges' Q&A crib

Short, true answers. If a question goes past what's here, say what's built and what's roadmap, and don't stretch. Stage script: [DEMO.md](DEMO.md).

## The one line

Mend tells automation agencies which client workflows a vendor change will break, before it breaks, and proves the fix on yesterday's real runs before anyone clicks approve.

## MongoDB: what we use and why

**Hybrid search with `$rankFusion`, shown with `scoreDetails`**
- *What:* matching a new break to past fixes. One aggregation fuses Atlas Search (lexical) and Atlas Vector Search (semantic) with reciprocal-rank fusion, on the `fixes` collection (`src/memory/similar.ts`, `src/memory/pipelines.ts`).
- *Why:* a break is identified by exact tokens like `invoice.subscription` or `2025-03-31.basil`, which vectors blur, and by meaning ("subscription id missing on invoice"), which keywords miss. You need both.
- *Why `scoreDetails`:* it's how we show the reasoning on screen: "lexical #1 · semantic #2 → fused #1". An agency won't trust a match it can't explain.
- *If asked:* runs on our free M0 cluster (MongoDB 8.0). `$scoreFusion` isn't available there, so we don't use it. If `$rankFusion` is ever missing, the same RRF maths runs in the app, and the UI says which one ran.

**Voyage embeddings and `autoEmbed`**
- *What:* `voyage-3.5`, 1024 dimensions, through the Atlas Model API (`ai.mongodb.com`), so embeddings come from the same platform as the data.
- *Honest status:* Atlas automated embedding (`autoEmbed`, voyage-4) is the design: Atlas embeds on write, with no pipeline of ours. We built a probe (`src/memory/probe-autoembed.ts`) that tests it on a cluster. Where it isn't available, as on the free tier, Mend embeds on write itself and says so. On a dedicated cluster it's a one-line index change.
- *The flywheel:* an approved fix is written back to `fixes` and becomes searchable, so the next similar break matches it instantly. We poll until it's searchable before revealing it, because search indexes lag writes by a moment.

**Change streams to Server-Sent Events**
- *What:* the live UI. `GET /api/events` opens an Atlas change stream on impacts, fixes, proofs and approvals for each browser and writes each change as an SSE frame (`api/events.ts`).
- *Why:* we run on stateless Vercel Functions, so there is no in-memory event bus. The database is the bus. Each frame's id is the change's resume token, so a dropped connection resumes with `Last-Event-ID` and nothing is missed or repeated.
- *What you saw:* every stage (flagged, matched, proved, approved) appears the moment it's written, not when a poll comes round.

**Time-series collection for runs**
- *What:* `runs` is a time-series collection (time field `startedAt`, meta field `workflowId`).
- *Why:* runs are append-only events read by workflow and time window, which is exactly what time series stores compactly and queries fast. The replay proof reads the last N runs of one workflow.
- *Gotcha we hit:* time-series collections don't enforce a unique `_id`, so the seed and `demo:reset` delete by the meta field before inserting, or a re-seed would duplicate runs.

**LangGraph `MongoDBSaver` checkpoints for human approval**
- *What:* the agent (investigate → match → fix → prove → approve → apply → remember) is a LangGraph graph. At `approve` it calls `interrupt()`, and its full state is checkpointed in Atlas by `MongoDBSaver` (`src/agent/`).
- *Why:* approval can take minutes or days, and serverless functions die in seconds. The agent is parked in Atlas, and the Slack or in-app click resumes it from the checkpoint on any instance.
- *The principle:* Mend never applies a fix without a person.

**Roadmap only (not live, say so):** `$rerank`, Queryable Encryption on run payloads, Atlas Stream Processing for vendor changelogs. Client platform secrets are already sealed with AES-256-GCM in the app.

## Why now: the 2027 break calendar

Every one of these is a dated change that breaks automations agencies run today. Each date is in `src/vendors/deadlines.ts`, with its source.

| Date | Vendor | What breaks |
|---|---|---|
| 14 Jan 2027 | OpenAI | GPT-4o snapshots shut down; workflows pinned to them stop answering |
| 21 Jan 2027 | Meta | Graph API v21 expires; automations pinned to v21 fail |
| 30 Mar 2027 | HubSpot | v4 APIs become unsupported; CRM syncs on them break |
| 1 Apr 2027 | Microsoft | Exchange Web Services shuts down in Exchange Online; mail and calendar automations on EWS stop |

The line: "Four dated breaks in the first hundred days of 2027, across the tools every agency's clients use. The platforms will fix their own workflows after a run fails. Mend tells you before."

## Likely questions

- **"Isn't this just self-healing?"** No. Platforms heal inside their own walls, after a failure. Mend works across n8n, Make and Zapier, flags workflows before they fail, and proves the fix with business checks. A person always approves.
- **"Is the replay safe?"** Yes. It runs in Mend's sandbox on recorded data, never with client credentials, so it never creates real records.
- **"What's live and what's recorded?"** n8n is live; Make and Zapier are recorded fixtures. The patch is cached for the stage; the replay is computed live.
- **"Why MongoDB?"** One store for runs, fixes, vectors, search, live events and agent state. Change streams drive the UI and the agent from the same writes, and there's one connection string.
