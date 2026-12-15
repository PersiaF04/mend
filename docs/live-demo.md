# Live demo: a real break, caught and fixed on stage

A real n8n workflow on your own server polls a vendor and posts a renewal alert to Slack. On stage the vendor renames a field, and the alert starts saying `Renewal due: undefined · $1,200.00 · 2026-12-31`. Nothing errors. Mend sees the bad alert, writes a fix, proves it on the workflow's past runs, and posts an approval card to Slack. You tap **Approve** on your phone, Mend updates the n8n workflow through n8n's API, and the next alert reads `Renewal due: Acme Gym · …`.

The vendor is **Mend's demo vendor**, a tiny API inside Mend (`/api/vendor/*`, every answer carries `x-mend-demo-vendor: true`). It stands in for a Stripe-style rename: v1 sends `customer_name`, v2 sends `customer.display_name`.

## How the pieces connect

```
n8n (your server)                                      Mend (Vercel)
Every minute → Get renewals ───────────────────────▶ GET  /api/vendor/renewals
             → Compose alert → Post renewal alert ──▶ Slack #renewals
             → Prepare report → Sign → Report run ──▶ POST /api/ingest/n8n   (HMAC)
                                                        │ healthy run: stored as replay history
                                                        │ "undefined" in the output: silent break
                                                        ▼
                                  impact → fix → proof on past runs → approval card in Slack
Approve on your phone ────────────────────────────────▶ POST /api/slack/interactions
                                                        └▶ PUT {N8N_API_URL}/api/v1/workflows/{id}
```

The workflow is [`fixtures/live-demo/renewal-alerts.n8n.json`](../fixtures/live-demo/renewal-alerts.n8n.json).

## Environment

Never commit any of these values. Generate the secrets with `openssl rand -hex 32`.

**Vercel (Mend):**

| Variable | What it is |
|---|---|
| `MONGODB_URI` | Atlas, as today. |
| `MEND_VENDOR_ADMIN_TOKEN` | Unlocks the vendor's v1/v2 switch (`x-vendor-admin-token`). Unset means the switch is closed. |
| `N8N_WEBHOOK_SECRET` | HMAC secret for `POST /api/ingest/n8n`. Must be the same value on the n8n server. |
| `N8N_API_URL` | Your n8n's public HTTPS address, e.g. `https://n8n.example.com`. Mend reads the workflow from here and applies the fix here. `N8N_URL` still works. |
| `N8N_API_KEY` | An n8n API key (n8n → Settings → n8n API → Create an API key). |
| `SLACK_BOT_TOKEN` | Bot token (`xoxb-…`) with `chat:write`. Mend posts the approval card with it. |
| `SLACK_SIGNING_SECRET` | Your Slack app's signing secret. Mend verifies the Approve click with it. |
| `MEND_SLACK_CHANNEL` | Where the approval card goes, e.g. `#renewals`. Invite the bot there. |
| `MEND_SLACK_APPROVERS` | Comma-separated Slack user ids allowed to approve (yours: profile → ⋯ → Copy member ID). |
| `ANTHROPIC_API_KEY` | Optional. Claude drafts the fix; without it the rule rewrite does. Same result for this rename. |

**n8n server:**

| Variable | Why |
|---|---|
| `N8N_WEBHOOK_SECRET` | Same value as on Vercel. The **Sign (HMAC-SHA256)** node reads it with `$env`. |
| `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` | Lets nodes read `$env.N8N_WEBHOOK_SECRET`. |
| `N8N_PUBLIC_API_DISABLED` unset (or `false`) | Mend uses the public API to read and update the workflow. |

**Slack app:** Interactivity on, with Request URL `https://YOUR-MEND-APP.vercel.app/api/slack/interactions`. Bot scope `chat:write`. In n8n, add a **Slack API** credential with the bot token, so n8n can post the alert.

## One-time setup

1. **Import.** In n8n, go to **Workflows** → **Add workflow** → **⋯** → **Import from File…** and pick `renewal-alerts.n8n.json`.
2. **Point it at Mend.** In **Get renewals** and **Report run to Mend**, replace `YOUR-MEND-APP.vercel.app` with your Mend host.
3. **Slack.** In **Post renewal alert**, pick your Slack credential and the channel.
4. **Save and activate.** Note the workflow id from the address bar (`/workflow/<id>`).
5. **Keep a baseline** to restore between rehearsals:

   ```sh
   curl -s "$N8N_API_URL/api/v1/workflows/$WF" -H "X-N8N-API-KEY: $N8N_API_KEY" \
     | jq '{name, nodes, connections, settings}' > stage-baseline.json   # keep it out of git
   ```

## Stage runbook

Set `MEND=https://YOUR-MEND-APP.vercel.app`, `TOKEN=$MEND_VENDOR_ADMIN_TOKEN` and `WF=<n8n workflow id>` in your shell.

**1. Reset** (before the talk, and between rehearsals; at least 3 minutes ahead):

```sh
# Put the n8n workflow back to the v1 expression (a rehearsal's fix moved it to v2).
curl -s -X PUT "$N8N_API_URL/api/v1/workflows/$WF" -H "X-N8N-API-KEY: $N8N_API_KEY" \
  -H 'content-type: application/json' -d @stage-baseline.json > /dev/null
# Vendor back to v1, forget the last incident, and (re)register the workflow with Mend.
curl -s -X POST "$MEND/api/vendor/admin" -H "x-vendor-admin-token: $TOKEN" \
  -d "{\"version\":\"v1\",\"n8nWorkflowId\":\"$WF\"}"
# → {"vendor":"mend-demo-vendor","version":"v1","registered":"wf-live-demo-n8n-<id>"}
```

Let **2–3 good alerts** post (one a minute). Each one is reported to Mend and stored as a run. These are the past runs the proof replays.

**2. Break** (on stage):

```sh
curl -s -X POST "$MEND/api/vendor/admin" -H "x-vendor-admin-token: $TOKEN" -d '{"version":"v2"}'
# → {"vendor":"mend-demo-vendor","version":"v2","changeId":"chg-mend-demo-vendor-v2"}
```

**3. Watch.** Within a minute:
- Slack shows `Renewal due: undefined · $1,200.00 · 2026-12-31`.
- The run report reaches Mend. It answers `202` with `silentBreak` and `changeId`, which you can see in n8n's execution of **Report run to Mend**.
- Mend opens the incident: impact on **Compose alert**, fix `customer_name` → `customer.display_name`, proof green on the recorded runs.
- The approval card lands in `MEND_SLACK_CHANNEL`.
- Later bad alerts are recorded but do not open a second incident.

**4. Approve.** Tap **Approve** on the card on your phone. Slack answers *"Approved — Mend is applying the fix."* Mend PUTs the patched workflow to n8n.

**5. Verify.**
- In n8n, **Compose alert** now reads `$json.customer.display_name`.
- The next alert reads `Renewal due: Acme Gym · $1,200.00 · 2026-12-31`.
- `curl -s "$MEND/api/vendor/renewals"` shows the v2 shape the fix now reads.

## If something is off

| Symptom | Check |
|---|---|
| Report run answers `401` | `N8N_WEBHOOK_SECRET` differs between n8n and Vercel, or the n8n clock is more than 5 minutes off. |
| Report run answers `202` with `unknownWorkflow` | The reset's `n8nWorkflowId` was missing or wrong, so the workflow isn't registered. Run the reset again. |
| No approval card | `MEND_SLACK_CHANNEL` or `SLACK_BOT_TOKEN` is unset (Vercel logs show `slack dry-run`), or the bot isn't in the channel. |
| Approve says "not on this workspace's approver list" | Add your member id to `MEND_SLACK_APPROVERS`. |
| Approved, but n8n unchanged | `N8N_API_URL`/`N8N_API_KEY` are unset or unreachable from Vercel. The approval's apply detail says which. |
| Proof red or empty | No good runs were recorded before the break. Reset and wait for 2–3 alerts. |
| Backup | Approve in the Mend app. It uses the same `orchestrator.decide` path as Slack. |
