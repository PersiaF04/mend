# Stage script: Mend in 3 minutes

Buildathon London, Tue 15 Dec 2026, 20:15. One presenter (Persia) on the laptop and one phone. The rule: **if anything stalls for more than 10 seconds, take the fallback for that step and keep talking.** Q&A crib: [JUDGES.md](JUDGES.md).

Live break on a real n8n and Slack (vendor rename → `undefined` alert → approve on the phone → fixed): [live-demo.md](live-demo.md).

## Before the show (T-30 min)

1. Phone hotspot on and the laptop joined to it. Venue wifi is the backup, not the plan.
2. Reset the demo workspace (under 10 s; it touches only the demo workspace):
   ```sh
   npm run demo:reset -- --yes
   ```
   It should print `search ready`. If it prints `NOT ready`, run it again.
3. Check the storyline against the deployed app (`npm run demo:check`, from #338). It ships the change and approves a fix, so **reset again afterwards**:
   ```sh
   MEND_TRIGGER_TOKEN=… npm run demo:check -- https://<mend-url>
   npm run demo:reset -- --yes
   ```
   Between rehearsals you can reset from the phone instead: `POST /api/demo/reset` with `Authorization: Bearer $MEND_TRIGGER_TOKEN`.
4. Warm up: open `/` and run one search for `invoice.subscription`, so the first query on stage isn't a cold start.
5. Tabs, left to right: Home `/`, Blast radius `/map`, the n8n execution 6214, Slack on the phone, and the 90-second MP4 paused at 0:00.
6. In a terminal, ready but not run: `npm run demo -- --offline --no-atlas` (recorded mode, no network).

## The 3 minutes

| Time | Click | Say (one line) |
|---|---|---|
| 0:00–0:15 | Home `/` | "Every automation agency has client workflows that will break when a vendor changes its API. Mend tells you which ones before they break, and proves the fix." |
| 0:15–0:30 | Show the QR code; the judge opens `/ship` and presses **Ship the Stripe change** | "You're Stripe. Ship your API change." |
| 0:30–0:50 | Blast radius `/map` lights up | "Seven workflows across three clients on n8n, Make and Zapier are flagged, before any of them has failed. That's an Atlas change stream, not polling." |
| 0:50–1:05 | The n8n execution 6214 that failed | "Here's a real one failing in n8n: the renewal deal has no subscription id." |
| 1:05–1:25 | The failure: memory match and its score details | "Mend has seen this before: it matches two past breaks. Hybrid search in Atlas, keyword and meaning fused with `$rankFusion`." |
| 1:25–1:40 | Investigation and the patch | "It read Stripe's changelog to find what replaced the field, with the source link. The patch is cached for the stage; the replay you're about to see is live." |
| 1:40–2:00 | Run the **naive rename** proof | "The obvious fix is a rename. 41 of 50 recorded runs pass, and the 9 one-off invoices go red. That fix would have shipped a bug." |
| 2:00–2:15 | Run the **structural fix** proof | "The real fix checks the invoice's parent type first. 50 of 50 green, replayed on yesterday's runs, with no real records created." |
| 2:15–2:35 | Approve in Slack on the phone | "Nothing ships without a person. The agent is parked in Atlas until I approve, and then it applies the fix." |
| 2:35–2:50 | Trigger the second break | "The second time, it's instant: matched from memory. The first fix took 90 seconds, this one took 4." |
| 2:50–3:00 | Back to Home | "Mend: predict, prove, approve. Change control for client automations, built on MongoDB Atlas." |

## When something fails

Decide in 10 seconds. Say the line in the fallback column, then switch.

| Failure | You'll see | Fallback | Say |
|---|---|---|---|
| No wifi | Pages spin; `/readyz` doesn't answer | Hotspot first. If that fails too, run `npm run demo -- --offline --no-atlas` and press a key for each beat, or play the MP4 | "The venue wifi has an opinion, so here's the recorded run." |
| Atlas down | `/readyz` returns 503; the map stays empty | `npm run demo -- --offline --no-atlas` (recorded results, the replay proof still computes locally), or the MP4 | "Atlas isn't answering from this room, so this is the same run, recorded this afternoon." |
| LLM down (Claude or the investigation) | The patch or investigation step hangs | Nothing to switch: the patch is cached and the investigation is recorded. If the whole page stalls, use `--offline` | "The patch is cached, as I said; the proof runs live." |
| Voyage down | Search slow or failing | `demo:reset` reuses stored embeddings, so the reset still works. If the match step fails, say the recorded line and move to the proof | "It matches two past breaks; I'll show you the score details in Q&A." |
| Slack down | No message on the phone | The in-app **Approve** button on the fix page | "Same approval, from the app." |
| The judge's phone can't scan the QR | Nothing happens on `/ship` | Press **Ship the Stripe change** on the laptop at `/ship` | "I'll be Stripe, then." |
| The second break fails | No match appears | Say the recorded line from the table and close | "The second time it's matched from memory: 90 seconds the first time, 4 the second." |
| Anything else, or two failures | | The MP4, from the current beat | "Let me show you the recording, it's the same flow." |

## Be honest about

- Make and Zapier are recorded fixtures; n8n is live.
- The patch is cached on stage; the replay is computed live.
- Mend never applies a fix without a person approving it.
