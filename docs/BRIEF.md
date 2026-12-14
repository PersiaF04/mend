# Mend: brief for the swarm (Buildathon London, Tue 15 Dec 2026, demo at 20:15)

## Goal
Mend fixes broken automations before anyone notices. When a workflow run fails, because a vendor changed its API or a website changed its layout, Mend:
1. finds out why;
2. matches the failure to past breaks in MongoDB;
3. writes the fix;
4. proves it by replaying recorded runs (red, then green);
5. asks a person to approve in Slack.

Sponsor fit: MongoDB Atlas plus Voyage AI are the core, not an add-on.

**One line:** Mend tells automation agencies which client workflows a vendor change will break, before it breaks, and proves the fix on yesterday's real runs before anyone clicks approve.

**Frame:** change control for client automations (predict, prove, approve, deploy). It isn't "self-healing": the platforms own self-healing inside their own walls, and Mend is the cross-platform evidence layer. Never auto-apply without a person.

**Positioning:** Mend is a cross-platform guard for agencies that run many clients' automations. The platforms only fix their own workflows, and only after a run has failed. Mend is different in three ways:
- It works across n8n, Make and Zapier.
- It flags every affected workflow before it breaks.
- It proves each fix by replaying recorded runs with business checks, so a test never creates real records.

## The one demo path (build this first, end to end, nothing else until it runs)
1. **Break:** an n8n "send invoice" workflow fails, because Stripe API version Basil removed `invoice.subscription`.
2. **Ingest:** Mend picks up the failed execution (n8n API) and stores the run, error and workflow version in Atlas (`runs`).
3. **Investigate:** AutoCua (`autocua watch "find what replaced invoice.subscription in Stripe's Basil changelog" https://docs.stripe.com/changelog`, visible browser for the demo) returns the replacement field, with its source URL.
4. **Memory:** Voyage embeds the failure. Atlas Vector Search over `failures` shows "matches 2 past breaks in 2 other workflows", and the same fix applies.
5. **Fix and proof:**
   - Claude writes the patched workflow JSON. The fix is structural: read `invoice.parent.subscription_details.subscription` after checking `invoice.parent.type`, not a field rename.
   - **The proof moment:** a naive rename looks fine but fails on one-off invoices that have no subscription. Show that red result before the real fix goes green.
   - Mend replays the last 5 recorded runs through n8n with pinData shaped to the post-change API: old version red, patched version green.
   - The results are stored in `proofs`.
6. **Approve:** a Slack message shows the before and after, with one Approve button. Approve applies the patch to n8n and records it in `approvals`.
7. **Stretch, only after 1–6 run:** a UI bot breaks because a button moved. AutoCua finds it by intent, and Mend updates the step.

## MongoDB, used the way MongoDB's own people rate highest
- **Hybrid search with `$rankFusion`** over the fix memory: exact error tokens (`invoice.subscription`) from Atlas Search, plus meaning from vectors. Show `scoreDetails` in the UI ("lexical #1 · semantic #2 → fused #1").
- **Automated embedding** (`autoEmbed`, voyage-4): Atlas embeds on write, with no embedding pipeline.
- **The memory flywheel:** an approved fix is written back to `fixes`, and the next similar break matches it instantly. Poll until the new fix is searchable before revealing it (index lag).
- **Change streams** trigger the impact analysis and feed the live UI.
- **Agent state parked in Atlas:** a LangGraph `MongoDBSaver` checkpoint plus `interrupt()` while waiting for the Slack approval.
- **Time-series collection** for runs.
- **Verified on our free M0 cluster (14 Dec, MongoDB 8.0.40):** `$rankFusion` runs and the search-index API works, so hybrid search is in. M0 allows 3 search indexes: one Atlas Search index plus one vector index on `fixes` is enough. `$scoreFusion` is not available, so don't use it.
- **Voyage via Atlas, verified:** the key is an Atlas Model API key and the endpoint is `https://ai.mongodb.com/v1/embeddings` (not api.voyageai.com). Use `voyage-3.5`, which returns 1024 dims; size the vector index to match. Env: `VOYAGE_API_KEY`, `VOYAGE_BASE_URL=https://ai.mongodb.com/v1`.
- **Check in lane 0:** whether `autoEmbed` works on M0. If not, fall back to Voyage API embeddings plus `$vectorSearch` and `$search` fused in the app, and say so honestly. A dedicated London cluster from the credits would fix this.
- **Roadmap only, never live:** `$rerank`, Queryable Encryption on payloads, Stream Processing.

## The live n8n workflow (built 14 Dec, Persia's n8n cloud)
- The workflow "Mend demo: Acme Gym invoice to renewal deal" has id `3uYBw1cQvJGTzd5G` and is unpublished.
- Its nodes: webhook `POST /webhook-test/mend-demo-acme-invoice` → Set "Map invoice to deal" (reads `body.data.object.subscription`) → IF "Has subscription id?" → "Record renewal deal", or Stop and Error "Fail: no subscription id".
- Verified: a Basil-shaped `invoice.paid` event fails with "Renewal deal has no subscription id (invoice in_demo_0042)" (execution 6214). This is the real failed execution lane 1 ingests on stage.
- **The structural fix** is the Set expression `{{ $json.body.data.object.parent?.type === 'subscription_details' ? $json.body.data.object.parent.subscription_details.subscription : null }}`, with one-off invoices routed to a "one-off sale" branch rather than failing.
- `N8N_URL` and `N8N_API_KEY` stay only in Persia's `.env`, never in any lane. Lanes build against recorded n8n responses.

## Replay must be side-effect free
No platform has a true dry run, so replay runs in Mend's own sandbox and never with customer credentials. On n8n, a disposable instance re-runs only the changed nodes from recorded data (`POST /workflows/{id}/run` with `runData` and `dirtyNodeNames`). Make and Zapier are recorded fixtures in the demo; be honest about that in Q&A.

## Stage safety
- Cache the generated patch (and say so on stage), but run the replay live.
- Keep an in-app Approve button as a backup to Slack.
- Have a phone hotspot, a warm-up query and a local 90-second MP4 to switch to within 10 s.
- Features freeze at 15:00, then 10 timed rehearsals.

## Wow layer (build in this order, only once steps 1–6 run end to end)
1. **Blast radius before the break:** a vendor change lands, and Mend lights up every affected workflow across 3 clients and 3 platforms (n8n, Make, Zapier as recorded fixtures) before any of them fails. It's one live map, the opening shot of the demo.
2. **The judge pulls the trigger:** a QR code on screen opens a phone page with one button, "Ship the Stripe change". The judge presses it, and the room watches Mend react.
3. **Live from MongoDB change streams:** the UI updates from Atlas change streams, not polling. Every stage (flagged, matched, proved, approved) appears the moment it's written.
4. **The second time is instant:** a second, similar break arrives and is matched from memory and fixed in seconds. A timer shows "first fix 90 s, this one 4 s".
5. **The silent-wrong-data catch:** a run reports success but writes a null subscription id. Mend's business checks flag it, which no platform does.
6. **Client proof report** (1 h): a one-page report an agency sends its client: runs watched, breaks caught, zero bad records. This answers "paying for nothing to happen".
7. **Approve from the phone on stage:** the Slack Approve happens on Persia's phone, and the fix applies across all platforms at once.

## Rules
- **Usable from the first merge:** the path must run with fakes from the first PR (fake n8n, fake Slack, recorded AutoCua output, local Mongo or an Atlas free cluster), so the demo never depends on all the live services at once. There's an offline replay mode for the stage.
- **The first PR is the contract:** shared types (`Run`, `Failure`, `Investigation`, `Fix`, `Proof`, `Approval`), the Mongo collections and indexes, and the fake adapters. Nothing consumes the contract before it lands.
- **Secrets:** env vars only, never in git (`MONGODB_URI`, `VOYAGE_API_KEY`, `ANTHROPIC_API_KEY`, `N8N_URL`, `N8N_API_KEY`, `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`). `.env.example` lists the names.
- **UI:** Persia's plain design is the direction: `C:\Users\persi\src\mend-design\.web-design\directions\plain\` (home, break and fixed screens, plus `mend.css`). It must be understood in under a minute, work at 390 px on a phone, use plain words, and keep jargon behind "Details".
- **PRs:** small, 50–150 lines and never over 200. Conventional Commits, tests with each change, and green CI. TypeScript on Node 22. A public repo, PersiaF04/mend.
- **Architecture:** a RIFT-style Excalidraw overview drawing in the README from the first commit.

## Lanes
Claude's lanes run as **Claude cloud agents**, one per lane, in parallel. The Devins run in Devin Cloud. Nothing builds on the laptop.

**Wave 0 (first, about 1 h):** lane 0 must land before anything consumes it. The Devins start in parallel on the parts that don't need it.

| Lane | Owner | What | Needs lane 0? |
|---|---|---|---|
| 0 contract | Claude cloud agent A | types (`Run`, `Failure`, `Investigation`, `Fix`, `Proof`, `Approval`, `Impact`), Mongo collections and indexes, fake adapters, the demo fixture (the Stripe Basil break, 3 clients × 3 platforms, 50 recorded runs including one-off invoices) | lands first |
| 1 ingest | Claude cloud agent B | n8n failed-execution poller, Make/Zapier fixture importers, then `runs` | yes |
| 2 memory | Claude cloud agent C | Voyage embeddings, the Atlas Vector Search index on `failures`, `similar(failure)`, the change-streams feed to the UI | yes |
| 4 fix and proof | Claude cloud agent D | the Claude patch (structural Basil fix), replay plus business checks, the naive fix failing on one-off invoices, `proofs`; the silent-wrong-data check | yes |
| 7 demo | Claude cloud agent E | offline replay mode, the seed command, the run script, README quick start, the Excalidraw overview | yes |
| 6 UI | **devin** | home, break and fixed screens from the plain design (390 px), the blast-radius map, the QR "Ship the Stripe change" phone page; starts on static screens with mock data during wave 0 | wires in after |
| 5 approve | **devin-2** | Slack message with before/after and Approve, phone approve, applying the fix across platforms, `approvals`; starts on the Slack app and message layout during wave 0 | wires in after |
| 3 investigate | **devin-3** | AutoCua adapter (JSON mode, plus watch mode for the stage) reading Stripe's changelog, returning the answer and its source URL; starts on the AutoCua call and parsing during wave 0 | wires in after |

**Ownership by path:**
- Claude: `src/core`, `src/adapters`, `src/memory`, `src/proof`, `src/demo`, `fixtures/`.
- devin: `web/`.
- devin-2: `src/approve`.
- devin-3: `src/investigate`.

Shared types change only through a PR to `src/core/types.ts`, reviewed by Claude.

**Merge rules:**
- Each PR is merged by whoever opened it, once CI is green and Claude has reviewed it.
- Post `board:` lines on the hub when a lane starts or merges.

**Checkpoints (Tue 15 Dec):**
- 09:00: steps 1–6 run with fakes.
- 12:00: kill switch; they run live with Atlas.
- 15:00: the wow layer is in; feature freeze.
- 15:00–17:30: rehearse ten times, record the fallback MP4.

## Kill switch
If steps 1–6 don't run end to end by **12:00 on Tue 15 Dec**, stop. The afternoon goes to polishing Witness instead.
