# Mend threat model (STRIDE)

Scope: the code on `main` as of ffb0029 (14 Dec 2026). It covers auth, platform connections, webhooks, Slack signing, phone approve links, the replay sandbox and the MCP surface. Every gap below was read in the code, and each real one has an issue for its owning lane. Nothing here was pen-tested against a live deploy.

STRIDE: **S**poofing, **T**ampering, **R**epudiation, **I**nformation disclosure, **D**enial of service, **E**levation of privilege.

## Assets and trust boundaries

- **Secrets** (env only): `MONGODB_URI`, `N8N_API_KEY`, `SLACK_SIGNING_SECRET`, `MEND_TRIGGER_TOKEN`, `MEND_SESSION_SECRET`, `MEND_ENCRYPTION_KEY`, `ANTHROPIC_API_KEY`, `VOYAGE_API_KEY`.
- **Customer data in Atlas:** workflow definitions, recorded run payloads (invoices and the like), failures, proofs, approvals.
- **The power to change a client's workflow:** an approved fix is PUT to n8n. This is the asset that matters most.
- **Boundaries:** browser ↔ API (`src/server`, `api/`); Slack ↔ interactivity route; phone ↔ approve endpoint; Mend ↔ n8n/Make/Zapier; untrusted text (workflow JSON, vendor changelogs read by AutoCua, Claude output) ↔ the replay sandbox.

## Summary of gaps

| # | Area | STRIDE | Severity | Issue |
|---|---|---|---|---|
| 1 | Replay sandbox escapes `node:vm` | E, I | Critical | #203 (lane 4) |
| 2 | Reads unauthenticated, CORS `*` | I | High | #204 (lane 8) |
| 3 | `POST /api/proofs` unguarded | D | Medium | #204 (lane 8) |
| 4 | Approver name taken from the body | R | Medium | #204 (lane 8) |
| 5 | Raw error text in 500s and `/readyz` | I | Low | #204 (lane 8) |
| 6 | Rollback and in-app approve unauthenticated | E | High (latent) | #205 (lane 5) |
| 7 | Phone links reusable within TTL | S, R | Medium | #205 (lane 5) |
| 8 | Slack retries not deduped; no approver allowlist | T, E | Medium | #205 (lane 5) |
| 9 | Unbounded bodies on approve routes | D | Low | #205 (lane 5) |
| 10 | n8n PUT path built from an unencoded workflowId | T | Low | #205 (lane 5) |

"Latent" means the handler exists and is tested but isn't mounted by `src/server` yet.

## Auth (`src/auth/session.ts`, `src/server/app.ts`)

- **What holds:** session cookies are HMAC-SHA256 signed, compared in constant time, `HttpOnly; Secure; SameSite=Lax`, and carry an expiry. The server refuses to start sessions without a secret of 32+ characters. Roles are read from Atlas on every request, so removing a member takes effect at once. Write routes on the API server need `MEND_TRIGGER_TOKEN` (constant-time compare), and they stay closed when it is unset.
- **S:** the trigger token is one shared bearer. Anyone who holds it is "in-app", and nothing tells people apart.
- **R:** `by` on `/api/approvals` and `/api/incidents/:id/decision` comes from the body (gap 4).
- **I:** no route calls `requireSession`. Every GET, plus the SSE stream, is open, and CORS defaults to `*` (gap 2).
- **Residual:** a stateless session can't be revoked before `exp`, which is 7 days (8 h for demo sessions). Role checks soften this; a deny-list would close it.

## Platform connections (n8n, Make, Zapier)

- **What holds:** `src/crypto/envelope.ts` seals API keys with AES-256-GCM, a fresh 12-byte IV per seal, key versions for rotation, and AAD to bind a secret to its owner. `ConnectionViewSchema` strips the secret from API output, and `last4()` is the only part ever shown. Today the n8n key is read from the environment, and Make and Zapier are recorded fakes, so no customer credentials exist in Atlas yet.
- **T/I:** `seal`/`open` default `aad` to `""`. Callers must pass the connection id, or a sealed secret can be swapped from one connection to another without detection. This is a requirement on the #149 connection routes, not a bug today.
- **T:** gap 10. `fix.workflowId` goes straight into the n8n URL path.
- **E:** a Mend n8n key is a full-scope API key. Use a dedicated n8n user per client that can only edit the workflows Mend manages.

## Webhooks and triggers

- Mend runs no inbound n8n/Make/Zapier webhook. Lane 1 polls the n8n API (`src/ingest`), so this route is outbound only.
- `POST /api/changes` and `/api/changes/:id/ship` are the external triggers ("Ship the Stripe change"). Both are token-guarded, and bodies are capped at 64 kB and validated by Zod in the store.
- **D:** `POST /api/proofs` has no guard (gap 3), and nothing applies a rate limit. A `rate_limits` TTL collection exists in `src/product/db.ts`, but nothing writes to it yet.

## Slack signing (`src/notify/slack/verify.ts`, `interactivity.ts`)

- **What holds:** a `v0` HMAC over `v0:<ts>:<raw body>`, a 300 s timestamp window checked before the compare, a constant-time compare, and no throws. Bad signatures get 401, and bad payloads get 400 with nothing leaked.
- **T/R:** gap 8. Slack retries and double clicks call `decide` again, and so do replays inside the 300 s window. `proofId` comes from `callback_id` and isn't checked against the fix. `freshDecide` isn't applied.
- **E:** anyone in the Slack workspace who can see the message can approve. Allow only listed Slack user ids, and use `quorum.ts` for two-person approval.

## Phone approve links (`src/approve/phoneLink.ts`, `endpoint.ts`)

- **What holds:** an HMAC over `mend-phone/v1:<fixId>:<proofId>:<expires>`, a constant-time compare, a 15-minute TTL, and the ids taken from the signed link, never from the body.
- **S/R:** gap 7. A link carries no nonce and isn't marked used, so anyone who sees it (a projected QR code, a photo, a screen share) can decide again and again until it expires. The decision isn't part of the signature.
- **E:** gap 6. `POST /api/approvals/rollback` and in-app approve on this handler need no auth at all.
- **Note:** ids are joined with `:`. Today they come from `randomUUID`-style generators, but if ids ever contain `:`, length-prefix the fields.

## Replay sandbox (`src/proof/`)

- **What holds:** a replay never calls a platform and never uses customer credentials. `prove()` is pure, runs recorded inputs through the patched mapping in-process, and writes only `proofs`.
- **E/I (critical):** gap 1. `evalN8n` uses `vm.runInNewContext`, and `node:vm` is not a security boundary. `$json.constructor.constructor("return process")()` reaches the host `process`, which gives `process.env` with every secret above and `child_process`. The expressions come from customer workflow JSON and from Claude's patch. The patch can be steered by prompt injection in changelog pages that AutoCua reads. Verified on main with a one-line repro (#203).
- **D:** the 50 ms `timeout` only bounds synchronous code.

## MCP surface

- There is no MCP server in the code yet (#191 plans `src/mcp/`). Requirements for it:
  - Read-only tools by default.
  - Any tool that approves or applies must go through `approver.decide` with a named person. An agent never approves.
  - Tool output that carries workflow or changelog text is marked untrusted, because it is a prompt-injection channel into the caller's agent.
  - A per-client token that is scoped to a workspace, and never the trigger token.

## Cross-cutting

- **No secrets in git:** `.env.example` lists names only. A grep of `fixtures/` for API-key-shaped strings found none.
- **Logging:** the request log records method, path, status and time, never bodies or headers. Keep it that way when #163 adds error causes.
- **Supply chain:** pinned by `package-lock.json`. `npm ci` in CI.
