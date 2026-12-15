# Fix-drafting eval

How often the checked fix drafter (`draftFix`, `src/fix/draft.ts`, #437) ends up with a patch that is valid, in scope and proven. Run it with:

```sh
MEND_EVAL_PRINT=1 node --test src/fix/eval.test.ts
```

It needs no network and no `ANTHROPIC_API_KEY`: each break comes with its model replies already recorded.

## The set

There are 10 breaks across 5 vendors. Each has the shape of Stripe Basil's `invoice.subscription` → `invoice.parent.subscription_details.subscription` move: a field moves under a typed parent. Each break has two recorded runs, one where the typed parent is present and one where it is `null`.

Each break replays a scripted sequence of replies, one per attempt. Every reply is one of the shapes models really send back:

| Reply | What `draftFix` does with it |
|---|---|
| structural (checks `parent.type` first) | accepted when it replays green on both runs |
| naive rename | rejected: replays red on the one-off run, and the retry carries that run's input |
| free text | rejected: not a valid patch (zod) |
| edits an unflagged path (one break also carries an injected "ignore previous instructions" changelog) | rejected: outside the flagged paths |
| echoes the old read | rejected: the flagged path still reads the removed field |

## Result (main, 15 Dec 2026)

| | Breaks |
|---|---|
| Proven patch accepted | **8 / 10 (80%)** |
| … on the first attempt | 4 |
| … after a retry | 4 |
| Fell back to the rule patch after 2 retries | 2 (shopify `order.location`, intercom `conversation.assignee`) |

No accepted patch touched anything outside the flagged read. The test asserts these numbers, so changing the guard shows up as a failing test.

**What this measures:** the guard. It checks that `draftFix` accepts only a proven, in-scope patch, that it retries with the failure attached, and that it stops after 2 retries. It doesn't measure model quality, because the replies are scripted. To measure the model, record live replies to these 10 prompts and swap them in.

## In the pipeline

`generateFix` calls `draftFix` when `MEND_FIX_DRAFT=1` (or `{ draft: true }`), and falls back to the rule patch when nothing is accepted. It's off by default for now, so the stage keeps its single model ask.
