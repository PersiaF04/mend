# Getting started

Mend is **change control** for client automations across n8n, Make, and Zapier: **predict, prove, approve, deploy**. It is not self-healing — Mend never changes a live workflow without a person approving it first.

## How it works
1. **Flag** — a vendor change or failed run arrives; Mend lists every affected client workflow.
2. **Match** — Mend checks past breaks in memory to see what worked before.
3. **Fix** — Mend drafts a patched workflow that handles the new shape and edge cases.
4. **Prove** — Mend replays recorded runs in its own sandbox (old version red, fix green).
5. **Approve** — a person reviews the before/after and clicks Approve before anything deploys.

## Run it locally
Copy `.env.example` to `.env`, start the local database, seed sample data, and run the offline demo (no live accounts needed):

```sh
cp .env.example .env && docker compose up -d && npm i && npm run seed && npm run demo
```

Next: connect [n8n](connecting-n8n.md), [Make](connecting-make.md), or [Zapier](connecting-zapier.md), then read [how proofs work](how-proofs-work.md), [approvals](approvals.md), and [security](security.md).

<details><summary>Details</summary>
Requires Node 22.18+ and Docker. Local mode runs MongoDB Atlas Local (`MONGODB_URI`), hybrid search with `$rankFusion` + `voyage-3.5` embeddings (`VOYAGE_API_KEY` via `https://ai.mongodb.com/v1`), and Atlas change streams for live UI updates.
</details>
