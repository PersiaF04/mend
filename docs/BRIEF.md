# Mend: brief for the swarm (Buildathon London, Tue 15 Dec 2026, demo at 20:15)

## Goal
Mend fixes broken automations before anyone notices. When a workflow run fails, because a vendor changed its API or a website changed its layout, Mend:
1. finds out why;
2. matches the failure to past breaks in MongoDB;
3. writes the fix;
4. proves it by replaying recorded runs (red, then green);
5. asks a person to approve in Slack.

Sponsor fit: MongoDB Atlas plus Voyage AI are the core, not an add-on.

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

## Wow layer (build in this order, only once steps 1–6 run end to end)
1. **Blast radius before the break:** a vendor change lands, and Mend lights up every affected workflow across 3 clients and 3 platforms (n8n, Make, Zapier as recorded fixtures) before any of them fails. It's one live map, the opening shot of the demo.
2. **The judge pulls the trigger:** a QR code on screen opens a phone page with one button, "Ship the Stripe change". The judge presses it, and the room watches Mend react.
3. **Live from MongoDB change streams:** the UI updates from Atlas change streams, not polling. Every stage (flagged, matched, proved, approved) appears the moment it's written.
4. **The second time is instant:** a second, similar break arrives and is matched from memory and fixed in seconds. A timer shows "first fix 90 s, this one 4 s".
5. **The silent-wrong-data catch:** a run reports success but writes a null subscription id. Mend's business checks flag it, which no platform does.
6. **Approve from the phone on stage:** the Slack Approve happens on Persia's phone, and the fix applies across all platforms at once.

## Rules
- **Usable from the first merge:** the path must run with fakes from the first PR (fake n8n, fake Slack, recorded AutoCua output, local Mongo or an Atlas free cluster), so the demo never depends on all the live services at once. There's an offline replay mode for the stage.
- **The first PR is the contract:** shared types (`Run`, `Failure`, `Investigation`, `Fix`, `Proof`, `Approval`), the Mongo collections and indexes, and the fake adapters. Nothing consumes the contract before it lands.
- **Secrets:** env vars only, never in git (`MONGODB_URI`, `VOYAGE_API_KEY`, `ANTHROPIC_API_KEY`, `N8N_URL`, `N8N_API_KEY`, `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`). `.env.example` lists the names.
- **UI:** Persia's plain design is the direction: `C:\Users\persi\src\mend-design\.web-design\directions\plain\` (home, break and fixed screens, plus `mend.css`). It must be understood in under a minute, work at 390 px on a phone, use plain words, and keep jargon behind "Details".
- **PRs:** small, 50–150 lines and never over 200. Conventional Commits, tests with each change, and green CI. TypeScript on Node 22. A public repo, PersiaF04/mend.
- **Architecture:** a RIFT-style Excalidraw overview drawing in the README from the first commit.

## Lanes
| Lane | Owner | What |
|---|---|---|
| 0 contract | Claude | types, Mongo schemas and indexes, fake adapters, the demo fixture (the Stripe Basil break plus 5 recorded runs) |
| 1 ingest | Claude | n8n failed-execution poller, then `runs` |
| 2 memory | Claude | Voyage embeddings, the Atlas Vector Search index on `failures`, `similar(failure)` |
| 3 investigate | Devin | AutoCua CLI adapter (JSON mode; watch mode for the stage); parses the answer and its source |
| 4 fix and proof | Claude | Claude patch for the workflow JSON; replay through n8n pinData, red then green; `proofs` |
| 5 approve | Devin | Slack message with before/after and an Approve button; applies the patch; `approvals` |
| 6 UI | Devin | home, break and fixed screens from the plain design; live via SSE; 390 px |
| 7 demo | Claude | an offline replay mode, a 3-minute run script, a seed command; README quick start |

## Kill switch
If steps 1–6 don't run end to end by **12:00 on Tue 15 Dec**, stop. The afternoon goes to polishing Witness instead.
