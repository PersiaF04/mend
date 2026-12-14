# Fix agent eval

How often the model's own fix for a vendor break is accepted: a zod-valid JSON patch that changes only the paths the dependency map flags, changes all of them, and replays green on the recorded runs. A rule-patch fallback doesn't count as a pass.

**Pass rate: 9/10 (90%)** with up to 2 retries; **4/10 (40%)** on the first try.

## What is measured
- **Set:** 10 recorded breaks (`src/fix/eval/breaks.ts`), modelled on Stripe Basil moving fields into a typed `parent` (`invoice.subscription`, `invoice.quote`, `invoiceitem.subscription`, `line_item.subscription_item`). They cover Set v3, Set v2 and HTTP-body layouts, webhook and polled payloads, a node with two flagged reads, and an unflagged node beside the flagged one.
- **Runs:** each break replays 3 recorded runs: a subscription invoice, a one-off invoice with `parent: null` (the run a naive rename breaks), and an invoice with a different parent type.
- **Replies:** each break carries the model replies recorded for it, replayed in order. They're **authored recordings**, not captured from the API, because `ANTHROPIC_API_KEY` is optional in this repo. They include the usual failure modes: a naive rename (b2, b10), free text (b5), the old free-form schema (b7), a partial patch (b8) and an edit outside the flagged paths (b9). So this score measures the guardrails and the retry loop against known behaviour; it doesn't measure the live model's quality.
- **Live:** `npm run eval:fix -- --live` asks the real model (`claude-opus-5-5`, with the `@anthropic-ai/sdk` package and `ANTHROPIC_API_KEY`) and prints the same table. Put the live number here when it has been run.

## Result (recorded replies, `npm run eval:fix`)

| Break | Workflow | Attempts | Result |
|---|---|---|---|
| b1 | Invoice to renewal deal (Set v3) | 1 | pass |
| b2 | Invoice to renewal deal (Set v2) | 2 | pass |
| b3 | Invoice to CRM over HTTP | 1 | pass |
| b4 | Polled invoice event | 1 | pass |
| b5 | Quote-backed invoice | 2 | pass |
| b6 | Invoice item usage sync | 1 | pass |
| b7 | Line item seat count | 2 | pass |
| b8 | Two fields read the subscription | 2 | pass |
| b9 | Deal with an unflagged logger node | 2 | pass |
| b10 | Invoice to renewal deal, model stuck on a rename | 3 | fail: replay red on run-b10-1: Cannot read properties of null (reading 'subscription_details') |

b10 is the model failing: all three of its patches are renames that throw on one-off invoices. Mend then keeps the rule patch and says so; it never ships the red one.

## Found by this eval
- b8 first passed with a partial patch. The unfixed read fed a string (`'renew-' + undefined`), so the replay's not-null check stayed green. `draftFix` now rejects any patch that leaves a flagged path unchanged.
