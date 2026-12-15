# What Mend stores, and how to get it out or delete it

Scope: `main` as of 14 Dec 2026, plus the data lifecycle lane (#374 to #379). Everything lives in one MongoDB Atlas database (default name `mend`). Mend has no other datastore: no local disk, no cache, no logs holding payloads (#88). The registry of workspace-scoped collections is `src/product/lifecycle/scope.ts`, which both export and delete walk.

## Where it lives and how it's protected

- **At rest:** Atlas encrypts every cluster's storage at rest (AES-256, Atlas-managed keys). Customer-managed keys and Queryable Encryption on payloads are roadmap only.
- **In transit:** TLS between Mend's functions and Atlas (`mongodb+srv://`) and to every vendor API. The web app is HTTPS only, and the session cookie is `Secure`, `HttpOnly` and `SameSite=Lax`.
- **Platform API keys:** sealed with AES-256-GCM (`src/crypto/envelope.ts`), using a fresh IV per seal and a key version stored beside the ciphertext so keys can rotate. The key is `MEND_ENCRYPTION_KEY` in env, never in Atlas. The API returns only the last 4 characters, and export redacts the envelope.
- **Sessions and invites:** HMAC-signed tokens (`MEND_SESSION_SECRET`). Sessions are stateless and last 7 days; nothing server-side stores them.
- **Secrets never stored:** `MONGODB_URI`, `ANTHROPIC_API_KEY`, `VOYAGE_API_KEY`, `N8N_API_KEY`, `SLACK_*` and `MEND_*` keys are env only.

## Collections

| Collection | What it holds | Scoped by | Kept for |
|---|---|---|---|
| `workspaces` | agency name, slug, plan | `_id` | until the workspace is deleted |
| `members` | GitHub user id and login, optional name and avatar URL, role | `workspaceId` | until removed or the workspace is deleted |
| `invites` | role, creator, expiry (no email) | `workspaceId` | until the workspace is deleted; dead after 7 days; the creator's open invites are revoked when they're removed (#378) |
| `clients` | client name, contact and report emails | `workspaceId` | until deleted |
| `connections` | platform, base URL, **sealed** API key, last 4, status | `workspaceId` | until disconnected or the workspace is deleted |
| `audit_events` | who did what to which id, and when (append-only) | `workspaceId` | until the workspace is deleted; then one tombstone remains (see below) |
| `workflows` | the platform's workflow JSON | `workspaceId` | until the workspace is deleted |
| `runs` (time-series) | recorded run payloads: invoices, customer ids, amounts | `workspaceId` | `MEND_RETENTION_RUNS_DAYS` (default: forever) |
| `failures` | the platform's error text, field path, embedding | `workspaceId` | `MEND_RETENTION_FAILURES_DAYS` (default: forever) |
| `impacts`, `investigations`, `fixes`, `proofs`, `approvals` | the change-control record: what broke, why (source URL), the patch, replay verdicts, who approved | `workspaceId` | until the workspace is deleted |
| `run_daily`, `past_changes`, `incidents` | the 90-day history behind the analytics | `workspaceId` (`meta.workspaceId` for `run_daily`) | until the workspace is deleted |
| `vendor_changes` | public vendor changelog facts | shared, not customer data | kept |
| `rate_limits` | the client IP or user id (plain, in `_id`) and a counter | none | about 1 minute (TTL index on `expiresAt`) |
| `checkpoints`, `checkpoint_writes` | LangGraph agent state while an approval waits | `thread_id` prefix `ws:<id>/` | see gaps |

`runs` and `failures` can carry personal data from a client's own systems (names and emails inside an invoice payload). Mend treats them as the client's data: a workspace can export them and delete them, and they're the first to expire under retention.

## Retention

Retention is off by default, so the recorded demo runs never expire. To turn it on, set the env and run the job once per deploy or config change. The TTL settings live in the database.

```sh
MEND_RETENTION_RUNS_DAYS=30 MEND_RETENTION_FAILURES_DAYS=90 node src/product/lifecycle/retention.ts
```

`runs` uses the time-series collection's `expireAfterSeconds`. `failures` gets a TTL index on `occurredAt` named `retention_ttl`. `0` or unset means keep forever. Atlas removes expired documents within about a minute of expiry.

## Export

`GET /api/workspace/export`, for any member, returns one JSON file (`mend.workspace-export/1`) with every row from every collection in the table above that belongs to the workspace. Sealed secrets, and any field named like a secret, token, password, API key, authorization header or cookie, read `"[redacted]"`.

## Delete

- **A workspace:** `DELETE /api/workspace?confirm=<exact workspace name>`, owner only. The demo workspace can't be deleted. Every workspace-scoped row in every collection above is deleted, and the session cookie is cleared. One `audit_events` tombstone is then written (`action: "delete"`, target the workspace id, with the actor, the time and per-collection counts) so the deletion itself is provable. It holds no names or content.
- **A member:** `DELETE /api/members/:id` (owner). Their access ends on their next request, because every request checks the member row, and their open invites are revoked.
- **Backups:** Atlas snapshots (where the cluster tier has them) age out on Atlas's own schedule. A deleted workspace is gone from backups once the last snapshot holding it expires.

## Known gaps

- **Rows without a workspace id:** `workspaceId` is still optional on the core types (#149). Rows written before every writer sets it aren't reached by export or delete. The demo writers tag the demo workspace.
- **Agent checkpoints** are found by the `ws:<id>/` prefix on their thread id (#485). An incident whose impacts span several workspaces is untagged, so it is not exported or deleted with any of them.
- **Audit retention:** `audit_events` is append-only and has no TTL. It goes only with its workspace.
