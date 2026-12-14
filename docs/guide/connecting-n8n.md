# Connecting n8n

Connect n8n so Mend can map every field your client workflows read, catch failed runs, and apply approved fixes.

## 1. Add your n8n connection
Put your n8n base URL and API key in `.env` as `N8N_URL` and `N8N_API_KEY`. Never commit `.env` to git.

## 2. Forward failed runs
In n8n, create a workflow named **Mend: report failures**:
1. Add an **Error Trigger** node connected to an **HTTP Request** node (`POST https://<your-mend-host>/api/ingest/n8n`).
2. Add Header Auth with header `x-mend-webhook-secret` set to your `N8N_WEBHOOK_SECRET` value.
3. Send `{{ $json }}` as the JSON body, activate the workflow, and select it as each client workflow's **Error workflow** in Settings.

## What Mend touches
Mend reads workflow definitions and failed runs to flag breaks. Replays never run on your live n8n instance or use client credentials. Mend only updates a live n8n workflow after a person clicks Approve.

<details><summary>Details</summary>
`src/adapters/n8n.ts` uses n8n's REST API (`listWorkflows`, `getWorkflow`, `listExecutions`, `updateWorkflow`). Sandbox replays run only changed nodes with pinned recorded data (`runWithPinnedData`) on a disposable instance.
</details>
