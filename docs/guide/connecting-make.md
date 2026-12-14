# Connecting Make

Make scenarios connect to Mend through exported blueprints today — there is no live Make API connection yet.

## Add a Make scenario
1. In Make, open the client scenario and export its JSON blueprint.
2. Save the export under `fixtures/make/<scenarioId>.json` with three fields: `client`, `scenarioId`, and `blueprint` (including `name` and `flow`).
3. Run your import or seed step so Mend indexes the scenario.

## What you get
- **Blast-radius prediction:** Mend scans every module in the blueprint so a vendor change flags affected Make scenarios alongside n8n and Zapier before they fail.
- **Change-control record:** when a fix is proved and approved, use the reviewed before/after diff to update the scenario in Make while keeping the approval in Mend's audit trail.

<details><summary>Details</summary>
`src/ingest/importers.ts` (`fromMake`, `loadRecordedWorkflows`) parses module flows with `extractMakeFieldPaths` and upserts each scenario into MongoDB `workflows` keyed by `{ platform: "make", externalId }`.
</details>
