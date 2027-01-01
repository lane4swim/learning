# Rekal — Spaced Repetition PWA with an Anki-style data model
## Software Requirements Specification

| | |
|---|---|
| **Version** | 0.35 |
| **Status** | Draft (not implementation-ready, see Appendix C) |
| **Date** | 2027-01-01 |
| **Authors** | Product owner (requester); specification drafted with Claude Code |
| **Approvers** | Product owner `[CONFIRMED D-28]` |

### Document conventions

- **Status tags:** `[CONFIRMED]` stated or approved by the product owner · `[PROPOSED]` a suggestion awaiting a decision · `[RECOMMENDATION]` architectural advice with a rationale · `[ASSUMPTION]` taken as true for now, listed in §16.2 · `[OPEN]` an open question, listed in §16.3 · `[DEFERRED]` a decision postponed on purpose.
- **Priorities:** MoSCoW (M = Must, S = Should, C = Could, W = Won't in this release).
- **Keywords:** "shall" means mandatory, "should" means recommended, "may" means optional.
- **IDs** are stable and never reused. An item that is removed is marked *(withdrawn)*.
- **"Anki"** in this document refers to the open-source Anki desktop application (ankitects/anki) and its data formats. Recall is an independent product that is *compatible* with Anki, not affiliated with it (see RISK-006).
- **Confirmed decisions** are listed in §1.13 (D-01…D-34). Everything else is proposed or assumed until the product owner confirms it.

## Change log

| Version | Date | Change | Affected IDs | Reason |
|---|---|---|---|---|
| 0.1 | 2026-12-15 | First complete draft of all 17 chapters | all | Initial request |
| 0.2 | 2026-12-15 | Product owner decisions D-04…D-08: iOS required; AGPL licence; no server (static files only, all data on the device); no scripts on cards; personal single-user app. Card rendering moved from sandboxed iframe to sanitised Shadow DOM (ADR-006 revised); iOS platform requirements added (§6.10, FR-128…FR-131); sync withdrawn | C-03…C-07, AS-001, AS-002, OQ-003, OQ-005, OQ-006, OQ-007, OQ-011, FR-007, FR-019, FR-024, FR-059, FR-060, FR-062, FR-063, FR-064, FR-111, FR-115, FR-119, FR-126…FR-131, NFR-PRIV-001, NFR-COMP-001, NFR-COMP-004, NFR-PERF-006, ADR-001, ADR-002, ADR-006, ADR-008, ADR-009, §9.3, §10.9, §12, §13.2, TC-073…TC-075, TC-090, TC-092, TC-093, IU-002, IU-011, IU-031, IU-032, RISK-001, RISK-006, RISK-008…RISK-011, EP-10 | Decisions after review of v0.1 |
| 0.3 | 2026-12-16 | Decisions D-09…D-11: minimum iOS 17; source repository github.com/lane4swim/learning; exact Anki behaviour is not required and a fresh implementation is allowed. This spec, not Anki, now defines behaviour (§11); data-format compatibility (D-03) is unchanged. Golden tests against Anki replaced by specification scenario tests | BO-04, SC-2, C-04, FR-025, FR-087, FR-105, FR-127, US-002, ADR-007, ADR-008, §11.2, §13.2, §13.3, §14, TC-020…TC-032, TC-060, TC-092, TC-100, IU-021, RISK-002, RISK-003, AS-011…AS-013, OQ-015, OQ-016 | Product owner answers to v0.2 |
| 0.4 | 2026-12-16 | D-12: UI framework Preact + Signals. New §7.13 and ADR-010: UI state convention (Signals for state, hooks only for lifecycle and refs) | ADR-004, ADR-010, §7.13, OQ-009, IU-001, IU-033 | Product owner answer to v0.3 |
| 0.5 | 2026-12-16 | D-13: Signals-first UI state convention confirmed | ADR-010, §7.13 | Product owner confirmation |
| 0.6 | 2026-12-16 | D-14…D-16: Anki package import/export deferred (EP-11), CSV/TSV kept; new JSON backup format; storage moved from SQLite/OPFS to IndexedDB. Chapter 8 rewritten; Anki format reference moved to Appendix F; search and statistics redesigned for IndexedDB (ADR-012); table formatting fixed in FR-097, NFR-MAINT and NFR-A11Y | D-03, C-02, C-08, BO-01, BO-02, BO-06, FR-001, FR-004, FR-005, FR-009, FR-010…FR-024, FR-034, FR-043, FR-065, FR-085, FR-112, FR-114, FR-117, FR-118, FR-132…FR-134, US-002, US-013, US-016, US-017, UC-001, UC-003, WF-02, WF-03, WF-05, WF-07, NFR-PERF-003…006, NFR-MAINT-001/003, NFR-COMP-002/005, IOS-02, §7, ADR-002, ADR-005, ADR-009, ADR-011, ADR-012, §8, §9, BR-060…BR-071, §11.3, §11.7, §12, §13, §14, §15, §16, Appendix F | Product owner decision after the storage-format comparison |
| 0.7 | 2026-12-16 | D-17: deck-scoped export/merge (FR-134) not in release 1. D-18: EP-11 (Anki packages) scheduled after release 1, no date yet | FR-134, OQ-017, OQ-018, EP-11, §8.5, API-020, SCR-012, §15.1 | Product owner answers to v0.6 |
| 0.8 | 2026-12-16 | D-19: SVG allowed as card content with an explicit rule (BR-056); media served with a sandbox CSP and SVG files cleaned when stored (FR-135, FR-136, SEC-008). D-20: stroke-order component as Could for a later release (FR-137) | BR-054, BR-056, FR-135…FR-137, SEC-008, §7.3, §7.6, §9.3, TC-094…TC-097, IU-031, IU-036, RISK-016, OQ-019 | Product owner request |
| 0.9 | 2026-12-16 | Answers to the open questions: D-21 GitHub Pages; D-22 reference device iPhone 12-class; D-23 English + German; D-24 AI agents implement, product owner reviews; D-25 no app lock or encryption; D-26 synthetic FSRS test data; D-27 product name decided before release 1; D-28 product owner approves; D-29 stroke order for Japanese, Chinese and Korean with optional data packs | OQ-001, OQ-002, OQ-004, OQ-008, OQ-010, OQ-012…OQ-014, OQ-019, OQ-020, §6.1, §9.4, §12, §13, §15, DS-04, FR-087, FR-121, FR-137, RISK-016, RISK-017 | Product owner answers |
| 0.10 | 2026-12-16 | Implementation plan v1.0 created (`docs/implementation-plan.md`, `docs/plan.json`): D-30 toolchain, D-31 deploy on every merge to main until release 1; §15 aligned with the plan (packages split and renumbered, IU-040 moved to P1); test cases TC-101…TC-243 adopted; error code CANCELLED; media URLs relative to the app base; young/mature boundary in BR-071; SQLite-era leftovers removed (§10.6, §12.1); new OQ-021 | D-30, D-31, ADR-003, §9.3, §9.5, §10.6, §12.1, §13, §14, §15, §16, BR-054, BR-055, BR-071, FR-135, Appendix C | Implementation planning |
| 0.11 | 2026-12-17 | Owner decisions from the P0 packages: D-32 routes `/notetypes` (list) and `/help` (placeholder Help screen SCR-017, last item of More); D-33 navigation between 640 and 1023 px is a compact rail. §15.4: IU-001…IU-005 done. `crt` (creation time, needed by BR-010) added to CollectionConfig (§8.4.2, F.2.1). §14.3 points to the current plan catalogue (TC-125 is now an E2E test). D-34 confirms the interpretations of IU-002…IU-004 (BR-066 cleanup and missing pointer, `mod` in epoch seconds, placeholder theme colours). New OQ-022 (Help content) | D-32, D-33, D-34, BR-066, FR-004, §9.4, §8.4.2, F.2.1, BR-010, §10.1, §10.2, §10.7, SCR-017, §14.3, §15.4, OQ-022, Appendix C | Implementation of IU-002…IU-005 (PRs #4…#7) |
| 0.12 | 2026-12-18 | The About screen of FR-127 gets a route `/about` (SCR-018, last item of More); §15.4: IU-006 done | §10.1, §10.2, SCR-018, FR-127, §15.4 | Phase 1 prompts: FR-127 had no screen ID or route |
| 0.13 | 2026-12-18 | D-35 confirms the SM-2 interpretations of IU-021 (fuzz scope and bands, leech threshold 0, maxIvl cap on graduation, early review deferred). D-36: BR-038 same-day and lapse stability corrected to match ts-fsrs, the FSRS reference. §15.4: IU-021 and IU-033 done | D-35, D-36, BR-030…BR-035, BR-038, §15.4 | Implementation of IU-021 (PR #13); IU-023 found BR-038 differing from ts-fsrs |
| 0.14 | 2026-12-18 | D-37 confirms the FSRS interpretations of IU-023 (parameter keys and lengths, retention fallback, fuzz on all FSRS intervals, history replay and SM-2 derivation); API-022 splits `fsrs.computeStates` (counts) from `fsrs.optimize`. §15.4: IU-023 done | D-37, API-022, BR-038…BR-040, FR-086, §15.4 | Implementation of IU-023 (PR #15) |
| 0.15 | 2026-12-18 | D-38 confirms the queue interpretations of IU-020 (BR-010 crt with its creation offset, limits on the whole ancestor path, gather order, preset choice, bury at gather time, deterministic daily random orders, counts, learn-ahead, relative overdueness, rollover day in `lastUnburied`). §15.4: IU-012, IU-020, IU-030, IU-032, IU-035 and IU-037 done | D-38, BR-010, BR-020…BR-026, FR-073, FR-091, WF-04, §15.4 | Implementation of IU-020 (PR #17); IU-012, IU-030, IU-032, IU-035, IU-037 merged (PRs #21, #19, #22, #18, #20) |
| 0.16 | 2026-12-18 | D-39 confirms the deck interpretations of IU-040 (keeping the Default deck, deletion scope, name rules, empty collection, API additions, TC-192 without DS-02, the sanitised deck description as the one innerHTML exception outside the card view). D-40 records the owner decisions on the IU-012, IU-032 and IU-037 reviews (streaming SHA-256 for backups, Private Browsing media banner, install banner on the deck list, landscape navigation fix, copyright line). API-003/004 extended; §7.6: SHA-256 no longer via Web Crypto. §15.4: IU-040 done | D-39, D-40, API-003, API-004, §7, FR-026, FR-032, FR-127, FR-128, FR-132, §10.5, §10.6, §15.4 | Implementation of IU-040 (PR #25); review decisions on PRs #20…#22 (follow-up PR #24) |
| 0.17 | 2026-12-18 | D-41 records the card view decisions and interpretations of IU-031 (CSP reports while a card is parsed, minimum card height, autoplay inside the gesture, indicator kinds, remote links, type-answer input, DS-03 as JSON note types, screenshot baselines in Chromium only). D-42 confirms the text import/export interpretations of IU-010; API-020 names the export kind `text`. §15.4: IU-010, IU-016, IU-024 and IU-031 done | D-41, D-42, API-020, FR-022, FR-059, FR-060, FR-062, FR-063, BR-054, BR-055, BR-060, BR-062, TC-090, TC-092, §15.4 | Implementation of IU-024, IU-016, IU-010 and IU-031 (PRs #27…#30); owner decisions on PR #30 |
| 0.18 | 2026-12-18 | D-43 confirms the review screen interpretations of IU-022: Alt+1…7 sets flags as a fallback for Ctrl+1…7 (§10.3), undo rebuilds the session, no queue underline while the API does not report the queue, autoplay on, typed answer only on Enter, note scope through `cid:` search, busy commands dropped, read-only through the frame banner, card info link, Escape order, TC-005 kill. D-44 records the owner decisions from the reviews of IU-013, IU-014, IU-025 and IU-034 (`notetypes.list`, dispatcher after-call hook, the export screen reports saved backups, `undo.peek`, the search total by a second `limit: 0` call, the no-match budget). D-45…D-50 confirm the interpretations of IU-025, IU-015, IU-017, IU-014, IU-013 and IU-034; §8.4.1 adds the backup kinds `pre-bulk` and `pre-upgrade` and the `state` store. API-011, API-014, API-016 and API-023 follow. §15.4: IU-013, IU-014, IU-015, IU-017, IU-022, IU-025 and IU-034 done; phase P1 complete | D-43…D-50, §8.4.1, §10.3, API-011, API-013, API-014, API-016, API-023, FR-076, FR-077, FR-079, FR-118, §15.4 | Implementation of IU-025, IU-015, IU-017, IU-014, IU-013, IU-034 and IU-022 (PRs #33…#38, #40); export reminder fix (PR #39) |
| 0.19 | 2026-12-18 | Owner decisions for the P2 plan: D-51 the field editor runs in a closed shadow root and field HTML passes a DOMPurify rich-text profile on load and on save (§10.4, §12 SEC-002); D-52 FR-051 tags are stored as `string[]` (§8.4); D-53 card info (SCR-016) is a dialog of the Browser, opened by `browse?q=cid:N&info=1`. API-005, API-008, API-017 and API-025 name the methods and parameters of plan v1.4. Test cases TC-244 (field editor isolation) and TC-245 (card info dialog) adopted. §15.4: IU-041…IU-047 Ready | D-51, D-52, D-53, FR-051, §10.4, §12, SCR-016, API-005, API-008, API-017, API-025, §14.3, §15.4 | Plan v1.4 (P2 packages refined) |
| 0.20 | 2026-12-19 | D-54…D-57 confirm the interpretations of IU-041 (notes service), IU-045 (deck options), IU-043 (note type service) and IU-042 (Add/Edit screen, field editor); BR-062: one new-card position per note (D-54, as D-42 for imports). §15.4: IU-041, IU-042, IU-043 and IU-045 done | D-54…D-57, BR-062, D-51, §10.5, §15.4 | Implementation of IU-041, IU-045, IU-043 and IU-042 (PRs #43…#46) |
| 0.21 | 2026-12-19 | D-58 owner decisions from the review of IU-047: the card record gets `originalPosition` (Anki `cards.data` `pos`, §8.4.2), Reset gives one new-card position per card as Anki does, and Set due date logs a rescheduled revlog entry (type 5) | D-58, §8.4.2, FR-094 | Review of IU-047 (PR #50) |
| 0.22 | 2026-12-19 | D-59…D-61 confirm the interpretations of IU-044 (note type screens), IU-046 (Browser) and IU-047 (Browser extras); API-017 names its parameters, the registered actions and `browse.today`; API-025 adds `deck`, `homeDeck` and `today`. §15.4: IU-044, IU-046 and IU-047 done, so all P2 packages are done | D-59…D-61, API-017, API-025, §15.4 | Implementation of IU-044, IU-046 and IU-047 (PRs #48…#50) |
| 0.23 | 2026-12-19 | Plan v1.7 refines P3; D-62 records the owner's P3 decisions: API-010 (media check) and API-024 (settings) get their shapes, API-026 `collection.wipe` is added (all `[PROPOSED]` until the P3 implementation reports confirm them); tests TC-246…TC-250 adopted; §15.4 marks IU-038, IU-039, IU-048, IU-049, IU-050 and IU-052 Ready (IU-049 now covers FR-054 Check media, IU-052 covers FR-008 storage usage) |
| 0.24 | 2026-12-20 | D-63…D-67 confirm the interpretations of IU-038 (MathJax), IU-048 (statistics), IU-039 (FSRS optimiser), IU-049 (backups screen, Check collection, Check media) and IU-052 (settings, collection options, wipe). API-002, API-010, API-021, API-022, API-024 and API-026 get their implemented shapes and lose `[PROPOSED]`. §15.4: IU-038, IU-039, IU-048, IU-049 and IU-052 done, so step P3.1 is done | D-63…D-67, API-002, API-010, API-021, API-022, API-024, API-026, §15.4 | Implementation of the P3.1 packages (PRs #54…#58) |
| 0.25 | 2026-12-20 | D-68: `decks.tree` and `decks.overview` report whether a deck holds cards (`hasCards`) instead of a card count, because counting every card through the `sched` index costs 1.4–1.8 s on DS-06 and kept the deck list over NFR-PERF-002 (#61). API-003 and D-39 updated | D-68, D-39, API-003 | Owner decision on PR #71 (issue #61) |
| 0.35 | 2027-01-01 | D-79, D-80 (confirmed), D-81 (TC-258 budgets), D-82 (streak pause, BR-073): new epic EP-12 Motivation for release 1.1 (module M14): daily goal on the brand motif, streak with rest days and pauses, session summary with "memory strengthened", deck progress, memory forecast, quiet achievements, one switch in Settings; all derived on the device, nothing new to back up except the motivation settings and unlock dates. New FR-138…FR-144, BR-072…BR-076, API-027…API-030, US-018, TC-251…TC-258, IU-053…IU-055 | §1.8, §1.13, §3.1, §3.16, US-018, ENT-Settings, API-024, API-027…API-030, SCR-001, SCR-003, SCR-009, SCR-013, SCR-015, BR-072…BR-076, §14.3, §15, Appendix A | Owner request: gamification ideas 1–6 |
| 0.34 | 2026-12-29 | D-78: brand header with the app mark, wordmark and interval motif in place of the plain app name. |
| 0.33 | 2026-12-24 | D-77: night mode for cards: all card views follow the dark theme; cards that would stay light (such as the stock note types) take the app's colours, decks with their own night CSS keep theirs. |
| 0.32 | 2026-12-24 | D-76: note editor polish: preview shortcut `Ctrl/Cmd+Shift+P`, pressed look of the open Preview button, visible field frame and focus ring, accent-coloured checkboxes and radios. |
| 0.31 | 2026-12-23 | D-75: visual identity, option B "Interval": icons, theme colour `#0f6b63`, accent tokens, SVG favicon, welcome illustration; replaces the D-34 placeholders. §9.4 updated. |
| 0.30 | 2026-12-22 | D-74: backup files take the product name: extension `.rekal`, file name `rekal-backup-YYYY-MM-DD-HHmm.rekal`, and the TSV export `rekal-notes-YYYY-MM-DD.txt`; `.recall` files from before stay readable everywhere a backup is accepted. FR-024, FR-131, FR-132, UC-002 inputs, §7 diagrams, §8.5, §9.4, TC-074, the glossary and §1.1 updated | D-74, FR-024, FR-131, FR-132, §8.5, §9.4, TC-074, IU-051 | Owner decision, 2026-12-22 |
| 0.29 | 2026-12-22 | D-73: the release bench page (TC-080…TC-082) is published with the app on GitHub Pages at `bench/bench.html`, so the owner can record the iPhone figures without a local server. It is a separate build, not linked from the app, not precached, and its steps stay disabled until the owner confirms that the bench replaces the app's data in that browser | D-73, FR-112, SC-4, §13.2, TC-080…TC-082, IU-050 | Owner decision, 2026-12-22 |
| 0.28 | 2026-12-21 | D-71: the statistics budget NFR-PERF-007 becomes 2 s (F2 of the release 1 report, p95 1.41 s on DS-06). D-72: the product is named **Rekal**; OQ-002 is answered and no longer blocks IU-051. §1.1, NFR-PERF-007, OQ-002, §16.4 and Appendix C updated | D-71, D-72, NFR-PERF-007, OQ-002, D-27, §1.1, §16.4, IU-051 | Owner decisions, 2026-12-21 |
| 0.27 | 2026-12-21 | D-70: Lighthouse runs as a CI-only job outside the lockfile and only reports until score budgets are set; FR-111 installability is checked through Chromium's installability check, since Lighthouse 12 has no installable audit (#68). FR-111 and §13.3 updated | D-70, FR-111, §13.3 | Issue #68 |
| 0.26 | 2026-12-21 | D-69: `study.start` also returns the studied deck's full name (`deckName`), so the review screen no longer calls `decks.overview` for its heading, which built the study queue a second time (#63). API-011 updated | D-69, API-011 | Issue #63 |

---

## 1. Executive Summary

### 1.1 Project name
**Rekal** `[CONFIRMED D-72]`. "Recall", the working title, still appears in this document and in code identifiers (for example the database names and the backup format id `recall-backup`); the user-visible name and the backup files change (IU-051, D-74).

### 1.2 Project description
Recall is a single-page progressive web app (SPA + PWA) for learning with flashcards through spaced repetition. It runs fully in the browser, works offline, and can be installed on desktop and mobile, including iPhone and iPad `[CONFIRMED D-04]`. Its data model and its scheduling follow Anki's concepts (notes, note types, cards, review log, SM-2 and FSRS). Data is stored in the browser's IndexedDB `[CONFIRMED D-16]` and can be backed up to an open JSON backup format `[CONFIRMED D-15]`. Notes can be exchanged with other tools, including Anki, as CSV/TSV text. Importing and exporting Anki packages (`.apkg`, `.colpkg`) is planned for a later release `[DEFERRED D-14]`.

### 1.3 Business problem
- Learners who already use Anki want a lightweight client that runs in a browser on any device without installation and without an account. (AnkiWeb's own web study interface requires an online connection and an account.)
- Learners new to spaced repetition need a simple tool that does not lock their data into a proprietary format.
- Existing web flashcard tools rarely implement modern scheduling (FSRS), or they cannot round-trip data with the Anki ecosystem, which holds millions of shared decks.

### 1.4 Proposed solution
- Store the collection **locally in the browser** in IndexedDB, using Anki's concepts and field meanings so that Anki package support can be added later as a mapping layer `[CONFIRMED D-14, D-16]` (ADR-002).
- Implement Anki's **scheduling semantics**: the SM-2-derived "v3" scheduler and FSRS, with learning steps, daily limits, burying and leeches.
- Implement Anki's **template rendering** for standard and cloze note types.
- **Import** CSV/TSV text (including Anki's "Notes in Plain Text" export) and **export** notes as TSV. **Back up and restore** the whole collection as a documented JSON backup file (ADR-011). Anki packages follow in EP-11 `[DEFERRED]`.
- Deliver the app as an installable PWA with a service worker that caches the whole app shell for offline use. The server only delivers static files; all user data lives on the device `[CONFIRMED D-06]`.

### 1.5 Project objectives

| ID | Objective | Measure | Status |
|---|---|---|---|
| BO-01 | Users can continue studying their existing Anki material in the browser | ≥ 99 % of notes, cards and review-log rows from the reference corpus (TC data set DS-03) are imported without loss | `[DEFERRED EP-11, D-14]` |
| BO-02 | Data can move freely back to Anki | A collection exported from Recall and re-imported into the current stable Anki shows identical note, card and revlog counts and identical scheduling fields (see TC-040) | `[DEFERRED EP-11, D-14]` |
| BO-03 | Studying works without a network connection | All study, add, edit and browse functions work offline after the first load (NFR-AVAIL-001) | `[PROPOSED]` |
| BO-04 | Scheduling follows Anki's model | Recall uses Anki's scheduling concepts (learning steps, SM-2 ease and intervals, FSRS, daily limits) as defined in §11, and writes scheduling data that Anki can continue to use. Identical results to Anki are **not** required `[CONFIRMED D-11]` (TC-020…TC-031) | `[PROPOSED]` |
| BO-05 | Reviews are fast | Showing the answer and rating a card completes within the target in NFR-PERF-001 | `[PROPOSED]` |
| BO-06 | Users never lose their data and can move it between devices | A backup created on one device and restored on another yields identical notes, cards, review log, settings and media (TC-049) | `[PROPOSED]` |

### 1.6 Target users
Self-directed learners: students (languages, medicine, law), professionals preparing for certification, and existing Anki users who want a browser client. Personal, single-user app without accounts `[CONFIRMED D-08]`; there is no multi-user or teacher/class scenario.

### 1.7 Expected benefits
- Install-free, account-free studying on any device that has a modern browser.
- The user owns the data: everything is stored locally; backups use an open, documented JSON format; CSV/TSV text works with other tools, including Anki.
- Modern scheduling (FSRS) reduces review workload at the same retention.

### 1.8 Scope (MVP, Release 1)
1. A local collection in a browser that persists across sessions (M1).
2. CSV/TSV import, TSV export, and JSON backups with restore (M2). Anki packages are deferred (EP-11).
3. Deck tree management, including deck options presets (M3).
4. Note types: the built-in Basic, Basic (and reversed), Basic (optional reversed), Basic (type in answer) and Cloze. Editing fields, templates and CSS (M4).
5. Adding and editing notes, including media (M5).
6. Card rendering with the Anki template language and cloze deletion (M6).
7. Study sessions with four answer buttons, undo, bury, suspend, flag and edit-during-review (M7).
8. Scheduling: Anki v3 SM-2 and FSRS (M8).
9. A card browser using a subset of Anki search syntax (M9).
10. Statistics: today, forecast, review counts and intervals (M10).
11. PWA install, offline use and local backups (M11).
12. Settings (M12).

Release 1.1 adds the motivation features of M14 (EP-12, D-79): daily goal, streak, session summary, deck progress, memory forecast and achievements.

### 1.9 Explicit exclusions (Release 1)
- **Synchronisation of any kind** (AnkiWeb, self-hosted sync server, cloud storage) — Won't `[CONFIRMED D-06]`. Data moves between devices only as backup files (FR-132, FR-133). (AnkiWeb would also be impossible: its sync protocol is not a public API and its terms do not grant third-party clients access, RISK-001.)
- **Anki package import/export** (`.apkg`, `.colpkg`, Anki collection files) — `[DEFERRED]` to a later release after release 1, epic EP-11 `[CONFIRMED D-14, D-18]`. Until then, Anki users can move notes (without review history) through Anki's plain-text export and Recall's CSV/TSV import, and back through TSV export.
- **Executing scripts from card templates or fields** — Won't `[CONFIRMED D-07]`. Scripts are kept in the data (round trip) but never run (FR-063).
- **Push notifications / study reminders** — Won't: Web Push needs a push server, which D-06 excludes (FR-119).
- Filtered/custom-study decks *(create)*: Could in R1 (FR-047).
- Image occlusion note types.
- Add-ons and the Anki add-on API.
- LaTeX/MathJax *generation* of images. MathJax rendering at display time is Should (FR-064).
- Text-to-speech `{{tts}}` is Could (FR-066).
- Accounts, a server backend, server-side storage, collaboration and hosting of shared decks `[CONFIRMED D-06, D-08]`.

### 1.10 Major constraints
| ID | Constraint | Status |
|---|---|---|
| C-01 | The app is a single-page app delivered as a PWA (manifest, service worker, installable) | `[CONFIRMED]` |
| C-02 | The data model follows Anki's concepts and field meanings; Anki file formats are deferred | `[CONFIRMED D-03, D-14]` |
| C-03 | No backend; the host serves only static files; all user data lives on the device | `[CONFIRMED D-06]` |
| C-04 | Supported browsers: iOS/iPadOS Safari ≥ 17 and the installed home-screen app `[CONFIRMED D-04, D-09]`; the last 2 major versions of Chromium-based browsers, Firefox and macOS Safari `[ASSUMPTION AS-003]` | |
| C-05 | Licence: Recall is licensed AGPL-3.0-or-later; Anki source code and `.proto` files may be reused with attribution (ADR-008) | `[CONFIRMED D-05]` |
| C-06 | Scripts in card templates and fields are never executed | `[CONFIRMED D-07]` |
| C-07 | Personal single-user app; no accounts, no sign-in | `[CONFIRMED D-08]` |
| C-08 | Storage: IndexedDB; backups: JSON-based backup format | `[CONFIRMED D-16, D-15]` |

### 1.11 Key assumptions
AS-003 (browser matrix beyond iOS), AS-004 (collection size). AS-005 and AS-009 only matter for EP-11 (deferred). AS-001 and AS-002 were confirmed in v0.2 (D-08, D-06). See §16.2.

### 1.12 Success criteria
- SC-1 (BO-06): The backup suite TC-049, TC-051…TC-053 passes. (BO-01/BO-02 criteria move to EP-11.)
- SC-2 (BO-04): The scheduler scenario tests TC-020…TC-031 (derived from §11) pass at 100 %.
- SC-3 (BO-03): The E2E offline suite TC-070…TC-072 passes in all browsers in C-04.
- SC-4 (BO-05): The performance tests TC-080…TC-082 meet NFR-PERF-001…007 on an iPhone 12-class device with iOS 17+ (D-22).
- SC-5 (D-04): The iOS real-device checklist TC-073…TC-075 passes on the reference iPhone and iPad.

### 1.13 Confirmed decisions
| ID | Decision | Date | Consequences in this spec |
|---|---|---|---|
| D-01 | A spaced-repetition and interval-learning application | 2026-12-15 | Whole document |
| D-02 | Delivered as a single-page progressive web app | 2026-12-15 | §7, §9.4, §13 |
| D-03 | Uses the Anki specification for data | 2026-12-15 | Scope narrowed by D-14: §8, ADR-002 |
| D-04 | iOS (iPhone and iPad) support is a requirement | 2026-12-15 | C-04, §6.10, FR-128…FR-131, ADR-002, TC-073…TC-075 |
| D-05 | Licence: AGPL | 2026-12-15 | C-05, ADR-008, FR-127 |
| D-06 | No server is required: all user data lives on the device; the server only provides static files | 2026-12-15 | C-03, ADR-001, NFR-PRIV-001, FR-119, FR-126 |
| D-07 | No scripts on the cards | 2026-12-15 | C-06, FR-063, ADR-006, §12 |
| D-08 | Personal, single-user app without accounts | 2026-12-15 | C-07, §2.3, §12.2 |
| D-09 | Minimum iOS/iPadOS version: 17 | 2026-12-16 | C-04 |
| D-10 | Public source repository: github.com/lane4swim/learning | 2026-12-16 | FR-127, §13.2 |
| D-11 | The app does not have to behave exactly like Anki; writing the implementation anew is an option. Only the data format must stay Anki-compatible (D-03) | 2026-12-16 | BO-04, §11 (this spec defines behaviour), ADR-008, §14 |
| D-12 | UI framework: Preact with Preact Signals | 2026-12-16 | ADR-004, ADR-010, §7.13, IU-001 |
| D-13 | UI state is Signals-first: signals for all state, hooks only for lifecycle, DOM refs and injection (§7.13) | 2026-12-16 | ADR-010, §7.13, IU-001, IU-033 |
| D-14 | Anki package import/export is deferred to a later release; CSV/TSV import and export stay in release 1 | 2026-12-16 | BO-01, BO-02, M2, EP-11, Appendix F |
| D-15 | Add a JSON backup format (backup, restore, moving between devices) | 2026-12-16 | §8.5, ADR-011, FR-132, FR-133 |
| D-16 | Storage: IndexedDB instead of SQLite | 2026-12-16 | ADR-002, §8.4, ADR-012 |
| D-17 | Deck-scoped export/merge (FR-134) is not part of release 1 | 2026-12-16 | FR-134, §8.5, API-020, SCR-012 |
| D-18 | Anki package import/export (EP-11) is scheduled after release 1; no date yet | 2026-12-16 | EP-11, §15.1, BO-01, BO-02 |
| D-19 | SVG may be used as card content (inline and as media); media files are served so that they can never run as a page, and SVG files are cleaned when stored | 2026-12-16 | BR-056, FR-135, FR-136, SEC-008 |
| D-20 | Stroke-by-stroke animation and practice for non-Latin scripts: Could, for a later release | 2026-12-16 | FR-137, IU-036 |
| D-21 | Hosting: GitHub Pages, deployed from the public repository | 2026-12-16 | §9.4, §13 |
| D-22 | Reference device for the performance targets: an iPhone 12-class device on iOS 17+ | 2026-12-16 | §6.1, SC-4, TC-080…TC-082 |
| D-23 | Release 1 UI languages: English and German | 2026-12-16 | FR-121, NFR-L10N-001 |
| D-24 | Implementation by AI coding agents (one work package per session); the product owner reviews and merges | 2026-12-16 | §15 |
| D-25 | No app lock and no encryption at rest; the device lock protects the data | 2026-12-16 | §12.1, §12.4 |
| D-26 | FSRS tests use synthetic review histories generated from known parameters | 2026-12-16 | DS-04, FR-087, TC-028…TC-031 |
| D-27 | Product name: decided before release 1; "Recall" stays the placeholder | 2026-12-16 | OQ-002 |
| D-28 | The product owner approves the specification and releases | 2026-12-16 | Title page |
| D-29 | Stroke order (later release) covers Japanese (kanji, kana), Chinese (hanzi) and Korean (hangul); stroke data comes as optional per-language packs downloaded from the app's own host and cached for offline use | 2026-12-16 | FR-137, RISK-016, OQ-020 |
| D-30 | Toolchain: npm, Node 24 LTS, TypeScript strict, Vite, ESLint + Prettier, Vitest, Playwright (Chromium, Firefox, WebKit) | 2026-12-16 | ADR-003, §13.3, §14.1 |
| D-31 | During development every merge to main deploys to GitHub Pages; from release 1 on, only release tags deploy | 2026-12-16 | §13.1, §13.3, IU-051 |
| D-32 | Routes `/notetypes` (note type list, SCR-006) and `/notetypes/:id`; a Help screen at `/help` (SCR-017), first as a placeholder, as the last item of More | 2026-12-16 | §10.1, §10.2, OQ-022 |
| D-33 | Navigation from 640 to 1023 px is a compact rail (icon above label); from 1024 px the full rail (icon beside label); below 640 px the bottom bar | 2026-12-16 | §10.1, §10.7 |
| D-34 | Implementation interpretations confirmed: BR-066 cleanup only by the writer, adopt the newest collection when the pointer is missing, skip cleanup when databases cannot be listed; `mod` in epoch seconds; theme colour `#2b4c7e` and background `#ffffff` as placeholders | 2026-12-17 | BR-066, FR-004, §9.4, OQ-002 |
| D-35 | SM-2 interpretations confirmed (IU-021): fuzz applies only to review answers (BR-031), not to graduation or lapse intervals; fuzz bands are plain percentages of the interval over [2.5, 7), [7, 20] and (20, ∞) d, at least ±1 day; `lapse.leechFails` ≤ 0 turns the leech rule off; graduating intervals (also relearning Easy) are capped at `rev.maxIvl`; early review in filtered decks is deferred with FR-034; a new card answered Hard gets the first-step Hard delay, and with no learning steps every answer graduates | 2026-12-17 | BR-030, BR-031, BR-033, BR-034, BR-035, FR-034 |
| D-36 | ts-fsrs is the FSRS reference where BR-038 and ts-fsrs differ: a same-day success (G ≥ 2) never lowers stability, and a lapse is bounded by S / e^(w17·w18). BR-038 corrected to match. ts-fsrs 5.4.2 (FSRS-6.0) is pinned | 2026-12-17 | BR-038, ADR-007, TC-028…TC-031, IU-023 |
| D-37 | FSRS interpretations confirmed (IU-023): parameters come from `fsrsParams6` (21 values), else `fsrsParams5` (19), else `fsrsWeights` (17 or 19); an empty array falls through, any other invalid array falls back to the defaults with a warning (BR-040); a desired retention outside 0.70–0.99 falls back to 0.9 with a warning (not clamped); BR-034 fuzz applies to every FSRS day interval, the three review intervals are capped and fuzzed in sequence so Hard < Good < Easy; a card graduating from new gets `initialFactor`, otherwise the last SM-2 ease is kept; relearning graduates with the FSRS interval of the current state; history replay starts after the last reset entry (ease 0, ivl 0) and needs a learning entry first, else the state is derived from SM-2 fields with retention 0.9 (skipped for new cards and ivl 0); `fsrs.computeStates` writes derived states without a `mod` stamp | 2026-12-18 | BR-034, BR-038, BR-039, BR-040, FR-086, API-022, IU-023 |
| D-38 | Queue interpretations confirmed (IU-020): BR-010 reads `crt` with its stored `creationOffset` (the current offset if absent) and takes its calendar day, as Anki does, while `now` uses the current offset; BR-021 limits apply to every deck from the top-level ancestor down to the card's deck, filtered decks have no limit of their own, and new cards also use up the review limit unless `newCardsIgnoreReviewLimit` is set; BR-022 gathers intraday learning, then interday learning (counted against the review limit), then reviews, then new cards; order options come from the studied (root) deck's preset, bury options from each card's own preset (filtered cards: home deck); with a bury option on, a sibling of a gathered card is left out and uses up no limit, and intraday learning cards are always included; random orders are a deterministic hash of (card or note id, day number), stable within a day, ties broken by id; counts (BR-025) are those of the built queue, learn = intraday cards due ≤ now + collapseTime plus gathered interday cards; `nextCard` shows due learning, then the main queue, then learning within collapseTime, else `waitUntil` = earliest due − collapseTime; relative overdueness is elapsed / ivl, with FSRS retrievability ascending; the rollover day is stored as `lastUnburied` in the config `extra`, both queues −2 and −3 are unburied with a `mod` stamp, counters reset without one; deck-specific limit overrides (F.2.2) are kept but not applied in R1 | 2026-12-18 | BR-010, BR-020…BR-026, FR-073, FR-091, WF-04, IU-020 |
| D-39 | Deck interpretations confirmed (IU-040): the Default deck (id 1) cannot be removed: deleting it deletes its cards and subdecks and renames it back to "Default" unless that name is taken, and the dialog says so; a deletion deletes cards whose `did` is a deleted normal deck and filtered-deck cards whose home deck (`odid`) is deleted, a deleted filtered deck returns its cards home (`did ← odid`, `due ← odue`, queue restored from the type), notes left without cards are deleted, revlog entries are kept, `curDeck` falls back to 1, and the count shown before confirming comes from the same plan (`decks.deleteInfo`); the confirmation asks for the deck's leaf name; §10.5 names are trimmed and NFC-normalised, empty names, empty levels and spaces next to `::` are VALIDATION (`details {field:'name', reason}`), uniqueness is case-insensitive, `ownSubdeck` and `filteredParent` are further reasons (a filtered deck has no subdecks), missing parents are created; "empty collection" (§10.6) means no cards; card counts use the `cards` index `sched` (superseded by D-68: decks report `hasCards`); TC-192 may use a smaller collection with the features of DS-02 until IU-015 delivers DS-02; the deck description (FR-032) is the one place outside the card view where collection data is set as innerHTML, and only after DOMPurify with text tags and no attributes | 2026-12-18 | FR-026, FR-028, FR-032, §10.5, §10.6, API-003, API-004, TC-192, IU-040 |
| D-40 | Owner decisions from the reviews of IU-012, IU-032 and IU-037: backup checksums use an own streaming SHA-256 (`src/domain/backup/sha256.ts`, FIPS 180-4, checked against Web Crypto) instead of Web Crypto, which has no incremental digest, so hashing memory stays constant (NFR-PERF-006); where the browser refuses Blobs in IndexedDB (Safari Private Browsing), a probe (`media.storageCheck`) shows a dismissable warning banner, which outranks the install banner; the install banner (FR-128) is mounted on the deck list through `App.tsx`; on short landscape screens (≥ 640 px wide, ≤ 480 px high) the rail is tighter and the More menu is a scrolling panel between the safe-area insets; the About screen names "the Recall contributors" as copyright holder | 2026-12-18 | FR-127, FR-128, FR-129, FR-132, FR-053, NFR-PERF-006, IU-012, IU-032, IU-037 |
| D-41 | Card view decisions (IU-031): Chromium reports a CSP violation (`script-src-attr`, `base-uri`) for every `on*` attribute or `<base>` it parses, even in the sanitiser's inert document, so TC-090 accepts reports while a card is built if each is an enforced block, and requires that none is reported once the card is shown and used ("no executed script"); the card area (`.cardview-card`) has a minimum height of 12rem so a card whose root is `position: fixed` keeps its area; audio autoplays only when the preset enables it and the card is shown inside the reveal/answer gesture (`gesture`), otherwise only play buttons are shown; the FR-063 indicator is shown for removed scripts, event handlers, `javascript:` URLs, frames, forms, meta/base, templates, active SVG and unsafe URLs, but not for remote URLs or `@import`, which are privacy removals (NFR-PRIV-002) with their own placeholder; remote http(s) links are removed (BR-054); only the first `[[type:…]]` becomes an input, with an inline font size of 16 px; the DS-03 starter corpus is kept as JSON note types with media, not as backup files; DS-03 screenshots are compared with owner-approved baselines in Chromium only; Firefox and WebKit skip the comparison and run every other TC-092 check (owner decision) | 2026-12-18 | FR-059, FR-060, FR-062, FR-063, BR-054, BR-055, NFR-PRIV-002, TC-090, TC-092, TC-199, IU-031 |
| D-42 | Text import/export interpretations confirmed (IU-010): the export kind is `text` (the io handler folder), API-020 follows; the whole file is parsed and hashed before the one import transaction, reading stays chunked; BR-060: new notes always get new guids, a file guid only matters when it matches an existing note (update: that note is updated even if its first field differs; skip: `duplicate`; duplicate: added as new; another note type under update: `notetypeMismatch`); BR-062: one due position per new note, shared by its cards, cards newly needed after an update get the next position; an update replaces only mapped fields, tags only when a tags column is mapped, header and option tags are always added, existing cards are never removed; duplicates within a file follow the policy as if the earlier row existed; the expected column count is the first row's or `mapping.columns`, extra field columns must be empty (`tooManyFields`), a note without cards is skipped (`noCards`); note type precedence: column → `options.notetypeId` → `#notetype:` → `curModel`, deck precedence: column → `options.deckId` → `#deck:` → `curDeck`, missing decks are created in the same transaction, filtered decks and invalid names are skipped (`invalidDeck`); an exported note's deck is that of its lowest-ord card (the original deck for a filtered card), a note without cards gets the current deck, field columns are padded to the widest note | 2026-12-18 | API-020, FR-022, BR-060, BR-062, WF-07, IU-010 |
| D-43 | Review screen interpretations confirmed (IU-022): Ctrl+1…7 set flags as specified and Alt+1…7 do the same, matched by key position (`code`) because Alt changes the character on macOS and browsers keep some Ctrl+digit chords; Ctrl+Alt+digit is AltGr and is ignored; R replays audio inside the card view, F5 stays with the browser; the menu always offers all flags and "Remove flag". Undo rebuilds the session with `study.start`; the deterministic queue shows an undone card first again. The current card's queue is not underlined while `RenderedCard` and API-011/012 do not report it. Audio autoplay is on (Anki's default) while the study API does not report the preset's setting, and starts only inside a reveal or answer gesture. The typed answer reaches the back only through Enter in the type-in input. Note-scoped actions (bury note, suspend note, edit) find the note id with `search.run` `cid:<id>`. A command that arrives while another runs is dropped (no double answers); the undo label refreshes in the background. The read-only state is the frame's banner plus refused writes. Card info links to `browse?q=cid:<id>`. Escape closes an open review menu before it leaves the screen. SCR-015 shows the next due day found by asking `decks.overview` for later days. TC-005 kills the page right after the next card is shown (the confirmation) by terminating the worker and closing the page | 2026-12-18 | §10.3, SCR-004, SCR-015, FR-071, FR-074…FR-077, FR-079, FR-113, TC-005, IU-022 |
| D-44 | Owner decisions from the reviews of IU-013, IU-014, IU-025 and IU-034: `notetypes.list` exists read-only before IU-043 (API-006: `[{id, name, type, fields[]}]` by name) for the import mapping; the worker dispatcher gets a self-registering after-call hook, used to count activity for automatic backups; the export screen reports a delivered backup with `backup.markSaved` (FR-118 reminder); `undo.peek` returns the label of the next undo or null, and `undo` on an empty stack returns null (API-014); `search.run` may return `total: null` with the first page, and the same query with `limit: 0` returns the total once counted (API-016); a text search with no match over DS-06 may exceed the TC-054 p95 budget (2.6 s measured on Chromium), accepted for R1 | 2026-12-18 | API-006, API-014, API-016, API-023, FR-118, TC-054, IU-013, IU-014, IU-025, IU-034 |
| D-45 | Card action and undo interpretations confirmed (IU-025): unbury, unsuspend and unmark are API-013's methods with `bury: false`, `suspend: false` or `mark: false` (default true); flag 0 removes the flag. Bury affects active cards only (queue ≥ 0), a suspended card stays suspended; suspend also suspends buried cards; unbury restores both −2 and −3. `undo` on an empty stack returns null, `undo.peek` gives the next label (D-44). A command that changes nothing writes no undo entry. Undoing an answer inverts the daily aggregates with `invertAnswer`; cards, notes, deck counters and the revlog come back from their `before` snapshots. A restore clears the stack (the new database has an empty `undo` store). Note type structure changes (IU-043) clear the stack | 2026-12-18 | API-013, API-014, FR-074…FR-077, BR-036, IU-025, IU-043 |
| D-46 | Test data interpretations confirmed (IU-015): §14.2 fixes the DS-02 note and revlog counts, its card count follows the cloze numbers drawn for the seed; DS-06 (about 100 s) runs outside the default test run, behind `RECALL_DS06=1` / `npm run test:ds06`; guids start with the note index so they stay unique | 2026-12-18 | §14.2, DS-02, DS-06, IU-015 |
| D-47 | Export screen interpretations confirmed (IU-017): when the save picker or the share sheet fails because the user activation expired, or the user closes it, the screen keeps the file and offers "Save file" for a fresh tap (FR-130); TC-207 removes the picker and share APIs so every engine takes the `<a download>` path, the native paths are covered by TC-205 with fakes and by TC-074 on a device; shared button styles are imported from the deck views until a shared stylesheet exists | 2026-12-18 | FR-130, TC-205, TC-207, TC-074, IU-017 |
| D-48 | Automatic backup interpretations confirmed (IU-014): backup kinds add `pre-bulk` and `pre-upgrade` (§8.4.1); `recall-backups` gets a second store `state` (`since`, `lastSaved`, `lastError`), which survives a restore; retention keeps the 20 newest plus the newest of each day and of each week, for every kind including manual backups; a failing backup never fails its trigger, so a restore whose pre-restore backup failed still runs; the pre-upgrade backup reads the database at its old version; `backup.download` and the export screen (`backup.markSaved`, D-44) count as saved for the FR-118 reminder | 2026-12-18 | §8.4.1, FR-117, FR-118, API-023, IU-014 |
| D-49 | Import screen interpretations confirmed (IU-013): the SCR-011 link to the imported cards opens Browse with `added:1` ("Show the cards added today"), exact links would need note ids in the text import report; after a restore, views reload from the new database when they mount, and a later app-level store that caches collection data must reload after an `import.run` of kind `backup`; import errors are shown inline (role alert) with the §9.5 messages, not as toasts | 2026-12-18 | SCR-010, SCR-011, FR-017, FR-018, FR-133, §9.5, IU-013 |
| D-50 | Search interpretations confirmed (IU-034): `search.run` defaults `{mode: cards, sort: created ascending, offset 0, limit 200}`, limit 0…200; syntax errors are VALIDATION with `details {field: 'query', syntax, position}`; the created order is note id, then template ord; notes mode matches a note when the note or any of its cards matches, card columns use the lowest matching ord. Semantics follow Anki: `is:new` = type 0, `is:learn` = queue 1 or 3, `is:review` = type 2 or 3, `is:due` = queue 2/3 due ≤ today or queue 1 due ≤ now + collapseTime; `prop:due` on queues 2/3 relative to today, `prop:ease` = factor/1000 without new cards; `deck:` matches `did` or `odid` with subdecks; `tag:` is case-insensitive with children; `card:N` = ord N−1, `card:<name>` matches template names and every card of a cloze note type of that name; field search matches the whole HTML-stripped field; `added:N` and `rated:N` count from the start of the scheduler day N−1 days ago. The search bench page is served by the dev server only (no bench route in builds) | 2026-12-18 | API-016, FR-096, FR-097, FR-102, TC-054, IU-034 |
| D-51 | Field editor isolation: the rich-text field editor (§10.4, IU-042, also the Browser's editor pane) keeps its contenteditable area in a closed shadow root, like the card view, so page and card CSS cannot reach it; field HTML passes a DOMPurify rich-text profile (formatting, lists, links, local images; no scripts, event handlers, `javascript:` or remote URLs, iframes, forms or style elements) before it enters the editor and again before it is saved. This is the second exception to "no innerHTML with collection data outside the card view" (§12 SEC-002), after the deck description (D-39) | 2026-12-18 | §10.4, §12, SEC-002, FR-046, IU-042, IU-046 |
| D-52 | Tags are stored as `string[]` in note records (§8.4, multiEntry index); the space-separated form with leading and trailing space is Anki's own format (Appendix F) and applies only to exchange with Anki. FR-051 is corrected | 2026-12-18 | FR-051, §8.4, IU-041 |
| D-53 | Card info (SCR-016) is a dialog of the Browser, opened from the selection or by `browse?q=cid:N&info=1` (the review screen's Card info link and `I` key); it has no route of its own | 2026-12-18 | SCR-016, §10.1, FR-101, IU-047 |
| D-54 | Notes service interpretations confirmed (IU-041): new cards of one note share one position (`config.nextPos`, then incremented once), and cards added later to an existing note take the next position, as imports do (D-42, Anki); duplicates are the same note type, `csum` (`dup` index) and HTML-stripped first field, reported as `duplicate` and never refused; `notes.add` refuses a note without cards with VALIDATION `reason: 'noCards'` (cloze: `'no cloze found'`); cards added by an edit go to the template's deck override, else the home deck of the note's lowest-ord card, else `curDeck`; `sfld` keeps cloze markers; `notes.tags` returns one spelling per case-insensitive tag (the first in index order), sorted case-insensitively, `limit` ≥ 1; `notes.renameTag` reaches every spelling of the old tag; `notes.delete` ignores unknown ids, returns `{deleted, cards}` and takes no pre-bulk backup (the Browser's bulk delete does, API-017); there is no conflict check (single writer) | 2026-12-19 | BR-062, FR-048…FR-051, API-007, API-008, IU-041 |
| D-55 | Deck options interpretations confirmed (IU-045): API-005 shapes `presets.list` → `[{id, name, decks[]}]`, `get {presetId}` → `{preset, decks[], fsrs}`, `save {preset}` → `{preset, warnings}`, `clone {presetId?, name}` (without `presetId`: the stock defaults, "Add preset"), `delete {presetId}` → `{decksMoved}`, `assign {presetId, deckIds[]}` → `{changed}`, `setFsrs {enabled}` → `{fsrs}`; a refused save is VALIDATION with `details {field, errors[], warnings[]}`, warnings never block; ranges beyond BR-040 follow Anki's deck options (intervals 1–36500 days, easy bonus 1–5, interval modifier 0.5–2, new interval 0–1, leech threshold 1–9999, maximum answer seconds 30–600, starting ease ≤ 10, hard interval > 0 and a warning outside 1.0–2.0); invalid FSRS parameters warn ("use default parameters"), 19 values go to `fsrsParams5`, other counts to `fsrsParams6`; the FSRS switch saves at once and computes memory states in a cancellable dialog; in "Used by" unticking moves a deck back to Default; missing display-order keys show and save the §11.2.6 defaults; the preset name is saved with Save | 2026-12-19 | FR-029, FR-030, FR-086, BR-040, API-005, SCR-008, IU-045 |
| D-56 | Note type service interpretations confirmed (IU-043): fields and card types keep their stored `ord` as identity (new items `ord: null`, a missing ord means deleted, unknown or repeated ords are VALIDATION `reason: 'ord'`); `sortf` indexes the submitted field list; references to old field names are rewritten in the front, back and Browser templates (through placeholders, so swaps work); adding, deleting or reordering fields or card types is a schema change that clears the undo stack, while renames, template text and CSS write one undoable `notetypes.save` entry and an unchanged save writes nothing; every save adds the cards that became needed (deck override, else the home deck of the lowest-ord card; one position per note, D-54) and deletes cards only of deleted card types, refused with `reason: 'noteWithoutCards'` if a note would lose all its cards; unparsable front or back templates are TEMPLATE_ERROR with `{template, side, message, position}`; field names follow Anki's rules (no surrounding spaces, no `:{}"`, no leading `#/^`, unique ignoring case); cloze types keep exactly one card type; `notetypes.clone` names copies "<name> copy", "<name> copy 2"… and is undoable; `notetypes.delete` takes a pre-bulk backup, deletes the notes and cards, keeps the revlog, clears the undo stack, moves `curModel` and refuses the last note type | 2026-12-19 | FR-035…FR-040, API-006, IU-043 |
| D-57 | Add/Edit screen interpretations confirmed (IU-042): the D-51 profile keeps link targets with `http`, `https` and `mailto` (a link loads nothing; the card view still removes remote links, BR-054) and removes remote resources (images, CSS `url()`, frames); when a note changed, Save passes every field through the profile, and a Save without changes writes nothing; the duplicate warning (FR-048) shows after the note was added, inline until the next edit, as no API checks a draft; "Note added." is an inline notice and Delete note offers undo in a toast; the toolbar is in the light DOM, one per form, acting on the last-focused field, while the editable area and its styles are in the closed root; edits use the browser's editing commands where its selection is inside the editor (also for clozes, images and paste) and Range edits otherwise; the default note type and deck are the last used in the app session, else Basic and Default (`?deck=`/`?notetype=` override), and sticky fields last for the app session; the Edit preview renders `{{Deck}}` as the default deck; Save, Cancel and Delete return with `history.back()` | 2026-12-19 | D-51, FR-045…FR-048, FR-052, FR-067, FR-078, §10.5, SCR-002, IU-042 |
| D-58 | Browser scheduling actions (IU-047, FR-094): the card record has `originalPosition`, the queue position a card had before it left the new queue (Anki `cards.data` `pos`; part of backups); Set due date writes it for a new card, and Reset with "restore position" puts the card back there and clears it; recording it on a new card's first answer, as Anki does, is a follow-up. Reset gives cards without an original position one new position each at the end of the new queue, as Anki does (not one per note as BR-062 for new notes). Reset logs a manual revlog entry (type 4, ease 0, ivl 0); Set due date logs a rescheduled entry (type 5, ease 0, ivl = the new interval); both count in `dailyStats` | 2026-12-19 | FR-094, §8.4.2, BR-039, BR-062, BR-071, IU-047 |
| D-59 | Note type screen interpretations confirmed (IU-044): a field rename applies on Enter or blur and only when the name passes the D-56 rules (else the problem shows inline and the typed text stays); applied renames and deletes rewrite the draft's templates at once (`renameFieldRefs`/`removeFieldRefs`) so the preview matches what the worker stores; deleting a note type needs typed confirmation (§10.4), while deleting a field or card type only changes the unsaved draft and uses a plain confirmation naming the note count or saying the cards go on save; template parse errors show in one alert below the template tabs as you type ("Front template of Card 2: … (at character N)") and Save is refused while one fails, selecting that card type and side; TEMPLATE_ERROR selects the named card type and side, VALIDATION shows by the fields, the card types or above the editor; a note type is renamed from the list | 2026-12-19 | D-56, FR-035…FR-040, §10.4, SCR-006, SCR-007, IU-044 |
| D-60 | Browser interpretations confirmed (IU-046): `browse.bulk` takes `{mode: cards\|notes, action, ids?, query?, args?}` with exactly one of `ids` or `query` (a query is resolved in the worker, so selecting all matches sends no ids); `browse.today` → `{today, now}` gives the scheduler day the Due column counts from; setDeck on a card in a filtered deck changes its home deck (`odid`) and filtered decks cannot be a target; delete always deletes notes, in card mode those of the selected cards (as Anki), after a pre-bulk backup and with a plain confirmation because it can be undone; tags are compared case-insensitively; each action is one transaction with one undo entry labelled `browse.<action>`, without chunked progress; due dates show relative to `today`, FSRS difficulty as a percentage; TC-229 runs in the Chromium E2E project; extras register by file in `src/ui/views/browse/extras/` | 2026-12-19 | API-017, FR-096…FR-104, SCR-005, D-48, D-50, IU-046 |
| D-61 | Browser extras interpretations confirmed (IU-047): `card.info` also returns `deck`, `homeDeck` (in a filtered deck) and `today`; retrievability uses the ts-fsrs forgetting curve with the home preset's parameters, counted in scheduler days since `fsrs.lrt`, else `due − ivl` for review cards, else 0; find and replace takes `{find, replace, regex?, matchCase?, fields?}` (field names across note types, all fields when absent), searches the stored field HTML, treats `find` literally unless `regex` (JavaScript syntax, `$1` groups), recomputes derived fields and adds the cards of templates that become non-empty, as `notes.update` does; reposition changes only new cards, one position per note, shift moves the other new cards at or after `start` and `nextPos`, and writes no revlog; set due date makes cards review cards out of a filtered deck (a suspended card is unsuspended, as Anki), keeps the interval of review and relearning cards unless `!`, gives a card without ease its preset's starting ease, and does not recompute FSRS intervals without `!` | 2026-12-19 | API-025, FR-094, FR-100, FR-101, SCR-016, D-58, IU-047 |
| D-62 | P3 decisions confirmed (plan v1.7): MathJax (Apache-2.0) is the bundled math library, TeX input and SVG output, lazily loaded, without the html, autoload, require and unicode packages and without a CSP change; statistics charts are own SVG components in a lazy chunk, FR-109 is out of release 1; the FSRS optimiser is own TypeScript (FSRS-6, no WebAssembly) and saves only after the user confirms; Check collection and Check media sit in a Maintenance section of the backups screen, Check collection takes a backup first and is not undoable; FR-054 belongs to IU-049 and FR-008 to IU-052; app settings live in the collection's `meta.settings`, FSRS on/off goes through `presets.setFsrs`, wipe deletes every `recall-*` database, every cache except the precache and the app's localStorage entries; FR-125 is out of release 1; P3.1 merge order IU-038 and IU-048, IU-039, IU-049, IU-052 | 2026-12-19 | FR-008, FR-054, FR-064, FR-087, FR-105…FR-110, FR-120…FR-125, API-010, API-024, API-026, IU-038, IU-039, IU-048, IU-049, IU-052 |
| D-63 | MathJax interpretations confirmed (IU-038): MathJax 3, not 4 (version 4 loads font ranges at run time, which the offline rule excludes); the math module is `src/ui/cardview/math/mathjax.ts`, so its lazy chunk is named `mathjax-*.js`, precached with every emitted file and counted as on-demand, not initial, JavaScript (NFR-PERF-005); offline use is shown by E2E recording that no request leaves the origin; the About generator falls back to a vendored licence text (`scripts/licence-texts/<name>.txt`) for a dependency that ships none (`mj-context-menu`, Apache-2.0) | 2026-12-20 | D-62, NFR-PERF-005, IU-038 |
| D-64 | Statistics interpretations confirmed (IU-048): `stats.get {deckId?, range}` with `range` `1m`, `3m` or `1y` (30, 90, 365 days); the range applies to the forecast and the reviews panel, the heatmap always covers one year; the scope is a deck and its descendants by home deck (`odid \|\| did`), or the whole collection; a filtered deck as scope shows the cards now in it with empty daily figures (BR-071 records answers under the home deck); interval buckets 0, 1, 2, 3, 4–7, 8–14, 15–20, 21–30, 31–60, 61–90, 91–180, 181–365, 366+ days, ease buckets <150, 150–179 … 270–299, 300+ %, difficulty in tens of percent, and a card with an FSRS memory state counts under difficulty, not ease; suspended and buried review cards stay in the interval and ease distributions but not in the forecast | 2026-12-20 | API-021, FR-105, FR-106, FR-110, BR-071, IU-048 |
| D-65 | FSRS optimiser interpretations confirmed (IU-039): `fsrs.optimize` also returns `defaultLogLoss`, `currentLogLoss` (the preset's current parameters) and `reviews`, and refuses fewer than 400 usable reviews with VALIDATION `details {min, reviews}`; Adam with learning rate 0.01 (FSRS's 0.04 overshot after pretraining), forward-mode gradients (dual numbers); pretraining needs at least 30 samples per first rating, else that rating keeps its default; same-day answers stay in the sequence (t = 0, short-term formula) but add no loss term; Optimise is disabled while the options form has unsaved edits, because "Use parameters" saves through the form | 2026-12-20 | API-022, FR-087, AS-007, IU-039 |
| D-66 | Backups screen and maintenance interpretations confirmed (IU-049). Check collection, after an automatic backup, in chunks with progress and cancel, then rebuilding the derived statistics and clearing undo: a note without a note type is deleted with its cards; a card without a note is deleted and its revlog kept (as Anki); a card in a missing deck returns to its home deck when it was in a filtered deck whose home deck exists (due restored from `odue`), else moves to Default; a card in a filtered deck whose home deck is missing gets Default as home deck (`odid = 1`); `odid`/`odue` on a card outside a filtered deck are cleared, restoring `due = odue` when set; invalid due values are fixed only outside filtered decks (new cards with a non-integer, negative or > 1,000,000 position go to the end, review cards with a non-integer or > 1,000,000 due become due today, learning cards are not checked); a wrong field count follows Anki's `fix_field_count` (missing fields empty, extra fields joined into the last with "; ", so no text is lost); missing cards are generated with one new position per note in the home deck of an existing card, else the note type's last deck, else Default (a template deck override wins when that deck exists; cloze notes without clozes are skipped). Check media: references are `<img src>` and `[sound:]` in fields (URLs with a scheme are not media), templates and CSS `url()`; names starting with `_` always count as used; `media.check` is writer only; `deleteUnused` recomputes the used set inside the deleting command and deletes only stored, still unused names. Backup reminder: "Save backup file" downloads the newest local backup, creating one first if there is none; a cancelled save keeps the banner; "Later" lasts until the page reloads. Counted results appear in a status line on the screen, as toasts carry no values | 2026-12-20 | API-002, API-010, API-023, FR-009, FR-054, FR-117, FR-118, §11.3, IU-049 |
| D-67 | Settings interpretations confirmed (IU-052): app settings live in `meta.settings` (unknown stored keys are kept); the options map onto the collection config (`learnAheadMinutes` ↔ `collapseTime`/60, `timeboxMinutes` ↔ `timeLim`/60, `showIntervals` ↔ `estTimes`, `showRemaining` ↔ `dueCounts`), whole numbers with `rollover` 0–23 and both minute values 0–1440; theme and language are mirrored in localStorage (`recall.theme`, `recall.language`) for the first paint, the collection stays authoritative; the dark theme is `:root[data-theme='dark']` repeating the dark values, and every `prefers-color-scheme: dark` block applies only when the theme is not light, statistics included; the language list is "Same as the browser", English and Deutsch, each named in its own language; switching FSRS on in Settings also computes memory states (`fsrs.computeStates`), with a status line; the timebox message ("N cards in M minutes.") is a status line with a Close button on the review screen, not a toast; `?` opens the shortcut reference outside text fields; the wipe's typed word is localised (en "DELETE", de "LÖSCHEN") and the wipe also clears the app's `recall.*` sessionStorage entries, then the page goes to the start URL | 2026-12-20 | API-024, API-026, FR-007, FR-008, FR-120…FR-124, SCR-013, IU-052 |
| D-68 | Deck card totals become a flag (#61): `DeckNode` and the deck overview carry `hasCards` (true if the deck or one of its subdecks holds at least one card) instead of `cards`. It is read with a key cursor limited to one entry per deck on the `sched` index, not with a count. The UI uses it only for the empty collection (§10.6 welcome card) and the empty deck ("No cards — add notes"). Reason: counting 200,000 index entries costs Chromium 1.3–1.9 s however it is done, which kept the deck list over NFR-PERF-002 on DS-06 | 2026-12-20 | API-003, D-39, §10.6, NFR-PERF-002 |
| D-69 | The review screen takes its deck name from `study.start` (#63): API-011 returns `deckName`, the full name of the studied deck. The screen used to call `decks.overview` only for the name; that call counts the deck and so built the whole study queue a second time, queued in the worker ahead of the first reveal | 2026-12-21 | API-011, SCR-004, IU-022 |
| D-70 | Lighthouse (#68): a separate, non-blocking CI job runs Lighthouse 12 through `npx` against the production build (`vite preview`) and uploads the report (performance, accessibility, best practices). Lighthouse is not a dependency: in the lockfile it failed the licence check (`parse-cache-control` declares no licence) and `npm audit` (10 high advisories). Score budgets are set later from a baseline. Installability (FR-111) is Chromium's own installability check over the DevTools protocol (no errors); Lighthouse 12 removed its installable audit | 2026-12-21 | FR-111, §13.3, TC-242, IU-050 |
| D-71 | The statistics budget NFR-PERF-007 is 2 s, not 1 s. The release 1 run measured p95 1.41 s on DS-06 (F2) after #71 and #72; the owner keeps that solution and accepts the time | 2026-12-21 | NFR-PERF-007, TC-080, IU-050 |
| D-72 | The product name is **Rekal** (answers OQ-002, D-27). It replaces the placeholder "Recall" in the manifest, the page title, the About screen and the app strings (IU-051). Branding beyond the name (icons, colours) keeps the placeholders of D-34 unless the owner decides otherwise | 2026-12-21 | OQ-002, D-27, D-34, §1.1, §9.4, IU-051 |
| D-73 | The release bench page (`tests/perf/release/bench.html`, TC-080…TC-082) is built with every production build into `bench/` and so deployed to GitHub Pages (`https://lane4swim.github.io/learning/bench/bench.html`): the owner records the iPhone figures (SC-4) without a local server. It is a separate build (the app's chunks and start-up JavaScript stay unchanged, NFR-PERF-005), the app does not link to it, the service worker does not precache it (an exception to FR-112's "all static assets", which means the app's), it carries its own CSP (same-origin requests and frames only) and `noindex`. Its steps stay disabled until the owner confirms that the bench replaces the app's data in that browser; on an iPhone it is run in Safari, not in the app on the Home Screen, after a backup | 2026-12-22 | FR-112, SC-4, §13.2, NFR-PERF-005, TC-080…TC-082, IU-050 |
| D-74 | Backup files carry the product name (owner decision for IU-051): extension `.rekal`, file name `rekal-backup-YYYY-MM-DD-HHmm.rekal` (de-duplicated `…-HHmm-2.rekal`), for saved and automatic backups alike; the TSV export (BR-064) is named `rekal-notes-YYYY-MM-DD.txt` the same way. Backups from before keep working: wherever a backup is accepted (import screen, drop, Chromium file handler, the automatic backups stored on the device) `.recall` is read as before. Inside the file nothing changes: `manifest.json` keeps `format: "recall-backup"` and `formatVersion` 1, so old and new files are the same format; the IndexedDB names (`recall-<timestamp>`, `recall-backups`) stay | 2026-12-22 | FR-024, FR-131, FR-132, §8.5, §9.4, BR-065, TC-074, IU-051 |
| D-75 | Visual identity for release 1 (owner decision, option B "Interval" of `docs/artwork/proposals/`): the icon shows three points on a rising curve, spaced further apart each time, as reviews are. Theme colour `#0f6b63` (deep teal), background `#ffffff`; accent tokens light `#0f6b63` / soft `#d6f1ec`, dark `#7fd3c4` / soft `#173d3a` (all text contrasts ≥ 4.5:1); icons 192/512, maskable 512, Apple touch 180 and an SVG favicon; a decorative welcome illustration (`alt=""`) on the welcome card. Replaces the placeholder colours of D-34. Sources stay in `docs/artwork/`. | 2026-12-23 | D-34, OQ-002, §9.4, §10.6 |
| D-76 | Note editor polish (owner request after the release-candidate check): `Ctrl/Cmd+Shift+P` (matched by key position) shows or hides the card preview from anywhere in the Add/Edit form, as in Anki; the Preview button shows the shortcut as its hint, is listed in the shortcut reference (FR-123) and looks pressed while the preview is open. Firefox reserves the chord for a private window and does not pass it to pages, so there the button is the way. The field editors draw their frame, focus ring and error state from inside their shadow root (the D-51 host reset had hidden them). Checkboxes, radios, ranges and progress bars use the accent colour everywhere. | 2026-12-24 | FR-046, FR-067, FR-123, D-51, §10.4 |
| D-77 | Night mode for cards (owner request): every card view (review, Add/Edit preview, note type preview) gets the `nightMode night_mode` classes when the app is dark (FR-120). A card that would stay light in night mode, judged from its computed root colours (an opaque light background, or dark text on a transparent one), gets the app's text colour on the page background through the class `recall-night-default`; this covers the stock note types (§8.7, white background and black text), whose CSS is not changed. A deck with its own night-mode colours (`.card.nightMode`, `body.nightMode`, custom properties) keeps them. | 2026-12-24 | FR-062, FR-120, §8.7, §10, BR-055, TC-092 |
| D-78 | Brand header (owner request): the frame header shows the app mark of D-75 (a 32 px tile in the fixed brand teal, as on the Home Screen), the wordmark "Rekal" in the text colour and, from 640 px wide, the interval motif (a rising line with three points spaced 1 : 2, in the accent colour). The heading's accessible name stays the app name; mark and motif are decorative (`aria-hidden`). At most 56 px high. | 2026-12-29 | §10.1, D-75 |
| D-79 | Motivation features, epic EP-12, release 1.1 after v1.0.0 (owner request, ideas 1–6 of the gamification proposal): a daily goal shown by the three dots of the brand motif (FR-138), a streak with earned rest days and pauses (FR-139), a session summary on the congratulations screen (FR-140), a deck progress bar (FR-141), a memory forecast (FR-142) and quiet achievements (FR-143), behind one switch (FR-144). Principles: everything is derived on the device from `dailyStats`, the revlog and the cards; no network; no points, rankings, penalties, loss or guilt messages, rewards for pressing Easy, or notifications; nothing changes cards, notes or scheduling, so Anki compatibility is unaffected; the only stored data are the motivation settings and unlock dates in `meta.settings` (they travel with backups); reduced motion respected, changes announced politely, every string in en and de | 2026-12-31 | EP-12, FR-138…FR-144, BR-072…BR-076, API-027…API-030 |
| D-80 | Motivation defaults (confirmed by the owner on 2027-01-01): (a) a streak day is a day with at least one answer (revlog types 0–3), not "all due cards done", because only answers can be rebuilt from `dailyStats` after a restore; finishing the due cards is what the daily goal rewards; (b) the features are on by default; (c) "memory strengthened" is the interval gain of the session's cards from the revlog, which works for SM-2 and FSRS alike; (d) the forecast horizon is 30 days; (e) one rest day is earned per 7 counted days, at most 2 are banked | 2027-01-01 | FR-139, FR-140, FR-142, FR-144, BR-073…BR-075 |
| D-81 | TC-258 budgets (owner decision on IU-053, #94): `motivation.today` is dominated by the deck-tree counts it sums (BR-072), which NFR-PERF-002 already budgets, so it may take the deck list's own `decks.tree` time plus 100 ms; `motivation.forecast` reads the scope's cards once, like the first `stats.get`, so it gets the 2 s of NFR-PERF-007. The first budgets (300 ms, 1 s) were set without a measurement | 2027-01-01 | TC-258, IU-053 |
| D-82 | Streak pause (owner decision on IU-054): a pause starts at once and skips only the days without answers; studied days inside a pause count as usual. The first rule (paused days never count, and a pause asked for after studying starts tomorrow) left Settings showing no change until the next day | 2027-01-01 | FR-139, BR-073, TC-252, TC-254, TC-256 |

---

## 2. Stakeholders and User Roles

### 2.1 Stakeholders
| Stakeholder | Interest | Influence | Involvement |
|---|---|---|---|
| Product owner (requester) | Vision, priorities, acceptance | High | Approves the specification and the releases |
| Learners (end users) | Reliable scheduling, own data, works offline | High (adoption) | Feedback, beta testing |
| Developers / AI coding agents | Unambiguous, testable requirements | Medium | Implement IUs |
| Anki ecosystem (format owner) | Format stability; not affected by Recall | Indirect | Changes to the format create a maintenance risk (RISK-002) |

### 2.2 Personas
| Persona | Goals | Context | Skills | Frequency |
|---|---|---|---|---|
| **P1 Migrating Anki user** "Mara", medical student | Studies her 30k-card deck on a borrowed or locked-down computer and on her phone, then takes the progress back to Anki desktop. Fully served only with EP-11 (deferred); in release 1 she can move her notes via CSV/TSV without history (RISK-014) | Mixed online and offline (commuting) | Expert Anki user | Daily, 200–600 reviews |
| **P2 Newcomer** "Jonas", language learner | Creates his own vocabulary cards and studies 10 minutes a day | Mostly phone | Novice | Daily, 20–100 reviews |
| **P3 Shared-deck learner** "Aylin", certification candidate | Gets a deck from a friend or colleague as a backup file or CSV and studies it (`.apkg` shared decks with EP-11) | Laptop | Intermediate | Several times a week |

### 2.3 Roles
| Role | Responsibilities | Permissions | Restrictions |
|---|---|---|---|
| ROLE-learner | Owns and uses the local collection | Full CRUD on all collection data on this device | Only data stored in this browser profile/origin |

There are no administrator or operator roles and no accounts: the app has no server component (D-06) and a single user (D-08). Sync is excluded, so there are no other actors.

### 2.4 Administrative and operator roles
None in R1. The hosting operator deploys static files only (§13).

### 2.5 External systems
| Actor | Direction | Purpose | Release |
|---|---|---|---|
| Anki desktop / AnkiDroid / AnkiMobile | CSV/TSV text in and out; packages deferred | Data exchange | R1 (text), EP-11 (packages) |
| Browser storage (IndexedDB, Cache Storage) | Local | Persistence | R1 |
| Static web host / CDN | Out → client | App delivery and updates | R1 |
| iOS Files app / share sheet | Files in and out | Picking backup and CSV/TSV files to import; exporting via the share sheet (FR-130, FR-132) | R1 |

### 2.6 Role–permission matrix
| Capability | ROLE-learner |
|---|---|
| Import/export files, back up and restore | X |
| Create/edit/delete decks, note types, notes, cards | C R U D |
| Study, undo | X |
| Change settings, wipe local data | U, X |

---

## 3. Functional Requirements

### 3.1 Module overview
| Module | Purpose | FR range |
|---|---|---|
| M1 Collection & Storage | Persist one collection locally in IndexedDB | FR-001 – FR-009 |
| M2 Import / Export & Backup | CSV/TSV text and JSON backups; Anki packages deferred | FR-010 – FR-024, FR-132 – FR-134 (FR-134 Won't in R1) |
| M3 Decks & Deck Options | Deck tree and option presets | FR-025 – FR-034 |
| M4 Note Types & Templates | Fields, card templates, CSS | FR-035 – FR-044 |
| M5 Notes & Media | Add/edit notes, manage media | FR-045 – FR-055 |
| M6 Card Rendering | Template language, cloze, type-in-answer | FR-056 – FR-067 |
| M7 Study Session | Review loop and in-review actions | FR-068 – FR-082 |
| M8 Scheduling | SM-2 (v3) and FSRS | FR-083 – FR-095 |
| M9 Browser & Search | Find, list and bulk-edit cards/notes | FR-096 – FR-104 |
| M10 Statistics | Progress and forecast | FR-105 – FR-110 |
| M11 PWA, Offline & Backup | Install, offline, updates, backups, licence info, iOS platform support | FR-111 – FR-119, FR-127 – FR-131 |
| M12 Settings | Preferences | FR-120 – FR-125 |
| M13 Sync | Excluded by D-06 | FR-126 (Won't) |
| M14 Motivation | Daily goal, streak, session summary, progress, forecast, achievements (release 1.1, D-79) | FR-138 – FR-144 |

Unless stated otherwise, every FR is `[PROPOSED]`. The format below is the compact one. Must requirements that carry the most risk also get a full entry (§3.15).

### 3.2 M1 Collection & Storage
| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-001 | The system shall hold exactly one active collection per browser origin and profile in IndexedDB, with the object stores and record shapes of §8.4. | M | TC-001: stores, indexes and record shapes match §8.4. |
| FR-002 | On the first start, the system shall create an empty collection with Anki's default configuration: a "Default" deck (id 1), deck-options preset "Default" (id 1), and the five stock note types (§8.7). | M | Given no stored data, when the app starts, then the deck list shows "Default" and the Add screen offers the five stock note types. |
| FR-003 | Every change shall be committed durably before the UI confirms it. A page reload or browser crash immediately after an answer shall not lose that answer. | M | TC-005: kill the tab within 100 ms after rating; after reload, the revlog row exists. |
| FR-004 | Each modified record shall get `mod` = current time in epoch seconds (Anki semantics, §8.4; decks, presets, note types, notes and cards; D-34); no `usn` is stored (no sync). Only records that a command actually changes are saved with a new `mod`; derived and bookkeeping writes keep it. | M | Unit test on the repository layer. |
| FR-005 | Deletion tombstones (`graves`). *(withdrawn in v0.6: only needed for sync, D-06)* | — | — |
| FR-006 | IDs shall be millisecond timestamps, unique per table. On a collision, the next free value shall be used (Anki behaviour). | M | Bulk creating 10 000 notes inside 1 s yields unique ids. |
| FR-007 | The system shall request persistent storage (`navigator.storage.persist()`) and show whether it was granted. On iOS, where data of a site that is not installed can be evicted after 7 days without use, the system shall show the install guidance (FR-128) until the app runs as a home-screen app. | M | Settings shows "Storage: persistent / may be evicted". |
| FR-008 | The system shall show storage usage and quota (`navigator.storage.estimate()`). | S | Value is shown in Settings › Storage. |
| FR-009 | The user shall be able to run "Check collection": verify references (cards → notes, notes → note types, cards → decks), fix orphaned cards, invalid `due`/`odue`, wrong field counts, missing and unused media, and rebuild the derived data (`searchText`, `csum`, `dailyStats`). | S | TC-008 with a deliberately corrupted fixture. |

### 3.3 M2 Import / Export
| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-010 | Import `.apkg` (deck package) in the **legacy 1** format (`collection.anki2`), the **legacy 2** format (`collection.anki21`) and the **latest** format (`collection.anki21b`, zstd + `meta` protobuf). | Deferred (EP-11) | TC-040…TC-042, one fixture per format. |
| FR-011 | When a package contains several collection files, the system shall pick `anki21b` > `anki21` > `anki2`, so the "please update Anki" dummy `collection.anki2` in modern packages is ignored. | Deferred (EP-11) | TC-043. |
| FR-012 | Import the media map: the legacy JSON `{"0":"name.jpg"}` and the latest protobuf `MediaEntries` (zstd); media files numbered `0..n`, zstd-compressed in the latest format. | Deferred (EP-11) | All referenced media are available after import. |
| FR-013 | Merge on import: notes are matched by `guid`, note types by `id` plus a field/template-structure check, decks by name. Default policy: add new notes; update an existing note only if the incoming `mod` is newer; never overwrite scheduling of existing cards unless "Import scheduling" is selected. | Deferred (EP-11) | TC-044 matrix (new / newer / older / identical). |
| FR-014 | Import option "Include scheduling information" (default on for `.colpkg`, user choice for `.apkg`). When off, imported cards are reset to new and their revlog is skipped. | Deferred (EP-11) | Option toggles the result as described. |
| FR-015 | When an incoming note type has the same id but a different structure, the system shall import it as a new note type (new id, name suffix), not alter the existing one. | Deferred (EP-11) | TC-045. |
| FR-016 | Import a `.colpkg`: **replace** the whole local collection after an explicit confirmation. Before replacing, the system shall create an automatic backup (FR-117). | Deferred (EP-11) | Confirmation dialog; backup listed afterwards. |
| FR-017 | Show an import report for CSV imports and backup restores: counts of added, updated and skipped notes, missing media, warnings. | M | Report screen SCR-011. |
| FR-018 | CSV imports and backup restores shall run in the Worker, show progress, and be cancellable without leaving partial data (CSV: one transaction; restore: BR-066). | M | Cancel at 50 % → collection unchanged (TC-046). |
| FR-019 | Export a deck (incl. subdecks) or the whole collection as an `.apkg`, with options: include scheduling, include media, "legacy format for older Anki" (default legacy 2 / `collection.anki21`, ADR-005). | Deferred (EP-11) | Delivery of the file: FR-130. TC-040 round trip. |
| FR-020 | Export the whole collection as a `.colpkg` (incl. media). | Deferred (EP-11) | Re-imports into Anki with identical counts. |
| FR-021 | Export the latest format (`anki21b`, meta v3). | Deferred (EP-11) | R2 candidate. |
| FR-022 | Import CSV/TSV text: select the note type and deck, map columns to fields, choose the duplicate policy; recognise Anki's `#separator:`, `#html:`, `#notetype column:`, `#deck column:` and `#tags column:` headers. | M | TC-047. |
| FR-023 | Export notes as TSV text (fields with or without HTML, tags, optional note type and deck columns, with Anki-compatible `#` headers), so the notes can be imported into Anki and other tools (without review history). | S | Exported file imports into Anki via File › Import (manual check). |
| FR-024 | Imports shall accept files by file picker and drag-and-drop. On Chromium, the installed app additionally registers as a *file handler* for `.rekal` (and `.recall`, D-74), `.csv`, `.tsv` and `.txt`. File handlers are not available on iOS; there the file picker is the import path (FR-131). | M (file picker), S (drag-and-drop), C (file handler) | iOS: a backup or CSV file chosen in the Files app imports. |
| FR-132 | Back up the whole collection to a JSON backup file (`.rekal`, §8.5, D-74): settings, decks, presets, note types, notes, cards, review log and, by default, all media; option "without media" for a smaller file. Delivered per FR-130. | M | TC-049. |
| FR-133 | Restore a backup file: validate it (BR-065), show its contents (date, app version, counts), and after confirmation **replace** the collection. Before replacing, an automatic backup of the current collection is created (FR-117). The switch is atomic (BR-066). | M | TC-049, TC-051…TC-053. |
| FR-134 | Deck-scoped export in the backup format (one deck incl. subdecks, its note types, notes, cards, optional history and media) and merge-import of such a file. | W (R1) `[CONFIRMED D-17]` | — |

### 3.4 M3 Decks & Deck Options
| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-025 | Show the deck tree (names split at `::`) with counts per deck: new, learning, review due today, with limits applied (BR-020). | M | Counts follow BR-020/021 for fixture DS-02 (TC-032). |
| FR-026 | Create, rename (incl. moving by renaming the `::` path) and delete decks. Deleting a deck deletes its cards after confirmation and shows the card count. | M | — |
| FR-027 | Drag-and-drop to reparent decks. | C | — |
| FR-028 | Collapse/expand subtrees; the state is persisted in the deck's `collapsed` attribute. | S | — |
| FR-029 | Manage deck-options presets (create, clone, rename, delete, assign to one or many decks). | M | — |
| FR-030 | Edit the preset options (record shape: Appendix F.2.3): new-card steps, graduating and easy intervals, new/day, reviews/day, insertion order, relearning steps, minimum interval, leech threshold and action, maximum interval, starting ease, easy bonus, interval modifier, hard interval, new interval, bury options, FSRS switch, desired retention, FSRS parameters. | M | Values are validated per BR-040. |
| FR-031 | "Today only" limit overrides (Anki v3 "This deck" vs "Preset" vs "Today only"). | C | — |
| FR-032 | Deck description (HTML, sanitised) shown on the overview screen. | S | — |
| FR-033 | Show the deck overview screen (SCR-003) with counts and a "Study now" action. | M | — |
| FR-034 | Imported filtered decks (`dyn` = 1) shall be preserved, shown, and studied, and can be "emptied" (cards return to `odid`, `odue`). | Deferred (EP-11) | TC-048. |

### 3.5 M4 Note Types & Templates
| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-035 | List note types with note counts. | M | — |
| FR-036 | Add a note type by cloning a stock or existing type. | M | — |
| FR-037 | Add, rename, reorder and delete fields. Changes rewrite all notes' `flds` and template references (Anki "Fields" dialog semantics). | M | Renaming a field updates `{{Old}}` → `{{New}}` in all templates. |
| FR-038 | Field options: sort field, "Use HTML editor by default", font, size, RTL, sticky, description. | S | — |
| FR-039 | Add, rename, reorder and delete card templates (standard types). Adding a template generates cards for existing notes when the front is non-empty (BR-050). Deleting is refused if it would leave notes without cards. | M | TC-050. |
| FR-040 | Edit front/back templates and the shared CSS, with a live preview for a selected note. | M | — |
| FR-041 | Browser appearance templates (`bqfmt`, `bafmt`) are preserved on round-trip; editing them is Could. | S/C | — |
| FR-042 | Deck override per template (`did`) is preserved and honoured when cards are generated. | S | — |
| FR-043 | Bump of the Anki schema-modified time on structure changes. *(withdrawn in v0.6: only relevant for Anki sync)* | — | — |
| FR-044 | "Change note type" for selected notes with field and template mapping. | C | — |

### 3.6 M5 Notes & Media
| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-045 | Add notes: select the note type and deck; one editor per field; tags; "Add" keeps sticky fields. | M | — |
| FR-046 | Rich-text field editor: bold, italic, underline, sub/sup, colours, lists, links, clear formatting, HTML source view, cloze button (`Ctrl/Cmd+Shift+C`, auto-numbering). | M (cloze, B/I/U, HTML view); S (rest) | — |
| FR-047 | Custom study / create filtered deck from a search. | C | — |
| FR-048 | Duplicate check on the first field (`csum` + exact compare within the same note type); a warning, not a block. | M | Warning shown for duplicates. |
| FR-049 | Edit an existing note from the browser and during review; on save, regenerate cards for templates that became non-empty (no deletion of now-empty cards; Anki's "Empty Cards" is a separate tool FR-055). | M | — |
| FR-050 | Delete notes (and all their cards), with undo (FR-077). | M | — |
| FR-051 | Tags: add/remove/rename, hierarchical tags `a::b`; tag autocomplete. Tags are stored as `string[]` (§8.4, D-52); the space-separated form is Anki's exchange format only. | M | — |
| FR-052 | Add media to fields by paste, drop, file picker, camera (mobile) and audio recording. Files are stored under a unique name; references are `<img src="name">` / `[sound:name]`. | M (image file/paste), S (audio record, camera) | — |
| FR-053 | Media names are normalised as in Anki (NFC Unicode, reserved characters removed, length capped); identical content reuses the same file (checksum). | M | — |
| FR-054 | "Check media": list unused and missing media, delete unused files. | S | — |
| FR-055 | "Empty cards": list and delete cards whose front renders empty. | S | — |
| FR-135 | The service worker shall serve every `media/<name>` response (relative to the app base) with `Content-Security-Policy: sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; media-src 'self'`, `X-Content-Type-Options: nosniff` and a MIME type derived from the file extension (allowlist; anything else as `application/octet-stream`). A media file opened directly as a page (e.g. through a link in a card) therefore cannot run scripts or reach app data `[CONFIRMED D-19]`. | M | TC-094. |
| FR-136 | SVG media files shall be cleaned when they are stored (FR-052, CSV import, backup restore) with the SVG rule of BR-056; the stored file is the cleaned one, and the import report lists files that were changed. | M | TC-096. |

### 3.7 M6 Card Rendering
| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-056 | Implement the Anki template language: `{{Field}}`, `{{#Field}}…{{/Field}}`, `{{^Field}}…{{/Field}}`, `{{FrontSide}}`, special fields `{{Tags}}`, `{{Type}}`, `{{Deck}}`, `{{Subdeck}}`, `{{Card}}`, `{{CardFlag}}`. Field names are case-sensitive; unknown fields render an error marker as in Anki. | M | TC-060 specification suite. |
| FR-057 | Filters, chainable right to left: `text:`, `cloze:`, `cloze-only:`, `type:`, `type:cloze:`, `hint:`, `furigana:`, `kana:`, `kanji:`. Unknown filters leave the text unchanged. | M (`text`,`cloze`,`type`,`hint`); S (`furigana`,`kana`,`kanji`,`cloze-only`) | TC-061. |
| FR-058 | Cloze: `{{cN::text}}`, `{{cN::text::hint}}`, nested clozes, multiple numbers per card; front shows `[...]`/`[hint]` with class `cloze`, the back shows the text with class `cloze`; `cloze-inactive` for other numbers. | M | TC-062. |
| FR-059 | Type-in-answer: an input field on the front, rendered by the app inside the card view (no card script needed, ADR-006); on the back, a character-level diff (`typeGood`, `typeBad`, `typeMissed` classes). On iOS the input must not cause the page to zoom (font-size ≥ 16 px). | M | TC-063. |
| FR-060 | Sound references `[sound:file]` render as play buttons that the app controls (no card script); autoplay on the front/back per preset (`autoplay`); replay key `R`. Playback starts within the user gesture that revealed or answered a card, so it is allowed by iOS autoplay rules; a card that appears without a gesture (e.g. a learning card after a wait) shows a play button instead of autoplaying. | M | TC-075. |
| FR-061 | Media URLs in rendered HTML are resolved to locally stored files (blob/object URLs or a service-worker media route). | M | Images show offline. |
| FR-062 | Render a card as sanitised HTML in an isolated Shadow DOM inside the app, with the note type CSS and the classes `card`, `cardN`, `nightMode`, `night_mode`, `mobile` as in Anki (ADR-006, BR-054, SEC-001). | M | TC-092. |
| FR-063 | Scripts in templates and fields shall never be executed `[CONFIRMED D-07]`. At render time, `<script>` elements, event-handler attributes, `javascript:` URLs and other active content are removed (BR-054); the stored note type and note data stay unchanged so they survive export. When something was removed, the card view shows a small indicator "Scripts in this card are disabled". | M | TC-090. |
| FR-064 | MathJax `\(...\)`, `\[...\]` rendered offline by the app with a bundled library (SVG output, works inside the Shadow DOM). | S | — |
| FR-065 | Legacy LaTeX `[latex]`/`[$]` shows pre-generated images from the media folder when present; otherwise the source. | Deferred (EP-11) | — |
| FR-066 | `{{tts lang:Field}}` via the Web Speech API. | C | — |
| FR-067 | Card preview (front/back) in the editor and template editor. | M | — |
| FR-137 | Stroke order: a template filter `{{strokes:Field}}` that the card view replaces with an app component. For each character in the field it shows the strokes in order from SVG stroke data, with next/previous stroke, replay and speed controls; a later mode lets the learner draw each stroke and get feedback. Runs as app code, not card script (D-07). Scripts: Japanese (kanji, kana), Chinese (hanzi), Korean (hangul). Stroke data comes from optional per-language data packs that the user downloads once from the app's own host (static files next to the app, no third-party server) and that are stored offline in IndexedDB; user-supplied SVG media also work `[CONFIRMED D-20, D-29]`. | C (later release) | TC-097. |

### 3.8 M7 Study Session
| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-068 | Start a session for a deck (incl. subdecks); queue built per BR-020…BR-026. | M | — |
| FR-069 | Show the front; "Show answer" (Space/Enter, tap); then show the back and four buttons Again/Hard/Good/Easy (keys 1–4, Space = Good), each labelled with its next interval (BR-031). | M | — |
| FR-070 | Record each answer as a revlog entry and update the card in one transaction (FR-003). | M | — |
| FR-071 | Measure the answer time from showing the front to rating, capped at the preset `maxTaken` (default 60 s), stored in `revlog.time` (ms). | M | — |
| FR-072 | Show remaining counts (new · learning · review) during the session. | M | — |
| FR-073 | Learning cards that become due during the session are shown when due. When nothing else is left, learning cards due within the "learn ahead limit" (default 20 min) are shown. | M | TC-033. |
| FR-074 | Bury card / bury note (until the next day, queue −3). | M | — |
| FR-075 | Suspend card / suspend note (queue −1). | M | — |
| FR-076 | Flag card (flags 1–7: red, orange, green, blue, pink, turquoise, purple; keys Ctrl+1…7). | S | — |
| FR-077 | Undo the last action (answer, bury, suspend, flag, delete, edit) with Ctrl/Cmd+Z, at least 30 steps in the current session. | M | Undo restores the card row and deletes the revlog row. |
| FR-078 | Edit the current note during review; the changed card re-renders. | M | — |
| FR-079 | Congratulations screen when done, with the next due time and "Custom study" (Could). | M | — |
| FR-080 | Mark note (adds tag `marked`). | S | — |
| FR-081 | Leech handling per BR-035. | M | — |
| FR-082 | Optional answer timer display and auto-advance (`secondsToShowQuestion`/`Answer`). | C | — |

### 3.9 M8 Scheduling
| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-083 | Implement the Anki v3 scheduler (SM-2 variant) for new, learning, review and relearning cards per §11.2. | M | TC-020…TC-027. |
| FR-084 | Implement FSRS (FSRS-6 with 21 parameters, ADR-007; FSRS-4.5/5 parameter sets accepted) as an alternative, switched on collection-wide (Anki semantics), with desired retention per preset. | M | TC-028…TC-031. |
| FR-085 | Store the FSRS memory state (stability, difficulty, desired retention, last review) in the card record (`fsrs`, §8.4); it is part of backups. | M | TC-041. |
| FR-086 | When FSRS is switched on, compute the memory state for existing cards from their revlog. | M | — |
| FR-087 | Optimise FSRS parameters from the user's revlog locally (Worker). | S | On DS-04 (synthetic histories with known parameters), the optimised parameters have a lower log loss than the default parameters `[ASSUMPTION AS-007]`. |
| FR-088 | Interval fuzz as in Anki (deterministic seed from card id and reps). | M | TC-026. |
| FR-089 | Day boundary: "next day starts at" hour (default 4), local timezone (BR-010). | M | TC-034. |
| FR-090 | Daily limits per deck and its ancestors (v3 rules, BR-021). | M | TC-032. |
| FR-091 | New-card gather order and sort order options (deck, position, random), review sort order (due date then random, etc.) — the subset in §11.2.6. | S | — |
| FR-092 | Bury siblings automatically (new / review / interday learning) per preset. | S | — |
| FR-093 | Unbury at rollover (queues −2/−3 → original queue). | M | — |
| FR-094 | Reset/forget cards, reposition new cards, set due date (with `!` to change interval) — Browser actions. | S | — |
| FR-095 | "Load balancer" / easy days. | W | — |

### 3.10 M9 Browser & Search
| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-096 | Card/note list with sortable columns (sort field, card, deck, due, interval, ease/difficulty, reviews, lapses, created, modified). | M | — |
| FR-097 | Anki search syntax, subset: free text, `"quoted"`, `-negation`, `or`, parentheses, `field:value`, `deck:` (with `*` and subdecks), `tag:` (hierarchical), `note:`, `card:`, `is:new\|learn\|review\|due\|suspended\|buried`, `flag:N`, `prop:ivl\|due\|reps\|lapses\|ease`, `added:N`, `rated:N`, `nid:`, `cid:`, wildcards `*` and `_`. | M (basic, deck, tag, is, flag); S (rest) | TC-100 search table. |
| FR-098 | Saved searches in the sidebar. | C | — |
| FR-099 | Bulk actions on selection: change deck, add/remove tags, suspend, bury, flag, delete, reset, reposition, set due date. | M (deck, tags, suspend, delete), S (rest) | — |
| FR-100 | Find and replace in fields (plain text and regex). | S | — |
| FR-101 | Card info: history (revlog), current state, FSRS memory state, retrievability. | S | — |
| FR-102 | Virtualised list for ≥ 100 000 rows (NFR-PERF-003). | M | — |
| FR-103 | Toggle between card mode and note mode. | S | — |
| FR-104 | Sidebar of decks, note types, tags, flags, card state. | S | — |

### 3.11 M10 Statistics
| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-105 | Today: cards studied, time, again count, correct % (mature/young). | M | Matches the expected values computed by hand for DS-02. |
| FR-106 | Future due forecast (bar chart, 1 month / 3 months / 1 year). | M | — |
| FR-107 | Reviews per day (by type), calendar heatmap. | S | — |
| FR-108 | Card counts by state, interval distribution, ease/difficulty distribution. | S | — |
| FR-109 | True retention table and FSRS retrievability distribution. | C | — |
| FR-110 | Statistics scoped by deck or whole collection. | M | — |

### 3.12 M11 PWA, Offline & Backup
| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-111 | Web app manifest (name, icons, `display: standalone`, theme) and Apple-specific tags (`apple-touch-icon`, status-bar style, `viewport-fit=cover`), installable on Chromium, Android and iOS/iPadOS (Add to Home Screen). | M | Chromium reports no installability errors (DevTools protocol, TC-242, D-70); app opens standalone on iOS (TC-073). |
| FR-112 | Service worker caches the app shell and all static assets. After the first load, the app starts and works fully offline. | M | TC-070. |
| FR-113 | Update flow: a new version is downloaded in the background; the user is told "Update available — reload"; no reload during a review (state preserved). | M | TC-071. |
| FR-114 | Data migrations for internal app-version changes run automatically and atomically before the UI loads (§8.9). | M | — |
| FR-115 | (merged into FR-024) *(withdrawn)* | — | — |
| FR-116 | Multiple tabs: only one tab may write at a time (Web Locks). Other tabs show "Open in another tab — take over?". | M | TC-072. |
| FR-117 | Automatic local backups in the backup format (§8.5), stored in a separate IndexedDB database (`recall-backups`): at most once every 30 min of activity, before a restore (FR-133) and before destructive bulk actions; keep the 20 most recent, one per day for 7 days and one per week for 4 weeks `[ASSUMPTION AS-008]`. Backups without media by default; with media at most once a week `[PROPOSED]`. | M | — |
| FR-118 | Restore from a local backup; save a backup as a file (FR-130); remind the user to save a backup file if none was saved for 30 days `[PROPOSED]`. | M | — |
| FR-127 | Licence and source (AGPL, D-05): an About screen shows the licence, the copyright and attribution notices (incl. Anki), the third-party licences, and a link to the complete corresponding source of the exact running version: `https://github.com/lane4swim/learning/tree/<build commit>` `[CONFIRMED D-10]`. The served files include `LICENSE`. The deployed build may be minified; the link points to the repository at the commit the build was made from, including the build scripts. | M | About shows the commit that matches the deployed build. |
| FR-128 | iOS install guidance: when running in Safari on iOS/iPadOS and not standalone (`navigator.standalone` false), show a dismissible explanation of "Share → Add to Home Screen" and why it protects the data. | M | TC-073. |
| FR-129 | Safe areas and standalone layout on iOS: respect `env(safe-area-inset-*)` (notch, home indicator) and support portrait and landscape on iPhone and iPad, including iPad split view and a hardware keyboard. | M | TC-073 checklist. |
| FR-130 | Export delivery: use the File System Access save picker where available; on iOS use the Web Share API with the file (`navigator.share({files})`, opens the share sheet: "Save to Files", AirDrop, etc.), with an `<a download>` fallback. | M | TC-074. |
| FR-131 | File picker for imports shall not filter by extension on iOS (custom extensions such as `.rekal` would be greyed out); the file type is checked after selection. | M | TC-074. |
| FR-119 | Daily reminder notification. | W `[CONFIRMED D-06]` | Needs a push server. |

### 3.13 M12 Settings
| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-120 | Theme: light, dark, system; night mode applies `nightMode` classes to cards. | M | — |
| FR-121 | UI language: English and German in release 1, chosen from the device language with an override in Settings; all strings i18n-ready `[CONFIRMED D-23]`. | M | Every screen fully translated in both languages (string coverage check in CI). |
| FR-122 | Collection options: next day starts at, learn ahead limit, timebox, show interval on buttons, show remaining count, FSRS on/off. | M | — |
| FR-123 | Keyboard shortcut reference (`?`). | S | — |
| FR-124 | Wipe all local data, after typed confirmation. | M | — |
| FR-125 | Editor: default "paste without formatting", image paste as PNG/JPEG/WebP. | C | — |

### 3.14 M13 Sync
| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-126 | Sync with any server. | W `[CONFIRMED D-06]` | — |

### 3.15 Full entries for high-risk Must requirements

#### FR-133 Restore a backup `[PROPOSED]` · Must
| Field | Content |
|---|---|
| Module | M2, M11 |
| Description | The system shall replace the local collection with the contents of a backup file, without ever leaving a mixed or partial state. |
| Rationale | BO-06: moving to a new device, recovering from mistakes or data loss. |
| Preconditions | The app holds the writer lock (FR-116). |
| Trigger | The user picks a `.rekal` (or older `.recall`) file on SCR-010, or a local backup on SCR-014. |
| Expected behaviour | 1. Read `manifest.json`; check `format` and `formatVersion` (BR-065). 2. Verify the SHA-256 checksum and size of every file while streaming. 3. Show date, app version, counts and "includes media"; ask for confirmation. 4. Create an automatic backup of the current collection (FR-117). 5. Write all records into a **new** IndexedDB database `recall-<timestamp>`, streaming the JSON Lines files in chunks; recompute derived fields (`searchText`, `csum`, `sfld`, `dailyStats`). 6. Run the integrity check (FR-009) on the new database. 7. Switch the active-database pointer (BR-066), reload the UI state, delete the old database. 8. Show the report (FR-017). |
| Inputs | File (`.rekal`, or `.recall` from before D-74), or a local backup id |
| Business rules | BR-063, BR-065, BR-066 |
| Error handling | Not a ZIP / missing manifest → IMPORT_CORRUPT. Newer `formatVersion` → BACKUP_VERSION_UNSUPPORTED. Checksum mismatch → IMPORT_CORRUPT. Quota exceeded → STORAGE_QUOTA. In every error case the new database is deleted and the current collection stays active and unchanged. |
| Edge cases | Backup without media (cards referring to missing media are reported, FR-054); restore cancelled; app closed during restore (the pointer was not switched, so the old collection is still active; the orphaned new database is deleted at the next start); a backup from an older `formatVersion` (migrated while reading). |
| Traceability | US-017 · SCR-010/011/014 · API-018/019/023 · all entities · TC-049, TC-051…TC-053 · IU-012 |

**AC1** Given a backup created by this app, when it is restored on another device, then all notes, cards, review log entries, settings and media are identical to the source (deep equality; media by SHA-256).
**AC2** Given a backup whose `cards.jsonl` checksum does not match, when it is restored, then the restore is refused with IMPORT_CORRUPT and the current collection is unchanged.
**AC3** Given the app is closed while a restore is writing, when it starts again, then the previous collection is active and the incomplete database has been removed.

#### FR-070 Answer a card `[PROPOSED]` · Must
| Field | Content |
|---|---|
| Module | M7, M8 |
| Description | When the user rates the shown card, the system computes the next state with the active scheduler, writes the card and one revlog row atomically, and shows the next card. |
| Preconditions | Session active; answer shown. |
| Expected behaviour | 1. Compute `nextState = scheduler.answer(card, rating, now, preset, today)` (§11.2). 2. Write the card (`type`, `queue`, `due`, `ivl`, `factor`, `reps`, `lapses`, `left`, `fsrs`, `mod`). 3. Insert revlog (`id` = now ms (unique), `cid`, `ease`=rating, `ivl`, `lastIvl`, `factor`, `time`, `type`). 4. Apply leech rule (BR-035), sibling burying (BR-026). 5. Push an undo entry. 6. Select the next card (BR-020). |
| Error handling | Write fails → the card stays shown, a toast "Could not save answer — retry", no revlog is written. |
| Traceability | US-005 · SCR-004 · ENT-Card, ENT-Revlog · BR-030…BR-036 · TC-020…TC-031 · IU-021, IU-022 |

---

### 3.16 M14 Motivation (release 1.1, EP-12) `[CONFIRMED D-79]`
Derived figures only (D-79); defaults per D-80. When the switch of FR-144 is off, none of these is shown, computed or recorded.

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-138 | Daily goal: the three dots of the brand motif (D-78) and a goal line above the deck tree (SCR-001) show today's learning, review and new work of the whole collection (BR-072): each dot fills with the share done; when nothing remains and something was done the line says "Done for today"; when nothing was due all day it says so without a goal. | S | TC-251, TC-256 |
| FR-139 | Streak: the current streak in days, the best streak and the banked rest days (BR-073) are shown with the goal line and in the session summary; Settings can pause the streak (holiday) and resume it. A missed day is covered by a rest day without a message; a broken streak is shown as a fresh start, never as a loss. | S | TC-252, TC-256 |
| FR-140 | Session summary on SCR-015: answers, time, retention of review answers and "Memory strengthened: +N days" (BR-074) for the session that just ended, plus achievements unlocked by it. | S | TC-253, TC-254, TC-256 |
| FR-141 | Deck progress on SCR-003: a bar of new, learning, young and mature cards of the deck subtree (suspended cards counted beside it) and the number of cards that became mature in the last 7 days. | S | TC-254, TC-257 |
| FR-142 | Memory forecast on SCR-009: how many of the scope's studied cards the user is expected to remember today and in 30 days (BR-075), with a short explanation of the estimate. | S | TC-255, TC-257 |
| FR-143 | Quiet achievements (BR-076) on SCR-009: unlocked ones with their date, the others with their condition; no pop-ups; a newly unlocked one is named once in the session summary or announced politely. | S | TC-253, TC-254, TC-257 |
| FR-144 | One switch, Settings › Motivation (SCR-013), default on (D-80), stored in `meta.settings` (API-024); with the streak pause of FR-139. | S | TC-254, TC-256 |

## 4. User Stories and Use Cases

### 4.1 Story map
| Activity | Stories |
|---|---|
| Get started | US-001 install & open offline · US-016 import CSV/TSV · US-003 create my first deck & cards |
| Study | US-004 see what's due · US-005 review cards · US-006 fix a card mid-review · US-007 undo |
| Organise | US-008 browse & search · US-009 tag & bulk edit · US-010 customise templates |
| Tune | US-011 adjust deck options · US-012 enable FSRS |
| Keep data safe | US-017 back up & restore · US-014 automatic backups · US-015 statistics |

### 4.2 User stories
| ID | Story | Pri | Acceptance (summary) | FR |
|---|---|---|---|---|
| US-001 | As a learner, I want to install the app and use it offline, so that I can study on the train. | M | Installed; airplane mode → study works | FR-111, FR-112 |
| US-002 | As P1, I want to import my `.apkg`/`.colpkg` with its history, so that my schedule continues seamlessly. | Deferred (EP-11) | — | FR-010…FR-016 |
| US-003 | As P2, I want to create a deck and add Basic and Cloze notes, so that I can learn my own material. | M | Cards appear as new in the deck | FR-026, FR-045, FR-046 |
| US-004 | As a learner, I want to see per-deck due counts, so that I know how much work there is today. | M | Counts per BR-020/021 | FR-025, FR-033 |
| US-005 | As a learner, I want to rate my recall with Again/Hard/Good/Easy, so that cards are rescheduled optimally. | M | Intervals per §11.2 | FR-069, FR-070, FR-083/084 |
| US-006 | As a learner, I want to edit a typo in a card during review, so that I don't have to search for it later. | M | Edited card re-renders | FR-078 |
| US-007 | As a learner, I want to undo a mis-tap, so that my history stays correct. | M | Card and revlog restored | FR-077 |
| US-008 | As a learner, I want to search my cards with Anki syntax, so that I can find and fix them. | M | Search table TC-100 | FR-096, FR-097 |
| US-009 | As a learner, I want to tag, move and suspend many cards at once. | M | — | FR-099 |
| US-010 | As P1, I want to edit card templates and CSS, so that cards look as I like. | M | Preview updates | FR-039, FR-040 |
| US-011 | As a learner, I want to change daily limits and steps per deck preset. | M | Takes effect immediately | FR-029, FR-030 |
| US-012 | As P1, I want to use FSRS with my desired retention. | M | Intervals per FSRS | FR-084…FR-087 |
| US-013 | As P1, I want to export my progress back to Anki desktop. | Deferred (EP-11) | — | FR-019, FR-020 |
| US-014 | As a learner, I want automatic backups, so that I can recover from mistakes. | M | Backup restorable | FR-117, FR-118 |
| US-015 | As a learner, I want to see statistics and the forecast. | M | — | FR-105…FR-110 |
| US-016 | As a learner, I want to import cards from a CSV/TSV file (for example Anki's "Notes in Plain Text" export or a spreadsheet), so that I don't have to type them again. | M | Notes created per column mapping | FR-022 |
| US-017 | As a learner, I want to save a backup file and restore it on another device, so that I can switch phones without losing my progress. | M | TC-049 | FR-132, FR-133 |
| US-018 | As a learner, I want to see calmly what I achieved today and how my memory is growing, so that I keep a daily habit without pressure. | S (R1.1) | TC-256 | FR-138…FR-144 |

### 4.3 Key use cases

**UC-001 Restore a backup on a new device** — Actor: ROLE-learner. Pre: app installed on the new device. Main flow: 1. On the old device the user creates a backup and saves it via the share sheet (FR-132, FR-130). 2. On the new device the user chooses Import and selects the `.rekal` file (FR-131). 3. The system validates it and shows its contents. 4. The user confirms. 5. The system restores it (FR-133, WF-02) with progress and shows the report. Exceptions: E1 corrupt or tampered → IMPORT_CORRUPT, nothing changed; E2 newer format → BACKUP_VERSION_UNSUPPORTED; E3 quota exceeded → STORAGE_QUOTA, nothing changed; E4 the user cancels → nothing changed.

**UC-002 Study a deck** — Actor: ROLE-learner. Main flow: 1. The user selects a deck and "Study now". 2. The system builds the queue. 3. Loop: show the front → the user reveals → the system shows the back with intervals → the user rates → the system persists and picks the next. 4. Queue empty → congratulations. Alternatives: bury/suspend/flag/edit/undo at any point. Exceptions: write failure (FR-070), another tab takes over (FR-116) → the session ends read-only.

**UC-003 Import a CSV/TSV file** — Actor: ROLE-learner. Main flow: 1. The user selects a `.csv`/`.tsv`/`.txt` file. 2. The system detects the separator and `#` headers and shows a preview. 3. The user picks the note type and deck and maps columns to fields and tags. 4. The system imports in one transaction (WF-07) and shows the report. Exceptions: duplicates per the chosen policy; rows with too many/few columns are reported and skipped.

---

## 5. Business Processes and Workflows

### WF-01 Review loop
Trigger: "Study now". Preconditions: the deck has due cards. Completion: the queue is empty or the user leaves.

```mermaid
stateDiagram-v2
  [*] --> BuildQueue
  BuildQueue --> Congrats: queue empty
  BuildQueue --> ShowFront
  ShowFront --> ShowBack: reveal
  ShowBack --> Persist: rate 1-4
  Persist --> NextCard: tx committed
  Persist --> ShowBack: tx failed (toast, retry)
  NextCard --> ShowFront: card available
  NextCard --> WaitLearning: only learning cards not yet due
  WaitLearning --> ShowFront: card due / learn-ahead
  NextCard --> Congrats: none left
  ShowFront --> Undo: Ctrl+Z
  ShowBack --> Undo: Ctrl+Z
  Undo --> ShowFront: previous card restored
  Congrats --> [*]
```

Exception handling: a day rollover during the session → the queue is rebuilt at the next card (BR-011); another tab takes the write lock → the session switches to read-only with a banner.

### WF-02 Backup restore
```mermaid
flowchart TD
  A[.rekal file selected] --> B{ZIP with manifest.json?}
  B -- no --> X1[IMPORT_CORRUPT]
  B -- yes --> C{format = recall-backup and formatVersion <= supported?}
  C -- no --> X2[BACKUP_VERSION_UNSUPPORTED]
  C -- yes --> D[Show date, app version, counts]
  D --> E{User confirms?}
  E -- no --> Z[Nothing changed]
  E -- yes --> F[Automatic backup of current collection]
  F --> G[Create new IndexedDB database recall-timestamp]
  G --> H[Stream collection.json, notes/cards/revlog .jsonl, media; verify SHA-256 per file; migrate old formatVersion]
  H --> I{Checksums ok and integrity check passed?}
  I -- no --> X3[Delete new database; IMPORT_CORRUPT; current collection unchanged]
  I -- yes --> J[Switch active-database pointer BR-066]
  J --> K[Reload UI state; delete old database; report]
```

### WF-03 Backup export
1. The trigger is the user (FR-132) or the automatic backup (FR-117). 2. The Worker opens a read-only transaction per store and streams the records as JSON Lines into a ZIP stream (§8.5), computing SHA-256 per file. 3. Media files are added from the `media` store (unless "without media"). 4. `manifest.json` is written last with the counts and checksums. 5. The file is handed to the user (FR-130) or saved in `recall-backups` (FR-117).

### WF-04 Day rollover
At the first app activity after the rollover hour: unbury queues −2/−3, reset the per-deck "today" counters (`newToday`, `revToday`, …) by day number, and recompute the counts.

### WF-05 Automatic backup
On a trigger (FR-117): run WF-03 into the `recall-backups` database, then apply the retention policy. A failure is logged and shown in Settings; it never blocks studying.

### WF-06 App update
The service worker detects a new version → caches it → shows "Update available". On user confirmation, outside a review: `skipWaiting` → reload → data migrations (FR-114).

### WF-07 CSV/TSV import
1. Read the first 64 kB: detect the encoding (UTF-8, with or without BOM), the separator and the Anki-style `#` headers (FR-022). 2. Show a preview of 10 rows and the column mapping (note type, deck, fields, tags; `#notetype column`/`#deck column` preselect it). 3. On confirmation, parse the file as a stream in the Worker and write all notes and generated cards in one transaction (BR-050/051, BR-060, BR-062). 4. Duplicates (same note type and first field, BR-061) follow the chosen policy: skip, update, or import as duplicate. 5. Show the report (FR-017).

---

## 6. Non-Functional Requirements

All values are `[PROPOSED]` and require confirmation. **Reference device** for every "p95" below: an iPhone 12-class device on iOS 17+, installed home-screen app `[CONFIRMED D-22]`.

### 6.1 Performance
| ID | Requirement | Criterion |
|---|---|---|
| NFR-PERF-001 | Answer latency | Rating → next card's front rendered: p95 ≤ 100 ms on the reference device with a 50k-card collection |
| NFR-PERF-002 | Cold start | Installed PWA, cached, 50k cards: deck list visible p95 ≤ 2.0 s |
| NFR-PERF-003 | Browser search | Index-backed searches (deck, tag, note type, card state, flag, due) over 100k cards return the first page p95 ≤ 500 ms; free-text searches over 100k notes return the first page p95 ≤ 1.5 s, and the total count follows later (BR-070); scrolling at 60 fps (virtualised) `[PROPOSED]` |
| NFR-PERF-004 | Import throughput | A 30k-row CSV imports in ≤ 20 s; restoring a backup with 50k cards and 500k review-log entries (without media) takes ≤ 60 s; the UI stays responsive (Worker) `[PROPOSED]` |
| NFR-PERF-005 | Bundle size | Initial JS (gzip) ≤ 250 kB; MathJax and the statistics charts are loaded on demand |
| NFR-PERF-006 | Memory | Peak memory while creating or restoring a backup of 50k cards with 500 MB media stays ≤ 300 MB, so iOS does not terminate the app (records and files are streamed, never held in memory as a whole) `[PROPOSED]` |
| NFR-PERF-007 | Statistics | The statistics screen for a collection with 2M review-log entries shows within 2 s (precomputed daily aggregates, BR-071) `[CONFIRMED D-71]` |

### 6.2 Scalability (single device)
| ID | Requirement | Criterion |
|---|---|---|
| NFR-SCAL-001 | Collection size | Supports ≥ 200k cards, ≥ 2M revlog rows, ≥ 2 GB media, within browser quota `[ASSUMPTION AS-004]` |

### 6.3 Availability and reliability
| ID | Requirement | Criterion |
|---|---|---|
| NFR-AVAIL-001 | Offline | 100 % of R1 features except "check for updates" work offline after the first visit |
| NFR-AVAIL-002 | Durability | No committed review is lost on a tab crash, OS kill or power loss (FR-003) |
| NFR-AVAIL-003 | Corruption resilience | On DB open failure, the app offers a restore from the latest backup; it never silently creates an empty collection over existing data |

### 6.4 Security, 6.5 Privacy
| ID | Requirement | Criterion |
|---|---|---|
| NFR-SEC-001 | Card content isolation | Card content cannot execute script, cannot load remote resources, and cannot cover or restyle the app UI outside the card area (§12, ADR-006) |
| NFR-SEC-002 | CSP | Strict Content-Security-Policy on the app shell; no inline scripts; no third-party origins at runtime |
| NFR-PRIV-001 | No data leaves the device `[CONFIRMED D-06]` | The app makes no network requests other than fetching its own static files from its origin. No analytics, crash reporting or telemetry (derived from D-06) |
| NFR-PRIV-002 | External resources in cards | Remote `http(s)` resources in card HTML/CSS are never loaded (prevents tracking pixels; follows from NFR-PRIV-001). A removed resource is shown as a placeholder |

### 6.6 Maintainability
| ID | Requirement | Criterion |
|---|---|---|
| NFR-MAINT-001 | Test coverage | Domain core is framework-free TypeScript with ≥ 90 % line coverage for `scheduler`, `template`, `search`, `backup`, `csv` |
| NFR-MAINT-002 | Code quality | Strict TypeScript, lint clean, no `any` in domain modules |
| NFR-MAINT-003 | Storage isolation | All IndexedDB access goes through one repository layer (`src/worker/store/`), so storage changes and the later Anki mapping (EP-11) touch one module |

### 6.7 Compatibility
| ID | Requirement | Criterion |
|---|---|---|
| NFR-COMP-001 | Browsers | Per C-04; iOS/iPadOS Safari and the installed home-screen app are release-blocking (D-04) |
| NFR-COMP-002 | Anki versions | Anki packages: deferred (EP-11). Text: CSV/TSV from Anki's "Notes in Plain Text" export imports; TSV export imports into Anki |
| NFR-COMP-003 | Viewports | 320 px … 2560 px wide; touch, mouse and keyboard |
| NFR-COMP-004 | iOS platform constraints | All requirements in §6.10 are met |
| NFR-COMP-005 | Backup compatibility | Every backup written by a released version restores in every later version (fixtures per `formatVersion`, TC-051) |

### 6.8 Accessibility
| ID | Requirement | Criterion |
|---|---|---|
| NFR-A11Y-001 | WCAG level | WCAG 2.2 AA for the app UI (card content is user-authored and excluded) |
| NFR-A11Y-002 | Keyboard operation | All study actions are keyboard operable; answer buttons have accessible names including the interval |
| NFR-A11Y-003 | User preferences | Respects `prefers-reduced-motion` and `prefers-color-scheme` |

### 6.9 Localisation
NFR-L10N-001: All UI strings are externalised (ICU message format); release 1 ships **English and German** `[CONFIRMED D-23]`; the UI language follows the device setting with a manual override; date and number formats follow the locale. Card content is never translated.

---

### 6.10 iOS / iPadOS platform requirements `[CONFIRMED D-04]`
All browsers on iOS use WebKit, so these apply to every iOS browser and to the installed home-screen app.

| ID | Platform constraint | Requirement in this spec |
|---|---|---|
| IOS-01 | Safari may delete the storage of a site that is not installed after 7 days without use | Install guidance FR-128; persist() FR-007; backups FR-117; backup-file reminder FR-118 |
| IOS-02 | IndexedDB in WebKit: no `durability` option; a transaction commits automatically as soon as no request is pending, so awaiting anything other than IndexedDB requests inside a transaction ends it; Blobs are supported | Repository rules in §8.4.3 (ADR-002); media as Blobs; integration tests on WebKit and real devices (TC-005, TC-073) |
| IOS-03 | No File System Access save picker, no `file_handlers`, no Web Share Target | Export via the share sheet FR-130; import via the file picker FR-024, FR-131 |
| IOS-04 | File inputs grey out unknown extensions when `accept` lists them | FR-131 |
| IOS-05 | Audio may only start from a user gesture | FR-060 |
| IOS-06 | The OS terminates tabs/apps with high memory use | NFR-PERF-006, streaming import/export |
| IOS-07 | Media served by a service worker must answer HTTP `Range` requests, or audio/video will not play | SW media route supports `Range` → 206 (FR-061, IU-031) |
| IOS-08 | Text inputs with font-size < 16 px zoom the page | FR-059, §10.9 |
| IOS-09 | Notch and home indicator | FR-129 |
| IOS-10 | No Web Push without a server | FR-119 Won't |
| IOS-11 | No `beforeinstallprompt` event; install only via the share menu | FR-128 |
| IOS-12 | Playwright WebKit is not the same as iOS Safari | Real-device checklist TC-073…TC-075 per release (§14.1) |

## 7. System Architecture

### 7.1 Style and rationale `[RECOMMENDATION]`
A **client-only, layered, offline-first SPA**. The UI runs on the main thread; all database, import/export, scheduling-heavy and FSRS optimisation work runs in a **dedicated Web Worker** that owns the IndexedDB connection. There is no backend `[CONFIRMED D-06]`. Rationale: the data is personal, and IndexedDB is the browser's native transactional store (ADR-002), and a Worker keeps the UI responsive (NFR-PERF-001/004).

### 7.2 Context
```mermaid
flowchart LR
  U((Learner)) --> PWA[Recall PWA in browser]
  PWA <-- .rekal backups, CSV/TSV --> FS[(Device file system)]
  FS <-- CSV/TSV text --> Anki[Anki desktop / AnkiDroid]
  Host[Static host / CDN] -- app shell, updates --> PWA
```

### 7.3 Components
```mermaid
flowchart TB
  subgraph Main thread
    UI[UI layer: screens, components, router]
    ST[App state store]
    RS[Card view: sanitised Shadow DOM]
  end
  subgraph DB Worker
    API[Worker RPC facade]
    COL[Collection service]
    SCH[Scheduler: SM-2 v3 + FSRS]
    SRCH[Search engine: index plan + filter]
    TPL[Template engine]
    IE[Backup + CSV/TSV: zip, JSON Lines]
    REPO[Repository layer: idb]
    DB[(IndexedDB)]
  end
  SW[Service worker: cache, media route, updates]
  UI --> ST --> API
  API --> COL --> REPO --> DB
  COL --> SCH
  COL --> SRCH
  COL --> TPL
  IE --> REPO
  RS -- media requests --> SW
  SW -- reads media store --> DB
```

| Component | Responsibility | Notes |
|---|---|---|
| UI layer | Screens §10, input handling, keyboard shortcuts | Framework per ADR-004 |
| App state store | Session state, current card, undo stack mirror, settings cache | No collection data beyond the visible page |
| Worker RPC facade | Typed request/response messages (§9.2), serialised command queue | One writer |
| Collection service | Commands, card generation, undo log, daily statistics | Pure TS; storage through the repository layer |
| Scheduler | `nextStates(card, preset, now)`, `answer(...)`, queue building | Pure functions, no I/O (testable) |
| Template engine | Parse/render Anki templates, cloze, filters | Pure; used in the Worker and for preview |
| Search engine | Anki-style search string → AST → index plan + JavaScript filter over records (BR-070) | Pure parser; executor in the Worker |
| Backup and text import/export | JSON backup format (§8.5) via streaming ZIP and JSON Lines; CSV/TSV parser and writer (§8.6) | Worker only |
| Repository layer | All IndexedDB access: stores, indexes, transactions, migrations (§8.4.3, §8.9) | `src/worker/store/` (NFR-MAINT-003); the Anki mapping of EP-11 will sit next to it |
| Card view | Sanitise rendered HTML (BR-054), attach it to a Shadow DOM with the scoped note type CSS, provide type-answer input, audio buttons, MathJax | ADR-006, §12 |
| Service worker | Precache the shell, serve `media/<name>` (relative to the app base, e.g. `/learning/media/<name>`) from the IndexedDB `media` store with `Range` support and the security headers of FR-135, update flow | Workbox or hand-written (developer discretion) |

### 7.4 Communication
Main ↔ Worker: `postMessage` with a typed RPC envelope `{id, method, params}` → `{id, result | error}`. The card view is part of the app document, so it needs no messaging. Service worker ↔ pages: `postMessage` for update notifications.

### 7.5 Data flows
Review: UI → `scheduler.answer` (Worker) → IndexedDB transaction → result (next card's rendered HTML) → UI → sanitiser → card view.
Media: `<img>`/`<audio>` in the card view request `media/x.jpg` (relative to the app base) → the service worker reads the `media` store → `Response` (206 for `Range` requests). Fallback when the SW is not active: blob URLs substituted at render time.

### 7.6 External dependencies `[PROPOSED]`
| Dependency | Purpose | Licence | Alternative |
|---|---|---|---|
| idb | Promise wrapper for IndexedDB (ADR-002) | ISC | Dexie (Apache-2.0), plain IndexedDB API |
| fflate | Streaming ZIP read/write for backups | MIT | zip.js (BSD) |
| Papa Parse | Streaming CSV/TSV parsing | MIT | Own parser (developer discretion) |
| Web Crypto (`crypto.subtle`) | SHA-1 (media); SHA-256 for backups uses an own streaming implementation (D-40) | Built-in | — |
| ts-fsrs | FSRS scheduling reference | MIT | Own implementation per the FSRS spec |
| DOMPurify | Sanitise card HTML (BR-054), editor content and deck descriptions | Apache-2.0/MPL-2.0 | — |
| Hanzi Writer (candidate for FR-137, later) | Stroke animation and writing practice | MIT | Own component on KanjiVG / Make Me a Hanzi data |
| MathJax 3 | Math rendering | Apache | KaTeX (does not support all MathJax syntax) |
All dependencies must have AGPL-3.0-compatible licences (checked in CI, §13.3).

### 7.7 Deployment
Static files (HTML, JS, CSS, icons, manifest, SW) on any HTTPS static host. Required response headers: see §13.2.

### 7.8 Trust zones
1. **App shell origin** (trusted code). 2. **Card content** (untrusted, from the user or third-party decks): rendered only after sanitising (BR-054) into a Shadow DOM; the app CSP forbids inline scripts, so even content that bypasses the sanitiser cannot run (ADR-006). 3. **Imported files** (untrusted input): parsed in the Worker with size and structure limits.

### 7.9 Scaling
Single user per device. Scaling concerns are collection size and memory: streaming ZIP, paging queries, never loading all notes in memory.

### 7.10 Failure handling
Worker crash → the main thread detects it (error event / heartbeat), restarts the Worker, reopens the database, and shows a non-blocking notice; the uncommitted operation is reported as failed. IndexedDB unavailable or failing to open (e.g. some private-browsing modes) → in-memory fallback with a persistent red banner "Data will not be saved" plus a prompt to save a backup file `[PROPOSED]`.

### 7.11 Technology stack and ADRs
| ADR | Decision | Status |
|---|---|---|
| ADR-001 | Client-only offline-first PWA, no backend | `[CONFIRMED D-06]` |
| ADR-002 | Storage = IndexedDB with an Anki-style record model (§8.4) | `[CONFIRMED D-16]` |
| ADR-003 | TypeScript, strict mode; Vite build; npm, Node 24 LTS, ESLint + Prettier, Vitest, Playwright | `[CONFIRMED D-30]` |
| ADR-004 | UI framework: Preact (JSX, TypeScript) with `@preact/signals` | `[CONFIRMED D-12]` |
| ADR-005 | Default Anki export format *(withdrawn in v0.6: Anki export deferred to EP-11)* | — |
| ADR-006 | Card rendering as sanitised HTML in a Shadow DOM, protected by a strict CSP; scripts never run (revised in v0.2) | `[RECOMMENDATION]` based on D-07 |
| ADR-007 | FSRS via ts-fsrs, pinned to one released FSRS version (FSRS-6); parameters stored in the Anki preset keys | `[PROPOSED]` |
| ADR-008 | Licence AGPL-3.0-or-later; implement anew from this specification; porting Anki code or reusing its `.proto` files is allowed (with attribution) where it saves effort; behaviour proven by specification tests | `[CONFIRMED D-05, D-11]` (licence, freedom); approach `[RECOMMENDATION]` |
| ADR-009 | SQLite on OPFS *(withdrawn in v0.6: replaced by IndexedDB, D-16)* | — |
| ADR-010 | UI state: Signals for all UI state (module stores + `useSignal`/`useComputed`); hooks only for lifecycle, DOM refs and injection; `useState`/`useReducer` not used (§7.13) | `[CONFIRMED D-13]` |
| ADR-011 | Backup format: ZIP container with `manifest.json`, `collection.json`, JSON Lines for notes/cards/revlog, raw media; integer `formatVersion` with migrations (§8.5) | `[CONFIRMED D-15]` (JSON); layout `[RECOMMENDATION]` |
| ADR-012 | Search and statistics on IndexedDB: index plan + streaming filter for search, precomputed daily aggregates for statistics (BR-070, BR-071) | `[RECOMMENDATION]` |

**ADR-002 — Storage (revised in v0.6)**
- *Context:* With Anki package support deferred (D-14), there is no longer a reason to store Anki's SQLite layout. The product owner chose IndexedDB (D-16) after the comparison of SQLite, IndexedDB and JSON files.
- *Decision:* IndexedDB, accessed only by the DB Worker through a repository layer using `idb`. Records follow Anki's concepts and field encodings (§8.4.2), so EP-11 becomes a mapping in both directions.
- *Consequences:* no WebAssembly download and no OPFS requirement; native transactions and multi-tab safety. Search and statistics cannot use SQL, so they are redesigned (ADR-012), and their performance on iPhones must be proven early (RISK-012, IU-034, IU-035). WebKit transaction auto-commit rules apply (§8.4.3).

**ADR-006 — Card rendering (revised in v0.2)**
- *Context:* Shared decks contain arbitrary HTML, CSS and sometimes JavaScript. D-07 rules out running scripts. v0.1 proposed a sandboxed iframe. Without scripts, though, an iframe cannot report the typed answer, audio-button taps or key presses back to the app, and iframe sizing and focus are unreliable on iOS Safari.
- *Options:* (A) sandboxed iframe with no `allow-scripts` (interaction through the parent only, focus juggling); (B) sanitised HTML attached to a Shadow DOM in the app document; (C) sanitised HTML in the light DOM with prefixed CSS.
- *Decision:* B. The app renders the template (Worker), sanitises the result with an allowlist (BR-054), and attaches it to a shadow root. The note type CSS is scoped to that root (BR-055). The type-answer input and the audio buttons are ordinary app elements inside the shadow root. Defence in depth: the app CSP (§12.3) has no `'unsafe-inline'` in `script-src`, so inline scripts, event-handler attributes and `javascript:` URLs cannot run even if the sanitiser misses something; `img-src`/`media-src`/`font-src` allow only the app origin, `blob:` and `data:`, so card content cannot load remote resources.
- *Consequences:* keyboard shortcuts work without focus tricks; one renderer serves review, preview and the browser; Anki CSS that targets `html`/`body` must be rewritten (BR-055); `@font-face` rules have to be moved to document level, because browsers ignore them inside shadow roots; card CSS that uses `position: fixed` is contained by `contain: layout paint` on the card root. Rejected option A stays possible as a fallback for fidelity problems (TC-092).

**ADR-008 — Licence and reuse of Anki code**
- *Context:* D-05: Recall is AGPL-licensed. Anki is AGPL-3.0-or-later.
- *Decision:* Recall is published as AGPL-3.0-or-later. Since exact Anki behaviour is not required (D-11), the scheduler, template engine, search and UI are **written anew from this specification**, which keeps the code small, typed and free of desktop-specific legacy. For the parts where only byte-level compatibility matters (package layout, schema-18 protobuf configs, media map), Anki's `.proto` files are copied into the repository with their notices, and porting Anki code is allowed. Every ported file names the Anki source path and version in a header comment.
- *Alternative considered:* compiling Anki's Rust core (`rslib`) to WebAssembly. That would give exact behaviour (no longer required, D-11), but `rslib` depends on native SQLite, networking and async runtimes, the binary would be several MB, and memory use is a risk on iOS (IOS-06). `[DEFERRED]`: worth a time-boxed spike after P1 if conformance gaps appear.
- *Consequences:* AGPL obligations apply to the served app: the licence text is shipped, and the corresponding source of the running version is offered to every user (FR-127). All dependencies must have AGPL-compatible licences (CI check, §13.3).

**ADR-010 — UI state management**
- *Context:* D-12 (Preact + Signals). Preact offers two state models: hooks (`useState`, `useReducer`, context) and Signals. Mixing them freely produces inconsistent code, especially across AI coding agents.
- *Options:* (A) hooks + context only; (B) Signals only for state, hooks for lifecycle; (C) free mix.
- *Decision:* B `[CONFIRMED D-13]`. Reasons: (1) the review screen updates counts, timers and the card several times per answer, and signals update only the bound DOM nodes instead of re-rendering component trees (NFR-PERF-001 on iPhones); (2) state shared across screens (session, settings, writer lock, update banner) lives in plain modules, with no context providers and no prop drilling; (3) stores are plain TypeScript that can be unit-tested without rendering; (4) one rule set limits drift between implementers.
- *Consequences:* implicit subscriptions must be understood (reading `.value` in a component's render subscribes that component); values inside signals must be replaced, not mutated; the Signals–Preact integration hooks into Preact internals, so both packages are pinned and upgraded together.

**ADR-011 — JSON backup format**
- *Context:* D-15 asks for a JSON backup format. A single JSON document of a large collection (2M review-log entries is roughly 200 MB as JSON) cannot be parsed or written on an iPhone without exceeding memory limits (NFR-PERF-006), and media are binary.
- *Options:* (A) one `.json` file with media as Base64; (B) ZIP with JSON documents and JSON Lines per record type plus raw media; (C) a directory of JSON files (not shareable as one file on iOS).
- *Decision:* B. Small structures stay plain JSON (`manifest.json`, `collection.json`); large record sets use JSON Lines, which can be streamed line by line; media stay binary. Checksums in the manifest detect damage.
- *Consequences:* the file is not a single JSON document, but every part is JSON and readable after unzipping. A `formatVersion` policy and fixtures per version protect old backups (NFR-COMP-005).

**ADR-012 — Search and statistics on IndexedDB**
- *Context:* SQL is no longer available (D-16). The Anki-style search (FR-097) and the statistics (FR-105…FR-110) must still meet NFR-PERF-003 and NFR-PERF-007 on iPhones.
- *Decision:* Search: the parsed query is planned against the indexes (deck, tag, note type, card state, flag, due) to get a candidate set; the remaining conditions are evaluated in JavaScript on the records, using the precomputed `searchText` for text conditions; results stream page by page (BR-070). Statistics: daily aggregates per deck are updated in the same transaction as each answer (BR-071); forecasts and distributions read the `cards` indexes.
- *Alternatives:* an in-memory full-text index in the Worker (faster text search, but tens of MB of memory and a rebuild at every start); `[DEFERRED]`, to be revisited if IU-034 misses NFR-PERF-003.
- *Consequences:* the aggregates must stay consistent with the revlog (property test TC-055; rebuilt by "Check collection", FR-009, and after a restore).


### 7.12 Constraints for implementers
- The domain modules (`scheduler`, `template`, `search`, `backup`, `csv`) must not import UI or browser APIs other than standard JavaScript (testable under Node).
- All IndexedDB access lives in the Worker's repository layer (§8.4.3). The UI never receives more than one page (≤ 200 records).
- All times inside the domain are passed explicitly (`now`, `today`, `rolloverHour`, `tzOffset`); no `Date.now()` in domain code.
- Unknown JSON keys in Anki configs are preserved on read/write (BR-063).

### 7.13 UI state management convention (ADR-010) `[CONFIRMED D-13]`
| Tier | What | Where it lives | Mechanism |
|---|---|---|---|
| 1 Domain data | Collection: notes, cards, decks, revlog, media | IndexedDB, accessed only by the DB Worker (single source of truth) | Fetched per view through the RPC (§9.2); the UI keeps only the current view (≤ 200 rows), never a mirror of the collection |
| 2 App state | Shared across screens: settings, study session, deck tree, browser query/selection, writer lock, app update, undo label, route | One store module per concern in `src/ui/state/` | `signal`/`computed` at module level, exposed read-only; changed only by the store's action functions |
| 3 Local UI state | Belongs to one component: open menus, form drafts, hover/focus, local toggles | The component | `useSignal`, `useComputed`, `useSignalEffect` |

Rules:
1. **State** is always a signal. `useState` and `useReducer` are not used (lint rule `no-restricted-imports`).
2. **Hooks** are used only for: `useRef` (DOM nodes, e.g. the card view's shadow root), `useEffect`/`useLayoutEffect` for DOM and lifecycle work that does not depend on signals, `useId`, and `useContext` for dependency injection (RPC client, test doubles), never for state.
3. **Stores** export read-only signals (`ReadonlySignal<T>`) and action functions. Components never assign `.value` on a store signal. Actions call the Worker RPC, then update signals inside `batch()`.
4. **Immutability:** a signal's value is replaced, never mutated (`list.value = [...list.value, x]`).
5. **Hot paths** (review screen, counts, timer): pass the signal itself into JSX (`{counts.new}` where `counts.new` is a signal) so only that text node updates; read `.value` in render only where the whole component should re-render.
6. **Async status:** every store action that calls the Worker exposes `status: 'idle' | 'loading' | 'error'` and an `error` signal. A request id guards against stale responses, so only the latest response is applied.
7. **Derived data** uses `computed`, never a second signal that is kept in sync by an effect.
8. **Effects** (`effect`/`useSignalEffect`) are only for side effects outside the UI (persisting settings, `document.title`, audio) and always return cleanup where needed.
9. **Routing:** the URL is the source of truth; a `route` signal is synced with the History API in one module.
10. **Tests:** stores have unit tests without the DOM; components are tested with @testing-library/preact.

Initial stores (developer discretion for internal structure): `settingsStore`, `sessionStore` (phase front/back/waiting/done, current `RenderedCard`, counts, undo label), `deckTreeStore`, `browserStore`, `lockStore` (writer / read-only, FR-116), `updateStore` (FR-113), `routeStore`, `toastStore`.

---

## 8. Data Architecture and Database Design

> **Storage and model (D-14, D-16).** Recall stores its collection in IndexedDB. The logical model keeps Anki's concepts and field meanings: notes, note types, cards and review log, with the same scheduling fields and encodings. Anki package import/export (EP-11) can therefore be added later as a mapping layer. Byte-level Anki compatibility is not a goal of release 1. The Anki format reference is kept in Appendix F.

### 8.1 Conceptual model
- A **Collection** contains **Decks** (a tree via `::` names), **Deck option presets**, **Note types** (fields + card templates + CSS), **Notes**, **Cards**, the **Review log** and **Media**.
- A **Note** belongs to one note type and holds one value per field.
- A note produces one **Card** per template whose front is non-empty (standard), or one per cloze number (cloze).
- A **Card** belongs to a deck and carries the scheduling state.
- Every answer adds one **Revlog** entry and updates the **daily statistics**.

### 8.2 Entities (logical)
| Entity | Purpose | Object store (§8.4) | Used by |
|---|---|---|---|
| ENT-Collection | Collection config: creation time, rollover hour, next position, FSRS switch, … | `meta` (key `config`) | All |
| ENT-Settings | App preferences (theme, language, editor; motivation switch, streak pauses and achievement unlock dates, D-79) | `meta` (key `settings`) | M12 |
| ENT-Deck | Deck tree node | `decks` | M3, M7 |
| ENT-DeckConfig | Options preset | `presets` | M3, M8 |
| ENT-Notetype | Fields, templates, CSS, kind | `notetypes` | M4, M5, M6 |
| ENT-Note | Field content, tags, guid | `notes` | M5, M9 |
| ENT-Card | Scheduling state | `cards` | M7, M8, M9 |
| ENT-Revlog | Answer history | `revlog` | M8, M10 |
| ENT-DailyStats | Per day and deck: answer counts and times (derived from the revlog) | `dailyStats` | M10 |
| ENT-Media | Binary file + name + SHA-1 | `media` | M5, M6 |
| ENT-Undo | Inverse operations for undo | `undo` | M7 |
| ENT-Backup | A stored backup file | `backups` in the database `recall-backups` | M11 |
| ENT-Grave | *(withdrawn in v0.6: sync only)* | — | — |

### 8.3 ERD
```mermaid
erDiagram
  PRESET ||--o{ DECK : "conf"
  NOTETYPE ||--|{ FIELD : flds
  NOTETYPE ||--|{ TEMPLATE : tmpls
  NOTETYPE ||--o{ NOTE : mid
  NOTE ||--|{ CARD : nid
  DECK ||--o{ CARD : did
  CARD ||--o{ REVLOG : cid
  DECK ||--o{ DAILYSTATS : did
  NOTE }o--o{ MEDIA : "referenced in fields"
```

### 8.4 Physical layout: IndexedDB `[CONFIRMED D-16]`

#### 8.4.1 Databases and object stores
Database **`recall-<id>`** (the active one is named by the pointer in `recall-meta`, BR-066); IndexedDB version = app schema version (§8.9).

| Store | Key | Indexes | Record |
|---|---|---|---|
| `meta` | `key` | — | `{key: 'config', value: CollectionConfig}`, `{key: 'settings', value: Settings}`, `{key: 'collectionId', value: string}` |
| `decks` | `id` | `nameKey` (unique, lower-cased full name) | `Deck` |
| `presets` | `id` | — | `Preset` |
| `notetypes` | `id` | `name` | `Notetype` |
| `notes` | `id` | `guid` (unique), `mid`, `tags` (multiEntry), `dup` = [`mid`, `csum`], `mod` | `Note` |
| `cards` | `id` | `nid`, `sched` = [`did`, `queue`, `due`], `queueDue` = [`queue`, `due`], `flags`, `mod` | `Card` |
| `revlog` | `id` (answer time, epoch ms) | `cid` | `RevlogEntry` |
| `dailyStats` | [`day`, `did`] | `day` | `DailyStats` |
| `media` | `name` | `sha1` | `MediaFile` |
| `undo` | `seq` (auto-increment) | — | `UndoEntry` |

Database **`recall-backups`**: store `backups`, key `file`, record `{file, created, kind: 'auto' | 'manual' | 'pre-restore' | 'pre-bulk' | 'pre-upgrade', size, includesMedia, blob}`; store `state` holds the backup status `{since, lastSaved, lastError}` (D-48). It is separate so that a damaged collection database does not take its backups with it.

Database **`recall-meta`**: store `pointer`, record `{key: 'active', db: 'recall-<id>', switchedAt}` (BR-066).

#### 8.4.2 Record shapes `[PROPOSED]`
```ts
// Collection config, decks, presets and note types use the JSON shapes of
// Appendix F.2 (Anki schema 11) as Recall's own format, without usn fields.
type CollectionConfig = AnkiColConf & {   // F.2.1, e.g. rollover, nextPos, fsrs, collapseTime
  crt: number;                             // creation time (Anki `col.crt`, F.1), used by BR-010
};
type Deck = AnkiDeck;                      // F.2.2 (+ nameKey)
type Preset = AnkiDeckConfig;              // F.2.3, e.g. new.delays, rev.maxIvl, desiredRetention
type Notetype = AnkiNotetype;              // F.2.4: flds[], tmpls[], css, type 0|1

interface Note {
  id: number; guid: string; mid: number; mod: number;   // mod: epoch seconds
  tags: string[];                 // Anki: space-separated string
  fields: string[];               // Anki: joined by 0x1f
  sfld: string | number;          // sort field, derived (BR-052)
  csum: number;                   // first-field checksum, derived (BR-061)
  searchText: string;             // derived (BR-053 + BR-070), not in backups
}
interface Card {                  // field meanings and encodings as Anki `cards` (F.1)
  id: number; nid: number; did: number; ord: number; mod: number;
  type: 0 | 1 | 2 | 3; queue: -3 | -2 | -1 | 0 | 1 | 2 | 3 | 4;
  due: number; ivl: number; factor: number; reps: number; lapses: number;
  left: number; odue: number; odid: number; flags: number;
  fsrs?: { s: number; d: number; dr?: number; lrt?: number };  // Anki: cards.data JSON
  originalPosition?: number;      // Anki: cards.data `pos`; new-queue position before leaving it (D-58)
}
interface RevlogEntry {           // as Anki `revlog` (F.1), without usn
  id: number; cid: number; ease: 0 | 1 | 2 | 3 | 4; ivl: number; lastIvl: number;
  factor: number; time: number; type: 0 | 1 | 2 | 3 | 4 | 5;
}
interface DailyStats {            // derived; rebuilt from revlog when needed (BR-071)
  day: number; did: number; count: number; timeMs: number;
  byType: [learn: number, review: number, relearn: number, filtered: number, manual: number];
  again: number; youngCorrect: number; youngTotal: number; matureCorrect: number; matureTotal: number;
  introduced: number;             // new cards seen for the first time
}
interface MediaFile { name: string; blob: Blob; sha1: string; size: number; mtime: number; }
interface UndoEntry { seq?: number; label: string; ops: Array<{ store: string; key: IDBValidKey; before: unknown | null }>; created: number; }
```
Every record may carry an `extra` object with unknown fields from a newer backup minor version; it is written back unchanged (BR-063).

#### 8.4.3 Repository rules (Worker only)
1. One `readwrite` transaction per user command, covering all stores the command touches. Example, answering a card: `cards`, `revlog`, `dailyStats`, `decks` (today counters), `notes` (leech tag) and `undo` in one transaction (FR-003).
2. No `await` on anything other than IndexedDB requests while a transaction is open, because WebKit and the other engines commit a transaction as soon as no request is pending (IOS-02). Rendering, hashing and parsing happen before or after the transaction.
3. Pass `{durability: 'strict'}` where the browser supports it. The UI confirms a change only after the transaction's `complete` event (FR-003).
4. Bulk writes (CSV import, restore) use chunks of ≤ 2 000 records per request batch inside the transaction, and report progress between chunks.
5. The library `idb` (ISC) is used as a thin promise wrapper; all access goes through `src/worker/store/` (NFR-MAINT-003).

### 8.5 JSON backup format `[CONFIRMED D-15]` (ADR-011)

**Container:** a ZIP file with the extension `.rekal` (MIME `application/zip`), file name `rekal-backup-YYYY-MM-DD-HHmm.rekal` (D-74; files named `.recall` from before are the same format and are read as well). The ZIP entries are stored without compression (media are usually compressed already) except the `.json`/`.jsonl` entries, which are deflated.

| Entry | Content |
|---|---|
| `manifest.json` | Written last. `{"format": "recall-backup", "formatVersion": 1, "createdAt": "<ISO 8601>", "app": {"version": "x.y.z", "commit": "<git sha>"}, "collectionId": "<uuid>", "scope": "collection", "includesMedia": true, "counts": {"notes": n, "cards": n, "revlog": n, "media": n}, "files": {"<entry>": {"size": n, "sha256": "<hex>"}}}` |
| `collection.json` | `{"config": CollectionConfig, "settings": Settings, "decks": Deck[], "presets": Preset[], "notetypes": Notetype[]}` |
| `notes.jsonl` | One `Note` per line, without the derived fields `sfld`, `csum`, `searchText` |
| `cards.jsonl` | One `Card` per line |
| `revlog.jsonl` | One `RevlogEntry` per line |
| `media/<name>` | The media file, byte for byte (omitted when `includesMedia` is false) |

Rules:
- UTF-8 without BOM; JSON Lines = one JSON object per line, `\n` separated. JSON Lines lets the importer stream with bounded memory (NFR-PERF-006).
- Ids are JSON numbers (millisecond timestamps, below 2^53).
- `dailyStats`, `undo` and the derived note fields are not included; they are rebuilt on restore.
- **Versioning:** `formatVersion` is an integer. Adding optional fields does not change it; readers keep unknown fields (BR-063). Any other change increments it, and the importer contains a migration from every earlier version. A reader refuses a newer `formatVersion` (BACKUP_VERSION_UNSUPPORTED).
- JSON Schemas for `manifest.json`, `collection.json` and each line type are kept in the repository under `docs/backup-format/v<N>/` and are used by the tests.
- A deck-scoped file (FR-134, not in release 1, D-17) would use the same layout with `"scope": "deck"` and `"rootDeckId"`; `scope` is reserved for that.

### 8.6 Text formats (CSV/TSV)
Import (FR-022): separators comma, tab, semicolon, pipe, auto-detected or set by `#separator:`; quoted fields per RFC 4180; headers `#separator:`, `#html:`, `#tags column:`, `#notetype column:`, `#deck column:`, `#guid column:` as written by Anki's "Notes in Plain Text" export. Export (FR-023): TSV with the same headers, so Anki can import it.


### 8.7 Stock note types (created by FR-002)
| Name | Kind | Fields | Templates (front → back) |
|---|---|---|---|
| Basic | standard | Front, Back | Card 1: `{{Front}}` → `{{FrontSide}}<hr id=answer>{{Back}}` |
| Basic (and reversed card) | standard | Front, Back | Card 1 as above; Card 2: `{{Back}}` → `{{FrontSide}}<hr id=answer>{{Front}}` |
| Basic (optional reversed card) | standard | Front, Back, Add Reverse | Card 2 front: `{{#Add Reverse}}{{Back}}{{/Add Reverse}}` |
| Basic (type in the answer) | standard | Front, Back | `{{Front}}<br>{{type:Back}}` → `{{Front}}<hr id=answer>{{type:Back}}` |
| Cloze | cloze | Text, Back Extra | `{{cloze:Text}}` → `{{cloze:Text}}<br>{{Back Extra}}` |
Default CSS: `.card { font-family: arial; font-size: 20px; text-align: center; color: black; background-color: white; }` (+ `.cloze { font-weight: bold; color: blue; }` and the night-mode variant for Cloze).

### 8.8 Data lifecycle
- **Creation:** in the app, by CSV import or by restore. **Deletion:** deleting a note removes its cards; their review-log entries are kept so statistics stay correct `[PROPOSED]`.
- **Retention:** indefinite on the device. Backups per FR-117.
- **Wipe:** FR-124 deletes all three databases (`recall-<id>`, `recall-backups`, `recall-meta`) and the service-worker caches for user data.
- **Browser eviction:** mitigated by FR-007, FR-128 and the backup-file reminder (FR-118).

### 8.9 Migrations
- The IndexedDB version equals the app schema version. Store and index changes run in `onupgradeneeded`; data migrations that rewrite many records run afterwards in chunked transactions with progress, before the UI is shown (FR-114).
- Before an upgrade, the app opens the database at its current version, creates an automatic backup (FR-117), closes it, and only then opens it with the new version.
- An older app that finds a newer database gets a `VersionError` and shows "Please reload to update" (§13.4).

### 8.10 Illustrative sample data
*Illustrative only.*
```json
{"id":1734264000000,"guid":"f~3QkX)p.L","mid":1342697561,"mod":1734264000,"tags":["vocab::es"],"fields":["el perro","the dog"]}
{"id":1734264000001,"nid":1734264000000,"did":1,"ord":0,"mod":1734350400,"type":2,"queue":2,"due":812,"ivl":14,"factor":2500,"reps":6,"lapses":0,"left":0,"odue":0,"odid":0,"flags":0,"fsrs":{"s":15.2,"d":5.1,"dr":0.9,"lrt":1734350400}}
{"id":1734350400000,"cid":1734264000001,"ease":3,"ivl":14,"lastIvl":6,"factor":2500,"time":4210,"type":1}
```
(one line each from `notes.jsonl`, `cards.jsonl` and `revlog.jsonl`)

---

## 9. Interface Specifications

There is no HTTP API in R1. The interfaces are (a) file formats (§8.5 backup, §8.6 text), (b) the Worker RPC contract, (c) the card view contract and (d) the PWA platform integration.

### 9.1 Conventions
- RPC: `{id: string, method: string, params: object}` → `{id, ok: true, result} | {id, ok: false, error: {code, message, details?}}`.
- Error codes are UPPER_SNAKE (§9.5). All timestamps in the RPC are epoch ms numbers; Anki-specific encodings stay inside the Worker.
- Long operations stream progress events `{id, progress: {phase, done, total}}` and accept `cancel(id)`.

### 9.2 Worker RPC catalogue
| ID | Method | Params → Result | FR |
|---|---|---|---|
| API-001 | `collection.open` | `{}` → `{created: bool, stats}` | FR-001, FR-002 |
| API-002 | `collection.check` | `{}` → progress* → `{fixed: {orphanedCards, notesWithoutNotetype, cardsWithoutDeck, invalidDue, invalidOdue, fieldCounts, missingCards}, rebuilt: {notes, dailyStats}, durationMs}`; writer only; automatic backup first, not undoable (D-66) | FR-009 |
| API-003 | `decks.tree`, `decks.overview` | `{now?}` → `DeckNode[]` (id, name, label, dyn, collapsed, hasCards, children, counts {new, learn, review}); overview `{id, now?}` → `{id, name, desc, dyn, presetId, hasCards, counts}` (D-39, D-68) | FR-025, FR-033 |
| API-004 | `decks.create/rename/delete/reparent/setCollapsed/deleteInfo` | … → `Deck`; `deleteInfo {id}` → the cards a deletion removes, shown before confirming (D-39); `reparent` is a rename of the path | FR-026, FR-027, FR-028 |
| API-005 | `presets.list/get/save/clone/delete/assign/setFsrs` | `assign` `{presetId, deckIds[]}`; `setFsrs` `{enabled}` switches the collection-wide FSRS flag (`config.fsrs`); `save` validates per BR-040 and returns field errors as VALIDATION details | FR-029, FR-030 |
| API-006 | `notetypes.list/get/save/clone/delete` | … ; `save` returns `{schemaChanged, cardsAdded}` | FR-035…FR-043 |
| API-007 | `notes.add` | `{notetypeId, deckId, fields[], tags[]}` → `{noteId, cardIds[], duplicate: bool}` | FR-045, FR-048 |
| API-008 | `notes.update/delete/get/tags/renameTag` | `update` `{noteId, fields[], tags[]}` → `{cardIds[], cardsAdded, warnings[]}`; `delete` `{noteIds[]}`; `get` `{noteId}` → `{note, cardIds[]}`; `tags` `{prefix?, limit?}` → distinct tags for autocomplete; `renameTag` `{from, to}` renames a tag and its children | FR-049, FR-050 |
| API-009 | `media.add` | `{name, bytes}` → `{storedName}` | FR-052, FR-053 |
| API-010 | `media.check/deleteUnused` | `check {}` → `{missing: [{name, noteIds[]}], unused: [name]}`; `deleteUnused {names[]}` → `{deleted}` (only names still unused; automatic backup first); both writer only (D-66) | FR-054 |
| API-011 | `study.start` | `{deckId}` → `{sessionId, deckName, counts, card: RenderedCard \| null, waitUntil?}` (D-69); `study.next` `{sessionId}` → as API-012 | FR-068 |
| API-012 | `study.answer` | `{sessionId, cardId, rating: 1-4, timeMs}` → `{counts, next: RenderedCard \| null, waitUntil?}` | FR-070 |
| API-013 | `study.bury/suspend/flag/mark` | `{cardId \| noteId, bury?/suspend?/mark?: boolean (default true), flag?: 0…7}`; false reverses, flag 0 removes the flag (D-45) | FR-074…FR-076, FR-080 |
| API-014 | `undo` / `undo.peek` | `{}` → `{label, restoredCard?}` or null on an empty stack; `undo.peek` → `{label}` or null (D-44) | FR-077 |
| API-015 | `render.card` | `{cardId \| {noteDraft, ord}, side}` → `RenderedCard {html, css, classes, audio[], typeAnswer?}` | FR-056…FR-067 |
| API-016 | `search.run` | `{query, mode: cards \| notes, sort, offset, limit≤200}` → `{total \| null, rows[]}`; with `total: null` the same query with `limit: 0` returns the total once counted (D-44) | FR-096, FR-097 |
| API-017 | `browse.bulk`, `browse.today` | `browse.bulk {mode, action, ids? \| query?, args?}` → `{affected}`; actions are registered per file (setDeck, addTags, removeTags, suspend, unsuspend, bury, unbury, flag, delete, findReplace, reset, reposition, setDue); delete runs a pre-bulk backup first. `browse.today` → `{today, now}` (D-60) | FR-099, FR-094, FR-100 |
| API-018 | `import.inspect` | `{file: File}` → `{kind: 'backup' \| 'text', manifest?, preview?, detectedHeaders?, counts, warnings[]}` | FR-022, FR-133 |
| API-019 | `import.run` | `{file, options}` → progress* → `ImportReport` | FR-017, FR-018, FR-022, FR-133 |
| API-020 | `export.run` | `{kind: 'backup' \| 'text', scope, options}` → progress* → `{blob, fileName}` | FR-023, FR-132 |
| API-021 | `stats.get` | `{deckId?, range: 1m \| 3m \| 1y}` → `{scope: {deckId, deckIds}, range, day, today, forecast[], overdue, reviews[], heatmap[], counts, intervals[], ease[], difficulty[]}` (D-64) | FR-105…FR-110 |
| API-022 | `fsrs.computeStates` / `fsrs.optimize` | computeStates: `{presetId?}` → progress* → `{cards, fromHistory, fromSm2, none}` (D-37); optimize: `{presetId}` → progress* → `{params[], logLoss, defaultLogLoss, currentLogLoss, reviews}`, VALIDATION `{min, reviews}` below 400 reviews (D-65) | FR-086, FR-087 |
| API-023 | `backup.create/list/restore/download/status/markSaved` | … ; `markSaved` records a backup delivered by the export screen (D-44) | FR-117, FR-118 |
| API-024 | `settings.get/set` | `get {}` → `{settings: {theme: system \| light \| dark, language: auto \| en \| de, motivation: boolean (D-79, default true)}, options: {rollover, learnAheadMinutes, timeboxMinutes, showIntervals, showRemaining, fsrs}}`; `set {settings?, options?}` validates partial changes and returns the same shape; `fsrs` is read-only here (switch with `presets.setFsrs`); not undoable; `rollover` 0–23, `learnAheadMinutes` and `timeboxMinutes` 0–1440 (D-67) | FR-120…FR-125 |
| API-025 | `card.info` | `{cardId}` → `{card, note, deck, homeDeck?, revlog[], memoryState, retrievability, today}` (revlog newest first; memoryState and retrievability null without FSRS state; D-61) | FR-101 |
| API-026 | `collection.wipe` | `{}` → `{}` after every `recall-*` database and every cache except the precache are deleted; writer only; the page then clears its `recall.*` localStorage and sessionStorage entries and reloads (FR-124, §8.8, D-67) | FR-124 |
| API-027 | `motivation.today` | `{now}` → `{enabled, day, done: {learn, review, new}, remaining: {learn, review, new}, state: goal \| done \| nothingDue, streak: {current, best, restDays, paused}}` (BR-072, BR-073); `enabled: false` and nothing else when the switch is off, as for every motivation method (achievements: an empty list) | FR-138, FR-139 |
| API-028 | `motivation.session` | `{deckId, since}` → `{answers, timeMs, reviewAnswers, reviewCorrect, intervalGainDays, unlocked: [{id, at}]}` for the revlog entries with `id ≥ since` of cards whose home deck is in the deck subtree (BR-074); evaluates the achievements (BR-076) | FR-140, FR-143 |
| API-029 | `motivation.deck` / `motivation.forecast` | deck: `{deckId, now}` → `{new, learning, young, mature, suspended, maturedLast7Days}`; forecast: `{deckId?, now, days?: 30 (1–3650)}` → `{studied, today, inDays, days}` (expected remembered cards, BR-075) | FR-141, FR-142 |
| API-030 | `motivation.achievements` / `motivation.pause` | achievements: `{now}` → `[{id, unlockedAt \| null, progress?: {value, target}}]` (BR-076); pause: `{paused: boolean, now}` → the streak of API-027; both write `meta.settings` only in the writer tab | FR-139, FR-143 |

`RenderedCard`: `{cardId, side: 'front' | 'back', html, css, bodyClasses[], audio: string[], typeAnswer?: {expected?: string, comparison?: string}, nextIntervals?: [again, hard, good, easy] (labels)}`.

### 9.3 Card view contract
Input: `RenderedCard` (API-015). The card view sanitises `html` (BR-054), scopes `css` (BR-055), attaches both to its shadow root with the root classes `card cardN [nightMode night_mode] [mobile]`, replaces `[sound:…]` placeholders with app-controlled play buttons, and inserts the type-answer input where the template placed `{{type:…}}`, and (later, FR-137) the stroke-order component where it placed `{{strokes:…}}`. Output events (to the review screen): `typed(value)`, `audioPlayed(name)`, `contentRemoved(kinds[])` (for the FR-063 indicator). Key presses bubble to the app normally; while the type-answer input has focus, only Enter is handled by the app.

### 9.4 PWA platform integration
`manifest.webmanifest`: `name`, `short_name`, `start_url: "./"`, `scope: "./"` (relative, because GitHub Pages serves the app under `/learning/`, D-21), `display: "standalone"`, `theme_color` `#0f6b63` and `background_color` `#ffffff` (D-75), icons 192/512 + maskable, `file_handlers: [{action: "./import", accept: {"application/zip": [".rekal", ".recall"], "text/csv": [".csv"], "text/tab-separated-values": [".tsv"], "text/plain": [".txt"]}}]` (Chromium-only, FR-024). In `index.html`: `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`, `apple-touch-icon` links, `apple-mobile-web-app-capable` and `apple-mobile-web-app-status-bar-style` meta tags (FR-111, FR-129).

### 9.5 Error codes
| Code | Meaning | UI behaviour |
|---|---|---|
| IMPORT_CORRUPT | ZIP/JSON/CSV unreadable, or a backup checksum does not match | Error dialog; nothing changed |
| BACKUP_VERSION_UNSUPPORTED | Backup written by a newer app version (`formatVersion` too high) | "Update the app, then try again" |
| IMPORT_QUOTA / STORAGE_QUOTA | Quota exceeded | Rollback; storage help |
| DB_LOCKED_ELSEWHERE | Another tab holds the writer lock | "Take over" dialog |
| DB_VERSION_NEWER | The database was upgraded by a newer app version | "Please reload to update" |
| NOT_FOUND | Id unknown | Toast |
| CANCELLED | The user cancelled a long operation (§9.1) | Nothing changed; no error dialog |
| VALIDATION | Invalid input (details per field) | Inline errors |
| TEMPLATE_ERROR | Template could not be parsed | Shown in the card area, as Anki does |
| INTERNAL | Unexpected | Error toast + "copy diagnostics" |

---

## 10. User Interface and User Experience

### 10.1 Information architecture and navigation
Top-level navigation (desktop: left rail; mobile: bottom bar): **Decks** · **Add** · **Browse** · **Stats** · **More** (Note types, Import/Export, Backups, Settings, Help, About). Routing is client-side with URL paths (`/`, `/deck/:id`, `/study/:id`, `/add`, `/edit/:noteId`, `/browse?q=`, `/notetypes`, `/notetypes/:id`, `/options/:presetId`, `/stats`, `/import`, `/export`, `/settings`, `/backups`, `/help`, `/about`; D-32). Unknown paths show a not-found view. Deep links work offline (the SW serves `index.html` for navigation requests).

### 10.2 Screen inventory
| ID | Screen | Purpose | FR |
|---|---|---|---|
| SCR-001 | Deck list | Tree with counts; create deck; import entry; daily goal and streak (R1.1) | FR-025…FR-028, FR-138, FR-139 |
| SCR-002 | Add / Edit note | Note type, deck, field editors, tags, preview | FR-045…FR-053, FR-067 |
| SCR-003 | Deck overview | Counts, description, Study now, options; deck progress (R1.1) | FR-032, FR-033, FR-141 |
| SCR-004 | Review | Card view, reveal, rating buttons, menu (edit, bury, suspend, flag, info, undo) | FR-068…FR-082 |
| SCR-005 | Browser | Search bar, sidebar, virtual table, editor pane, bulk actions | FR-096…FR-104 |
| SCR-006 | Note types | List, add/clone, fields dialog | FR-035…FR-038 |
| SCR-007 | Template editor | Front/back/CSS tabs, live preview, template list | FR-039…FR-042 |
| SCR-008 | Deck options | Preset selector and sections: daily limits, new cards, lapses, display order, FSRS, burying, audio, timer, advanced | FR-029…FR-031, FR-084…FR-087 |
| SCR-009 | Statistics | Deck/collection scope; today, forecast, reviews, intervals, card counts; memory forecast and achievements (R1.1) | FR-105…FR-110, FR-142, FR-143 |
| SCR-010 | Import | File drop/picker; backup: contents and restore confirmation; CSV/TSV: preview and column mapping | FR-017, FR-018, FR-022, FR-024, FR-133 |
| SCR-011 | Import report | Counts, warnings, links to the imported cards | FR-017 |
| SCR-012 | Export | Backup file (with/without media) or TSV notes (scope, columns, HTML) | FR-023, FR-130, FR-132 |
| SCR-013 | Settings | Appearance, review, editor, storage, danger zone; motivation (R1.1) | FR-120…FR-125, FR-007, FR-008, FR-144 |
| SCR-014 | Backups | List, create, restore, download | FR-117, FR-118 |
| SCR-015 | Congratulations | Done for today; next due; session summary (R1.1) | FR-079, FR-140 |
| SCR-016 | Card info | History, state, memory state; a dialog of the Browser, no route (D-53) | FR-101 |
| SCR-017 | Help | Usage help; a placeholder until OQ-022 is answered (D-32) | — |
| SCR-018 | About | Licence, copyright and attribution notices, third-party licences, source link of the running build | FR-127 |

### 10.3 Key screen specification — SCR-004 Review
| Aspect | Specification |
|---|---|
| Layout | Full-height card view (scrolls if the card is taller); bottom bar: before reveal a single "Show answer" button; after reveal four buttons in a row (≥ 44×44 px touch targets), each with its interval label above (e.g. "<1m", "6m", "1d", "4d"). Top bar: deck name, remaining counts (new blue, learn red, review green, the current card's queue underlined), menu, undo. |
| Keyboard | Space/Enter reveal → then Space/Enter = Good; 1–4 ratings; `E` edit; `-` bury card; `=` bury note; `@` suspend card; `!` suspend note; Ctrl+1…7 flags, Alt+1…7 as the fallback (D-43); `R` replays audio (F5 stays with the browser); `I` card info; Ctrl/Cmd+Z undo; `Esc` back to overview. (Anki desktop key map `[PROPOSED]`.) |
| Touch | Tap the card to reveal; optional gestures (swipe) are Could. |
| States | Loading (skeleton for 150 ms or longer); waiting for learning cards ("Next card in 3 min" + countdown); error (save failed toast with retry); read-only (lock lost). |
| Type-in-answer | The input is an app element inside the card view (font-size ≥ 16 px on iOS); Enter reveals; the comparison is shown on the back. |
| A11y | The rating buttons are a labelled group; after reveal, focus moves to "Good"; the card view is a region labelled "Card"; counts are announced politely. |

### 10.4 Shared components
Deck tree item, count badges, field editor (contenteditable in a closed shadow root + HTML source toggle, sanitised on load and on save with the rich-text profile of D-51; templates are edited as plain text), tag input with autocomplete, search bar with syntax help, virtual table, confirm dialog (with typed confirmation for destructive operations), toast, progress dialog (cancellable), card view (also used for previews).

### 10.5 Forms and validation
- Deck names: non-empty, no leading/trailing spaces around `::`, unique (case-insensitive) → VALIDATION.
- Preset numbers: steps are positive numbers with the unit suffixes `s`, `m`, `h`, `d` (Anki syntax "1m 10m 1d"); limits 0…9999; ease ≥ 1.3; desired retention 0.70…0.99 (BR-040).
- Note: the first field must not be empty (Anki rule) → inline error; duplicate → warning only.

### 10.6 Empty, loading and error states
Empty collection → welcome card with "Import cards (CSV/TSV)", "Restore a backup" and "Create a deck". Empty deck → "No cards — add notes". Browser with no results → syntax hints. Storage not persistent → info banner (dismissible). IndexedDB unavailable → persistent red banner (§7.10, OQ-021).

### 10.7 Responsive behaviour
< 640 px: single column, bottom navigation, browser shows list → detail as separate views. 640–1023 px: compact navigation rail (icon above label, D-33). ≥ 1024 px: full navigation rail (icon beside label); browser three-pane (sidebar, table, editor).

### 10.8 Theming
Light/dark via CSS custom properties; cards get `nightMode night_mode` classes in dark mode, as Anki does, so deck authors' night-mode CSS works.


### 10.9 iOS / iPadOS specifics (D-04)
- Layout honours safe-area insets; the rating bar sits above the home indicator (FR-129).
- Touch targets ≥ 44×44 pt; no hover-only controls; double-tap zoom disabled on the card view controls (`touch-action: manipulation`).
- iPad with a hardware keyboard: all shortcuts in §10.3 work; split view down to 320 px wide.
- Install guidance banner (FR-128) on the deck list when not standalone.
- Export uses the share sheet (FR-130); import uses the Files picker (FR-131).

---

## 11. Application State and Business Logic

### 11.1 Card state machine
```mermaid
stateDiagram-v2
  [*] --> New: note added / card generated
  New --> Learning: Again/Hard/Good (steps remain)
  New --> Review: Easy, or Good on the last step (graduate)
  Learning --> Learning: Again/Hard/Good (steps remain)
  Learning --> Review: graduate
  Review --> Review: Hard/Good/Easy
  Review --> Relearning: Again (relearn steps exist)
  Review --> Review: Again (no relearn steps; ivl reduced)
  Relearning --> Relearning: Again/Hard/Good (steps remain)
  Relearning --> Review: graduate
  state "Queue overlays" as Q {
    Suspended
    Buried
  }
  New --> Q
  Learning --> Q
  Review --> Q
  Q --> New: unsuspend/unbury (restores the queue from type)
```
`type` holds the state (0–3). `queue` holds the overlay (−3/−2/−1) or the active queue (0–4). Restoring a queue: type 0 → 0; type 1/3 → 1 if `due` > 1 000 000 000 (epoch seconds) else 3; type 2 → 2.

### 11.2 Business rules

The rules below are the reference for Recall (D-11). They follow Anki's published behaviour where that was easy to specify; differences from Anki are allowed. Every rule is covered by a scenario table in the tests (§14).

#### 11.2.1 Time
- **BR-010 Day number.** `today` = the number of days between the collection's creation day and the current *scheduler day*. A scheduler day starts at `rollover` o'clock local time. Implementation: `schedDay(t) = floor((localSeconds(t) − rollover·3600) / 86400)`; `today = schedDay(now) − schedDay(crt)`. Here `localSeconds` applies the device's current UTC offset (`localOffset`). Must match Anki for DST transitions (TC-034) `[ASSUMPTION AS-011]`.
- **BR-011 Rollover during a session.** When `today` changes, the session rebuilds its queue before showing the next card (WF-04 runs first).
- **BR-012 Learn-ahead.** When no other card is available, intraday learning cards with `due ≤ now + collapseTime` may be shown.

#### 11.2.2 Queue building (v3)
- **BR-020 Selection.** A session for deck D includes the cards in D and all of its descendants where `queue ∈ {0,1,2,3}` and: queue 1: `due ≤ now + collapseTime`; queue 2/3: `due ≤ today`; queue 0: within the new limit.
- **BR-021 Limits.** The new and review limits of D *and each ancestor* cap the count. A child's own limits apply to its cards. The effective limit = the min over the path minus what was studied today (`newToday`/`revToday` of each deck). Review limits also cap new cards unless the preset says "new cards ignore review limit". Intraday learning cards are not limited. Interday learning cards count against the review limit.
- **BR-022 Order (defaults).** 1) intraday learning cards when due; 2) interday learning, mixed with reviews; 3) reviews sorted by due date then random; 4) new cards mixed with reviews (spread evenly). Other options per §11.2.6.
- **BR-023** New cards are gathered by deck order then position (`due`), unless the preset specifies otherwise.
- **BR-024** Siblings (same `nid`) are not shown on the same day if the bury options are on (BR-026); never show the same card twice in a row unless it is the only one left.
- **BR-025** Counts shown on SCR-001/004 are computed with the same functions as the queue (a single implementation).
- **BR-026 Sibling burying.** After answering, siblings in the new/review/interday-learning queues are set to queue −2 for the rest of the day, according to `new.bury`, `rev.bury`, `buryInterdayLearning`.

#### 11.2.3 SM-2 answers (modelled on Anki v3)
Notation: `steps` = `new.delays` (learning) or `lapse.delays` (relearning), in minutes; `ease` = factor/1000; `fct` = `rev.ivlFct`; `elapsed` = `today − (due − ivl)` for review cards; `daysLate = max(0, today − due)`.

- **BR-030 Learning/relearning step answers**
  | Answer | Result |
  |---|---|
  | Again | Go to step 0; due = now + steps[0] |
  | Hard | Stay on the current step. Delay: on the first step = (steps[0] + steps[1]) / 2 if there are 2+ steps, else min(steps[0]·1.5, steps[0] + 1 day); on later steps = the current step |
  | Good | Next step if one remains (due = now + steps[next]); else graduate |
  | Easy | Graduate immediately with the easy interval |
  Steps of ≥ 1 day (1440 min) put the card into queue 3 with `due` = day number. Graduation from learning: `ivl` = `new.ints[0]` (Good) or `new.ints[1]` (Easy); `factor` = `new.initialFactor`; type = queue = 2; `due` = today + ivl. Graduation from relearning: `ivl` = the lapse interval (BR-033), Easy: lapse interval + 1 `[ASSUMPTION]`.
- **BR-031 Review answers**
  - Hard: `ivlHard = ivl · hardFactor · fct`, at least `ivl + 1` (when hardFactor > 1); ease −0.15.
  - Good: `ivlGood = (ivl + daysLate/2) · ease · fct`, at least `ivlHard + 1`; ease unchanged.
  - Easy: `ivlEasy = (ivl + daysLate) · ease · easyBonus · fct`, at least `ivlGood + 1`; ease +0.15.
  - All: rounded, then capped at `rev.maxIvl`, then fuzz (BR-034); minimum 1.
  - Early reviews (filtered decks, `due > today`) use the elapsed days instead of `ivl`, per Anki's early-review rules `[ASSUMPTION]`.
- **BR-032 Ease floor.** ease ≥ 1.30 (factor ≥ 1300).
- **BR-033 Lapse (Again on review).** lapses += 1; ease −0.20; `lapseIvl = max(lapse.minInt, round(ivl · lapse.mult))`, capped at maxIvl. If `lapse.delays` is non-empty → type 3, queue 1 (or 3), step 0; `ivl` := lapseIvl (applied on graduation). Else → stays in review with `due = today + lapseIvl`.
- **BR-034 Fuzz.** Only for intervals ≥ 2.5 days after the minimum constraints. The fuzz range grows with the interval (Anki v3: 2.5–7 d ±15 %, 7–20 d ±10 %, > 20 d ±5 %, at least ±1 day) `[ASSUMPTION]`. The random value is deterministic per (card id, reps), so the label on the button equals the applied interval. The fuzzed interval stays within [minimum, maxIvl] and is greater than the Hard/Good result where the ordering requires it.
- **BR-035 Leech.** When `lapses ≥ leechFails` and `(lapses − leechFails) % ceil(leechFails/2) == 0` → add the tag `leech` to the note; if `leechAction` = 0 also suspend the card. Notify with a toast.
- **BR-036 Revlog.** One row per answer: `type` = 0 (learning), 1 (review), 2 (relearning), 3 (filtered early review/cram); `ivl` and `lastIvl` in days or as −seconds for intraday steps; `factor` after the answer; `time` capped at `maxTaken`·1000.

#### 11.2.4 FSRS (reference: ts-fsrs for the pinned FSRS version, ADR-007)
- **BR-037 Memory state.** Each reviewed card has stability S (days) and difficulty D ∈ [1, 10], stored in `cards.data` (`s`, `d`), with `dr` (desired retention used) and `lrt` (last review time).
- **BR-038 Formulas (FSRS-6, parameters w0…w20):**
  - Retrievability: `R(t,S) = (1 + F·t/S)^C` where `C = −w20` and `F = 0.9^(1/C) − 1`.
  - Next interval: `I = S/F · (r^(1/C) − 1)` where r = desired retention; rounded, ≥ 1, ≤ maxIvl, then fuzz (BR-034).
  - Initial: `S0(G) = w[G−1]`; `D0(G) = w4 − e^(w5·(G−1)) + 1`, clamped to [1, 10].
  - Difficulty: `ΔD = −w6·(G−3)`; `D' = D + ΔD·(10−D)/9`; `D'' = w7·D0(4) + (1−w7)·D'`, clamped.
  - Success (G ≥ 2): `S' = S·(e^w8 · (11−D) · S^(−w9) · (e^(w10·(1−R)) − 1) · h · b + 1)`, where h = w15 if Hard else 1, b = w16 if Easy else 1.
  - Lapse (G = 1): `S' = min(S / e^(w17·w18), w11 · D^(−w12) · ((S+1)^w13 − 1) · e^(w14·(1−R)))`, at least 0.001 (D-36).
  - Same-day (short-term) review: `S' = S · f` with `f = e^(w17·(G−3+w18)) · S^(−w19)`; for G ≥ 2 (Hard, Good, Easy) `f` is at least 1, so a same-day success never lowers stability (D-36).
- **BR-039 FSRS and steps.** Learning/relearning steps continue to work as in BR-030 (Anki semantics). Graduating and review intervals come from BR-038. Ease is not used; `factor` keeps the last SM-2 ease so that switching FSRS off again works. When FSRS is switched on, the memory states of existing cards are computed from their revlog (FR-086). Cards without a usable history get the state derived from SM-2 fields, as Anki does `[ASSUMPTION]`.
- **BR-040 Option validation.** Steps: 1–20 entries, each > 0 and ≤ 365 d. Desired retention 0.70–0.99. maxIvl 1–36500. initialFactor ≥ 1300. hardFactor 1.0–2.0 (Anki permits 0.5–1.3 but it is unusual — warn only). FSRS parameters: the exact count for the version (19 or 21), each finite; otherwise "use default parameters".

#### 11.2.5 Notes and cards
- **BR-050 Card generation (standard).** For template i, a card exists if rendering the front with the note's fields yields non-empty content after removing HTML/whitespace and comparing it against the rendering with all fields empty. Generation runs on add, on edit (adds only) and when a template is added. Deck: template `did` override if set, else the target deck.
- **BR-051 Card generation (cloze).** One card per distinct N in `{{cN::…}}` across all fields referenced by `{{cloze:Field}}` (N ≥ 1, `ord` = N−1). Notes with no cloze → error "no cloze found" (an add is refused; an edit warns).
- **BR-052 Sort field.** `sfld` = the HTML-stripped value of field `sortf`; numeric strings are stored as numbers (Anki behaviour) `[ASSUMPTION]`.
- **BR-053 HTML stripping** (for `sfld`, `csum`, search "nc"): remove tags, decode entities, replace media references with their file names, trim.
- **BR-054 Card sanitisation** (D-07, ADR-006). Before display, the rendered card HTML passes an allowlist sanitiser (DOMPurify, fixed configuration under test). It removes: `script`, `iframe`, `frame`, `object`, `embed`, `applet`, `form`, `base`, `meta`, `link`, `template`, SVG elements per BR-056, all `on*` attributes, `srcdoc`, and URLs with schemes other than relative names, `data:` (images/fonts only) and `blob:`. It keeps formatting, tables, lists, `img`, `audio`, `video`, `ruby`, `details`, `style` elements and `style`/`class` attributes. Relative media names are rewritten to `<app base>media/<encoded name>` (on GitHub Pages `/learning/media/…`, D-21); `http(s)` URLs are replaced by a placeholder (NFR-PRIV-002). The sanitiser returns the kinds of removed content (for FR-063). The stored data is never modified.
- **BR-055 Card CSS scoping.** The note type CSS (and `<style>` elements in the card) are rewritten before they are attached to the shadow root: selectors `html`, `body` and `:root` → the card root element (which carries `card`, `cardN`, `nightMode`, …); `.card` stays valid; `@import` rules are removed; relative `url(...)` → `<app base>media/…`; remote `url(...)` removed; `@font-face` rules are moved to a document-level stylesheet with media URLs. The card root has `contain: layout paint` and `isolation: isolate`, so fixed or absolutely positioned content and z-index cannot cover the app UI.
- **BR-056 SVG content** (D-19). *Inline SVG* in fields and templates is kept by the sanitiser with: the elements `svg`, `g`, `defs`, `symbol`, `use`, `path`, `line`, `polyline`, `polygon`, `rect`, `circle`, `ellipse`, `text`, `tspan`, `title`, `desc`, `clipPath`, `mask`, `linearGradient`, `radialGradient`, `stop`, `marker`, `pattern`, `style`; presentation attributes (`d`, `fill`, `stroke*`, `transform`, `viewBox`, `opacity`, `class`, `style`, `id`, …); CSS animations and transitions (e.g. `stroke-dasharray`/`stroke-dashoffset` with `animation-delay` per stroke for stroke-by-stroke playback). Removed: `script`, `foreignObject`, SMIL (`animate`, `animateMotion`, `animateTransform`, `set`), event handlers, and any `href`/`xlink:href` that is not a fragment reference within the same card (`#id`); `image` elements only with a relative media name. Ids inside inline SVG are scoped by the shadow root. *SVG media files* (`<img src="x.svg">`) are cleaned with the same rule when stored (FR-136); browsers do not run scripts in SVG loaded as an image, and CSS animations in it still play.

#### 11.2.6 Display order options (v3), subset for R1
| Option | Values in R1 | Default |
|---|---|---|
| New gather order | deck, ascending position, random notes, random cards | deck |
| New sort order | gathered order, card template then gathered, random | gathered order |
| New/review mix | mix, new after reviews, new before reviews | mix |
| Interday-learning/review mix | mix, after, before | mix |
| Review sort order | due date then random, due date then deck, ascending intervals, descending intervals, relative overdueness (FSRS: retrievability ascending) | due date then random |

#### 11.2.7 Import/export rules
- **BR-060** Records created by a CSV import get new ids (FR-006) and new guids. A `#guid column` value that matches an existing note updates that note (if the policy allows), as Anki does.
- **BR-061 csum** = the first 8 hex characters of SHA-1(BR-053(first field)) parsed as an unsigned 32-bit integer.
- **BR-062** New cards added by the app get `due = config.nextPos` (then incremented once per note: all new cards of one note share the position, and cards added later to an existing note take the next one, D-54); cards created by a CSV import get consecutive positions in file order (one per note, D-42).
- **BR-063** Unknown fields in records read from a backup of the same `formatVersion` (stored under `extra`) are preserved and written back unchanged.
- **BR-064** TSV export writes one line per note: the fields (HTML kept or stripped per option; media references kept as file names), then tags, optionally guid, note type and deck columns, with matching `#` headers (§8.6). No scheduling information.
- **BR-065 Backup validation.** A backup is accepted only if: it is a ZIP with `manifest.json`; `format` = `recall-backup`; `formatVersion` ≤ the app's supported version; every entry listed in `files` exists with the stated size and SHA-256; no entry name contains `..`, a leading `/` or a backslash; total uncompressed size ≤ the available quota; every record passes the JSON Schema of its version; all references resolve (cards → notes → note types, cards → decks, decks → presets). Records from an older `formatVersion` are migrated while reading.
- **BR-066 Atomic restore.** A restore writes into a new database `recall-<timestamp>`. Only after BR-065 and the integrity check pass does the app write the pointer `recall-meta.pointer.active` to the new database name (one small transaction), then delete the old database. At startup, any `recall-*` database that is not the active one and is not `recall-backups` or `recall-meta` is an unfinished restore and is deleted. Clarifications (D-34): only the instance that holds the writer lock deletes leftovers, so a second tab starting during a restore never deletes the restore target; a read-only instance only reads the pointer and never creates or deletes a database. If the pointer is missing while `recall-*` collections exist, the newest of them (by name) is adopted as active and written to the pointer, and nothing is deleted at that start (NFR-AVAIL-003). If the browser cannot list databases (`indexedDB.databases()` unavailable), the cleanup is skipped.

#### 11.2.8 Search and statistics on IndexedDB (ADR-012)
- **BR-070 Search execution.** 1. Parse the query into an AST (FR-097). 2. Pick the most selective index-backed condition among `deck:` (`cards.sched` prefix over the deck and its subdecks), `tag:` (`notes.tags`), `note:` (`notes.mid`), `is:`/`prop:due` (`cards.queueDue`), `flag:` (`cards.flags`), `nid:`/`cid:` (keys); with none, scan the primary store in key order. 3. Evaluate the full AST in JavaScript on each candidate. Text conditions use `Note.searchText` = the HTML-stripped (BR-053), NFC-normalised, lower-cased fields joined by `\u001f`, computed when a note is written. 4. Stream results: return the first page as soon as it is full, then keep counting in the background and send the total. 5. Sorting by a non-indexed column requires the full candidate set; it is collected as ids plus sort keys only.
- **BR-071 Daily aggregates.** Each answer increments `dailyStats[today, did]` in the same transaction (count, time, type, again, young/mature correct, introduced; a card is mature when its interval before the answer is ≥ 21 days `[PROPOSED]`). Undo applies the inverse. After a restore, CSV import of history (not in R1) or "Check collection", the aggregates are rebuilt from the revlog. The "Today" panel, reviews per day, calendar heatmap and true retention read the aggregates; the forecast and the interval/ease distributions read the `cards` store through its indexes.
- **BR-072 Daily goal.** `today` is the BR-010 day. Done today, summed over every deck's `dailyStats[today, did]`: learn = `byType[0] + byType[2]`, review = `byType[1] + byType[3]`, new = `introduced`. Remaining: the learning, review and new counts of the top-level decks of the deck tree at `now`, with their daily limits (as SCR-001 shows them). Each dot's share is `done / (done + remaining)`, 1 when both are 0. State: `done` when every remaining count is 0 and something was done; `nothingDue` when everything is 0; `goal` otherwise. Nothing is stored.
- **BR-073 Streak.** A day *counts* when the sum over decks of `dailyStats[day].count` is > 0 (D-80a; `count` holds answers only, ease 1–4, so manual entries of types 4 and 5 never count). A pause (`meta.settings.motivationPauses: [{from, to?}]` in day numbers, `from` inclusive, `to` exclusive (the day of resuming), open while paused) starts on the day it is asked for; resuming on or before its first day removes it. Inside a pause, a day that does not count is skipped: it neither breaks the run nor uses a rest day. A day that counts counts as always, also inside a pause, and can earn a rest day (D-82). Walking forward through the days from the first counted day: a counted day adds 1 to the run; every 7th counted day of a run earns a rest day, at most 2 banked (D-80e); a day that does not count uses a banked rest day if there is one (the run keeps its length) and otherwise ends the run (the bank is emptied). Today never ends a run: if it does not count yet, the current streak is the run up to yesterday. `best` is the longest run so far. Pure function of the counted days, the pauses and today.
- **BR-074 Session summary.** Entries: the revlog entries with `id ≥ since` whose card's home deck (`odid \|\| did`) is in the deck subtree; manual entries (types 4, 5) are skipped. `answers` = their number, `timeMs` = the sum of `time`; `reviewAnswers` = entries of type 1, `reviewCorrect` = those with ease > 1 (the summary shows retention only from 5 review answers). Interval gain per card = `max(0, last.ivl − max(0, first.lastIvl))` over the card's first and last entry of the session, counted only when `last.ivl > 0` (negative intervals are learning steps in seconds); `intervalGainDays` = the sum. Undone answers are gone from the revlog, so they do not count.
- **BR-075 Memory forecast.** Cards of the scope with `type ≠ 0` and `queue ≠ −1` (not new, also when buried, and not suspended) are *studied*. For each, the retrievability after `t` days: with an FSRS memory state `R = (1 + F·t/S)^C` with `S = fsrs.s`, `C = −w[20]` of the card's preset (0.5 when absent) and `F = 0.9^(1/C) − 1`; without one, `S = max(ivl, 1)` and `C = −0.5`. `t` = days since the last review (`today − (due − ivl)` for review cards, 0 for learning cards, never negative) plus the horizon. Expected remembered = round(Σ R) for horizon 0 (`today`) and `days` (default 30, D-80d). One pass over the scope's cards; no revlog read.
- **BR-076 Achievements.** Ids and conditions: `firstMature` (≥ 1 mature card: type 2 with ivl ≥ 21), `mature100`, `mature1000` (≥ 100 / ≥ 1000 mature cards, suspended excluded), `streak7`, `streak30` (best streak ≥ 7 / ≥ 30, BR-073), `firstImport` (a successful `import.run`), `firstBackupFile` (a backup file delivered, `backup.markSaved`). Evaluated by API-028 and API-030 and after `import.run` and `backup.markSaved` (an after-call hook, D-44); an unlock is stored once as `meta.settings.achievements[id] = epoch ms` and never removed, also when its condition stops holding. Only the writer tab writes; with the switch off nothing is evaluated or written.

### 11.3 Undo
Every user command produces an inverse operation set (row snapshots before the change) stored in the `undo` store within the same transaction. Undo applies the inverse in one transaction and deletes the inserted revlog/notes/cards. The stack is limited to 30 entries and cleared on import, on note type structure changes, and on restore `[PROPOSED]`.

### 11.4 Concurrency
A single writer: the Worker in the tab that holds the Web Lock `recall-db-writer`. Other tabs get read-only access via their own worker that rejects writes, or simply show a takeover screen (developer discretion). Takeover: the new tab requests the lock with `steal: true`; the old tab receives a notification via `BroadcastChannel`, flushes, and goes read-only.

### 11.5 Offline behaviour
The whole product is offline-first: there are no network-dependent features in R1. The service worker uses a cache-first strategy for versioned assets and network-first with a cache fallback for `index.html`.

### 11.6 Background jobs
| Job | Trigger | Thread |
|---|---|---|
| Rollover (WF-04) | App focus / every minute while open | Worker |
| Auto backup (WF-05) | Timer + events | Worker |
| FSRS state computation and optimisation | User action | Worker (chunked, cancellable) |
| Media garbage check | User action | Worker |

### 11.7 Error recovery
On startup the active database is opened. On failure (`UnknownError`, `InvalidStateError`, quota errors) or when the integrity check (FR-009) finds damage that cannot be repaired automatically, the app offers: restore the latest backup from `recall-backups`, restore a backup file, or save whatever can still be read as a backup file. It never deletes or overwrites the damaged database automatically (NFR-AVAIL-003).

---

## 12. Security and Authorization

### 12.1 Threat model (STRIDE, condensed)
| Asset | Threat | Vector | Mitigation | Control |
|---|---|---|---|---|
| Collection data, app UI | Script execution or UI spoofing by malicious deck content | `<script>`, `on*` handlers, `javascript:` URLs, CSS overlays in templates or fields of a shared deck | Scripts never run (D-07): allowlist sanitiser (BR-054), CSP without `'unsafe-inline'` scripts as a second layer, CSS scoping and containment (BR-055) | SEC-001, SEC-003 **Mandatory** |
| User privacy | Tracking via remote images or fonts in cards | `<img src="https://tracker">`, CSS `url()` | Remote URLs removed (BR-054/055) and blocked by the CSP (NFR-PRIV-002) | SEC-004 **Mandatory** |
| App data | Script execution through a media file opened as a page | A card links to `x.svg` or `x.html` in media; the user opens it | Media served with a sandbox CSP and `nosniff` (FR-135); SVG files cleaned when stored (FR-136, BR-056) | SEC-008 **Mandatory** |
| App integrity | XSS in app UI via deck names, tags, field previews | Rendering untrusted strings | The UI renders text only (no `innerHTML` with collection data outside the card view); deck descriptions sanitised with DOMPurify (D-39); the field editor sanitises with a DOMPurify rich-text profile inside a closed shadow root (D-51) | SEC-002 **Mandatory** |
| Device | DoS / resource exhaustion by crafted files | ZIP bombs, huge JSON lines or CSV rows, deep nesting | Decompressed-size limit (configurable, default 4 GB or the quota), entry-count limit, streaming, Worker isolation; maximum line length 16 MB, abort on a mismatch between the declared and the actual size (BR-065) | SEC-005 **Mandatory** |
| Device | Path traversal / key injection via media names | `../../x` or control characters in backup entry names | Entry names validated (BR-065); media names normalised (FR-053); media are keyed by name in IndexedDB, never used as paths | SEC-006 **Mandatory** |
| App delivery | Supply chain / CDN compromise | Modified JS | Strict CSP, SRI where applicable, pinned dependencies with a lockfile, `npm audit` in CI, no runtime third-party origins | SEC-007 **Mandatory** |
| Data | Loss | Eviction, corruption | FR-007, FR-117 (backups in a separate database), FR-118 reminders, BR-066 atomic restore, NFR-AVAIL-003 | **Mandatory** |
| Data at rest | Disclosure on a shared device | Another person uses the unlocked device | Accepted: no app lock or encryption (D-25); the device lock (Face ID / passcode) is the protection | — |

### 12.2 Authentication and authorization
None: personal single-user app without accounts (D-08); the device and browser profile are the security boundary. ROLE-learner has full rights.

### 12.3 Content-Security-Policy (app shell)
`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self' blob: data:; connect-src 'self'; frame-src 'none'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; manifest-src 'self'`. Delivered as an HTTP header where the host allows it, otherwise as a `<meta http-equiv>` tag in `index.html`. `style-src 'unsafe-inline'` is needed for card CSS and is acceptable because no script can run. `connect-src 'self'` is limited to loading the app's own files (NFR-PRIV-001).

### 12.4 Secrets, encryption, audit
No secrets in R1. HTTPS is required (PWA). At-rest encryption is left to the OS/browser `[CONFIRMED D-25]`. Audit trail: the revlog is the domain audit; app errors are logged locally in a ring buffer (no remote logging).

---

## 13. Deployment and Infrastructure

### 13.1 Environments
| Env | Purpose | Hosting |
|---|---|---|
| dev | Local Vite dev server (HTTPS for service-worker testing) | Developer machine |
| preview | Review builds | Until release 1 every merge to main is deployed to prod (D-31), so the owner tests merged work on real devices. No per-branch previews on GitHub Pages: CI uploads the built site as an artifact for every pull request; the reviewer runs it with `vite preview` (HTTPS) or on a device via the local network |
| prod | Public app | GitHub Pages: `https://lane4swim.github.io/learning/` `[CONFIRMED D-21]` |

### 13.2 Hosting requirements
GitHub Pages `[CONFIRMED D-21]`: HTTPS by default; the site is a project page under `/learning/`, so the Vite `base`, the manifest `start_url`/`scope`, the service-worker scope and all asset URLs are relative to that path. GitHub Pages cannot set custom HTTP headers: the CSP is delivered as a `<meta http-equiv>` tag (§12.3), and caching (`max-age=600` on every file) is handled by the service worker, which precaches hashed assets and checks `sw.js` for updates on every start. Deep links on a first visit are served by a `404.html` that is a copy of `index.html`. No cross-origin isolation headers (COOP/COEP) are needed. The host serves only static files (incl. the optional stroke-data packs, D-29) and stores no user data (D-06). The deployed commit must exist in the public repository github.com/lane4swim/learning (FR-127, D-10).

### 13.3 CI/CD
Stages: install (lockfile) → lint + type-check → unit tests (Node) → specification scenario tests (scheduler, template, search) and backup fixture tests → build → E2E (Playwright: Chromium, Firefox, WebKit) → Lighthouse report (performance, accessibility, best practices; a separate job run through `npx`, outside the lockfile; non-blocking until score budgets are set, D-70) → licence check (all dependencies AGPL-compatible, ADR-008) → deploy to GitHub Pages with the official Pages actions (every merge to main until release 1, release tags only afterwards, D-31; the build commit is embedded for FR-127). Before each release: the real-device iOS checklist TC-073…TC-075. Quality gates: all tests green, coverage thresholds (NFR-MAINT-001), bundle budget (NFR-PERF-005).

### 13.4 Logging, monitoring, backup, rollback
No server-side monitoring in R1 (no analytics, NFR-PRIV-001). Rollback = redeploy the previous static build. Clients update through the SW flow. Data migrations are forward-only, so a client-side downgrade is guarded: an older app version refuses to open a DB with a newer `appSchemaVersion` and shows "Please reload to update".

```mermaid
flowchart LR
  Dev[Git push] --> CI[CI: test, build, E2E] --> Host[(Static host/CDN)]
  Host -->|HTTPS| Browser[Browser: SW cache + IndexedDB]
```

---

## 14. Testing and Quality Assurance

### 14.1 Strategy
| Level | Scope | Tooling `[CONFIRMED D-30]` |
|---|---|---|
| Unit | Scheduler, template engine, search parser and planner, csum/guid/fuzz, CSV parser, backup reader/writer | Vitest under Node |
| Specification scenarios | Tables of input → expected output written from §11 (and ts-fsrs reference values for FSRS) | Vitest, table-driven |
| Backup compatibility | Backups of every released `formatVersion` restore; CSV/TSV from Anki's plain-text export imports; TSV export imports into Anki | Fixture files committed per version (DS-01); TSV into Anki checked manually per release |
| Integration | Worker + IndexedDB (fake-indexeddb under Node; real engines in Playwright); backup round trips; restore failure paths | Vitest / Playwright |
| E2E | User journeys, offline, multi-tab, update flow | Playwright, 3 engines |
| Performance | NFR-PERF, especially search and statistics on IndexedDB (ADR-012) | Playwright traces on the reference data set and on a real iPhone |
| Security | Sanitiser, CSP, CSS containment, malicious backups and CSV files | Playwright + crafted fixtures (DS-05) |
| A11y | WCAG checks | axe-core + manual screen reader pass |
| Real device (iOS) | iPhone and iPad, Safari and home-screen app: install, storage, backup and CSV import, share-sheet export, audio, layout | Manual checklist per release (Playwright WebKit does not replace it, IOS-12) |

### 14.2 Test data
| ID | Data set | Content |
|---|---|---|
| DS-01 | Format fixtures | One backup per released `formatVersion`; CSV/TSV samples incl. Anki "Notes in Plain Text" exports with all `#` headers |
| DS-02 | Medium realistic collection | 5k notes, 3 presets, subdecks, mixed states, 50k revlog (generated, stored as a backup) |
| DS-03 | Content corpus | Note types and notes with real-world HTML/CSS, cloze, media and scripts, hand-made or converted from public decks with compatible licences; stored as backups |
| DS-04 | FSRS histories | Synthetic review logs (≥ 10k reviews per profile, several profiles) generated by a simulator from known FSRS parameters, committed with the generator script and seed `[CONFIRMED D-26]` |
| DS-05 | Malicious | ZIP bomb, path-traversal entry names, oversized JSON lines, tampered checksums, script/tracker templates |
| DS-06 | Large collection | 100k notes / 200k cards / 2M revlog for performance tests (generated) |

### 14.3 Test cases (catalogue)
| ID | Title | Covers | Type |
|---|---|---|---|
| TC-001 | Store layout matches §8.4 (stores, keys, indexes) | FR-001 | Unit |
| TC-005 | Answer survives a tab kill | FR-003, NFR-AVAIL-002 | E2E |
| TC-008 | Check collection repairs the fixture and rebuilds derived data | FR-009 | Integration |
| TC-020…TC-024 | SM-2 learning, graduation, review Hard/Good/Easy, lapse, relearning (scenario table) | BR-030…BR-033 | Spec scenario |
| TC-025 | Ease floor, maxIvl cap, ivlFct | BR-031, BR-032 | Unit |
| TC-026 | Fuzz range and determinism | BR-034, FR-088 | Unit |
| TC-027 | Leech tagging/suspension | BR-035 | Unit |
| TC-028…TC-031 | FSRS initial, success, lapse, same-day (scenario table, ts-fsrs values) | BR-037…BR-039 | Spec scenario |
| TC-032 | Deck counts with nested limits per BR-021 scenario table | BR-020, BR-021 | Spec scenario |
| TC-033 | Learn-ahead behaviour | BR-012, FR-073 | Unit |
| TC-034 | Day number across rollover and DST | BR-010 | Unit |
| TC-040 | Round trip Anki → Recall → Anki *(deferred, EP-11)* | BO-02 | — |
| TC-041 | FSRS memory state survives a backup round trip | FR-085 | Integration |
| TC-042…TC-045 | Anki package import cases *(deferred, EP-11)* | FR-010…FR-015 | — |
| TC-046 | Cancelled CSV import or restore leaves the collection unchanged | FR-018, BR-066 | Integration |
| TC-047 | CSV import with headers | FR-022 | Integration |
| TC-048 | Filtered deck preserved and emptied *(deferred, EP-11)* | FR-034 | — |
| TC-049 | Backup round trip: backup → restore on an empty profile → deep-equal records and identical media SHA-256 | FR-132, FR-133, BO-06 | Integration |
| TC-050 | Card generation on template add / conditional front | BR-050 | Unit |
| TC-051 | Every DS-01 backup fixture (each `formatVersion`) restores and passes the integrity check | NFR-COMP-005, BR-065 | Integration |
| TC-052 | Tampered or truncated backups (checksum, missing entry, bad JSON line, dangling reference) are rejected; the collection is unchanged | BR-065, SEC-005 | Integration |
| TC-053 | Restore interrupted (tab killed) before and after the pointer switch: the app starts with a consistent collection and removes the leftover database | BR-066 | E2E |
| TC-054 | Search plan and results: index-backed and text queries on DS-06 meet NFR-PERF-003 | BR-070, NFR-PERF-003 | Perf |
| TC-055 | Daily aggregates equal a recomputation from the revlog after random answer/undo/delete sequences (property test) | BR-071 | Unit |
| TC-060 | Template engine specification suite | FR-056 | Spec scenario |
| TC-061 | Filters | FR-057 | Unit |
| TC-062 | Cloze rendering incl. nested and hints | FR-058, BR-051 | Spec scenario |
| TC-063 | Type-answer comparison | FR-059 | Unit |
| TC-070 | Offline cold start and study | FR-112 | E2E |
| TC-071 | Update flow does not interrupt a review | FR-113 | E2E |
| TC-072 | Second tab, lock takeover | FR-116 | E2E |
| TC-073 | iOS: install via Add to Home Screen, standalone launch, safe areas, offline study, data still present after 8 days unused (installed) | FR-111, FR-128, FR-129, IOS-01 | Real device |
| TC-074 | iOS: restore a `.rekal` backup and import a CSV from the Files app; save a backup via the share sheet to Files and restore it on a second device | FR-130, FR-131, FR-132, FR-133 | Real device |
| TC-075 | iOS: audio autoplay after reveal/answer, play button when no gesture, media via SW with `Range` | FR-060, IOS-05, IOS-07 | Real device |
| TC-080…TC-082 | Performance budgets incl. statistics on DS-06 | NFR-PERF-001…007 | Perf |
| TC-090 | Card with `<script>`, `on*` handlers, `javascript:` links, SVG script, `<iframe>`, `<meta refresh>`: nothing executes or navigates; indicator shown; stored note unchanged; CSP violation reports show no executed script | FR-063, BR-054, SEC-001 | Security |
| TC-091 | ZIP bomb / traversal entry names in backups rejected | SEC-005, SEC-006 | Security |
| TC-092 | Card CSS fidelity and containment: `body`/`html` selectors, `.card`, night mode, `@font-face`, `position: fixed` overlay stays inside the card area; screenshots of DS-03 decks compared with approved visual baselines | FR-062, BR-055, ADR-006 | E2E (visual) |
| TC-093 | No network request leaves the origin during a full study session with DS-03 decks that contain remote images | NFR-PRIV-001/002 | E2E |
| TC-094 | A card links to an SVG and an HTML media file containing scripts; opening them shows no script execution, no access to IndexedDB, and the response headers of FR-135 | FR-135, SEC-008 | Security |
| TC-095 | Inline SVG with a CSS stroke animation renders and animates; `script`, `foreignObject`, SMIL and external `href` are removed | BR-056 | E2E (visual) |
| TC-096 | An SVG with scripts and event handlers added via the editor, CSV import and backup restore is stored cleaned and reported | FR-136 | Integration |
| TC-097 | Stroke-order component: correct stroke sequence, next/previous/replay, keyboard and touch *(later release)* | FR-137 | E2E |
| TC-100 | Search syntax table: query → expected card ids on DS-02 | FR-097 | Spec scenario |
| TC-101…TC-250 | Package tests of the implementation plan (catalogue in `docs/implementation-plan.md` §6.2, adopted as spec test cases; titles and levels as in the current plan version, e.g. TC-125 is E2E since plan v1.2) | per package | per package |
| TC-251 | Daily goal: done and remaining per queue, shares, the three states (BR-072) on fixed aggregates and deck counts | FR-138, BR-072 | Unit |
| TC-252 | Streak: runs, rest days earned every 7th day and capped at 2, rest day use, run end, today not breaking, pauses skipping only days without answers (D-82), best (BR-073); property test against a day-by-day simulation | FR-139, BR-073 | Unit |
| TC-253 | Session summary and achievements: interval gain per card, retention, manual entries skipped; achievement conditions and once-only unlocks (BR-074, BR-076) | FR-140, FR-143, BR-074, BR-076 | Unit |
| TC-254 | motivation.* RPC on a seeded collection: today, session, deck, achievements and pause give the expected figures; unlocks written once to `meta.settings` and only in the writer tab; switch off → nothing evaluated or written; after-call hook on import.run and backup.markSaved | FR-138…FR-144, API-027…API-030 | Integration |
| TC-255 | Memory forecast: retrievability equal to the FSRS-6 curve for cards with a memory state and to the fallback for SM-2 cards; suspended and new cards excluded; no revlog read (BR-075) | FR-142, BR-075 | Unit / Integration |
| TC-256 | Journey: study a deck to the end; the header dots and the goal line fill, the summary shows answers and memory strengthened, the streak counts; Settings switch off hides everything; pause and resume | US-018, FR-138…FR-140, FR-144 | E2E |
| TC-257 | Deck progress, memory forecast and achievements panels render with text alternatives; axe clean in light and dark; reduced motion has no animation | FR-141…FR-143, NFR-A11Y | E2E |
| TC-258 | Performance: motivation.today ≤ the deck list's `decks.tree` time on the same machine + 100 ms, and motivation.forecast ≤ 2 s, for DS-06 (200k cards, 2M revlog) (D-81); the motivation code is not in the initial bundle beyond the goal line | NFR-PERF-005 | Perf |

---

## 15. Implementation Plan

### 15.1 Phases
The detailed plan is `docs/implementation-plan.md` v1.0 with `docs/plan.json` (validated: dependencies, write sets, coverage). This chapter summarises it; the plan holds the tests, acceptance criteria and write sets per package.

| Phase | Goal | Packages | Exit criteria |
|---|---|---|---|
| P0 Foundations | Toolchain, PWA shell, worker, data model, UI state | IU-001…IU-006, IU-033 | CI green; the empty app is live, installable and offline-capable; TC-001, TC-070 (shell), TC-072 green |
| P1 Study MVP | Import CSV, study, back up and restore | IU-010, IU-012…IU-017, IU-020…IU-025, IU-030…IU-032, IU-034, IU-035, IU-037, IU-040 | TC-020…TC-034, TC-041, TC-046, TC-047, TC-049, TC-051…TC-055, TC-060…TC-063 and the study journey green |
| P2 Authoring | Notes, note types, deck options, browser | IU-041…IU-047 | US-003, US-006, US-008…US-012 accepted |
| P3 Release 1 | Statistics, backups UI, settings, verification | IU-038, IU-039, IU-048…IU-052 | All Must TCs green on C-04 browsers; real-device checklist; v1.0.0 tagged |
| R1.1 Motivation | Daily goal, streak, session summary, progress, forecast, achievements (EP-12, D-79) | IU-053…IU-055 | TC-251…TC-258 green; US-018 accepted by the owner |
| R2 / later | Stroke order (IU-036), Anki packages (EP-11, IU-011), image occlusion | — | `[DEFERRED D-14]`; after release 1 (D-18) |
**Implementation model** `[CONFIRMED D-24]`: AI coding agents (Claude Code) implement one work package (IU) per session on its own branch and open a pull request; the product owner reviews and merges. Each IU therefore gets an implementation prompt (pattern in §15.6), generated against the current spec version. No target date was set, so timelines are not estimated.

### 15.2 Epics
EP-01 Platform & PWA shell · EP-02 Storage & data model (IndexedDB) · EP-03 CSV/TSV & JSON backups · EP-04 Template rendering · EP-05 Scheduling & study · EP-06 Notes, note types & media · EP-07 Browser & search · EP-08 Statistics · EP-09 Backup UI, settings, hardening · EP-10 Sync *(withdrawn, D-06)* · EP-11 Anki package import/export `[DEFERRED D-14]` (FR-010…FR-016, FR-019…FR-021, FR-034, FR-065, BO-01, BO-02; Appendix F). · EP-12 Motivation (release 1.1, D-79)

### 15.3 Critical path
IU-001 → IU-002 → IU-003 → IU-006 → IU-021 → IU-023 → IU-024 → IU-025 → IU-022 → IU-042 → IU-046 → IU-047 → IU-050 → IU-051 (size-weighted, from the plan validator). The scheduler chain IU-021 → IU-023 → IU-024 → IU-025 → IU-022 is the longest stretch of P1.

### 15.4 Implementation units (summary)
| IU | Title | Phase | Primary FRs | Depends on | Status |
|---|---|---|---|---|---|
| IU-001 | Toolchain, CI and test harness | P0 | — | — | Done (PR #2) |
| IU-002 | DB worker, RPC and writer lock | P0 | FR-003, FR-007, FR-116 | IU-001 | Done (PR #4) |
| IU-003 | Collection schema, record types, ids and migrations | P0 | FR-001, FR-004, FR-006, FR-114 | IU-002 | Done (PR #5) |
| IU-004 | PWA shell: manifest, service worker, CSP, offline | P0 | FR-111, FR-112, FR-113 | IU-001 | Done (PR #6) |
| IU-005 | App frame: navigation, routing, i18n, theme tokens | P0 | FR-121 | IU-001 | Done (PR #7) |
| IU-006 | Derived note fields and stock collection content | P0 | FR-002 | IU-003 | Done (PR #9) |
| IU-010 | CSV/TSV import and TSV export (worker) | P1 | FR-022, FR-017, FR-018 | IU-030, IU-002 | Done (PR #29) |
| IU-011 | Anki package import/export | later | FR-010…FR-016, FR-019…FR-021 | — | Deferred (EP-11) |
| IU-012 | Backup writer and backup format v1 | P1 | FR-132 | IU-006 | Done (PR #21) |
| IU-013 | Import screen: CSV mapping and backup restore | P1 | FR-024, FR-131, FR-017, FR-018, FR-022, FR-133 | IU-010, IU-016, IU-033 | Done (PR #37) |
| IU-014 | Automatic backups and retention | P1 | FR-117, FR-118 | IU-016 | Done (PR #36) |
| IU-015 | Test data generators DS-02 and DS-06 | P1 | — | IU-016 | Done (PR #34) |
| IU-016 | Backup validation and atomic restore | P1 | FR-133, FR-017, FR-018 | IU-012, IU-035, IU-037 | Done (PR #28) |
| IU-017 | Export screen and file delivery | P1 | FR-130, FR-132 | IU-012, IU-010, IU-033 | Done (PR #35) |
| IU-020 | Day number, rollover and queue builder | P1 | FR-089, FR-090, FR-093 | IU-006 | Done (PR #17) |
| IU-021 | SM-2 answer function, fuzz, leech and revlog | P1 | FR-083, FR-088 | IU-006 | Done (PR #13) |
| IU-022 | Review screen and congratulations | P1 | FR-069, FR-072, FR-079 | IU-024, IU-025, IU-031, IU-040, IU-013 | Done (PR #40) |
| IU-023 | FSRS scheduling, memory state and synthetic histories | P1 | FR-084, FR-085, FR-086 | IU-021 | Done (PR #15) |
| IU-024 | Study session service: start, answer, waiting, leech | P1 | FR-068, FR-070, FR-071, FR-073, FR-081 | IU-020, IU-023, IU-030, IU-035 | Done (PR #27) |
| IU-025 | Card actions and undo | P1 | FR-074, FR-075, FR-077 | IU-024 | Done (PR #33) |
| IU-030 | Template engine, cloze, card generation and render service | P1 | FR-056, FR-057, FR-058 | IU-006 | Done (PR #19) |
| IU-031 | Card view: sanitiser, CSS scoping, Shadow DOM, audio, type-answer | P1 | FR-059, FR-060, FR-062, FR-063 | IU-030 (contract), IU-037, IU-005 | Done (PR #30) |
| IU-032 | iOS install guidance, safe areas and About screen | P1 | FR-127, FR-128, FR-129 | IU-005, IU-004 | Done (PR #22) |
| IU-033 | UI state foundation: RPC client, toasts, lock and update banners | P0 | FR-113, FR-116 | IU-002, IU-004, IU-005 | Done (PR #11) |
| IU-034 | Search engine: parser, index planner, streaming executor | P1 | FR-096, FR-097, FR-102 | IU-015, IU-020 | Done (PR #38) |
| IU-035 | Daily statistics aggregates | P1 | — | IU-006 | Done (PR #18) |
| IU-036 | Stroke-order component {{strokes:…}} | later | — | IU-031 | Blocked |
| IU-037 | Media store and service-worker media route | P1 | FR-053, FR-061, FR-135, FR-136 | IU-006, IU-004 | Done (PR #20) |
| IU-038 | MathJax rendering | P3 | — | IU-031 | Done (PR #54) |
| IU-039 | FSRS parameter optimiser | P3 | — | IU-045 | Done (PR #56) |
| IU-040 | Deck list, deck overview and deck management | P1 | FR-025, FR-026, FR-033 | IU-020, IU-033 | Done (PR #25) |
| IU-041 | Notes service: add, update, delete, tags, duplicates | P2 | FR-048, FR-049, FR-050, FR-051 | IU-030, IU-025 | Done (PR #43) |
| IU-042 | Add/Edit note screen, field editor, media and preview | P2 | FR-045, FR-046, FR-052, FR-067, FR-078 | IU-041, IU-031, IU-022 | Done (PR #46) |
| IU-043 | Note type service: fields, templates, CSS | P2 | FR-035, FR-036, FR-037, FR-039, FR-040 | IU-041 | Done (PR #45) |
| IU-044 | Note types and template editor screens | P2 | FR-040 | IU-043, IU-031 | Done (PR #48) |
| IU-045 | Deck options: presets service and screen | P2 | FR-029, FR-030 | IU-023, IU-040 | Done (PR #44) |
| IU-046 | Browser: search, list and bulk actions | P2 | FR-096, FR-099, FR-102 | IU-034, IU-042, IU-014 | Done (PR #49) |
| IU-047 | Browser extras: card info, find and replace, reset and reposition | P2 | — | IU-046 | Done (PR #50) |
| IU-048 | Statistics service and screen | P3 | FR-105, FR-106, FR-110 | IU-035, IU-024, IU-005 | Done (PR #55) |
| IU-049 | Backups screen, check collection and check media | P3 | FR-117, FR-118 | IU-014, IU-017 | Done (PR #57) |
| IU-050 | Release 1 verification: journeys, performance, privacy, accessibility | P3 | — | IU-022, IU-032, IU-038, IU-039, IU-044, IU-045, IU-047, IU-048, IU-049, IU-052 | Ready |
| IU-051 | Release 1 readiness: real devices, name, tag deploy | P3 | — | IU-050 | Blocked |
| IU-052 | Settings screen, collection options and wipe | P3 | FR-120, FR-121, FR-122, FR-124, FR-007 | IU-033, IU-006 | Done (PR #58) |
| IU-053 | Motivation core: rules and motivation.* service | R1.1 | FR-138…FR-144 (logic), BR-072…BR-076 | IU-035, IU-048, IU-052 | Done (PR #94) |
| IU-054 | Daily goal, streak and session summary UI | R1.1 | FR-138, FR-139, FR-140, FR-144 | IU-053, D-78 (PR #92) | Ready |
| IU-055 | Deck progress, memory forecast and achievements UI | R1.1 | FR-141, FR-142, FR-143 | IU-053, IU-054 | Ready |

IU numbers are stable; v0.10 split the earlier IU-001, IU-012, IU-022 and IU-031 and added new numbers instead of renumbering.

### 15.5 Definition of Ready / Done
DoR: objective, boundaries and completion criterion defined; referenced IDs `[CONFIRMED]`; no blocking `[OPEN]`. DoD: listed TCs automated and green; lint/type-check clean; no changes outside the declared modules; scenario tables and format fixtures are changed only together with the spec; the change log entry is written; the work is delivered as one pull request per IU with the implementation report (what was done, tests, deviations, open points) in its description, reviewed and merged by the product owner (D-24).

### 15.6 Implementation prompt pattern (example IU-021; the full pattern and the IU-001 prompt are in the plan, Appendix B)
> You implement **IU-021** of "Recall SRS", spec **v0.10** (`docs/specification.md`). Authoritative: §11.2.3 (BR-030…BR-036), §8.4.2 (`Card`, `RevlogEntry` records), Appendix F.2.3 (preset keys), §7.12 (constraints). Build `src/domain/scheduler/sm2/` (facade `answer.ts`) as a pure function `answer(card, rating, ctx) → {card, revlog}` with `ctx = {now, today, preset, collectionConf, fuzzSeed}`. Make TC-020…TC-027 pass using the scenario tables in `tests/scenarios/sched/`. Do not touch the UI or the storage modules. Write the code anew from this specification (D-11, ADR-008); do not try to reproduce Anki behaviour that the BR text does not state. If a scenario contradicts the BR text, **stop and report** the case. Do not change the scenario or the rule.

---

## 16. Risks, Assumptions, and Open Questions

### 16.1 Risks
| ID | Risk | P | I | Mitigation |
|---|---|---|---|---|
| RISK-001 | Users expect sync between devices, which is excluded (D-06) | M | M | Accepted. State it clearly in the app; make the file round trip easy (share sheet, FR-130) |
| RISK-002 | When EP-11 starts, Anki's format has changed or the Anki-style model misses something needed for a faithful mapping | M | M | Model keeps Anki field meanings (§8.4.2); unknown fields preserved; Appendix F verified at EP-11 start |
| RISK-003 | Users notice scheduling or rendering differences from Anki | M | L | Accepted (D-11); differences are documented in the release notes when known |
| RISK-004 | Browser storage eviction or limits (especially iOS Safari) | M | H | persist(), backups, export reminders, quota display |
| RISK-005 | Malicious shared decks | M | H | No script execution (D-07), sanitiser + CSP (ADR-006), TC-090 |
| RISK-006 | Licence and trademark: AGPL obligations not met (missing source offer, incompatible dependency); use of the "Anki" name | M | H | FR-127, CI licence check; product name without "Anki", described as "compatible with Anki" |
| RISK-007 | Large media collections exceed quota or memory during import/export | M | M | Streaming ZIP and JSON Lines, per-file processing, quota pre-check, backups without media by default (FR-117) |
| RISK-008 | Decks whose templates rely on JavaScript (e.g. randomised or interactive cards) do not work | H | L | Accepted (D-07); indicator FR-063 explains why |
| RISK-009 | iOS deletes the data of users who never install the app to the home screen | M | H | FR-128 install guidance, FR-007, backups and export reminders |
| RISK-010 | iOS terminates the app during a large import/export because of memory | M | M | Streaming, NFR-PERF-006, TC on a real device with the largest DS-03 deck |
| RISK-011 | A sanitiser bypass in DOMPurify | L | M | CSP blocks inline script anyway; dependency updates; TC-090 regression suite |
| RISK-012 | Search and statistics on IndexedDB are too slow on iPhones for large collections | M | M | ADR-012; spikes first in IU-034/IU-035 on DS-06 and a real device; fallback: in-memory text index (ADR-012 alternative) |
| RISK-013 | WebKit IndexedDB quirks (transaction auto-commit, past bugs) cause lost or partial writes | M | H | Repository rules §8.4.3; integration tests on WebKit and real devices; backups in a separate database; atomic restore (BR-066) |
| RISK-014 | Existing Anki users cannot bring their review history in release 1 | H | M | Accepted (D-14). Notes move via Anki's plain-text export → CSV/TSV import; EP-11 planned (OQ-017) |
| RISK-015 | A later app version cannot restore old backups | L | H | `formatVersion` policy with migrations; fixtures per version (TC-051, NFR-COMP-005) |
| RISK-016 | Stroke data packs are large (several MB each) and carry licence duties (KanjiVG: CC BY-SA 3.0; Make Me a Hanzi: Arphic Public License / LGPL) | M | L | Optional per-language download (D-29), not in the offline app bundle; attribution on the About screen (FR-127); licence review before IU-036 |
| RISK-017 | No established open stroke-order dataset for Korean hangul with a suitable licence | M | L | OQ-020; fallback: generate hangul stroke data from jamo stroke definitions, or ship Japanese and Chinese first |

### 16.2 Assumptions
| ID | Assumption | Validation |
|---|---|---|
| AS-001 | Single user, personal use; no accounts | Confirmed as D-08 (v0.2) |
| AS-002 | Static hosting only; no backend | Confirmed as D-06 (v0.2) |
| AS-003 | Browser matrix as C-04 (iOS itself is confirmed; the minimum iOS 17 and the other browsers are assumed) | Product owner |
| AS-004 | Target collection size ≤ 200k cards, ≤ 2 GB media | Product owner |
| AS-005 | Reference Anki version for EP-11 = the latest stable release when EP-11 starts | Pin at EP-11 start |
| AS-006 | The "Check collection" scope in FR-009 is sufficient | IU review |
| AS-007 | The FSRS optimiser can run acceptably in JavaScript on mobile | Spike |
| AS-008 | Backup retention matches Anki defaults | Product owner |
| AS-009 | The Anki format details in Appendix F are correct | Only for EP-11 (deferred); no longer blocking |
| AS-010 | *(withdrawn in v0.6: keeping the review log of deleted cards is now a Recall rule, §8.8)* | — |
| AS-011 | The day-number rule in BR-010 handles DST transitions acceptably | TC-034 |
| AS-012 | *(withdrawn in v0.3: exact Anki behaviour not required, D-11)* | — |
| AS-013 | *(withdrawn in v0.3: ts-fsrs is the FSRS reference, ADR-007)* | — |

### 16.3 Open questions
| ID | Question | Impacts | Priority | Blocking |
|---|---|---|---|---|
| OQ-001 | Who approves the spec and the releases? | Process | — | Answered: the product owner (D-28) |
| OQ-002 | Product name and branding | §1, manifest, About | — | Answered: Rekal (D-72) |
| OQ-003 | Licence of Recall | ADR-008, IU-011 | — | Answered: AGPL (D-05) |
| OQ-004 | Hosting target | §13 | — | Answered: GitHub Pages (D-21) |
| OQ-005 | Is sync required? | R2 | — | Answered: no server, no sync (D-06) |
| OQ-006 | Must iOS Safari be supported in R1? | ADR-009, C-04 | — | Answered: yes (D-04) |
| OQ-007 | Should template JavaScript be supported? | FR-063 | — | Answered: no (D-07) |
| OQ-008 | Reference device for the performance NFRs | §6.1 | — | Answered: iPhone 12-class, iOS 17+ (D-22) |
| OQ-009 | UI framework | ADR-004 | — | Answered: Preact + Signals (D-12) |
| OQ-010 | UI languages | FR-121 | — | Answered: English and German (D-23) |
| OQ-011 | Any analytics or crash reporting? | NFR-PRIV-001 | — | Answered by D-06: none (please object if you want opt-in crash reports) |
| OQ-012 | Passphrase lock or encryption at rest? | §12 | — | Answered: no (D-25) |
| OQ-013 | Source of FSRS test data | DS-04 | — | Answered: synthetic (D-26) |
| OQ-014 | Who implements it, and when? | §15 | — | Answered: AI agents, product owner reviews; no target date (D-24) |
| OQ-015 | Minimum iOS version | C-04, ADR-009 | — | Answered: iOS 17 (D-09) |
| OQ-016 | Public source repository for FR-127 | FR-127, §13 | — | Answered: github.com/lane4swim/learning (D-10) |
| OQ-017 | When should Anki package import/export (EP-11) be scheduled? | EP-11 | — | Answered: after release 1, no date yet (D-18) |
| OQ-018 | Is the deck-scoped export/merge (FR-134) needed in release 1? | FR-134 | — | Answered: no (D-17) |
| OQ-019 | Stroke order: which scripts and which data source? | FR-137 | — | Answered: Japanese, Chinese, Korean; optional data packs (D-29) |
| OQ-020 | Which stroke-order data source (and licence) to use for Korean hangul? | FR-137, RISK-017 | Low | Only IU-036 (after release 1) |
| OQ-021 | When IndexedDB is unavailable (some private-browsing modes), keep the in-memory fallback of §7.10, or show only the red banner and offer a backup? | §7.10, §10.6 | Low | No (no package implements the fallback until answered) |
| OQ-022 | What should the Help screen (SCR-017, D-32) contain, and which package writes it? | §10.2, SCR-017 | Low | No (the placeholder ships until answered) |

### 16.4 Implementation blockers
Blocked units: IU-036 (stroke order, after release 1) by OQ-020. IU-051 (release readiness) is no longer blocked: OQ-002 is answered (D-72). No other open item blocks an implementation unit. AS-009 only concerns EP-11 (deferred).

---

## 17. Glossary and References

### 17.1 Domain terms
| Term | Definition |
|---|---|
| Collection | The user's complete data set (one IndexedDB database incl. media) |
| Note | One fact, made of field values; produces 1..n cards |
| Card | One question/answer pair generated from a note by a template; the unit of scheduling |
| Note type | The definition of fields, card templates and CSS (Anki "model") |
| Deck | A named container of cards, hierarchical via `::` |
| Preset | Deck options group (Anki "deck config", `dconf`) |
| Learning steps | Short intervals (minutes/hours) before graduation |
| Graduate | Move from learning to review |
| Lapse | A review answered "Again" |
| Leech | A card that lapsed often |
| Ease / factor | SM-2 multiplier per card |
| Stability (S) | FSRS: days until retrievability drops to 90 % |
| Difficulty (D) | FSRS: 1–10 inherent difficulty |
| Retrievability (R) | FSRS: probability of recall at time t |
| Desired retention | FSRS target R at review time |
| Bury / Suspend | Hide until tomorrow / hide until manually unsuspended |
| Filtered deck | A temporary deck built from a search (`dyn` = 1) |
| Rollover | The hour at which a new scheduler day starts |
| usn | Anki's update sequence number for sync; not stored by Recall |
| Revlog | Review log; one row per answer |
| Stroke order | The order and direction in which the strokes of a character are written; shown stroke by stroke (FR-137) |
| Backup file | A `.rekal` ZIP (`.recall` before D-74) with JSON and JSON Lines entries and media (§8.5) |
| JSON Lines | A text format with one JSON object per line, which can be read as a stream |

### 17.2 Acronyms
SRS spaced repetition system · PWA progressive web app · SPA single-page app · IDB IndexedDB · SW service worker · FSRS Free Spaced Repetition Scheduler · SM-2 SuperMemo 2 algorithm · CSP Content Security Policy · WASM WebAssembly.

### 17.3 References
- Anki source code (AGPL-3.0-or-later; reused or ported under ADR-008): github.com/ankitects/anki (for EP-11) — `rslib/src/storage/`, `rslib/src/import_export/`, `proto/anki/`.
- Anki manual: docs.ankiweb.net (deck options, searching, templates, FSRS).
- FSRS algorithm documentation and reference implementations: github.com/open-spaced-repetition (fsrs4anki wiki "The Algorithm", ts-fsrs).
- Anki database structure (community wiki): github.com/ankidroid/Anki-Android/wiki/Database-Structure.
- W3C/WHATWG: Indexed Database API 3.0, Web App Manifest, Service Workers, Web Locks API, Storage API, Web Share API.
- JSON Lines (jsonlines.org); RFC 4180 (CSV).
- WCAG 2.2.

---

## Appendix A — Traceability (excerpt)
| BO | FR | US | Screen/API | Entity | TC | IU |
|---|---|---|---|---|---|---|
| BO-01 | FR-010…FR-016 | US-002 | — | — | TC-040…TC-045 | EP-11 *(deferred)* |
| BO-02 | FR-019…FR-021 | US-013 | — | — | TC-040 | EP-11 *(deferred)* |
| BO-03 | FR-111…FR-116 | US-001 | SW, manifest | — | TC-070…TC-072 | IU-001, IU-002 |
| BO-04 | FR-083…FR-093 | US-005, US-012 | SCR-004, API-011/012 | Card, Revlog, DeckConfig | TC-020…TC-034 | IU-020…IU-023 |
| BO-05 | FR-070 | US-005 | API-012 | Card | TC-080 | IU-021, IU-022 |
| BO-06 | FR-117, FR-118, FR-132, FR-133 | US-014, US-017 | SCR-010/012/014, API-018…020/023 | all | TC-041, TC-049, TC-051…TC-053 | IU-012 |
| — (R1.1, D-79) | FR-138…FR-144 | US-018 | SCR-001/003/009/013/015, API-027…API-030 | ENT-Settings | TC-251…TC-258 | IU-053…IU-055 |

## Appendix B — ADR log
ADR-001…ADR-012 (§7.11). Written out in full: ADR-002, ADR-006, ADR-008, ADR-010, ADR-011, ADR-012. Withdrawn: ADR-005, ADR-009 (v0.6).

## Appendix C — Quality report (v0.11)
| Severity | Finding | Resolution |
|---|---|---|
| Major | Most functional requirements and all NFR targets are still `[PROPOSED]`; the platform-level decisions are now confirmed (D-01…D-08) | Product owner review of §1.8 scope and §3 priorities |
| Major | Search and statistics performance on IndexedDB is unproven on iPhones (RISK-012) | Spikes at the start of IU-034 and IU-035 on DS-06 and a real device |
| Minor | The product name was a placeholder (OQ-002) | Answered: Rekal (D-72) |
| Minor | The backup JSON Schemas (§8.5) are referenced but not yet written | Part of IU-012 |
| Minor | 37 Must requirements had no acceptance criterion of their own | Covered by package ACs and TC-101…TC-243 (plan §6) |
| Minor | P2/P3 packages are compact in plan v1.0 | Refine to full detail in plan v1.1 after P1 |
| Minor | The fidelity of the Shadow DOM renderer against real decks is unproven | Spike with DS-03 during IU-031 (TC-092); fall back to option A of ADR-006 if needed |
| Minor | Screen specs exist only for SCR-004 in full form | Add SCR-001/002/005/008 in v0.2 |
| Improvement | Add a wireframe set for the mobile layouts | v0.2 |

**Verdict (v0.11):** P0 packages IU-001…IU-005 are implemented and deployed; no new finding. The owner decisions and confirmed interpretations from implementation are recorded as D-32…D-34.

**Verdict (v0.10):** implementation plan v1.0 exists; P0 and P1 are ready to start. Earlier verdict (v0.6): with Anki packages deferred, no Critical finding remains and no open question blocks an implementation unit. The specification can be implemented in phase order (P0 → P1). The biggest technical risk is search/statistics performance on IndexedDB, which IU-034/IU-035 test first.


## Appendix F — Anki format reference (for the deferred epic EP-11)

This appendix keeps the Anki format description from v0.5 for EP-11 (Anki package import/export, D-14). Status: `[ASSUMPTION AS-009]` — to be verified against Anki's source and real packages when EP-11 starts. Exception: the JSON shapes in F.2 are **also Recall's own record shapes** for the collection config, decks, presets and note types (§8.4.2); for that purpose they are `[PROPOSED]` and need no verification.

### F.1 Anki schema 11 (SQLite) `[ASSUMPTION AS-009]`
```sql
CREATE TABLE col (
  id     integer PRIMARY KEY,  -- always 1
  crt    integer NOT NULL,     -- creation, epoch seconds, at the rollover hour of the creation day
  mod    integer NOT NULL,     -- last modified, epoch ms
  scm    integer NOT NULL,     -- schema modified, epoch ms (structure changes force full sync)
  ver    integer NOT NULL,     -- 11
  dty    integer NOT NULL,     -- unused, 0
  usn    integer NOT NULL,     -- update sequence number, 0 when never synced
  ls     integer NOT NULL,     -- last sync, epoch ms
  conf   text NOT NULL,        -- JSON, F.2.1
  models text NOT NULL,        -- JSON {id: notetype}, F.2.4
  decks  text NOT NULL,        -- JSON {id: deck}, F.2.2
  dconf  text NOT NULL,        -- JSON {id: preset}, F.2.3
  tags   text NOT NULL         -- JSON {tag: usn}
);
CREATE TABLE notes (
  id    integer PRIMARY KEY,   -- epoch ms at creation
  guid  text NOT NULL,         -- globally unique id (Anki: base91-encoded random 64 bit)
  mid   integer NOT NULL,      -- notetype id
  mod   integer NOT NULL,      -- epoch SECONDS
  usn   integer NOT NULL,      -- -1 = changed locally
  tags  text NOT NULL,         -- " tag1 tag2 " (space separated, leading/trailing space)
  flds  text NOT NULL,         -- field values joined by 0x1f
  sfld  integer NOT NULL,      -- sort field, HTML-stripped (text stored despite the affinity)
  csum  integer NOT NULL,      -- BR-061
  flags integer NOT NULL,      -- 0
  data  text NOT NULL          -- ""
);
CREATE TABLE cards (
  id     integer PRIMARY KEY,  -- epoch ms
  nid    integer NOT NULL,
  did    integer NOT NULL,
  ord    integer NOT NULL,     -- template index (standard) or cloze number - 1
  mod    integer NOT NULL,     -- epoch SECONDS
  usn    integer NOT NULL,
  type   integer NOT NULL,     -- 0 new, 1 learning, 2 review, 3 relearning
  queue  integer NOT NULL,     -- -3 user-buried, -2 sched-buried, -1 suspended, 0 new,
                               --  1 learning (intraday), 2 review, 3 interday learning, 4 preview
  due    integer NOT NULL,     -- new: position; queue 1: epoch seconds; queue 2/3: day number (BR-010)
  ivl    integer NOT NULL,     -- days (>0); negative = seconds (legacy learning)
  factor integer NOT NULL,     -- ease in permille (2500 = 250 %); 0 for new
  reps   integer NOT NULL,
  lapses integer NOT NULL,
  left   integer NOT NULL,     -- learning steps: remaining_today*1000 + remaining_total
  odue   integer NOT NULL,     -- original due (filtered decks), else 0
  odid   integer NOT NULL,     -- original deck (filtered decks), else 0
  flags  integer NOT NULL,     -- low 3 bits: flag 0-7
  data   text NOT NULL         -- JSON: {"pos":n, "s":stab, "d":diff, "dr":retention, "lrt":lastReviewSecs} (FSRS) or ""
);
CREATE TABLE revlog (
  id      integer PRIMARY KEY, -- epoch ms of the answer
  cid     integer NOT NULL,
  usn     integer NOT NULL,
  ease    integer NOT NULL,    -- 1 Again, 2 Hard, 3 Good, 4 Easy; 0 = manual entry
  ivl     integer NOT NULL,    -- new interval: days (>0) or -seconds
  lastIvl integer NOT NULL,    -- previous interval, same encoding
  factor  integer NOT NULL,    -- ease permille after the answer (SM-2); FSRS: difficulty-derived value as Anki writes it [ASSUMPTION AS-009]
  time    integer NOT NULL,    -- answer time ms (capped)
  type    integer NOT NULL     -- 0 learn, 1 review, 2 relearn, 3 filtered/cram, 4 manual, 5 rescheduled
);
CREATE TABLE graves (usn integer NOT NULL, oid integer NOT NULL, type integer NOT NULL); -- type 0 card, 1 note, 2 deck
CREATE INDEX ix_notes_usn   ON notes (usn);
CREATE INDEX ix_cards_usn   ON cards (usn);
CREATE INDEX ix_revlog_usn  ON revlog (usn);
CREATE INDEX ix_cards_nid   ON cards (nid);
CREATE INDEX ix_cards_sched ON cards (did, queue, due);
CREATE INDEX ix_revlog_cid  ON revlog (cid);
CREATE INDEX ix_notes_csum  ON notes (csum);
```

### F.2 JSON structures (schema 11)
Rule BR-063: every JSON object is read into a typed model **plus** an `extra` map holding unknown keys, which is written back unchanged.

#### F.2.1 `col.conf` (selection)
| Key | Type | Default | Meaning |
|---|---|---|---|
| `crt` | int | creation | Creation time, epoch seconds, at the rollover hour of the creation day (Anki stores it in the `col.crt` column, F.1; Recall keeps it in the config record, BR-010) |
| `curDeck` | int | 1 | Current deck |
| `activeDecks` | int[] | [1] | Legacy |
| `curModel` | int | stock Basic id | Note type preselected in Add |
| `nextPos` | int | 1 | Next new-card position (BR-062) |
| `sortType` / `sortBackwards` | string / bool | `"noteFld"` / false | Browser sort |
| `schedVer` | int | 2 | Scheduler version (v3 is flagged separately) |
| `sched2021` | bool | true | v3 scheduler enabled |
| `rollover` | int | 4 | Next-day-starts-at hour |
| `collapseTime` | int | 1200 | Learn-ahead limit, seconds |
| `timeLim` | int | 0 | Timebox, seconds |
| `estTimes`, `dueCounts` | bool | true | Show intervals / counts |
| `addToCur` | bool | true | Add to current deck |
| `dayLearnFirst` | bool | false | Interday learning before reviews |
| `newSpread` | int | 0 | 0 distribute, 1 last, 2 first (legacy; v3 uses preset mix options) |
| `fsrs` | bool | false | FSRS enabled collection-wide |
| `creationOffset`, `localOffset` | int | device | Minutes west of UTC (timezone handling) |

#### F.2.2 Deck (`col.decks[id]`)
Normal deck: `id`, `name` ("A::B"), `desc`, `dyn`=0, `conf` (preset id), `collapsed`, `browserCollapsed`, `extendNew`, `extendRev`, `newToday`/`revToday`/`lrnToday`/`timeToday` (each `[dayNumber, count]`), `mod`, `usn`, plus newer optional keys (`reviewLimit`, `newLimit`, `reviewLimitToday`, `newLimitToday`, `desiredRetention`) preserved via `extra`.
Filtered deck: `dyn`=1, `terms` (`[[search, limit, order]]`), `resched`, `delays`, `previewDelay`/`previewAgainSecs`… preserved.

#### F.2.3 Deck options preset (`col.dconf[id]`)
| Path | Default | Meaning |
|---|---|---|
| `new.delays` | [1, 10] | Learning steps, minutes |
| `new.ints` | [1, 4, 0] | [graduating ivl, easy ivl, unused] days |
| `new.initialFactor` | 2500 | Starting ease |
| `new.perDay` | 20 | New cards/day |
| `new.order` | 1 | 0 random, 1 due (insertion order) |
| `new.bury` | false | Bury new siblings |
| `rev.perDay` | 200 | Reviews/day |
| `rev.ease4` | 1.3 | Easy bonus |
| `rev.ivlFct` | 1.0 | Interval modifier |
| `rev.maxIvl` | 36500 | Maximum interval, days |
| `rev.hardFactor` | 1.2 | Hard interval multiplier |
| `rev.bury` | false | Bury review siblings |
| `lapse.delays` | [10] | Relearning steps, minutes |
| `lapse.mult` | 0.0 | New interval multiplier after a lapse |
| `lapse.minInt` | 1 | Minimum interval after a lapse |
| `lapse.leechFails` | 8 | Leech threshold |
| `lapse.leechAction` | 1 | 0 suspend, 1 tag only (Anki default: tag only) |
| `maxTaken` | 60 | Answer time cap, seconds |
| `timer` | 0 | Show timer |
| `autoplay` / `replayq` | true / true | Audio |
| `buryInterdayLearning` | false | Bury interday-learning siblings |
| `newMix`, `interdayLearningMix`, `newSortOrder`, `newGatherPriority`, `reviewOrder` | (v3 enums) | §11.2.6 |
| `fsrsParams6` / `fsrsParams5` / `fsrsWeights` | [] | FSRS parameters (version-specific key names, AS-009) |
| `desiredRetention` | 0.9 | FSRS target retention |
| `ignoreRevlogsBeforeDate`, `historicalRetention`, `paramSearch` | — | Preserved |

#### F.2.4 Note type (`col.models[id]`)
`id`, `name`, `type` (0 standard, 1 cloze), `mod`, `usn`, `sortf` (sort field index), `did` (last deck used), `css`, `latexPre`, `latexPost`, `latexsvg`, `req` (legacy card-generation cache, recomputed on export), `tags`, `vers`, `originalStockKind`/`originalId` (preserved),
`flds[]`: `name`, `ord`, `sticky`, `rtl`, `font`, `size`, `media` (legacy), `description`, `plainText`, `collapsed`, `excludeFromSearch`;
`tmpls[]`: `name`, `ord`, `qfmt`, `afmt`, `bqfmt`, `bafmt`, `did` (deck override or null), `bfont`, `bsize`.

#### F.2.5 Schema 18 (read-only, import) `[ASSUMPTION AS-009]`
Tables `notetypes(id, name, mtime_secs, usn, config BLOB)`, `fields(ntid, ord, name, config BLOB)`, `templates(ntid, ord, name, mtime_secs, usn, config BLOB)`, `decks(id, name, mtime_secs, usn, common BLOB, kind BLOB)`, `deck_config(id, name, mtime_secs, usn, config BLOB)`, `config(KEY, usn, mtime_secs, val BLOB)`, `tags(tag, usn, collapsed, config)`. The BLOBs are protobuf messages defined in Anki's `notetypes.proto`, `decks.proto` and `deck_config.proto`; `config.val` values are JSON. Deck names use `0x1f` instead of `::` as the separator. `notes`, `cards`, `revlog` and `graves` have the same columns as in schema 11. The converter maps every protobuf field to the schema-11 JSON key Anki uses when it downgrades (Anki's own legacy export path is the reference).

### F.3 Package formats
| Format | Files in ZIP | Collection file | Media map | Media files | `meta` |
|---|---|---|---|---|---|
| Legacy 1 | `collection.anki2`, `media`, `0..n` | SQLite schema 11 | JSON `{"0":"a.jpg"}` | raw | — |
| Legacy 2 | `collection.anki21` (+ optional `collection.anki2` dummy), `media`, `0..n` | SQLite schema 11 | JSON | raw | optional, version 2 |
| Latest | `collection.anki21b`, `collection.anki2` dummy, `meta`, `media`, `0..n` | zstd-compressed SQLite, schema 18 | zstd(protobuf `MediaEntries{name,size,sha1}`) | zstd-compressed | protobuf `PackageMetadata{version=3}` |
`.apkg` and `.colpkg` share these layouts. `.colpkg` represents the whole collection and is applied with replace semantics (FR-016).

