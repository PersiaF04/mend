# Fix memory: how well does a new break find its past fix?

Mend's memory step (`similar(failure)` in `src/memory/similar.ts`) searches past approved fixes with
Atlas Search (exact error tokens), Atlas Vector Search (Voyage `voyage-3.5` vectors) and fuses both
with `$rankFusion`. This page records how we measure it, what we measured and the weights we chose.

## Method

- **Eval set** (`src/memory/eval/cases.ts`): 30 labelled failure → fix pairs from lane 0's fixtures
  and the vendor change records in `src/vendors/records` (Stripe, Slack, Notion, OpenAI, SendGrid,
  Shopify, HubSpot, Microsoft Graph, Airtable, Twilio, Google Sheets, Xero, Meta, Salesforce). It
  includes both Stripe Basil pairs:
  `invoice.subscription` → `invoice.parent.subscription_details.subscription` and
  `subscription.current_period_end` → `items.data[].current_period_end`.
- **Two wordings per pair.** The stored fix's `searchText` uses the earlier break's error text, and
  the query uses a new failure message written differently. No query contains its own answer
  (checked by a test).
- **11 of the 30 failures carry no field path** (410s, 401s, deprecation notices), so tokens alone
  can't solve them.
- **10 distractors** sit in the memory too: near misses that share a vendor, words or target, such as
  the naive Basil rename, `current_period_start` and `channels.list`. In total, 40 fixes are in memory.
- **Text only** is BM25 shaped like our Atlas Search query. It searches the standard-analysed
  `searchText` and `summary`, plus the exact tokens (field path and dotted identifiers) boosted ×2.
  The tokenizer keeps `invoice.subscription` whole, as Lucene's standard tokenizer does.
- **Vector only** is cosine similarity between the query vector (`input_type: query`) and the stored
  fix vectors (`input_type: document`).
- **Fused** is reciprocal rank fusion with k = 60, the maths `$rankFusion` uses, over each list cut
  at `limit × 2 = 10`, as `similar()` does.
- **Metrics**: recall@1 (the labelled fix is first) and recall@3 (it is in the top three).
- **Run it**: `node src/memory/eval/run.ts`. It uses real Voyage when `VOYAGE_API_KEY` is set,
  otherwise the deterministic `FakeVoyage` (token hashing) the offline demo uses.
  `src/memory/eval/harness.test.ts` keeps a regression floor in CI (fused recall@1 ≥ 90%,
  recall@3 ≥ 95%, both Basil pairs first).

## Results (offline: FakeVoyage, 14 Dec 2026)

| Pipeline | recall@1 | recall@3 | @1 with field path (19) | @1 without (11) |
|---|---|---|---|---|
| Text only (Atlas Search) | 93% (28/30) | 97% (29/30) | 100% | 82% |
| Vector only (Vector Search) | 83% (25/30) | 100% (30/30) | 84% | 82% |
| `$rankFusion`, 1 : 1 | 93% (28/30) | 97% (29/30) | 100% | 82% |

Weight sweep (lexical : semantic):

| lexical : semantic | recall@1 | recall@3 |
|---|---|---|
| 0.25 : 1 | 87% | 100% |
| 0.5 : 1 | 87% | 97% |
| 0.75 : 1 | 87% | 97% |
| **1 : 1** | **93%** | **97%** |
| 1.5 : 1 to 4 : 1 | 93% | 97% |

**Chosen weights: lexical 1, semantic 1 (`DEFAULT_WEIGHTS`).** Below 1 : 1, the vector list pulls
same-vendor siblings (`alert.azureTenantId` vs `alert.incidentIds`) above the exact match, and
recall@1 drops. Above 1 : 1 nothing improves. 1 : 1 is the most even weighting that reaches the best
recall@1.

Both Basil failures match their own structural fix first, never the naive rename, under every
weighting.

The 2 misses at 1 : 1 are both path-less:
- the OpenAI "run on a thread returns 404" failure ranks the sibling `beta.assistants` fix first;
- the Meta "(#2635) deprecated version" failure ranks a Shopify REST fix first.

## What these numbers do and don't say

- **The semantic column is a lower bound.** `FakeVoyage` hashes tokens, so offline "vector" search
  is another bag of words. Real voyage-3.5 should do better on the path-less pairs, which is where
  fusion is meant to earn its keep. Before the demo, run
  `VOYAGE_API_KEY=… node src/memory/eval/run.ts` and paste the second table here. If Voyage wins the
  sweep at a different ratio, change `DEFAULT_WEIGHTS` in `src/memory/rrf.ts`; nothing else changes.
- Text only is BM25 in the app, not Atlas Search itself. It has the same fields, analyser behaviour
  and boost, but Atlas's scoring details differ. `$rankFusion` only uses ranks, so small score
  differences matter less than they would with score fusion. (`$scoreFusion` isn't available on M0
  anyway.)
- **No new search indexes**: the eval reuses the existing `fixes` text and vector indexes (M0 allows
  3).

## Why a match is shown

Every hit from `similar()` and `/api/search` carries `scoreDetails`, for example:
`{ label: "lexical #1 · semantic #2 → fused #1", ranks, fused, value, pipelines: [{ pipeline, rank,
weight, contribution }], method }`. Here `contribution = weight / (60 + rank)`, and `value` is their
sum, so the UI can say which search found the fix and how much each one counted.

## Embedding cost

`VoyageEmbedder` sends at most 128 texts per request. It dedupes inside a call and caches vectors by
`sha256(model, input type, text)` (an LRU of 5,000 per instance), so repeated queries and re-seeds
cost no Voyage calls.
