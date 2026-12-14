# Mend

Mend fixes broken automations before anyone notices. When a workflow run fails because a vendor changed its API or a website changed its layout, Mend:
1. finds out why, reading the vendor's changelog with a browser agent;
2. matches the failure to past breaks in MongoDB Atlas, with Voyage AI embeddings and Vector Search;
3. writes the fix;
4. proves it by replaying recorded runs (red, then green);
5. asks a person to approve in Slack.

Built for Buildathon London by MongoDB & HYPE (15 Dec 2026). The build brief is in [docs/BRIEF.md](docs/BRIEF.md).

## Architecture

![Mend architecture in four bands. Sources: n8n failed runs and workflow JSON, Make and Zapier recorded runs, and the Stripe changelog where API version Basil drops invoice.subscription. Mend core, left to right: ingest stores each run and its error, impact flags every workflow the change breaks, memory matches past breaks and their fixes, fix and proof replays recorded runs red then green, and approve waits for a person, so nothing auto-applies. MongoDB Atlas: runs as a time series, hybrid search with $rankFusion over Atlas Search words and Voyage vectors, fixes and proofs (each approved fix is written back as memory), and change streams that carry every stage live. People: the client report built from runs (runs watched, breaks caught, zero bad records), the web UI with the blast radius map fed live by change streams, and Slack approve with before, after and one Approve button. Replay uses recorded data in Mend's own sandbox, never client credentials.](docs/architecture/overview.svg)

Open [`overview.excalidraw`](docs/architecture/overview.excalidraw) at [excalidraw.com](https://excalidraw.com) to edit it; `node docs/architecture/render.mjs docs/architecture/overview.excalidraw` re-exports the SVG (needs `@playwright/test`, or `PLAYWRIGHT_FROM` pointing at a folder that has it).
