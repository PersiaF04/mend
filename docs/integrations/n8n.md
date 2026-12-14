# n8n: report every failed execution to Mend

You need about 5 minutes, an n8n owner or admin login, and the `N8N_WEBHOOK_SECRET` value from the Mend deployment.

1. **Import.** In n8n, open **Workflows** and click **Add workflow**. Open the **⋯** menu at the top right and choose **Import from File…**. Pick [`n8n-error-trigger.json`](n8n-error-trigger.json). You'll see four boxes in a row: **Error Trigger → Prepare body → Sign (HMAC-SHA256) → Post to Mend**.
2. **The secret.** Open **Sign (HMAC-SHA256)**. The **Secret** field reads `{{ $env.N8N_WEBHOOK_SECRET }}`.
   - Self-hosted: set `N8N_WEBHOOK_SECRET` in n8n's environment and leave the field as it is.
   - n8n Cloud, where env access is blocked: replace the expression with the secret itself (switch the field from *Expression* to *Fixed*).
3. **Where to post.** Open **Post to Mend**. Change the URL from `https://YOUR-MEND-APP.vercel.app/api/ingest/n8n` to your Mend address.
4. **The header credential.** Still in **Post to Mend**, under **Credential for Header Auth**, choose **Create new credential**. Set **Name** to `x-mend-webhook-secret` and **Value** to the same secret, then save. Mend's shared-secret check uses it.
5. **Save and activate** with the toggle at the top right. It turns green.
6. **Point your workflows at it.** Open each client workflow, then **⋯ → Settings → Error workflow**, choose **Mend: report failures** and save. For the demo, do this on the "send invoice" workflow (`3uYBw1cQvJGTzd5G`).
7. **Check it.** Make a client workflow fail, for example by running it on a Basil-shaped Stripe event. In **Executions** for *Mend: report failures*, **Post to Mend** shows a green tick and `202`. In Mend, the break appears on the home screen within a few seconds.

**If Post to Mend is red:**
- `401 bad signature`: the two secrets differ.
- `401 timestamp outside the 5-minute window`: the n8n host's clock is wrong.
- `503`: the Mend deployment has no `N8N_WEBHOOK_SECRET`.
