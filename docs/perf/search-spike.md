# Search on IndexedDB — spike and benchmark (IU-034, TC-188, TC-054)

Question (RISK-012, ADR-012): can the BR-070 strategy (index plan + JavaScript filter over the
records, first page streamed, total later) meet NFR-PERF-003 on DS-06 (100 000 notes, 200 000
cards)? Budgets: index-backed first page p95 ≤ 500 ms, free-text first page p95 ≤ 1.5 s.

## How to run

- `npm run perf` runs the `perf-chromium` and `perf-webkit` Playwright projects (tests/perf/,
  `RECALL_PERF=1`) against the Vite dev server. The default `npm run e2e` never includes them.
- The bench page is `/learning/tests/perf/search/bench.html` on the dev server. It is not part of
  any build. The first visit loads DS-06 (notes, cards, decks, note types; no revlog) into the
  database `recall-bench-ds06` with the app's schema; later visits reuse it.
- iPhone: start `npm run dev -- --host` on a computer in the same network, open
  `http://<computer>:5173/learning/tests/perf/search/bench.html` in Safari and press Run. The
  page lists p50 and p95 per query. Wait for the load to finish first (a few minutes).
- Each figure is 10 runs (spike) or 20 runs (TC-054) after the load, measured in the page's main
  thread with `performance.now()`. The engine is the same code the worker runs.

## Spike (TC-188): raw access patterns, before the engine existed

Chromium (Playwright `Desktop Chrome`, headless, Linux container, 2026-12-18):

| Pattern                                                                   | p50 ms | p95 ms | Result       |
| ------------------------------------------------------------------------- | -----: | -----: | ------------ |
| deck:Languages with subdecks: `sched` keys, sort, read 200 cards + notes  |    151 |    161 | 100 636 keys |
| is:due (review queue): `queueDue` **records**, sort by note, 200 notes    |    483 |    495 | 18 322 cards |
| is:due (review queue): `queueDue` **keys**, sort, 200 cards + notes       |     42 |     43 | 18 322 keys  |
| free text, common term: `notes` scan in chunks of 2 000 until 200 matches |    101 |    104 | 364 matches  |
| free text, no match: scan of all 100 000 notes                            |  2 478 |  2 642 | 0            |
| same, key space split into 4 ranges read in parallel                      |  2 337 |  2 368 | 0            |

Findings:

1. Index-backed reads meet the budget with room when only **keys** are read and records are read
   for the page alone: reading index records is about 10× slower than reading keys.
2. A free-text search that fills the first page early is fast. A term that matches fewer than
   200 notes needs a scan of every note: 2.5 s, which misses the 1.5 s budget by 1.7× (less than
   the 2× stop rule of AC-IU-034-1, so the work continued). Parallel ranges do not help: the cost
   is reading (structured-clone) the records, not waiting.

WebKit: not measured. Only Chromium is installed in the development container, and the CI
workflow has no perf job yet (`.github/workflows/` is outside IU-034). See follow-ups.

## Benchmark (TC-054): the search engine (`search.run`, cards mode, first page of 200)

Chromium, same machine, 20 runs:

| Query                                        | p50 ms | p95 ms | Budget  |
| -------------------------------------------- | -----: | -----: | ------- |
| deck:Languages                               |    297 |    333 | 500     |
| deck:Science::Biology                        |    262 |    281 | 500     |
| tag:verb                                     |     68 |     85 | 500     |
| note:Basic\*                                 |    155 |    176 | 500     |
| is:due                                       |    209 |    235 | 500     |
| is:suspended                                 |    313 |    347 | 500     |
| flag:1                                       |    185 |    194 | 500     |
| prop:due<=0                                  |    255 |    274 | 500     |
| text: ba                                     |    139 |    154 | 1 500   |
| text: st\*n                                  |     57 |     61 | 1 500   |
| text: "a b"                                  |    483 |    500 | 1 500   |
| text: ba deck:Science                        |    631 |    652 | 1 500   |
| no match (zzqx): every note is read          |  2 458 |  2 613 | (1 500) |
| notes mode: tag:verb                         |     91 |     96 | —       |
| sorted by due: deck:Science (79 338 matches) |  7 145 |  7 174 | —       |
| first page and total: ba (19 026 matches)    |  2 914 |  2 929 | —       |

Result: every index-backed and every typical free-text query meets NFR-PERF-003 in Chromium.
TC-054 asserts these. The no-match worst case is recorded, not asserted: it misses by 1.7×.
A full sort over 80 000 matching cards takes 7 s. NFR-PERF-003 sets no budget for it, but the
browser screen (IU-046) will feel it.

## Decisions taken from the spike

- Candidates are index **keys** (`getAllKeys`), never index records. Records are read in
  batches (128 notes, doubling up to 2 048) and only for the notes that are still candidates.
- Results come in note-id order (the "created" column: note id, then template ord), so any
  index plan can stream: card-level candidate sets are mapped to their notes, either directly
  (≤ 2 000 cards) or by walking all notes in key ranges with one `cards.nid` range read per batch.
- A three-valued evaluation decides most notes from the note alone (free text, tags, fields), so
  cards are read only where a card condition must be checked.

## Owner decisions (2026-12-18)

- The no-match free-text case (every note read, about 2.5 s in Chromium) is accepted as it is;
  TC-054 does not assert it.
- The total arrives through a second `search.run` call with `limit: 0` (API-016 "second
  response"); accepted.

## Open points for the owner

- iPhone figures: run the bench page as described above and add a table here.
- If the iPhone misses the index-backed or typical free-text budgets by more than 2×, ADR-012's
  alternative applies: an in-memory text index in the worker (tens of MB, rebuilt at start). It
  is `[DEFERRED]` until then.
