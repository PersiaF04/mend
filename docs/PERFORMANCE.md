# Query performance

Every hot query in `src/` has an index (#440). The indexes are declared in `src/core/db.ts` (`INDEXES`, `PRODUCT_INDEXES`) and created by `ensureIndexes`, which `npm run seed` runs.

## Proof that the indexes are used

`src/core/explain.test.ts` runs `explain()` on each query below. It fails on a `COLLSCAN`, and on an in-memory `SORT` where the index should give the order. In CI it runs on Atlas Local (`MONGODB_TEST_URI`).

| Query | Call site | Index |
|---|---|---|
| Impacts of one change, by `detectedAt` | `src/server/store.ts` (blast-radius map) | `impacts {changeId, detectedAt, _id}` |
| Every impact, in order | `src/server/store.ts` | `impacts {detectedAt, _id}` |
| Latest approval on a proof | `src/server/wire.ts` | `approvals {proofId, decidedAt}` |
| Approvals, newest first | `src/server/wire.ts` | `approvals {decidedAt}` |
| n8n execution → workflow | `src/ingest/service.ts`, `importers.ts` | `workflows {platform, externalId}` |
| Runs of a workflow in a time window | `runs` (time series) | `runs {workflowId, startedAt}` (bucket scan; the final sort is allowed) |
| A workspace's clients by name | `src/product/clients.ts` | `clients {workspaceId, name}` |
| Audit log page, cursor page, by action | `src/product/audit.ts` | `audit_events {workspaceId, at, _id}`, `{workspaceId, action, at, _id}` |
| Open invites, latest expiry first | `src/product/invites.ts` | `invites {workspaceId, expiresAt}` |

## p95 on the seed

To measure, run these against the database you want to measure:

```sh
npm run seed
npm run bench:queries   # BENCH_RUNS=200 by default; reads only
```

`scripts/bench-queries.ts` runs each query above 200 times after 10 warm-ups. It prints a markdown table with p50, p95 and the index the winning plan used, ready to paste below.

**Not measured yet.** The lane that added this (r7-S) had no network route to the Atlas cluster. Run the script against the M0 cluster, then paste its table and the date here. The numbers will be dominated by the round trip to the cluster, not by the query, so compare runs from the same place.

| Query | Index | p50 ms | p95 ms |
|---|---|---|---|
| _run `npm run bench:queries`_ | | | |
