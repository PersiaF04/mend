# Make: report a failed scenario run to Mend

Make has no account-wide error trigger, so you add an error handler to each module that calls a vendor, such as Stripe. You need the `MAKE_WEBHOOK_SECRET` value from the Mend deployment.

1. **Keep the secret out of the blueprint.** Go to **Organization → Variables** (or **Team → Variables**) and add `MAKE_WEBHOOK_SECRET`. On plans without custom variables, paste the secret into step 4 and don't share the blueprint.
2. **Add the handler.** In the scenario editor, right-click the vendor module (for example **Stripe – Retrieve an invoice**) and choose **Add error handler**. Pick **JSON → Create JSON**. A new branch appears under the module, with a dotted line.
3. **Build the body once.** In **Create JSON**, add a data structure with these fields, filling each from the **System variables** and **Error** tabs of the mapping panel:
   - `scenarioId`: Scenario ID
   - `executionId`: Execution ID
   - `startedAt`: `now`
   - `error.module`: the module's name, typed as text
   - `error.message`: the error message

   Its output, `JSON string`, is the body. Create JSON escapes quotes in the error text, which typing the JSON by hand doesn't. Then add **Tools → Set multiple variables** with:
   - `body`: the Create JSON `JSON string`
   - `ts`: `{{formatDate(now; "X")}}`
   - `nonce`: `make-` followed by the Execution ID, `-`, and `{{uuid}}`
4. **Post it.** After it, add **HTTP → Make a request**:
   - URL: `https://<your-mend-app>/api/ingest/make`, method `POST`
   - Headers:
     - `x-mend-timestamp` = `{{ts}}`
     - `x-mend-nonce` = `{{nonce}}`
     - `x-mend-signature` = `sha256={{sha256(ts + "." + nonce + "." + body; "hex"; var.organization.MAKE_WEBHOOK_SECRET)}}`
   - Body type **Raw**, content type **JSON (application/json)**, request content `{{body}}`
5. **End the route** with a **Resume** or **Ignore** directive, so Make still records the run as failed (or not) as you choose.
6. **Check it.** Click **Run once** with input that fails. The HTTP module's bubble shows status `202`. In Mend, the break appears against the client whose workflow has this scenario id.

Mend accepts this body shape (zod, in `src/ingest/webhooks/normalise.ts`): `scenarioId`, `executionId`, `error.module`, `error.message`, and optionally `startedAt` and `bundle` (the module's input, used when replaying).
