# Connect your platforms to Mend

Each platform tells Mend about a failed run by posting it to Mend's API. You set this up once per platform account.

| Platform | Route | Recipe |
|---|---|---|
| n8n | `POST /api/ingest/n8n` | [n8n.md](n8n.md), with the importable [n8n-error-trigger.json](n8n-error-trigger.json) |
| Make | `POST /api/ingest/make` | [make.md](make.md) |
| Zapier | `POST /api/ingest/zapier` | [zapier.md](zapier.md) |

**Status:** lane 8 mounts the routes (#337). Until then, n8n uses the shared-secret header in `docs/DEPLOY.md` §4, and the n8n workflow here sends that header too.

## How a request is signed
Every recipe sends three headers. Mend checks them in `src/ingest/webhooks/verify.ts`.

| Header | Value |
|---|---|
| `x-mend-timestamp` | the time it was sent, in unix seconds |
| `x-mend-nonce` | a one-time string of 8 to 128 characters (letters, digits, `_ . : -`) |
| `x-mend-signature` | `sha256=` followed by the hex HMAC-SHA256 of `timestamp.nonce.body`, keyed with the platform's secret |

`body` is the exact bytes posted, so build the JSON once, sign that string and send the same string. Mend refuses a request if any of these is true:
- the signature doesn't match;
- it's more than 5 minutes old (or 5 minutes in the future);
- its nonce has been seen before.

Secrets are env vars on the Mend deployment: `N8N_WEBHOOK_SECRET`, `MAKE_WEBHOOK_SECRET` and `ZAPIER_WEBHOOK_SECRET`. Make each one with `openssl rand -hex 32`. Never paste a secret into a file you commit.

## What happens next
Mend matches the body to a workflow it already knows by its id on the platform (the n8n workflow id, the Make scenario id or the Zap id). It stores the failure as a run, the same way the n8n poller does. The same execution sent twice is stored once.
