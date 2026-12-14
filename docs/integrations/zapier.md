# Zapier: report a Zap error to Mend

Zapier's own **Zapier Manager** app can trigger on errors in any Zap, so one Zap covers the whole account. You need the `ZAPIER_WEBHOOK_SECRET` value from the Mend deployment.

1. **Trigger.** Create a Zap. For the trigger, search for **Zapier Manager**, choose the event **New Zap Error** and connect your account. The test step shows a sample error with the Zap's id, its title, the failing step and the error message.
2. **Sign and post.** Add an action: **Code by Zapier → Run JavaScript**. Under **Input Data**, add these fields, mapping the first four from the trigger:
   - `zapId`
   - `runId` (the Zap run id)
   - `step` (the failing step's title)
   - `message` (the error text)
   - `secret`: paste the secret here; Zapier stores it with the Zap and doesn't show it in task history.
   - `url`: `https://<your-mend-app>/api/ingest/zapier`
3. **Code.** Paste this:
   ```js
   const crypto = require('crypto');
   const body = JSON.stringify({ zapId: inputData.zapId, runId: inputData.runId, startedAt: new Date().toISOString(), error: { step: inputData.step, message: inputData.message } });
   const ts = String(Math.floor(Date.now() / 1000));
   const nonce = `zap-${inputData.runId}-${crypto.randomUUID()}`;
   const signature = 'sha256=' + crypto.createHmac('sha256', inputData.secret).update(`${ts}.${nonce}.${body}`).digest('hex');
   const res = await fetch(inputData.url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-mend-timestamp': ts, 'x-mend-nonce': nonce, 'x-mend-signature': signature }, body });
   output = { status: res.status };
   ```
4. **Test and publish.** **Test step** shows `status: 202`. Turn the Zap on.
5. **Check it.** Make another Zap fail. Mend shows the break against the client whose workflow has that Zap id.

The code posts the body in one go. Don't use **Webhooks by Zapier** here, because it can re-encode the JSON after it was signed, and the signature then fails.
