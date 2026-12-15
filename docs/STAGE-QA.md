# Stage Q&A card: five hard questions (Buildathon London, 15 Dec)

About 20 seconds each, out loud. Every claim below was checked against the code on 15 Dec; items marked **[look up]** must be confirmed in Atlas before 18:30. Sources: research round 3 (`mend-wow-20261215-r3/findings.md` on harmony).

**Say twice on stage:** "Green. But wrong." (at the bad message, and in the close).

## Q1. "Vector Search is eventually consistent. How does the second break find a fix you wrote seconds ago?"
"It is eventually consistent, so we don't sleep and hope. After approval, `rememberFix` polls the real Atlas Search and Vector Search queries until both return the new fix, for up to 10 seconds, and only then does the stage show 'memory indexed ✓'. The confirmation itself comes from a direct read, not from search."
*Code:* `src/server/wire.ts` (rememberFix, timeoutMs 10_000, `memory_indexed` event).

## Q2. "You're on a free tier. What breaks first?"
"Free M0, MongoDB 8.0.40. `$rankFusion` runs there (we checked on the 14th), and if it's ever missing the same RRF maths runs in the app and the screen says which one ran. M0 gives us 3 search indexes; we use 2: one Atlas Search and one vector index on fixes. Storage runs out first, at 0.5 GB, then the 100 ops/s throttle. Connection pools are capped at 5 and idle sockets close after 30 s, because M0 allows 500 connections. Production is a dedicated cluster." Cluster region: **[look up: Atlas → Cluster0 → Overview]**.
*Code:* `src/memory/similar.ts` (`method: rankFusion | app-rrf | text-only`), `src/core/timeouts.ts`, `docs/BRIEF.md`.

## Q3. "Why not Atlas Triggers instead of your own change-stream relay?"
"Database Triggers are fine for server-side reactions, but we push events to a browser over SSE. Each event's id is its change-stream resume token, so when the browser reconnects with Last-Event-ID we resume with nothing missed or repeated. If the stream's history has rolled past that point, the screen rebuilds from the collection."
*Code:* `api/events.ts` (`resumeAfter` from `last-event-id`). Don't say the token is persisted server-side: the browser holds it.

## Q4. "You auto-apply a fix to a client's production workflow. Isn't that dangerous?"
"The first fix of any kind always needs a human tap: Slack's Approve, or the phone. A fix auto-applies only when it is the same vendor and the same field change as one a human approved, and it passes proof on this workflow's own past runs. We write through n8n's API, read the live version back before we call it published, and undo is one tap. What undo can't do is unsend a message, which is why proof comes first."
*Code:* lane M #663/#664; the gate chips on screen are #729. If #729 isn't merged by tonight, say the conditions; don't point at chips.

## Q5. "You store clients' payloads: names, amounts. What about privacy?"
"Atlas encrypts at rest. Field-level encryption doesn't help here, because search can't query encrypted fields. So we minimise instead: what we embed is the *shape* of the break, meaning vendor, old field, new field and symptom, not customer names or amounts. Stage events expire after a day."
*Code:* fix `searchText` is field paths and symptoms (`src/core/fixtures-runs.ts`); the guard, the placeholders and the 7-day payload TTL are #729. If #729 isn't merged, say "payload TTL is next" rather than claim it.

## Spare: "Doesn't n8n already do this?"
"n8n's self-healing is in preview and acts on runs that *fail*. Its own docs say you can't retry a run that succeeded, even if it didn't do what you expected. Mend is for those runs: green, but wrong."

## Figures you can say, with their limits
- **About two-thirds of ~3,000 versioned web APIs** don't always flag breaking changes as breaking (Serbout & Pautasso, ICWE 2024; API descriptions, not measured breaks).
- **One automation shop** found half of a year's failures were "a provider changes a field" (Flowhouse's own log; it's one shop, not a benchmark).
- **Three in four data teams** say the business usually finds the problem first (Monte Carlo / Wakefield 2023; vendor-commissioned, data teams).
- **Don't** quote Gartner's $12.9M figure, or any agency churn figure; neither is credible.
