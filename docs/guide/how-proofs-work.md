# How proofs work

Before asking anyone to approve a fix, Mend proves it on yesterday's real recorded runs so you can see the old workflow fail and the patched workflow pass.

## Side-effect free by design
No automation platform has a true dry run. Mend replays recorded inputs inside its own sandbox — never with customer credentials and never calling live vendor APIs — so a proof never creates real invoices, deals, or emails.

## Red, then green
1. Mend shapes recent recorded runs to the post-change vendor payload, including edge cases (such as one-off invoices with no subscription).
2. The current workflow runs first and goes **red** (failing or writing bad data).
3. The patched workflow runs on the exact same inputs and must go **green** on every run before approval is offered.

## Catching silent bad data
A workflow can report "success" while quietly writing a blank or `null` field. Mend runs business checks on every replayed output so silent data corruption fails the proof just like a hard crash.

<details><summary>Details</summary>
`src/proof/prove.ts` extracts `$json` node expressions (`extractMapping`), replays each recorded step input, and evaluates `checksFor` rules (e.g. `notNullWhen` on typed parents such as `parent.type === "subscription_details"`), storing results in the `proofs` collection.
</details>
