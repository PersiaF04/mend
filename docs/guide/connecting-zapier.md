# Connecting Zapier

Zapier Zaps connect to Mend through exported definitions today — there is no live Zapier API connection yet.

## Add a Zap
1. Export the client Zap definition as JSON.
2. Save it under `fixtures/zapier/<zapId>.json` with `client`, `zapId`, and `zap` (including `title` and `steps`).
3. Run your import or seed step so Mend indexes the Zap.

## What you get
- **Blast-radius prediction:** Mend inspects every step's field reads so an upcoming vendor API change highlights affected Zaps before runs start failing.
- **Change-control record:** after a fix is proved and a person approves it, apply the before/after change in Zapier and keep Mend's approval record for client sign-off.

<details><summary>Details</summary>
`src/ingest/importers.ts` (`fromZapier`, `loadRecordedWorkflows`) extracts step field paths via `extractZapierFieldPaths` and upserts each Zap into MongoDB `workflows` keyed by `{ platform: "zapier", externalId }`.
</details>
