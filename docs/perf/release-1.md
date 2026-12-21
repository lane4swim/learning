# Release 1 verification (IU-050)

Results of the release-candidate checks: performance budgets (TC-080…TC-082), privacy (TC-093),
journeys (TC-241) and accessibility, installability, bundle and coverage (TC-242). Run on
2026-12-20 against `main` at 2de2966 plus the IU-050 tests. Machine: Linux container, 4 vCPU,
15 GB RAM, headless Chromium (Playwright `Desktop Chrome`). Firefox and WebKit run in CI only.

**Summary: not releasable yet.** Eight findings below (five budgets missed, two axe violations, Lighthouse
blocked; F8 is an observation). None was fixed here: IU-050 adds tests and reports only, and each finding waits for
the owner's decision. Update: F5 and F6 were fixed by #70 and #69 (merged into this branch); the axe
checks now pass. The other findings are tracked in #61–#65 and #68.

## Findings

| #   | Check                       | Result                                                                                                                                                                                                                | Budget          | Owning package |
| --- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | -------------- |
| F1  | TC-080 cold start           | DS-06, deck list with counts: **p95 45.3 s** (p50 42.0 s). Likely cause: `decks.tree` builds the study queue of every deck to count it (`loadCounts` per deck, src/worker/services/decks.ts)   | ≤ 2.0 s         | IU-040         |
| F2  | TC-080 statistics screen    | DS-06 (2M revlog): **p95 44.9 s** (p50 40.4 s; first visit 45.6 s). Likely cause: the collection scope reads every card in one chunked pass (src/worker/services/stats.ts), not only the aggregates    | ≤ 1 s           | IU-048         |
| F3  | TC-082 restore throughput   | 50k cards / 500k revlog, no media: **268 s and 275 s** (two runs); DS-06 (2M revlog): 1 051 s and 1 106 s                                                                                                  | ≤ 60 s          | IU-016         |
| F4  | TC-081 CSV import           | 30 000 rows: **26.2 s and 24.2 s** (two runs)                                                                                                                                                              | ≤ 20 s          | IU-010         |
| F5  | TC-242 axe, dark theme      | Add note screen: `color-contrast` on the note type and deck selects (`#e5e7eb` on `#6b6b6b`, 4.3:1). The selects set no background, so Chromium's own dark form-control colour shows through             | 4.5:1 (WCAG AA) | IU-042 — fixed (#70) |
| F6  | TC-242 axe, German          | Note type editor: `label-content-name-mismatch` (WCAG 2.5.3) on the field move buttons: visible "Hoch"/"Runter", accessible name "Front nach oben"/"Front nach unten". English passes                   | WCAG 2.5.3      | IU-044 — fixed (#69) |
| F7  | TC-242 Lighthouse           | Not run: `lighthouse@12.8.2` fails the licence check (`parse-cache-control@1.0.1`, no licence) and `npm audit` (10 high). Installability is checked over CDP instead (passes); see below                 | —               | IU-050 — decided (D-70, #68) |
| F8  | TC-080 first card           | DS-06: the first "Show answer" after opening the deck took **29.6 s** to show the answer (later reveals p95 11 ms). Not a budget of its own; it follows from the queue build of F1                         | (NFR-PERF-001)  | IU-024         |

Each of F1–F4 is a soft assertion in `tests/perf/release/release.bench.spec.ts`, so the perf
checks stay red until the owning package fixes them. F5/F6 failed `tests/e2e/a11y/screens.spec.ts`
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
| NFR-PERF-001 answer latency p95 ≤ 100 ms                          | Good → next front, 50 answers after 3 warm-ups, deck "Languages" of DS-06 (200k cards)         | **p95 23 ms** (p50 16 ms) — passes                                              | to be recorded  |
| NFR-PERF-002 cold start p95 ≤ 2.0 s                               | navigation start → deck list with counts, service worker in control, 10 loads after 1, DS-06   | **p95 45.3 s** (F1)                                                             | to be recorded  |
| NFR-PERF-004 CSV import ≤ 20 s                                    | 30 000-row Basic CSV, Import → "Import finished"                                               | **26.2 s, 24.2 s** (F4)                                                         | to be recorded  |
| NFR-PERF-004 restore ≤ 60 s                                       | 25 000 notes (50 000 cards), 500 000 revlog, no media (10.0 MB), Replace → "Restore finished"  | **268 s, 275 s** (F3)                                                          | to be recorded  |
| NFR-PERF-006 peak memory ≤ 300 MB                                 | JS heap of page + worker (CDP, Chromium only) while restoring and backing up with media        | **passes**: restore 71.1 MB, backup 38.2 MB (500 MB media; restore 335 s, backup 35 s) | Web Inspector   |
| NFR-PERF-007 statistics ≤ 1 s                                     | About → Stats, until "200,000 cards in total." and a chart; 5 visits after the first, DS-06    | **p95 44.9 s** (F2)                                                             | to be recorded  |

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
- `RECALL_PERF_PROFILE=<dir>` keeps the browser profile, so repeated TC-080 runs skip the DS-06
  restore.

### iPhone figures (SC-4, D-22)

Open `http://<computer>:5173/learning/tests/perf/release/bench.html` in Safari on the iPhone,
with `npm run dev -- --host` on a computer in the same network, and press the steps in order. The
page drives the app in a same-origin frame through the same screens, generates the files in the
browser and logs p50/p95 per budget. The dev server has no service worker, so step 5 measures a
reload with the HTTP cache warm. For memory, attach Safari's Web Inspector (Timelines → Memory)
during steps 2 and 3. Paste the log here:

```
(owner's iPhone run: device, iOS version, date, log)
```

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
  entry script, its static imports and the worker started at load: **132.2 kB gzip** of
  250 kB (index 47.7 kB, worker 84.4 kB). MathJax (572 kB) and the charts load on demand.
- **Coverage** (NFR-MAINT-001, `npm run test:coverage`, CI step): line coverage scheduler
  99.74 %, template 99.62 %, search 99.68 %, backup 98.70 %, csv 100 %; thresholds 90 % each.
  Coverage runs with a 60 s test timeout, because four slow tests exceed the 5 s default under
  instrumentation.

## Manual screen-reader pass (VoiceOver)

Pending: the owner's pass on an iPhone with VoiceOver, before the release. Checklist:

1. Deck list: each deck is read with its name and counts; the options button names the deck.
2. Study: "Show answer" is reached first; the rating buttons are read with their intervals
   (NFR-A11Y-002); the card content is read after the question is shown.
3. Add note: field labels, note type and deck are read; "Note added." is announced.
4. Browse: the search field, result count and the selected row are announced.
5. Dialogs: focus moves into the dialog, its title is read, Escape/back closes it and focus
   returns.
6. Settings: theme and language radios and select are read with their state.

Result: (owner: date, device, iOS version, findings)

## Gate (local, 2026-12-20)

- `npm run check`: passes (1 862 unit tests, bundle 132.2 kB, i18n, licences).
- `npm audit --audit-level=high`: passes (5 moderate).
- `npm run e2e -- --project=chromium`: 104 passed, 4 failed — the three axe runs of F5/F6, and
  TC-229 (browser scroll over 200 000 cards, IU-046), which timed out while four workers ran in
  parallel and passes alone (4.1 min). Firefox and WebKit: CI.
- After merging `main` with #69 and #70: `npm run check` passes (1 864 tests) and
  `npm run e2e -- --project=chromium` passes (109 tests, TC-229 included).
