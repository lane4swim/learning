# Release 1 verification (IU-050)

Results of the release-candidate checks: performance budgets (TC-080…TC-082), privacy (TC-093),
journeys (TC-241) and accessibility, installability, bundle and coverage (TC-242). First run on
2026-12-20 against `main` at 2de2966 plus the IU-050 tests; **re-run on 2026-12-21 against `main`
at b15f4a3 (all fixes #69–#76 merged) plus #77 (D-70)**. F9 was re-measured on `main` at 5573876 (#80 merged). Machine: Linux container, 4 vCPU,
15 GB RAM, headless Chromium (Playwright `Desktop Chrome`). Firefox and WebKit run in CI only.

**Summary (2026-12-21): every container check passes.**

- F1, F3, F4, F5, F6, F8 and F9 are fixed, and F7 is decided (D-70).
- **F2, statistics screen:** p95 1.41 s, down from 44.9 s. The owner kept the #72 solution and set the budget to ≤ 2 s (D-71, spec v0.28), so it passes.
- **F9, search `is:suspended`:** not a regression, but close to its budget on this machine (p95 459–589 ms against ≤ 500 ms). Fixed by #80 (#79): p95 280 and 283 ms on `main`.
- **iPhone (owner, 2026-12-22, iPhone 13, iOS 27.2.1):** every budget passes; see the iPhone column and the log below.
- **VoiceOver (owner, 2026-12-22):** passes. Nothing is pending from the owner; IU-050 is Done.

First run (2026-12-20): eight findings (five budgets missed, two axe violations, Lighthouse
blocked; F8 an observation), tracked in #61–#68.

## Findings

| #   | Check                       | Result                                                                                                                                                                                                                | Budget          | Owning package |
| --- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | -------------- |
| F1  | TC-080 cold start           | DS-06, deck list with counts: **p95 45.3 s** (p50 42.0 s). Cause: `decks.tree` built the study queue of every deck to count it. **2026-12-21: p95 1.11 s** (p50 0.99 s) — passes | ≤ 2.0 s         | IU-040 — fixed (#71) |
| F2  | TC-080 statistics screen    | DS-06 (2M revlog): **p95 44.9 s** (p50 40.4 s; first visit 45.6 s). Cause: the deck list's queue build ran first, and the collection scope read every card. **2026-12-21: p95 1.41 s** (p50 1.26 s; first visit 1.64 s) — passes against the budget of 2 s that the owner set when keeping the #72 solution (D-71) | ≤ 2 s (D-71)           | IU-048 — fixed (#71, #72; budget D-71) |
| F3  | TC-082 restore throughput   | 50k cards / 500k revlog, no media: **268 s and 275 s** (two runs); DS-06 (2M revlog): 1 051 s and 1 106 s. **2026-12-21: 57.0 s** (52.0 s in the #76 run) — passes; DS-06 246 s | ≤ 60 s          | IU-016 — fixed (#76) |
| F4  | TC-081 CSV import           | 30 000 rows: **26.2 s and 24.2 s** (two runs). **2026-12-21: 9.0 s** (7.5 s in the #75 run) — passes                                                                                             | ≤ 20 s          | IU-010 — fixed (#75) |
| F5  | TC-242 axe, dark theme      | Add note screen: `color-contrast` on the note type and deck selects (`#e5e7eb` on `#6b6b6b`, 4.3:1). The selects set no background, so Chromium's own dark form-control colour shows through             | 4.5:1 (WCAG AA) | IU-042 — fixed (#70) |
| F6  | TC-242 axe, German          | Note type editor: `label-content-name-mismatch` (WCAG 2.5.3) on the field move buttons: visible "Hoch"/"Runter", accessible name "Front nach oben"/"Front nach unten". English passes                   | WCAG 2.5.3      | IU-044 — fixed (#69) |
| F7  | TC-242 Lighthouse           | Not run: `lighthouse@12.8.2` fails the licence check (`parse-cache-control@1.0.1`, no licence) and `npm audit` (10 high). Installability is checked over CDP instead (passes). Now a non-blocking CI job outside the lockfile; first local run 100/100/100 | —               | IU-050 — decided (D-70, #68) |
| F8  | TC-080 first card           | DS-06: the first "Show answer" after opening the deck took **29.6 s** to show the answer (later reveals p95 11 ms). It followed from the queue build of F1. **2026-12-21: 6 ms**                         | (NFR-PERF-001)  | IU-024 — fixed (#71, #74) |
| F9  | TC-054 search (NFR-PERF-003) | New on 2026-12-21. `is:suspended`, first page: p95 508 ms and 589 ms (p50 378 and 393 ms) in two runs; IU-034 recorded p95 347 ms. **Not a regression**: alternating runs of main and the IU-034 commit (3403f0f) on this machine give the same p50 (378–406 ms against 347–457 ms) and p95 459–589 ms against 422–493 ms, so it is noise on a slower machine. The query is close to its budget because more than 2,000 candidate cards made the executor read all 100,000 note keys first (#79); reading them in chunks (PR #80) gives p95 285–310 ms. **On `main` with #80 merged: p95 280 and 283 ms** (p50 252 and 255 ms) — passes | ≤ 500 ms | IU-034 — fixed (#80) |

Each of F1–F4 is a soft assertion in `tests/perf/release/release.bench.spec.ts`, so the perf
checks stay red until the owning package fixes them. On 2026-12-21 only F2's assertion failed
(TC-080), against the old 1 s budget; with D-71 the assertion's budget is 2 s and F2 passes.
TC-081 and TC-082 pass. F9 failed TC-054's soft assertion in
`tests/perf/search/search.bench.spec.ts` until #80. F5/F6 failed `tests/e2e/a11y/screens.spec.ts`
(en/dark, de/light, de/dark) until #69 and #70.

## Performance (TC-080…TC-082)

`npm run perf` (`RECALL_PERF=1`) runs the perf projects. The release specs use the `--mode e2e`
build (service worker and the test hook), which the perf run previews on the port after the dev
server (playwright.config.ts). Data come from the IU-015 generator with its fixed seed and are
written once to the OS temp directory (`tests/perf/release/data.ts`); every collection is
restored or imported through the import screen, as a user does. Timers run in the page: they
start at the click and stop one animation frame after the awaited element is in the DOM.

| Budget                                                            | Measure                                                                                        | Chromium (container)                                                           | iPhone (owner)  |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | --------------- |
| NFR-PERF-001 answer latency p95 ≤ 100 ms                          | Good → next front, 50 answers after 3 warm-ups, deck "Languages" of DS-06 (200k cards)         | **p95 18 ms** (p50 15 ms) — passes (2026-12-20: p95 23 ms)                      | p95 33 ms (p50 22 ms) — passes |
| NFR-PERF-002 cold start p95 ≤ 2.0 s                               | navigation start → deck list with counts, service worker in control, 10 loads after 1, DS-06   | **p95 1.11 s** (p50 0.99 s) — passes (2026-12-20: p95 45.3 s, F1)             | p95 550 ms (p50 419 ms), warm reload — passes |
| NFR-PERF-004 CSV import ≤ 20 s                                    | 30 000-row Basic CSV, Import → "Import finished"                                               | **9.0 s** — passes (2026-12-20: 26.2 s, 24.2 s, F4)                             | 4.5 s — passes |
| NFR-PERF-004 restore ≤ 60 s                                       | 25 000 notes (50 000 cards), 500 000 revlog, no media (10.0 MB), Replace → "Restore finished"  | **57.0 s** — passes (2026-12-20: 268 s, 275 s, F3)                              | 33.4 s — passes |
| NFR-PERF-006 peak memory ≤ 300 MB                                 | JS heap of page + worker (CDP, Chromium only) while restoring and backing up with media        | **passes**: restore 83.4 MB, backup 41.1 MB (500 MB media; restore 84 s, backup 27 s); 2026-12-20: 71.1 / 38.2 MB, restore 335 s | not measured (no Mac for Web Inspector); DS-06 restored without iOS ending the page |
| NFR-PERF-007 statistics ≤ 2 s (D-71)                               | About → Stats, until "200,000 cards in total." and a chart; 5 visits after the first, DS-06    | **p95 1.41 s** (p50 1.26 s) — passes (F2; 2026-12-20: p95 44.9 s)             | p95 474 ms (p50 467 ms) — passes |

Notes:

- DS-06 has 200 000 cards; NFR-PERF-001/002 name 50k cards, so these runs are stricter.
- "Installed" (NFR-PERF-002) is approximated by a service-worker-controlled load in a persistent
  profile; headless Chromium cannot install a PWA.
- Memory: Chromium reports the JavaScript heap of the page and of each dedicated worker over the
  DevTools protocol (`tests/perf/release/memory.ts`). Blobs handed to IndexedDB live in the
  browser's storage process and are not in that figure. WebKit reports nothing, so the check is
  skipped there. The media size defaults to the 500 MB of NFR-PERF-006 (`RECALL_PERF_MEDIA_MB`).
- Run the release bench alone (`npm run perf -- tests/perf/release --project=perf-chromium`), so
  that no other perf file runs next to it in a second worker.
- WebKit (`perf-webkit`) was not run locally; CI does not run `npm run perf` either (the search
  bench is run the same way, by hand).
- iPhone figures: the bench page is deployed with the app (D-73) at
  `https://lane4swim.github.io/learning/bench/bench.html`. Run it in Safari, not in the app on the
  Home Screen, after a backup: its steps replace the app's data in that browser and stay disabled
  until that is confirmed. Its "start to deck list" is a reload with a
  warm HTTP cache, not an installed start.
- `RECALL_PERF_PROFILE=<dir>` keeps the browser profile, so repeated TC-080 runs skip the DS-06
  restore.
- The 2026-12-21 figures come from one run of `npm run perf -- tests/perf/release
  --project=perf-chromium --workers=1` on a fresh profile (DS-06 restored through the import
  screen in 246 s), then the search bench on its own. `npm run perf` without `--workers=1` runs the
  search and release benches in parallel workers.
- Container noise: answer latency showed early spikes in some runs on a newly started or restored
  container (#73, closed as environmental). Restore lands at 52–57 s between runs, close to its
  60 s budget.

### iPhone figures (SC-4, D-22)

The owner ran the bench page deployed with the app (D-73),
`https://lane4swim.github.io/learning/bench/bench.html`, in Safari on the iPhone, with the steps in
order. The page drives the app in a same-origin frame through the same screens, generates the files
in the browser and logs p50/p95 per budget. Its step 5 measures a reload with the HTTP cache warm,
not an installed start. Memory (NFR-PERF-006) was not measured: that needs Safari's Web Inspector
on a Mac, and the owner has none. Indirect evidence: Safari did not end the page while it generated
and restored DS-06 (200 000 cards, 2M revlog; no media), which RISK-010 is about. The 500 MB media
case of NFR-PERF-006 is measured only in Chromium (83.4 MB restore, 41.1 MB backup).

Run on 2026-12-22, iPhone 13 (iPhone 12-class or newer, D-22), iOS 27.2.1. Safari reports a frozen
OS version in its user agent ("iPhone OS 18_7"); "Version/27.2" is the Safari version.

```
— csv (Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1)
NFR-PERF-004 CSV import 30000 rows: 4.5 s (budget 20 s)
— restore (…)
generating perf-50k.recall…
NFR-PERF-004 restore 50k cards / 500k revlog: 33.4 s (budget 60 s)
— ds06 (…)
generating ds06.recall…
DS-06 restore (not budgeted): 171.2 s
— stats (…)
NFR-PERF-007 statistics screen (ms): p50 467, p95 474 (budget 2000) OK
— start (…)
NFR-PERF-002 start to deck list, warm HTTP cache (ms): p50 419, p95 550 (budget 2000) OK
— answer (…)
NFR-PERF-001 answer latency (ms): p50 22, p95 33 (budget 100) OK
```

Every budgeted step passes, and each is faster than in the container's Chromium except answer
latency (p95 33 ms against 18 ms).

## Privacy (TC-093)

`tests/e2e/privacy.spec.ts`: every DS-03 note type and note, the DS-03 media and one extra note
with remote `<audio>`, `<video>` and `[sound:https://…]` are added to a fresh collection; then a
full study session runs through the review screen (17 cards, every answer revealed and rated).
Every request of the page, its workers and the service worker is recorded. Result: **passes** —
no request leaves the origin (Chromium: 37 page and 49 service-worker requests, all to
`localhost:4173`; the CSP blocks the remote images, fonts and CSS before they are requested, and
`[sound:https://…]` resolves to a local media path).

## Journeys (TC-241)

`tests/e2e/journeys/`, one spec per workflow through the screens: WF-01 study, WF-02 add and edit,
WF-03 import and export, WF-05 backup and restore, WF-06 browse and bulk edit, WF-07 settings and
statistics. Result in Chromium: **6/6 pass**. Firefox and WebKit: CI.

## Accessibility, installability, bundle, coverage (TC-242)

- **axe** (`tests/e2e/a11y/screens.spec.ts`): every route of §10.1 (decks, deck, study question and
  answer, congratulations, add, edit, browse, note types list and editor, options, stats,
  import, export, settings, backups, help, about, not found) and the main dialogs (create,
  rename and delete deck, add note type, add preset, card info, set due date, restore backup,
  check collection, delete all data), in en and de × light and dark, theme and language chosen
  on the settings screen. All four pass since #69 and #70 (before: the other three failed with F5
  and F6 only).
- **Installability** (`tests/e2e/a11y/installable.spec.ts`, FR-111): Chromium's own check
  (`Page.getInstallabilityErrors`) reports no errors and the manifest parses without errors.
  This replaces Lighthouse's installable audit, which Lighthouse 12 removed anyway.
- **Lighthouse** (F7, owner decision D-70, #68): a separate, non-blocking CI job (`lighthouse` in
  `.github/workflows/ci.yml`) runs Lighthouse 12.8.2 through `npx` against `vite preview` of the
  production build. It writes the scores to the job summary and uploads the HTML and JSON
  report. Lighthouse stays out of the lockfile, so the licence check and `npm audit` are
  unchanged. Score budgets follow once a baseline exists. First local run (container, Chromium,
  2026-12-21): performance 100, accessibility 100, best practices 100.
- **Bundle** (NFR-PERF-005, `npm run bundle`, part of `npm run check`): initial JavaScript is the
  entry script, its static imports and the worker started at load: **132.7 kB gzip** of
  250 kB on 2026-12-21 (2026-12-20: 132.2 kB; index 47.7 kB, worker 84.4 kB). MathJax (572 kB) and the charts load on demand.
- **Coverage** (NFR-MAINT-001, `npm run test:coverage`, CI step): line coverage scheduler
  99.62 %, template 99.61 %, search 99.68 %, backup 98.70 %, csv 100 % on 2026-12-21
  (2026-12-20: scheduler 99.74 %, template 99.62 %); thresholds 90 % each.
  Coverage runs with a 60 s test timeout, because four slow tests exceed the 5 s default under
  instrumentation.

## Manual screen-reader pass (VoiceOver)

The owner's pass on an iPhone with VoiceOver, before the release. Checklist:

1. Deck list: each deck is read with its name and counts; the options button names the deck.
2. Study: "Show answer" is reached first; the rating buttons are read with their intervals
   (NFR-A11Y-002); the card content is read after the question is shown.
3. Add note: field labels, note type and deck are read; "Note added." is announced.
4. Browse: the search field, result count and the selected row are announced.
5. Dialogs: focus moves into the dialog, its title is read, Escape/back closes it and focus
   returns.
6. Settings: theme and language radios and select are read with their state.

Result: **passes** (owner, 2026-12-22): every item of the checklist; no findings.

## Gate (local, 2026-12-20)

- `npm run check`: passes (1 862 unit tests, bundle 132.2 kB, i18n, licences).
- `npm audit --audit-level=high`: passes (5 moderate).
- `npm run e2e -- --project=chromium`: 104 passed, 4 failed — the three axe runs of F5/F6, and
  TC-229 (browser scroll over 200 000 cards, IU-046), which timed out while four workers ran in
  parallel and passes alone (4.1 min). Firefox and WebKit: CI.
- After merging `main` with #69 and #70: `npm run check` passes (1 864 tests) and
  `npm run e2e -- --project=chromium` passes (109 tests, TC-229 included).

## Gate (local, 2026-12-21)

On `main` at b15f4a3 plus #77:

- `npm run check`: passes (1 880 tests, 2 skipped; bundle 132.7 kB; i18n; licences).
- `npm run test:coverage`: passes (figures above).
- `npm audit --audit-level=high`: passes (5 moderate).
- `npm run e2e -- --project=chromium`: **109 passed** (journeys, privacy TC-093, axe in en/de ×
  light/dark, installability, TC-229 included). Firefox and WebKit: CI.
- Perf (Chromium): TC-081 and TC-082 pass. TC-080 failed only on F2 against the old 1 s budget; it passes the 2 s budget of D-71 with the same figures. TC-054 passes on `main` at 5573876 (#80): every index query p95 ≤ 410 ms, every text query p95 ≤ 659 ms.
