# Recall (working title) — Anki-Compatible Spaced Repetition PWA
## Software Requirements Specification

| | |
|---|---|
| **Version** | 0.5 |
| **Status** | Draft (not implementation-ready, see Appendix C) |
| **Date** | 2026-12-16 |
| **Authors** | Product owner (requester); specification drafted with Claude Code |
| **Approvers** | Product owner [OPEN OQ-001] |

### Document conventions

- **Status tags:** `[CONFIRMED]` stated or approved by the product owner · `[PROPOSED]` a suggestion awaiting a decision · `[RECOMMENDATION]` architectural advice with a rationale · `[ASSUMPTION]` taken as true for now, listed in §16.2 · `[OPEN]` an open question, listed in §16.3 · `[DEFERRED]` a decision postponed on purpose.
- **Priorities:** MoSCoW (M = Must, S = Should, C = Could, W = Won't in this release).
- **Keywords:** "shall" means mandatory, "should" means recommended, "may" means optional.
- **IDs** are stable and never reused. An item that is removed is marked *(withdrawn)*.
- **"Anki"** in this document refers to the open-source Anki desktop application (ankitects/anki) and its data formats. Recall is an independent product that is *compatible* with Anki, not affiliated with it (see RISK-006).
- **Confirmed decisions** are listed in §1.13 (D-01…D-13). Everything else is proposed or assumed until the product owner confirms it.

## Change log

| Version | Date | Change | Affected IDs | Reason |
|---|---|---|---|---|
| 0.1 | 2026-12-15 | First complete draft of all 17 chapters | all | Initial request |
| 0.2 | 2026-12-15 | Product owner decisions D-04…D-08: iOS required; AGPL licence; no server (static files only, all data on the device); no scripts on cards; personal single-user app. Card rendering moved from sandboxed iframe to sanitised Shadow DOM (ADR-006 revised); iOS platform requirements added (§6.10, FR-128…FR-131); sync withdrawn | C-03…C-07, AS-001, AS-002, OQ-003, OQ-005, OQ-006, OQ-007, OQ-011, FR-007, FR-019, FR-024, FR-059, FR-060, FR-062, FR-063, FR-064, FR-111, FR-115, FR-119, FR-126…FR-131, NFR-PRIV-001, NFR-COMP-001, NFR-COMP-004, NFR-PERF-006, ADR-001, ADR-002, ADR-006, ADR-008, ADR-009, §9.3, §10.9, §12, §13.2, TC-073…TC-075, TC-090, TC-092, TC-093, IU-002, IU-011, IU-031, IU-032, RISK-001, RISK-006, RISK-008…RISK-011, EP-10 | Decisions after review of v0.1 |
| 0.3 | 2026-12-16 | Decisions D-09…D-11: minimum iOS 17; source repository github.com/lane4swim/learning; exact Anki behaviour is not required and a fresh implementation is allowed. This spec, not Anki, now defines behaviour (§11); data-format compatibility (D-03) is unchanged. Golden tests against Anki replaced by specification scenario tests | BO-04, SC-2, C-04, FR-025, FR-087, FR-105, FR-127, US-002, ADR-007, ADR-008, §11.2, §13.2, §13.3, §14, TC-020…TC-032, TC-060, TC-092, TC-100, IU-021, RISK-002, RISK-003, AS-011…AS-013, OQ-015, OQ-016 | Product owner answers to v0.2 |
| 0.4 | 2026-12-16 | D-12: UI framework Preact + Signals. New §7.13 and ADR-010: UI state convention (Signals for state, hooks only for lifecycle and refs) | ADR-004, ADR-010, §7.13, OQ-009, IU-001, IU-033 | Product owner answer to v0.3 |
| 0.5 | 2026-12-16 | D-13: Signals-first UI state convention confirmed | ADR-010, §7.13 | Product owner confirmation |

---

## 1. Executive Summary

### 1.1 Project name
**Recall** (working title, `[OPEN OQ-002]`).

### 1.2 Project description
Recall is a single-page progressive web app (SPA + PWA) for learning with flashcards through spaced repetition. It runs fully in the browser, works offline, and can be installed on desktop and mobile, including iPhone and iPad `[CONFIRMED D-04]`. Its data model, its scheduling semantics and its file formats follow Anki. As a result, users can import their existing Anki decks and collections, study them, and export them back to Anki without losing review history.

### 1.3 Business problem
- Learners who already use Anki want a lightweight client that runs in a browser on any device without installation and without an account. (AnkiWeb's own web study interface requires an online connection and an account.)
- Learners new to spaced repetition need a simple tool that does not lock their data into a proprietary format.
- Existing web flashcard tools rarely implement modern scheduling (FSRS), or they cannot round-trip data with the Anki ecosystem, which holds millions of shared decks.

### 1.4 Proposed solution
- Store the collection **locally in the browser** in a structure that is equivalent to Anki's collection database (SQLite schema 11) `[RECOMMENDATION ADR-002]`.
- Implement Anki's **scheduling semantics**: the SM-2-derived "v3" scheduler and FSRS, with learning steps, daily limits, burying and leeches.
- Implement Anki's **template rendering** for standard and cloze note types.
- **Import** `.apkg`, `.colpkg` and `.anki2`/`.anki21`/`.anki21b` files. **Export** `.apkg` and `.colpkg` that Anki and AnkiDroid can open.
- Deliver the app as an installable PWA with a service worker that caches the whole app shell for offline use. The server only delivers static files; all user data lives on the device `[CONFIRMED D-06]`.

### 1.5 Project objectives

| ID | Objective | Measure | Status |
|---|---|---|---|
| BO-01 | Users can continue studying their existing Anki material in the browser | ≥ 99 % of notes, cards and review-log rows from the reference corpus (TC data set DS-03) are imported without loss | `[PROPOSED]` |
| BO-02 | Data can move freely back to Anki | A collection exported from Recall and re-imported into the current stable Anki shows identical note, card and revlog counts and identical scheduling fields (see TC-040) | `[PROPOSED]` |
| BO-03 | Studying works without a network connection | All study, add, edit and browse functions work offline after the first load (NFR-AVAIL-001) | `[PROPOSED]` |
| BO-04 | Scheduling follows Anki's model | Recall uses Anki's scheduling concepts (learning steps, SM-2 ease and intervals, FSRS, daily limits) as defined in §11, and writes scheduling data that Anki can continue to use. Identical results to Anki are **not** required `[CONFIRMED D-11]` (TC-020…TC-031) | `[PROPOSED]` |
| BO-05 | Reviews are fast | Showing the answer and rating a card completes within the target in NFR-PERF-001 | `[PROPOSED]` |

### 1.6 Target users
Self-directed learners: students (languages, medicine, law), professionals preparing for certification, and existing Anki users who want a browser client. Personal, single-user app without accounts `[CONFIRMED D-08]`; there is no multi-user or teacher/class scenario.

### 1.7 Expected benefits
- Install-free, account-free studying on any device that has a modern browser.
- The user owns the data: everything is stored locally, and import/export uses the open Anki formats.
- Modern scheduling (FSRS) reduces review workload at the same retention.

### 1.8 Scope (MVP, Release 1)
1. A local collection in a browser that persists across sessions (M1).
2. Import and export of Anki packages (M2).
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

### 1.9 Explicit exclusions (Release 1)
- **Synchronisation of any kind** (AnkiWeb, self-hosted sync server, cloud storage) — Won't `[CONFIRMED D-06]`. Data moves between devices only as `.apkg`/`.colpkg` files. (AnkiWeb would also be impossible: its sync protocol is not a public API and its terms do not grant third-party clients access, RISK-001.)
- **Executing scripts from card templates or fields** — Won't `[CONFIRMED D-07]`. Scripts are kept in the data (round trip) but never run (FR-063).
- **Push notifications / study reminders** — Won't: Web Push needs a push server, which D-06 excludes (FR-119).
- Filtered/custom-study decks *(create)*: Could in R1 (FR-047). Imported filtered decks are preserved and can be studied.
- Image occlusion note type *(authoring)*. Imported image-occlusion notes are rendered read-only `[PROPOSED]`.
- Add-ons and the Anki add-on API.
- LaTeX/MathJax *generation* of images. MathJax rendering at display time is Should (FR-064).
- Text-to-speech `{{tts}}` is Could (FR-066).
- Accounts, a server backend, server-side storage, collaboration and hosting of shared decks `[CONFIRMED D-06, D-08]`.

### 1.10 Major constraints
| ID | Constraint | Status |
|---|---|---|
| C-01 | The app is a single-page app delivered as a PWA (manifest, service worker, installable) | `[CONFIRMED]` |
| C-02 | The data model and file formats follow the Anki specification | `[CONFIRMED]` |
| C-03 | No backend; the host serves only static files; all user data lives on the device | `[CONFIRMED D-06]` |
| C-04 | Supported browsers: iOS/iPadOS Safari ≥ 17 and the installed home-screen app `[CONFIRMED D-04, D-09]`; the last 2 major versions of Chromium-based browsers, Firefox and macOS Safari `[ASSUMPTION AS-003]` | |
| C-05 | Licence: Recall is licensed AGPL-3.0-or-later; Anki source code and `.proto` files may be reused with attribution (ADR-008) | `[CONFIRMED D-05]` |
| C-06 | Scripts in card templates and fields are never executed | `[CONFIRMED D-07]` |
| C-07 | Personal single-user app; no accounts, no sign-in | `[CONFIRMED D-08]` |

### 1.11 Key assumptions
AS-003 (browser matrix beyond iOS), AS-004 (collection size), AS-005 (Anki reference version). AS-001 and AS-002 were confirmed in v0.2 (D-08, D-06). See §16.2.

### 1.12 Success criteria
- SC-1 (BO-01, BO-02): The round-trip test suite TC-040…TC-046 passes against the Anki reference version (AS-005).
- SC-2 (BO-04): The scheduler scenario tests TC-020…TC-031 (derived from §11) pass at 100 %, and a collection studied in Recall continues to schedule correctly after import into Anki (TC-040).
- SC-3 (BO-03): The E2E offline suite TC-070…TC-072 passes in all browsers in C-04.
- SC-4 (BO-05): The performance tests TC-080…TC-082 meet NFR-PERF-001…003 on the reference device (OQ-008).
- SC-5 (D-04): The iOS real-device checklist TC-073…TC-075 passes on the reference iPhone and iPad.

### 1.13 Confirmed decisions
| ID | Decision | Date | Consequences in this spec |
|---|---|---|---|
| D-01 | A spaced-repetition and interval-learning application | 2026-12-15 | Whole document |
| D-02 | Delivered as a single-page progressive web app | 2026-12-15 | §7, §9.4, §13 |
| D-03 | Uses the Anki specification for data | 2026-12-15 | §8, ADR-002 |
| D-04 | iOS (iPhone and iPad) support is a requirement | 2026-12-15 | C-04, §6.10, FR-128…FR-131, ADR-009, TC-073…TC-075 |
| D-05 | Licence: AGPL | 2026-12-15 | C-05, ADR-008, FR-127 |
| D-06 | No server is required: all user data lives on the device; the server only provides static files | 2026-12-15 | C-03, ADR-001, NFR-PRIV-001, FR-119, FR-126 |
| D-07 | No scripts on the cards | 2026-12-15 | C-06, FR-063, ADR-006, §12 |
| D-08 | Personal, single-user app without accounts | 2026-12-15 | C-07, §2.3, §12.2 |
| D-09 | Minimum iOS/iPadOS version: 17 | 2026-12-16 | C-04, ADR-009 |
| D-10 | Public source repository: github.com/lane4swim/learning | 2026-12-16 | FR-127, §13.2 |
| D-11 | The app does not have to behave exactly like Anki; writing the implementation anew is an option. Only the data format must stay Anki-compatible (D-03) | 2026-12-16 | BO-04, §11 (this spec defines behaviour), ADR-008, §14 |
| D-12 | UI framework: Preact with Preact Signals | 2026-12-16 | ADR-004, ADR-010, §7.13, IU-001 |
| D-13 | UI state is Signals-first: signals for all state, hooks only for lifecycle, DOM refs and injection (§7.13) | 2026-12-16 | ADR-010, §7.13, IU-001, IU-033 |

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
| **P1 Migrating Anki user** "Mara", medical student | Studies her 30k-card deck on a borrowed or locked-down computer and on her phone, then takes the progress back to Anki desktop | Mixed online and offline (commuting) | Expert Anki user | Daily, 200–600 reviews |
| **P2 Newcomer** "Jonas", language learner | Creates his own vocabulary cards and studies 10 minutes a day | Mostly phone | Novice | Daily, 20–100 reviews |
| **P3 Shared-deck learner** "Aylin", certification candidate | Downloads a shared `.apkg` deck and studies it | Laptop | Intermediate | Several times a week |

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
| Anki desktop / AnkiDroid / AnkiMobile | Files in and out (`.apkg`, `.colpkg`) | Data exchange | R1 |
| Browser storage (OPFS, IndexedDB, Cache Storage) | Local | Persistence | R1 |
| Static web host / CDN | Out → client | App delivery and updates | R1 |
| iOS Files app / share sheet | Files in and out | Picking packages to import; exporting via the share sheet (FR-019, FR-130) | R1 |

### 2.6 Role–permission matrix
| Capability | ROLE-learner |
|---|---|
| Import/export packages | X |
| Create/edit/delete decks, note types, notes, cards | C R U D |
| Study, undo | X |
| Change settings, wipe local data | U, X |

---

## 3. Functional Requirements

### 3.1 Module overview
| Module | Purpose | FR range |
|---|---|---|
| M1 Collection & Storage | Persist one Anki-equivalent collection locally | FR-001 – FR-009 |
| M2 Import / Export | Exchange Anki packages and CSV | FR-010 – FR-024 |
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

Unless stated otherwise, every FR is `[PROPOSED]`. The format below is the compact one. Must requirements that carry the most risk also get a full entry (§3.15).

### 3.2 M1 Collection & Storage
| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-001 | The system shall hold exactly one active collection per browser origin and profile, with the logical structure of an Anki schema-11 collection (`col`, `notes`, `cards`, `revlog`, `graves`; §8). | M | The DB opened by the app passes the schema check TC-001 (tables, columns, indexes identical to §8.4). |
| FR-002 | On the first start, the system shall create an empty collection with Anki's default configuration: a "Default" deck (id 1), deck-options preset "Default" (id 1), and the five stock note types (§8.7). | M | Given no stored data, when the app starts, then the deck list shows "Default" and the Add screen offers the five stock note types. |
| FR-003 | Every change shall be committed durably before the UI confirms it. A page reload or browser crash immediately after an answer shall not lose that answer. | M | TC-005: kill the tab within 100 ms after rating; after reload, the revlog row exists. |
| FR-004 | Each modified row shall get `mod` = current time and `usn` = −1, following Anki semantics; the collection `mod` shall be updated. | M | Unit test on the repository layer. |
| FR-005 | Deleted cards, notes and decks shall be recorded in `graves` (oid, type, usn = −1). | S | Delete a note → 1 note grave and n card graves. |
| FR-006 | IDs shall be millisecond timestamps, unique per table. On a collision, the next free value shall be used (Anki behaviour). | M | Bulk creating 10 000 notes inside 1 s yields unique ids. |
| FR-007 | The system shall request persistent storage (`navigator.storage.persist()`) and show whether it was granted. On iOS, where data of a site that is not installed can be evicted after 7 days without use, the system shall show the install guidance (FR-128) until the app runs as a home-screen app. | M | Settings shows "Storage: persistent / may be evicted". |
| FR-008 | The system shall show storage usage and quota (`navigator.storage.estimate()`). | S | Value is shown in Settings › Storage. |
| FR-009 | The user shall be able to run "Check database": verify integrity, fix orphaned cards, invalid `due`/`odue`, missing note types and wrong field counts, as far as Anki's Check Database does `[ASSUMPTION AS-006]`. | S | TC-008 with a deliberately corrupted fixture. |

### 3.3 M2 Import / Export
| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-010 | Import `.apkg` (deck package) in the **legacy 1** format (`collection.anki2`), the **legacy 2** format (`collection.anki21`) and the **latest** format (`collection.anki21b`, zstd + `meta` protobuf). | M | TC-040…TC-042, one fixture per format. |
| FR-011 | When a package contains several collection files, the system shall pick `anki21b` > `anki21` > `anki2`, so the "please update Anki" dummy `collection.anki2` in modern packages is ignored. | M | TC-043. |
| FR-012 | Import the media map: the legacy JSON `{"0":"name.jpg"}` and the latest protobuf `MediaEntries` (zstd); media files numbered `0..n`, zstd-compressed in the latest format. | M | All referenced media are available after import. |
| FR-013 | Merge on import: notes are matched by `guid`, note types by `id` plus a field/template-structure check, decks by name. Default policy: add new notes; update an existing note only if the incoming `mod` is newer; never overwrite scheduling of existing cards unless "Import scheduling" is selected. | M | TC-044 matrix (new / newer / older / identical). |
| FR-014 | Import option "Include scheduling information" (default on for `.colpkg`, user choice for `.apkg`). When off, imported cards are reset to new and their revlog is skipped. | M | Option toggles the result as described. |
| FR-015 | When an incoming note type has the same id but a different structure, the system shall import it as a new note type (new id, name suffix), not alter the existing one. | M | TC-045. |
| FR-016 | Import a `.colpkg`: **replace** the whole local collection after an explicit confirmation. Before replacing, the system shall create an automatic backup (FR-117). | M | Confirmation dialog; backup listed afterwards. |
| FR-017 | Show an import report: counts of added, updated, skipped (duplicate/older) and conflicting notes; missing media; warnings. | M | Report screen SCR-011. |
| FR-018 | Imports shall run in a Web Worker, show progress, and be cancellable without leaving partial data (one transaction). | M | Cancel at 50 % → collection unchanged (TC-046). |
| FR-019 | Export a deck (incl. subdecks) or the whole collection as an `.apkg`, with options: include scheduling, include media, "legacy format for older Anki" (default legacy 2 / `collection.anki21`, ADR-005). | M | Delivery of the file: FR-130. TC-040 round trip. |
| FR-020 | Export the whole collection as a `.colpkg` (incl. media). | M | Re-imports into Anki with identical counts. |
| FR-021 | Export the latest format (`anki21b`, meta v3). | C | R2 candidate. |
| FR-022 | Import CSV/TSV text: select the note type and deck, map columns to fields, choose the duplicate policy; recognise Anki's `#separator:`, `#html:`, `#notetype column:`, `#deck column:` and `#tags column:` headers. | S | TC-047. |
| FR-023 | Export notes as plain text/TSV (fields, optionally with HTML, tags). | C | — |
| FR-024 | Imports shall accept files by file picker and drag-and-drop. On Chromium, the installed app additionally registers as a *file handler* / *share target* for `.apkg`/`.colpkg`. These are not available on iOS; there the file picker is the import path (FR-131). | M (file picker), S (drag-and-drop), C (file handler, share target) | iOS: an `.apkg` chosen in the Files app imports. |

### 3.4 M3 Decks & Deck Options
| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-025 | Show the deck tree (names split at `::`) with counts per deck: new, learning, review due today, with limits applied (BR-020). | M | Counts follow BR-020/021 for fixture DS-02 (TC-032). |
| FR-026 | Create, rename (incl. moving by renaming the `::` path) and delete decks. Deleting a deck deletes its cards after confirmation and shows the card count. | M | — |
| FR-027 | Drag-and-drop to reparent decks. | C | — |
| FR-028 | Collapse/expand subtrees; the state is persisted in the deck's `collapsed` attribute. | S | — |
| FR-029 | Manage deck-options presets (create, clone, rename, delete, assign to one or many decks). | M | — |
| FR-030 | Edit the preset options in §8.5.3: new-card steps, graduating and easy intervals, new/day, reviews/day, insertion order, relearning steps, minimum interval, leech threshold and action, maximum interval, starting ease, easy bonus, interval modifier, hard interval, new interval, bury options, FSRS switch, desired retention, FSRS parameters. | M | Values are validated per BR-040. |
| FR-031 | "Today only" limit overrides (Anki v3 "This deck" vs "Preset" vs "Today only"). | C | — |
| FR-032 | Deck description (HTML, sanitised) shown on the overview screen. | S | — |
| FR-033 | Show the deck overview screen (SCR-003) with counts and a "Study now" action. | M | — |
| FR-034 | Imported filtered decks (`dyn` = 1) shall be preserved, shown, and studied, and can be "emptied" (cards return to `odid`, `odue`). | S | TC-048. |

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
| FR-043 | Changes that alter the structure (fields/templates) shall bump the collection `scm` (schema-modified) time, as Anki does, after a warning that it requires a full sync in Anki. | S | — |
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
| FR-051 | Tags: add/remove/rename, hierarchical tags `a::b`; tag autocomplete. Tags stored space-separated with leading/trailing space (§8.4). | M | — |
| FR-052 | Add media to fields by paste, drop, file picker, camera (mobile) and audio recording. Files are stored under a unique name; references are `<img src="name">` / `[sound:name]`. | M (image file/paste), S (audio record, camera) | — |
| FR-053 | Media names are normalised as in Anki (NFC Unicode, reserved characters removed, length capped); identical content reuses the same file (checksum). | M | — |
| FR-054 | "Check media": list unused and missing media, delete unused files. | S | — |
| FR-055 | "Empty cards": list and delete cards whose front renders empty. | S | — |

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
| FR-065 | Legacy LaTeX `[latex]`/`[$]` shows pre-generated images from the media folder when present; otherwise the source. | C | — |
| FR-066 | `{{tts lang:Field}}` via the Web Speech API. | C | — |
| FR-067 | Card preview (front/back) in the editor and template editor. | M | — |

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
| FR-085 | Store the FSRS memory state (stability, difficulty) in `cards.data` JSON as Anki does, so state survives a round trip. | M | TC-041. |
| FR-086 | When FSRS is switched on, compute the memory state for existing cards from their revlog. | M | — |
| FR-087 | Optimise FSRS parameters from the user's revlog locally (Worker). | S | On DS-04, the optimised parameters have a lower log loss than the default parameters `[ASSUMPTION AS-007]`. |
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
| FR-097 | Anki search syntax, subset: free text, `"quoted"`, `-negation`, `or`, parentheses, `field:value`, `deck:` (with `*` and subdecks), `tag:` (hierarchical), `note:`, `card:`, `is:new|learn|review|due|suspended|buried`, `flag:N`, `prop:ivl|due|reps|lapses|ease`, `added:N`, `rated:N`, `nid:`, `cid:`, wildcards `*` and `_`. | M (basic, deck, tag, is, flag); S (rest) | TC-100 search table. |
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
| FR-111 | Web app manifest (name, icons, `display: standalone`, theme) and Apple-specific tags (`apple-touch-icon`, status-bar style, `viewport-fit=cover`), installable on Chromium, Android and iOS/iPadOS (Add to Home Screen). | M | Lighthouse "installable" passes; app opens standalone on iOS (TC-073). |
| FR-112 | Service worker caches the app shell and all static assets (incl. WASM). After the first load, the app starts and works fully offline. | M | TC-070. |
| FR-113 | Update flow: a new version is downloaded in the background; the user is told "Update available — reload"; no reload during a review (state preserved). | M | TC-071. |
| FR-114 | Data migrations for internal app-version changes run automatically and atomically before the UI loads (§8.6). | M | — |
| FR-115 | (merged into FR-024) *(withdrawn)* | — | — |
| FR-116 | Multiple tabs: only one tab may write at a time (Web Locks). Other tabs show "Open in another tab — take over?". | M | TC-072. |
| FR-117 | Automatic local backups as `.colpkg` in OPFS: at most once every 30 min of activity, before `.colpkg` import and before destructive bulk actions; keep the 20 most recent / daily for 7 days / weekly for 4 weeks (Anki defaults `[ASSUMPTION AS-008]`). | M | — |
| FR-118 | Restore from a local backup; download a backup to a file. | M | — |
| FR-127 | Licence and source (AGPL, D-05): an About screen shows the licence, the copyright and attribution notices (incl. Anki), the third-party licences, and a link to the complete corresponding source of the exact running version: `https://github.com/lane4swim/learning/tree/<build commit>` `[CONFIRMED D-10]`. The served files include `LICENSE`. The deployed build may be minified; the link points to the repository at the commit the build was made from, including the build scripts. | M | About shows the commit that matches the deployed build. |
| FR-128 | iOS install guidance: when running in Safari on iOS/iPadOS and not standalone (`navigator.standalone` false), show a dismissible explanation of "Share → Add to Home Screen" and why it protects the data. | M | TC-073. |
| FR-129 | Safe areas and standalone layout on iOS: respect `env(safe-area-inset-*)` (notch, home indicator) and support portrait and landscape on iPhone and iPad, including iPad split view and a hardware keyboard. | M | TC-073 checklist. |
| FR-130 | Export delivery: use the File System Access save picker where available; on iOS use the Web Share API with the file (`navigator.share({files})`, opens the share sheet: "Save to Files", AirDrop, etc.), with an `<a download>` fallback. | M | TC-074. |
| FR-131 | File picker for imports shall not filter by extension on iOS (custom extensions such as `.apkg` would be greyed out); the file type is checked after selection. | M | TC-074. |
| FR-119 | Daily reminder notification. | W `[CONFIRMED D-06]` | Needs a push server. |

### 3.13 M12 Settings
| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-120 | Theme: light, dark, system; night mode applies `nightMode` classes to cards. | M | — |
| FR-121 | UI language: English in R1; i18n-ready strings (OQ-010). | M (i18n-ready) | — |
| FR-122 | Collection options: next day starts at, learn ahead limit, timebox, show interval on buttons, show remaining count, FSRS on/off. | M | — |
| FR-123 | Keyboard shortcut reference (`?`). | S | — |
| FR-124 | Wipe all local data, after typed confirmation. | M | — |
| FR-125 | Editor: default "paste without formatting", image paste as PNG/JPEG/WebP. | C | — |

### 3.14 M13 Sync
| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-126 | Sync with any server. | W `[CONFIRMED D-06]` | — |

### 3.15 Full entries for high-risk Must requirements

#### FR-013 Merge on .apkg import `[PROPOSED]` · Must
| Field | Content |
|---|---|
| Module | M2 |
| Description | The system shall merge an incoming package into the local collection without creating duplicates and without silently overwriting newer local data. |
| Rationale | BO-01, BO-02. Users often re-import updated shared decks. |
| Preconditions | The package was parsed and validated (FR-010…FR-012). |
| Trigger | The user confirms the import on SCR-010. |
| Expected behaviour | 1. **Note types:** for each incoming note type, if the local id exists and the structure hash (ordered field names + template names + kind) is equal → map to it; if the id exists and the structure differs → import as a copy with a new id (FR-015); if absent → insert. 2. **Decks:** match by full name (case-insensitive, as Anki); create missing decks; deck-options presets are imported only for new decks. 3. **Notes:** match by `guid`. Absent → insert with a new `id` if the id collides. Present and mapped to the same note type → update fields/tags if policy allows (default "if newer": incoming `mod` > local `mod`). 4. **Cards:** for new notes, insert cards; ids remapped on collision; `did` mapped. For existing notes, scheduling is updated only if "Import scheduling" is on **and** the incoming card has more reviews (`reps`). 5. **Revlog:** insert rows whose `id` is absent (ids are timestamps; equal id = same review). 6. **Media:** a file with the same name and the same content (SHA-1) is skipped; same name, different content → rename the incoming file (`name-<hash8>.ext`) and rewrite references in the imported notes. 7. All in one transaction; a report is produced (FR-017). |
| Inputs | Parsed package, options {includeScheduling, updateNotes: if-newer \| always \| never, updateNotetypes: if-newer \| always \| never} |
| Business rules | BR-060…BR-064 |
| Error handling | Corrupt SQLite → error IMPORT_CORRUPT, nothing changed. Unknown package version → IMPORT_UNSUPPORTED_VERSION. Quota exceeded → IMPORT_QUOTA, rollback, show storage advice. |
| Edge cases | The same guid with a different note type (Anki skips and reports a "conflict"); an empty package; a package containing only media; the 2 GB file size of the browser File API. |
| Traceability | US-002 · SCR-010/011 · ENT-Note/Card/Revlog/Notetype/Deck · TC-044, TC-045 · IU-012 |

**AC1** Given a local note with guid G, mod 100, when a package has guid G, mod 200 and the policy is "if newer", then the local fields are replaced and the card scheduling is unchanged unless "Import scheduling" is on.
**AC2** Given a package with a note type of the same id but an additional field, when it is imported, then a new note type "Name-xxxxx" is created and the existing note type is unchanged.
**AC3** Given an import is cancelled or fails mid-way, then the collection is byte-identical to its state before the import (checksum of the DB export).

#### FR-070 Answer a card `[PROPOSED]` · Must
| Field | Content |
|---|---|
| Module | M7, M8 |
| Description | When the user rates the shown card, the system computes the next state with the active scheduler, writes the card and one revlog row atomically, and shows the next card. |
| Preconditions | Session active; answer shown. |
| Expected behaviour | 1. Compute `nextState = scheduler.answer(card, rating, now, preset, today)` (§11.2). 2. Write the card (`type`, `queue`, `due`, `ivl`, `factor`, `reps`, `lapses`, `left`, `data`, `mod`, `usn`). 3. Insert revlog (`id` = now ms (unique), `cid`, `usn`=−1, `ease`=rating, `ivl`, `lastIvl`, `factor`, `time`, `type`). 4. Apply leech rule (BR-035), sibling burying (BR-026). 5. Push an undo entry. 6. Select the next card (BR-020). |
| Error handling | Write fails → the card stays shown, a toast "Could not save answer — retry", no revlog is written. |
| Traceability | US-005 · SCR-004 · ENT-Card, ENT-Revlog · BR-030…BR-036 · TC-020…TC-031 · IU-021, IU-022 |

---

## 4. User Stories and Use Cases

### 4.1 Story map
| Activity | Stories |
|---|---|
| Get started | US-001 install & open offline · US-002 import Anki deck · US-003 create my first deck & cards |
| Study | US-004 see what's due · US-005 review cards · US-006 fix a card mid-review · US-007 undo |
| Organise | US-008 browse & search · US-009 tag & bulk edit · US-010 customise templates |
| Tune | US-011 adjust deck options · US-012 enable FSRS |
| Keep data safe | US-013 export back to Anki · US-014 backups · US-015 statistics |

### 4.2 User stories
| ID | Story | Pri | Acceptance (summary) | FR |
|---|---|---|---|---|
| US-001 | As a learner, I want to install the app and use it offline, so that I can study on the train. | M | Installed; airplane mode → study works | FR-111, FR-112 |
| US-002 | As P1, I want to import my `.apkg`/`.colpkg` with its history, so that my schedule continues seamlessly. | M | Counts and due dates preserved | FR-010…FR-018 |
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
| US-013 | As P1, I want to export my progress back to Anki desktop. | M | TC-040 | FR-019, FR-020 |
| US-014 | As a learner, I want automatic backups, so that I can recover from mistakes. | M | Backup restorable | FR-117, FR-118 |
| US-015 | As a learner, I want to see statistics and the forecast. | M | — | FR-105…FR-110 |

### 4.3 Key use cases

**UC-001 Import a deck package** — Actor: ROLE-learner. Pre: app loaded. Main flow: 1. The user chooses Import and selects a `.apkg`. 2. The system validates the ZIP and detects the format (WF-02). 3. The system shows the options (scheduling, update policy). 4. The user confirms. 5. The system merges in a Worker with progress. 6. The system shows the report. Alternative: 2a. `.colpkg` → replace flow with a backup (FR-016). Exceptions: E1 corrupt/unsupported → error, no change; E2 quota exceeded → rollback, storage advice; E3 the user cancels → rollback.

**UC-002 Study a deck** — Actor: ROLE-learner. Main flow: 1. The user selects a deck and "Study now". 2. The system builds the queue. 3. Loop: show the front → the user reveals → the system shows the back with intervals → the user rates → the system persists and picks the next. 4. Queue empty → congratulations. Alternatives: bury/suspend/flag/edit/undo at any point. Exceptions: write failure (FR-070), another tab takes over (FR-116) → the session ends read-only.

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

### WF-02 Package import
```mermaid
flowchart TD
  A[File selected] --> B{ZIP valid?}
  B -- no --> X1[Error IMPORT_CORRUPT]
  B -- yes --> C{Contains meta?}
  C -- yes --> D[Decode PackageMetadata protobuf -> version]
  C -- no --> E[Legacy: version by file name]
  D --> F[Choose collection file anki21b > anki21 > anki2]
  E --> F
  F --> G[Decompress zstd if anki21b; open SQLite in Worker]
  G --> H{schema ver 11 or 18?}
  H -- 18 --> I[Convert schema 18 tables -> canonical schema 11 model]
  H -- 11 --> J[Read JSON models/decks/dconf]
  I --> K[Read media map: JSON or protobuf]
  J --> K
  K --> L{colpkg?}
  L -- yes --> M[Backup current -> confirm -> replace]
  L -- no --> N[Merge per FR-013 in one transaction]
  M --> R[Report]
  N --> R
```

### WF-03 Package export
1. The user selects the scope (deck / collection) and the options. 2. The Worker creates a new SQLite DB with schema 11 (§8.4). 3. It copies the referenced note types, decks, presets, notes and cards (and the revlog if scheduling is included; otherwise cards are reset to new, the revlog is dropped and `usn` = 0). 4. It collects the media referenced by the exported notes. 5. It writes the ZIP: `collection.anki21` + a `collection.anki2` dummy for legacy 2 (ADR-005), `media` JSON map, numbered files. 6. It hands the file to the user per FR-130 (save picker, iOS share sheet, or `<a download>`).

### WF-04 Day rollover
At the first app activity after the rollover hour: unbury queues −2/−3, reset the per-deck "today" counters (`newToday`, `revToday`, …) by day number, and recompute the counts.

### WF-05 Automatic backup
On a trigger (FR-117): serialise the DB and the media into a `.colpkg` in OPFS `/backups/`, then apply the retention policy. A failure is logged and shown in Settings; it never blocks studying.

### WF-06 App update
The service worker detects a new version → caches it → shows "Update available". On user confirmation, outside a review: `skipWaiting` → reload → data migrations (FR-114).

---

## 6. Non-Functional Requirements

All values are `[PROPOSED]` and require confirmation (OQ-008 defines the reference device).

### 6.1 Performance
| ID | Requirement | Criterion |
|---|---|---|
| NFR-PERF-001 | Answer latency | Rating → next card's front rendered: p95 ≤ 100 ms on the reference device with a 50k-card collection |
| NFR-PERF-002 | Cold start | Installed PWA, cached, 50k cards: deck list visible p95 ≤ 2.0 s |
| NFR-PERF-003 | Browser search | A search over 100k cards returns the first page p95 ≤ 500 ms; scrolling at 60 fps (virtualised) |
| NFR-PERF-004 | Import throughput | A 30k-note `.apkg` without media imports in ≤ 30 s; the UI stays responsive (Worker) |
| NFR-PERF-005 | Bundle size | Initial JS (gzip) ≤ 250 kB excluding WASM; SQLite + zstd WASM loaded in parallel |
| NFR-PERF-006 | Memory | Peak memory during import/export of a 30k-note package with 500 MB media stays ≤ 300 MB, so iOS does not terminate the app (files are streamed, never held in memory as a whole) `[PROPOSED]` |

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
| NFR-MAINT-001 | Domain core is framework-free TypeScript with ≥ 90 % line coverage for `scheduler`, `template`, `search`, `import-export` |
| NFR-MAINT-002 | Strict TypeScript, lint clean, no `any` in domain modules |
| NFR-MAINT-003 | Anki format details are isolated in the `anki-format` module (ADR-002) so format changes touch one module |

### 6.7 Compatibility
| ID | Requirement | Criterion |
|---|---|---|
| NFR-COMP-001 | Browsers | Per C-04; iOS/iPadOS Safari and the installed home-screen app are release-blocking (D-04) |
| NFR-COMP-002 | Anki versions | Import: packages created by Anki 2.1.0 … reference version (AS-005), AnkiDroid ≥ 2.15. Export: importable by Anki ≥ 2.1.28 and AnkiDroid ≥ 2.15 (legacy-2 format) |
| NFR-COMP-003 | Viewports | 320 px … 2560 px wide; touch, mouse and keyboard |
| NFR-COMP-004 | iOS platform constraints | All requirements in §6.10 are met |

### 6.8 Accessibility
| ID | Requirement | Criterion |
|---|---|---|
| NFR-A11Y-001 | WCAG 2.2 AA for the app UI (card content is user-authored and excluded) |
| NFR-A11Y-002 | All study actions are keyboard operable; answer buttons have accessible names including the interval |
| NFR-A11Y-003 | Respects `prefers-reduced-motion` and `prefers-color-scheme` |

### 6.9 Localisation
NFR-L10N-001: All UI strings are externalised (ICU message format); R1 ships English; date and number formats follow the locale.

---

### 6.10 iOS / iPadOS platform requirements `[CONFIRMED D-04]`
All browsers on iOS use WebKit, so these apply to every iOS browser and to the installed home-screen app.

| ID | Platform constraint | Requirement in this spec |
|---|---|---|
| IOS-01 | Safari may delete the storage of a site that is not installed after 7 days without use | Install guidance FR-128; persist() FR-007; backups FR-117; export reminder §8.8 |
| IOS-02 | OPFS synchronous access handles work only in workers; no `SharedArrayBuffer` without cross-origin isolation | SQLite VFS "opfs-sahpool" in the DB Worker, no COOP/COEP headers (ADR-009) |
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
A **client-only, layered, offline-first SPA**. The UI runs on the main thread; all database, import/export, scheduling-heavy and FSRS optimisation work runs in a **dedicated Web Worker** that owns the SQLite database. There is no backend `[CONFIRMED D-06]`. Rationale: the data is personal and the Anki format is a SQLite database, so an in-browser SQLite is the shortest path to a faithful format (ADR-002), and a Worker keeps the UI responsive (NFR-PERF-001/004).

### 7.2 Context
```mermaid
flowchart LR
  U((Learner)) --> PWA[Recall PWA in browser]
  PWA <-- .apkg/.colpkg files --> FS[(Device file system)]
  FS <-- files --> Anki[Anki desktop / AnkiDroid]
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
    SRCH[Search compiler -> SQL]
    TPL[Template engine]
    IE[Import/Export: zip, zstd, protobuf]
    FMT[anki-format: schema 11/18 mapping]
    DB[(SQLite WASM on OPFS)]
  end
  SW[Service worker: cache, media route, updates]
  UI --> ST --> API
  API --> COL --> DB
  COL --> SCH
  COL --> SRCH
  COL --> TPL
  IE --> FMT --> DB
  RS -- media requests --> SW
  SW -- reads --> MEDIA[(OPFS /media)]
```

| Component | Responsibility | Notes |
|---|---|---|
| UI layer | Screens §10, input handling, keyboard shortcuts | Framework per ADR-004 |
| App state store | Session state, current card, undo stack mirror, settings cache | No collection data beyond the visible page |
| Worker RPC facade | Typed request/response messages (§9.2), serialised command queue | One writer |
| Collection service | Transactions, CRUD, card generation, undo log | Pure TS + SQL |
| Scheduler | `nextStates(card, preset, now)`, `answer(...)`, queue building | Pure functions, no I/O (testable) |
| Template engine | Parse/render Anki templates, cloze, filters | Pure; used in the Worker and for preview |
| Search compiler | Anki search string → AST → parameterised SQL | Pure |
| Import/Export | ZIP (streaming), zstd (WASM), protobuf (generated from Anki `.proto` files), mapping | Worker only |
| anki-format | Schema 11 DDL, JSON shapes, schema-18 ↔ 11 conversion, defaults | The single place that knows Anki internals (NFR-MAINT-003) |
| Card view | Sanitise rendered HTML (BR-054), attach it to a Shadow DOM with the scoped note type CSS, provide type-answer input, audio buttons, MathJax | ADR-006, §12 |
| Service worker | Precache the shell, serve `/media/<name>` from OPFS with `Range` support, update flow | Workbox or hand-written (developer discretion) |

### 7.4 Communication
Main ↔ Worker: `postMessage` with a typed RPC envelope `{id, method, params}` → `{id, result | error}`. The card view is part of the app document, so it needs no messaging. Service worker ↔ pages: `postMessage` for update notifications.

### 7.5 Data flows
Review: UI → `scheduler.answer` (Worker) → SQLite transaction → result (next card's rendered HTML) → UI → sanitiser → card view.
Media: `<img>`/`<audio>` in the card view request `/media/x.jpg` → the service worker reads OPFS → `Response` (206 for `Range` requests). Fallback when the SW is not active: blob URLs substituted at render time.

### 7.6 External dependencies `[PROPOSED]`
| Dependency | Purpose | Licence | Alternative |
|---|---|---|---|
| SQLite WASM (official `@sqlite.org/sqlite-wasm`) with the "opfs-sahpool" VFS (ADR-009) | Storage | Public domain | wa-sqlite with an OPFS access-handle VFS |
| zstd WASM decoder/encoder (e.g. `fzstd` for decoding, `@bokuweb/zstd-wasm`) | `anki21b`, latest media | MIT/BSD | — |
| fflate / zip.js | ZIP streaming | MIT/BSD | — |
| protobufjs or ts-proto (code generated from Anki's `.proto` files, reused under AGPL, ADR-008) | `meta`, media map, schema-18 configs | BSD/Apache tooling; generated code AGPL | — |
| ts-fsrs | FSRS scheduling reference | MIT | Own implementation per the FSRS spec |
| DOMPurify | Sanitise card HTML (BR-054), editor content and deck descriptions | Apache-2.0/MPL-2.0 | — |
| MathJax 3 | Math rendering | Apache | KaTeX (does not support all MathJax syntax) |
All dependencies must have AGPL-3.0-compatible licences (checked in CI, §13.3).

### 7.7 Deployment
Static files (HTML, JS, CSS, WASM, icons, manifest, SW) on any HTTPS static host. Required response headers: see §13.2.

### 7.8 Trust zones
1. **App shell origin** (trusted code). 2. **Card content** (untrusted, from the user or third-party decks): rendered only after sanitising (BR-054) into a Shadow DOM; the app CSP forbids inline scripts, so even content that bypasses the sanitiser cannot run (ADR-006). 3. **Imported files** (untrusted input): parsed in the Worker with size and structure limits.

### 7.9 Scaling
Single user per device. Scaling concerns are collection size and memory: streaming ZIP, paging queries, never loading all notes in memory.

### 7.10 Failure handling
Worker crash → the main thread detects it (error event / heartbeat), restarts the Worker, reopens the DB, and shows a non-blocking notice; the uncommitted operation is reported as failed. OPFS unavailable (e.g. private mode in some browsers) → fall back to an in-memory DB with a persistent red banner "Data will not be saved" plus export prompts `[PROPOSED]`.

### 7.11 Technology stack and ADRs
| ADR | Decision | Status |
|---|---|---|
| ADR-001 | Client-only offline-first PWA, no backend | `[CONFIRMED D-06]` |
| ADR-002 | Canonical storage = SQLite (WASM, OPFS) with Anki **schema 11** DDL; schema 18 converted on import | `[RECOMMENDATION]` |
| ADR-003 | TypeScript, strict mode; Vite build | `[PROPOSED]` |
| ADR-004 | UI framework: Preact (JSX, TypeScript) with `@preact/signals` | `[CONFIRMED D-12]` |
| ADR-005 | Default export format = legacy 2 (`collection.anki21`, JSON media map) | `[RECOMMENDATION]` |
| ADR-006 | Card rendering as sanitised HTML in a Shadow DOM, protected by a strict CSP; scripts never run (revised in v0.2) | `[RECOMMENDATION]` based on D-07 |
| ADR-007 | FSRS via ts-fsrs, pinned to one released FSRS version (FSRS-6); parameters stored in the Anki preset keys | `[PROPOSED]` |
| ADR-008 | Licence AGPL-3.0-or-later; implement anew from this specification; porting Anki code or reusing its `.proto` files is allowed (with attribution) where it saves effort; behaviour proven by specification tests | `[CONFIRMED D-05, D-11]` (licence, freedom); approach `[RECOMMENDATION]` |
| ADR-009 | SQLite on OPFS through the "opfs-sahpool" VFS in a dedicated Worker; no cross-origin isolation needed | `[RECOMMENDATION]` based on D-04 |
| ADR-010 | UI state: Signals for all UI state (module stores + `useSignal`/`useComputed`); hooks only for lifecycle, DOM refs and injection; `useState`/`useReducer` not used (§7.13) | `[CONFIRMED D-13]` |

**ADR-002 — Canonical storage format**
- *Context:* Anki collections are SQLite. Modern Anki uses schema 18 (separate tables `notetypes`, `fields`, `templates`, `decks`, `deck_config`, `config`, `tags`, with protobuf blobs); older packages and legacy exports use schema 11 (JSON in `col`).
- *Options:* (A) SQLite with schema 11; (B) SQLite with schema 18; (C) IndexedDB object stores with a custom model and conversion on import/export.
- *Evaluation:* A — simplest to implement, JSON configs are readable without protobuf, Anki/AnkiDroid import it natively, the largest body of community documentation; con: new fields only exist as JSON extras. B — closest to current Anki, but protobuf-encoded configs everywhere and no stable public documentation. C — no SQL, so search/stats queries are harder and every import/export is a full conversion.
- *Decision:* A, with unknown JSON keys preserved verbatim (BR-063) so round-trips do not lose data from newer Anki versions.
- *Consequences:* the schema-18 → 11 converter (IU-011) is the highest-risk import component; latest-format export is deferred (FR-021).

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

**ADR-009 — SQLite storage on iOS**
- *Context:* D-04 requires iOS. `SharedArrayBuffer` needs cross-origin isolation headers, which complicate static hosting. OPFS synchronous access handles are available in workers in Safari ≥ 16.4.
- *Decision:* Official SQLite WASM with the "opfs-sahpool" VFS in a dedicated Worker; no COOP/COEP headers. A single writer is enforced with Web Locks (FR-116); the VFS supports only one connection per origin.
- *Consequences:* hosting stays plain static files; works on iOS 17 and on all C-04 browsers; a second tab is read-only or takes over (§11.4).

**ADR-010 — UI state management**
- *Context:* D-12 (Preact + Signals). Preact offers two state models: hooks (`useState`, `useReducer`, context) and Signals. Mixing them freely produces inconsistent code, especially across AI coding agents.
- *Options:* (A) hooks + context only; (B) Signals only for state, hooks for lifecycle; (C) free mix.
- *Decision:* B `[CONFIRMED D-13]`. Reasons: (1) the review screen updates counts, timers and the card several times per answer, and signals update only the bound DOM nodes instead of re-rendering component trees (NFR-PERF-001 on iPhones); (2) state shared across screens (session, settings, writer lock, update banner) lives in plain modules, with no context providers and no prop drilling; (3) stores are plain TypeScript that can be unit-tested without rendering; (4) one rule set limits drift between implementers.
- *Consequences:* implicit subscriptions must be understood (reading `.value` in a component's render subscribes that component); values inside signals must be replaced, not mutated; the Signals–Preact integration hooks into Preact internals, so both packages are pinned and upgraded together.


### 7.12 Constraints for implementers
- The domain modules (`scheduler`, `template`, `search`, `anki-format`) must not import UI or browser APIs (testable under Node).
- All SQL lives in the Worker. The UI never receives raw rows of more than one page (≤ 200 rows).
- All times inside the domain are passed explicitly (`now`, `today`, `rolloverHour`, `tzOffset`); no `Date.now()` in domain code.
- Unknown JSON keys in Anki configs are preserved on read/write (BR-063).

### 7.13 UI state management convention (ADR-010) `[CONFIRMED D-13]`
| Tier | What | Where it lives | Mechanism |
|---|---|---|---|
| 1 Domain data | Collection: notes, cards, decks, revlog, media | SQLite in the DB Worker (single source of truth) | Fetched per view through the RPC (§9.2); the UI keeps only the current view (≤ 200 rows), never a mirror of the collection |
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

> **Source of truth.** This chapter restates the Anki data format as far as this product needs it. Where this text and Anki's behaviour differ, Anki's behaviour as of the reference version (AS-005) is authoritative, and this chapter must be corrected (change log). The format details below must be verified during IU-010 against Anki's source, particularly `rslib/src/storage/schema11.sql`, `rslib/src/notetype/schema11.rs`, `rslib/src/decks/schema11.rs`, `rslib/src/deckconfig/schema11.rs`, `rslib/src/import_export/package/` and `proto/anki/*.proto`. Reading them for the format is fine; copying code is not (ADR-008). Items marked `[ASSUMPTION AS-009]` are recalled from the format and have not been verified yet.

> **Behaviour vs data (D-11).** This chapter must stay compatible with Anki, because files go back and forth. Behaviour (chapter 11) is defined by this specification; where it differs from Anki, that is allowed, as long as the data Recall writes stays valid for Anki.

### 8.1 Conceptual model
- A **Collection** contains **Decks** (a tree via `::` names), **Deck option presets**, **Note types** (fields + card templates + CSS), **Notes**, **Cards**, the **Review log** and **Media**.
- A **Note** belongs to one note type and holds one value per field.
- A note produces one **Card** per template whose front is non-empty (standard), or one per cloze number (cloze).
- A **Card** belongs to a deck and carries the scheduling state.
- Every answer adds one **Revlog** entry.

### 8.2 Entities (logical)
| Entity | Purpose | Stored in | Used by |
|---|---|---|---|
| ENT-Collection | Global config, creation time, schema/mod times | `col` row (id 1) | All |
| ENT-Deck | Deck tree node; normal or filtered | `col.decks` JSON | M3, M7 |
| ENT-DeckConfig | Options preset | `col.dconf` JSON | M3, M8 |
| ENT-Notetype | Fields, templates, CSS, kind | `col.models` JSON | M4, M5, M6 |
| ENT-Note | Field content, tags, guid | `notes` | M5, M9 |
| ENT-Card | Scheduling state | `cards` | M7, M8, M9 |
| ENT-Revlog | Answer history | `revlog` | M8, M10 |
| ENT-Grave | Deletion tombstones (sync) | `graves` | M1 |
| ENT-Media | Binary file + name + SHA-1 | OPFS `/media/` + `app_media` table | M5, M6 |
| ENT-AppMeta | App-internal (not Anki): app schema version, settings, backups index, undo log | `app_*` tables (§8.4.2) | M1, M11, M12 |

### 8.3 ERD
```mermaid
erDiagram
  COLLECTION ||--o{ DECK : "decks JSON"
  COLLECTION ||--o{ DECKCONFIG : "dconf JSON"
  COLLECTION ||--o{ NOTETYPE : "models JSON"
  DECKCONFIG ||--o{ DECK : "conf id"
  NOTETYPE ||--|{ FIELD : flds
  NOTETYPE ||--|{ TEMPLATE : tmpls
  NOTETYPE ||--o{ NOTE : mid
  NOTE ||--|{ CARD : nid
  DECK ||--o{ CARD : did
  DECK ||--o{ CARD : "odid (filtered origin)"
  CARD ||--o{ REVLOG : cid
  NOTE }o--o{ MEDIA : "referenced in flds"
```

### 8.4 Physical schema

#### 8.4.1 Anki schema 11 (canonical, ADR-002) `[ASSUMPTION AS-009]`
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
  conf   text NOT NULL,        -- JSON, §8.5.1
  models text NOT NULL,        -- JSON {id: notetype}, §8.5.4
  decks  text NOT NULL,        -- JSON {id: deck}, §8.5.2
  dconf  text NOT NULL,        -- JSON {id: preset}, §8.5.3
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

#### 8.4.2 App-internal tables (not exported)
All are prefixed `app_` and removed in exports (WF-03).
```sql
CREATE TABLE app_meta    (key text PRIMARY KEY, value text NOT NULL);       -- appSchemaVersion, settings JSON, persisted UI state
CREATE TABLE app_media   (name text PRIMARY KEY, sha1 text NOT NULL, size integer NOT NULL, mtime integer NOT NULL);
CREATE TABLE app_undo    (seq integer PRIMARY KEY AUTOINCREMENT, label text NOT NULL, ops blob NOT NULL, created integer NOT NULL);
CREATE TABLE app_backups (file text PRIMARY KEY, created integer NOT NULL, kind text NOT NULL, size integer NOT NULL);
CREATE INDEX ix_app_media_sha1 ON app_media (sha1);
```
`[PROPOSED]` Additional search indexes (e.g. on `notes.sfld`, `revlog.id` range) are allowed if they are dropped on export.

### 8.5 JSON structures (schema 11) `[ASSUMPTION AS-009]`
Rule BR-063: every JSON object is read into a typed model **plus** an `extra` map holding unknown keys, which is written back unchanged.

#### 8.5.1 `col.conf` (selection)
| Key | Type | Default | Meaning |
|---|---|---|---|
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

#### 8.5.2 Deck (`col.decks[id]`)
Normal deck: `id`, `name` ("A::B"), `desc`, `dyn`=0, `conf` (preset id), `collapsed`, `browserCollapsed`, `extendNew`, `extendRev`, `newToday`/`revToday`/`lrnToday`/`timeToday` (each `[dayNumber, count]`), `mod`, `usn`, plus newer optional keys (`reviewLimit`, `newLimit`, `reviewLimitToday`, `newLimitToday`, `desiredRetention`) preserved via `extra`.
Filtered deck: `dyn`=1, `terms` (`[[search, limit, order]]`), `resched`, `delays`, `previewDelay`/`previewAgainSecs`… preserved.

#### 8.5.3 Deck options preset (`col.dconf[id]`)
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

#### 8.5.4 Note type (`col.models[id]`)
`id`, `name`, `type` (0 standard, 1 cloze), `mod`, `usn`, `sortf` (sort field index), `did` (last deck used), `css`, `latexPre`, `latexPost`, `latexsvg`, `req` (legacy card-generation cache, recomputed on export), `tags`, `vers`, `originalStockKind`/`originalId` (preserved),
`flds[]`: `name`, `ord`, `sticky`, `rtl`, `font`, `size`, `media` (legacy), `description`, `plainText`, `collapsed`, `excludeFromSearch`;
`tmpls[]`: `name`, `ord`, `qfmt`, `afmt`, `bqfmt`, `bafmt`, `did` (deck override or null), `bfont`, `bsize`.

#### 8.5.5 Schema 18 (read-only, import) `[ASSUMPTION AS-009]`
Tables `notetypes(id, name, mtime_secs, usn, config BLOB)`, `fields(ntid, ord, name, config BLOB)`, `templates(ntid, ord, name, mtime_secs, usn, config BLOB)`, `decks(id, name, mtime_secs, usn, common BLOB, kind BLOB)`, `deck_config(id, name, mtime_secs, usn, config BLOB)`, `config(KEY, usn, mtime_secs, val BLOB)`, `tags(tag, usn, collapsed, config)`. The BLOBs are protobuf messages defined in Anki's `notetypes.proto`, `decks.proto` and `deck_config.proto`; `config.val` values are JSON. Deck names use `0x1f` instead of `::` as the separator. `notes`, `cards`, `revlog` and `graves` have the same columns as in schema 11. The converter maps every protobuf field to the schema-11 JSON key Anki uses when it downgrades (Anki's own legacy export path is the reference).

### 8.6 Package formats
| Format | Files in ZIP | Collection file | Media map | Media files | `meta` |
|---|---|---|---|---|---|
| Legacy 1 | `collection.anki2`, `media`, `0..n` | SQLite schema 11 | JSON `{"0":"a.jpg"}` | raw | — |
| Legacy 2 | `collection.anki21` (+ optional `collection.anki2` dummy), `media`, `0..n` | SQLite schema 11 | JSON | raw | optional, version 2 |
| Latest | `collection.anki21b`, `collection.anki2` dummy, `meta`, `media`, `0..n` | zstd-compressed SQLite, schema 18 | zstd(protobuf `MediaEntries{name,size,sha1}`) | zstd-compressed | protobuf `PackageMetadata{version=3}` |
`.apkg` and `.colpkg` share these layouts. `.colpkg` represents the whole collection and is applied with replace semantics (FR-016).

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
- **Creation:** in the app or by import. **Deletion:** a note delete removes its cards and the revlog stays (Anki keeps the revlog of deleted cards) `[ASSUMPTION AS-010]`; graves are written.
- **Retention:** indefinite on the device. Backups per FR-117.
- **Wipe:** FR-124 deletes the DB, the media and the backups (OPFS directory removal) and unregisters nothing else.
- **Browser eviction:** mitigated by FR-007 and export reminders (FR-118: reminder if no export or backup download for 30 days `[PROPOSED]`).

### 8.9 Migrations
- **Anki schema:** fixed at 11 (no migration). **App tables:** `app_meta.appSchemaVersion`; forward-only, numbered SQL migrations, run in one transaction at startup before the UI (FR-114); a backup is taken before any migration that rewrites Anki tables.

### 8.10 Illustrative sample data
*Illustrative only.*
```
notes: id=1734264000000 guid="f~3QkX)p.L" mid=1342697561 mod=1734264000 usn=-1 tags=" vocab::es "
       flds="el perro\x1fthe dog" sfld="el perro" csum=2930542317
cards: id=1734264000001 nid=1734264000000 did=1 ord=0 type=2 queue=2 due=812 ivl=14 factor=2500 reps=6 lapses=0 left=0
revlog: id=1734350400000 cid=1734264000001 ease=3 ivl=14 lastIvl=6 factor=2500 time=4210 type=1
```

---

## 9. Interface Specifications

There is no HTTP API in R1. The interfaces are (a) file formats (§8.6), (b) the Worker RPC contract, (c) the card view contract and (d) the PWA platform integration.

### 9.1 Conventions
- RPC: `{id: string, method: string, params: object}` → `{id, ok: true, result} | {id, ok: false, error: {code, message, details?}}`.
- Error codes are UPPER_SNAKE (§9.5). All timestamps in the RPC are epoch ms numbers; Anki-specific encodings stay inside the Worker.
- Long operations stream progress events `{id, progress: {phase, done, total}}` and accept `cancel(id)`.

### 9.2 Worker RPC catalogue
| ID | Method | Params → Result | FR |
|---|---|---|---|
| API-001 | `collection.open` | `{}` → `{created: bool, stats}` | FR-001, FR-002 |
| API-002 | `collection.check` | `{}` → `CheckReport` | FR-009 |
| API-003 | `decks.tree` | `{now}` → `DeckNode[]` (id, name, children, counts {new, learn, review}) | FR-025 |
| API-004 | `decks.create/rename/delete/reparent` | … → `Deck` | FR-026, FR-027 |
| API-005 | `presets.list/get/save/clone/delete/assign` | … | FR-029, FR-030 |
| API-006 | `notetypes.list/get/save/clone/delete` | … ; `save` returns `{schemaChanged, cardsAdded}` | FR-035…FR-043 |
| API-007 | `notes.add` | `{notetypeId, deckId, fields[], tags[]}` → `{noteId, cardIds[], duplicate: bool}` | FR-045, FR-048 |
| API-008 | `notes.update/delete/get` | … | FR-049, FR-050 |
| API-009 | `media.add` | `{name, bytes}` → `{storedName}` | FR-052, FR-053 |
| API-010 | `media.check/deleteUnused` | … | FR-054 |
| API-011 | `study.start` | `{deckId}` → `{sessionId, counts, card: RenderedCard \| null}` | FR-068 |
| API-012 | `study.answer` | `{sessionId, cardId, rating: 1-4, timeMs}` → `{counts, next: RenderedCard \| null, waitUntil?}` | FR-070 |
| API-013 | `study.bury/suspend/flag/mark` | `{cardId \| noteId, …}` | FR-074…FR-076, FR-080 |
| API-014 | `undo` | `{}` → `{label, restoredCard?}` | FR-077 |
| API-015 | `render.card` | `{cardId \| {noteDraft, ord}, side}` → `RenderedCard {html, css, classes, audio[], typeAnswer?}` | FR-056…FR-067 |
| API-016 | `search.run` | `{query, mode: cards \| notes, sort, offset, limit≤200}` → `{total, rows[]}` | FR-096, FR-097 |
| API-017 | `browse.bulk` | `{ids[], action, args}` → `{affected}` | FR-099, FR-094 |
| API-018 | `import.inspect` | `{file: File}` → `{kind, format, counts, notetypes[], warnings[]}` | FR-010…FR-012 |
| API-019 | `import.run` | `{file, options}` → progress* → `ImportReport` | FR-013…FR-018, FR-022 |
| API-020 | `export.run` | `{scope, options}` → progress* → `{blob, fileName}` | FR-019, FR-020 |
| API-021 | `stats.get` | `{deckId?, range}` → `Stats` | FR-105…FR-110 |
| API-022 | `fsrs.optimize/computeStates` | `{presetId}` → progress* → `{params[], logLoss}` | FR-086, FR-087 |
| API-023 | `backup.create/list/restore/download` | … | FR-117, FR-118 |
| API-024 | `settings.get/set` | … | FR-120…FR-125 |
| API-025 | `card.info` | `{cardId}` → `{card, revlog[], memoryState, retrievability}` | FR-101 |

`RenderedCard`: `{cardId, side: 'front' | 'back', html, css, bodyClasses[], audio: string[], typeAnswer?: {expected?: string, comparison?: string}, nextIntervals?: [again, hard, good, easy] (labels)}`.

### 9.3 Card view contract
Input: `RenderedCard` (API-015). The card view sanitises `html` (BR-054), scopes `css` (BR-055), attaches both to its shadow root with the root classes `card cardN [nightMode night_mode] [mobile]`, replaces `[sound:…]` placeholders with app-controlled play buttons, and inserts the type-answer input where the template placed `{{type:…}}`. Output events (to the review screen): `typed(value)`, `audioPlayed(name)`, `contentRemoved(kinds[])` (for the FR-063 indicator). Key presses bubble to the app normally; while the type-answer input has focus, only Enter is handled by the app.

### 9.4 PWA platform integration
`manifest.webmanifest`: `name`, `short_name`, `start_url: "/"`, `scope: "/"`, `display: "standalone"`, icons 192/512 + maskable, `file_handlers: [{action: "/import", accept: {"application/octet-stream": [".apkg", ".colpkg"]}}]`, `share_target` (POST multipart to `/import`, handled by the SW); both are Chromium-only (FR-024). In `index.html`: `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`, `apple-touch-icon` links, `apple-mobile-web-app-capable` and `apple-mobile-web-app-status-bar-style` meta tags (FR-111, FR-129).

### 9.5 Error codes
| Code | Meaning | UI behaviour |
|---|---|---|
| IMPORT_CORRUPT | ZIP/SQLite unreadable | Error dialog; nothing changed |
| IMPORT_UNSUPPORTED_VERSION | Unknown meta version or schema | Error with the detected version |
| IMPORT_QUOTA / STORAGE_QUOTA | Quota exceeded | Rollback; storage help |
| DB_LOCKED_ELSEWHERE | Another tab holds the writer lock | "Take over" dialog |
| NOT_FOUND | Id unknown | Toast |
| VALIDATION | Invalid input (details per field) | Inline errors |
| TEMPLATE_ERROR | Template could not be parsed | Shown in the card area, as Anki does |
| INTERNAL | Unexpected | Error toast + "copy diagnostics" |

---

## 10. User Interface and User Experience

### 10.1 Information architecture and navigation
Top-level navigation (desktop: left rail; mobile: bottom bar): **Decks** · **Add** · **Browse** · **Stats** · **More** (Note types, Import/Export, Backups, Settings, Help). Routing is client-side with URL paths (`/`, `/deck/:id`, `/study/:id`, `/add`, `/edit/:noteId`, `/browse?q=`, `/notetypes/:id`, `/options/:presetId`, `/stats`, `/import`, `/export`, `/settings`, `/backups`). Deep links work offline (the SW serves `index.html` for navigation requests).

### 10.2 Screen inventory
| ID | Screen | Purpose | FR |
|---|---|---|---|
| SCR-001 | Deck list | Tree with counts; create deck; import entry | FR-025…FR-028 |
| SCR-002 | Add / Edit note | Note type, deck, field editors, tags, preview | FR-045…FR-053, FR-067 |
| SCR-003 | Deck overview | Counts, description, Study now, options | FR-032, FR-033 |
| SCR-004 | Review | Card view, reveal, rating buttons, menu (edit, bury, suspend, flag, info, undo) | FR-068…FR-082 |
| SCR-005 | Browser | Search bar, sidebar, virtual table, editor pane, bulk actions | FR-096…FR-104 |
| SCR-006 | Note types | List, add/clone, fields dialog | FR-035…FR-038 |
| SCR-007 | Template editor | Front/back/CSS tabs, live preview, template list | FR-039…FR-042 |
| SCR-008 | Deck options | Preset selector and sections: daily limits, new cards, lapses, display order, FSRS, burying, audio, timer, advanced | FR-029…FR-031, FR-084…FR-087 |
| SCR-009 | Statistics | Deck/collection scope; today, forecast, reviews, intervals, card counts | FR-105…FR-110 |
| SCR-010 | Import | File drop, detected format, options | FR-010…FR-024 |
| SCR-011 | Import report | Counts, warnings, links to the imported cards | FR-017 |
| SCR-012 | Export | Scope, format, options | FR-019…FR-023 |
| SCR-013 | Settings | Appearance, review, editor, storage, danger zone | FR-120…FR-125, FR-007, FR-008 |
| SCR-014 | Backups | List, create, restore, download | FR-117, FR-118 |
| SCR-015 | Congratulations | Done for today; next due | FR-079 |
| SCR-016 | Card info | History, state, memory state | FR-101 |

### 10.3 Key screen specification — SCR-004 Review
| Aspect | Specification |
|---|---|
| Layout | Full-height card view (scrolls if the card is taller); bottom bar: before reveal a single "Show answer" button; after reveal four buttons in a row (≥ 44×44 px touch targets), each with its interval label above (e.g. "<1m", "6m", "1d", "4d"). Top bar: deck name, remaining counts (new blue, learn red, review green, the current card's queue underlined), menu, undo. |
| Keyboard | Space/Enter reveal → then Space/Enter = Good; 1–4 ratings; `E` edit; `-` bury card; `=` bury note; `@` suspend card; `!` suspend note; Ctrl+1…7 flags; `R`/F5 replay audio; `I` card info; Ctrl/Cmd+Z undo; `Esc` back to overview. (Anki desktop key map `[PROPOSED]`.) |
| Touch | Tap the card to reveal; optional gestures (swipe) are Could. |
| States | Loading (skeleton for 150 ms or longer); waiting for learning cards ("Next card in 3 min" + countdown); error (save failed toast with retry); read-only (lock lost). |
| Type-in-answer | The input is an app element inside the card view (font-size ≥ 16 px on iOS); Enter reveals; the comparison is shown on the back. |
| A11y | The rating buttons are a labelled group; after reveal, focus moves to "Good"; the card view is a region labelled "Card"; counts are announced politely. |

### 10.4 Shared components
Deck tree item, count badges, field editor (contenteditable + HTML source toggle, sanitised on save except inside templates), tag input with autocomplete, search bar with syntax help, virtual table, confirm dialog (with typed confirmation for destructive operations), toast, progress dialog (cancellable), card view (also used for previews).

### 10.5 Forms and validation
- Deck names: non-empty, no leading/trailing spaces around `::`, unique (case-insensitive) → VALIDATION.
- Preset numbers: steps are positive numbers with the unit suffixes `s`, `m`, `h`, `d` (Anki syntax "1m 10m 1d"); limits 0…9999; ease ≥ 1.3; desired retention 0.70…0.99 (BR-040).
- Note: the first field must not be empty (Anki rule) → inline error; duplicate → warning only.

### 10.6 Empty, loading and error states
Empty collection → welcome card with "Import an Anki deck" and "Create a deck". Empty deck → "No cards — add notes". Browser with no results → syntax hints. Storage not persistent → info banner (dismissible). OPFS unavailable → persistent red banner (§7.10).

### 10.7 Responsive behaviour
< 640 px: single column, bottom navigation, browser shows list → detail as separate views. ≥ 1024 px: browser three-pane (sidebar, table, editor).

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
  - Lapse (G = 1): `S' = min(S, w11 · D^(−w12) · ((S+1)^w13 − 1) · e^(w14·(1−R)))`.
  - Same-day (short-term) review: `S' = S · e^(w17·(G−3+w18)) · S^(−w19)`.
- **BR-039 FSRS and steps.** Learning/relearning steps continue to work as in BR-030 (Anki semantics). Graduating and review intervals come from BR-038. Ease is not used; `factor` is written as Anki does (AS-009). When FSRS is switched on, the memory states of existing cards are computed from their revlog (FR-086). Cards without a usable history get the state derived from SM-2 fields, as Anki does `[ASSUMPTION]`.
- **BR-040 Option validation.** Steps: 1–20 entries, each > 0 and ≤ 365 d. Desired retention 0.70–0.99. maxIvl 1–36500. initialFactor ≥ 1300. hardFactor 1.0–2.0 (Anki permits 0.5–1.3 but it is unusual — warn only). FSRS parameters: the exact count for the version (19 or 21), each finite; otherwise "use default parameters".

#### 11.2.5 Notes and cards
- **BR-050 Card generation (standard).** For template i, a card exists if rendering the front with the note's fields yields non-empty content after removing HTML/whitespace and comparing it against the rendering with all fields empty. Generation runs on add, on edit (adds only) and when a template is added. Deck: template `did` override if set, else the target deck.
- **BR-051 Card generation (cloze).** One card per distinct N in `{{cN::…}}` across all fields referenced by `{{cloze:Field}}` (N ≥ 1, `ord` = N−1). Notes with no cloze → error "no cloze found" (an add is refused; an edit warns).
- **BR-052 Sort field.** `sfld` = the HTML-stripped value of field `sortf`; numeric strings are stored as numbers (Anki behaviour) `[ASSUMPTION]`.
- **BR-053 HTML stripping** (for `sfld`, `csum`, search "nc"): remove tags, decode entities, replace media references with their file names, trim.
- **BR-054 Card sanitisation** (D-07, ADR-006). Before display, the rendered card HTML passes an allowlist sanitiser (DOMPurify, fixed configuration under test). It removes: `script`, `iframe`, `frame`, `object`, `embed`, `applet`, `form`, `base`, `meta`, `link`, `template`, SVG `foreignObject`/`animate`/`set`/`script`, all `on*` attributes, `srcdoc`, and URLs with schemes other than relative names, `data:` (images/fonts only) and `blob:`. It keeps formatting, tables, lists, `img`, `audio`, `video`, `ruby`, `details`, `style` elements and `style`/`class` attributes. Relative media names are rewritten to `/media/<encoded name>`; `http(s)` URLs are replaced by a placeholder (NFR-PRIV-002). The sanitiser returns the kinds of removed content (for FR-063). The stored data is never modified.
- **BR-055 Card CSS scoping.** The note type CSS (and `<style>` elements in the card) are rewritten before they are attached to the shadow root: selectors `html`, `body` and `:root` → the card root element (which carries `card`, `cardN`, `nightMode`, …); `.card` stays valid; `@import` rules are removed; relative `url(...)` → `/media/…`; remote `url(...)` removed; `@font-face` rules are moved to a document-level stylesheet with media URLs. The card root has `contain: layout paint` and `isolation: isolate`, so fixed or absolutely positioned content and z-index cannot cover the app UI.

#### 11.2.6 Display order options (v3), subset for R1
| Option | Values in R1 | Default |
|---|---|---|
| New gather order | deck, ascending position, random notes, random cards | deck |
| New sort order | gathered order, card template then gathered, random | gathered order |
| New/review mix | mix, new after reviews, new before reviews | mix |
| Interday-learning/review mix | mix, after, before | mix |
| Review sort order | due date then random, due date then deck, ascending intervals, descending intervals, relative overdueness (FSRS: retrievability ascending) | due date then random |

#### 11.2.7 Import/export rules
- **BR-060** Ids that collide during import are replaced by `max(id)+1` in that table; all references are remapped.
- **BR-061 csum** = the first 8 hex characters of SHA-1(BR-053(first field)) parsed as an unsigned 32-bit integer.
- **BR-062** New cards added by the app get `due = col.conf.nextPos` (then incremented); imported new cards are renumbered after the existing maximum, keeping their relative order.
- **BR-063** Unknown JSON keys and unknown `cards.data` keys are preserved on read/write.
- **BR-064** On export without scheduling, cards are reset: type = queue = 0, ivl = 0, factor = 0, reps = lapses = left = 0, data = "", due = position; the revlog is omitted; deck "today" counters are reset.

### 11.3 Undo
Every user command produces an inverse operation set (row snapshots before the change) stored in `app_undo` within the same transaction. Undo applies the inverse in one transaction and deletes the inserted revlog/notes/cards. The stack is limited to 30 entries and cleared on import, on note type structure changes, and on restore `[PROPOSED]`.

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
On startup the DB is opened; on failure, `PRAGMA integrity_check`; if that fails → offer to restore the latest backup or to download the raw DB file for manual recovery. Never overwrite automatically (NFR-AVAIL-003).

---

## 12. Security and Authorization

### 12.1 Threat model (STRIDE, condensed)
| Asset | Threat | Vector | Mitigation | Control |
|---|---|---|---|---|
| Collection data, app UI | Script execution or UI spoofing by malicious deck content | `<script>`, `on*` handlers, `javascript:` URLs, CSS overlays in templates or fields of a shared deck | Scripts never run (D-07): allowlist sanitiser (BR-054), CSP without `'unsafe-inline'` scripts as a second layer, CSS scoping and containment (BR-055) | SEC-001, SEC-003 **Mandatory** |
| User privacy | Tracking via remote images or fonts in cards | `<img src="https://tracker">`, CSS `url()` | Remote URLs removed (BR-054/055) and blocked by the CSP (NFR-PRIV-002) | SEC-004 **Mandatory** |
| App integrity | XSS in app UI via deck names, tags, field previews | Rendering untrusted strings | The UI renders text only (no `innerHTML` with collection data outside the card view); deck descriptions sanitised with DOMPurify | SEC-002 **Mandatory** |
| Device | DoS / resource exhaustion by crafted packages | ZIP bombs, huge SQLite, deep nesting | Decompressed-size limit (configurable, default 4 GB or the quota), entry-count limit, streaming, Worker isolation, `PRAGMA` limits; abort on a mismatch between the declared and the actual size | SEC-005 **Mandatory** |
| Device | Path traversal via media names | `../../x` in the media map | Media names normalised (FR-053); OPFS paths built from sanitised names only | SEC-006 **Mandatory** |
| App delivery | Supply chain / CDN compromise | Modified JS | Strict CSP, SRI where applicable, pinned dependencies with a lockfile, `npm audit` in CI, no runtime third-party origins | SEC-007 **Mandatory** |
| Data | Loss | Eviction, corruption | FR-007, FR-117, NFR-AVAIL-003 | **Mandatory** |
| Data at rest | Disclosure on a shared device | Another person uses the browser profile | Out of scope in R1. Optional passphrase lock is Could (OQ-012) | **Recommended** |

### 12.2 Authentication and authorization
None: personal single-user app without accounts (D-08); the device and browser profile are the security boundary. ROLE-learner has full rights.

### 12.3 Content-Security-Policy (app shell)
`default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self' blob: data:; connect-src 'self'; frame-src 'none'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; manifest-src 'self'`. Delivered as an HTTP header where the host allows it, otherwise as a `<meta http-equiv>` tag in `index.html`. `style-src 'unsafe-inline'` is needed for card CSS and is acceptable because no script can run. `connect-src 'self'` is limited to loading the app's own files (NFR-PRIV-001).

### 12.4 Secrets, encryption, audit
No secrets in R1. HTTPS is required (PWA). At-rest encryption is left to the OS/browser. Audit trail: the revlog is the domain audit; app errors are logged locally in a ring buffer (no remote logging).

---

## 13. Deployment and Infrastructure

### 13.1 Environments
| Env | Purpose | Hosting |
|---|---|---|
| dev | Local Vite dev server (HTTPS for SW/OPFS testing) | Developer machine |
| preview | Per-branch preview build | Static host preview deployments `[OPEN OQ-004]` |
| prod | Public app | Static host/CDN `[OPEN OQ-004]` |

### 13.2 Hosting requirements
HTTPS; correct MIME types (`application/wasm`, `application/manifest+json`); long cache for hashed assets and `no-cache` for `index.html` and `sw.js`. No cross-origin isolation headers (COOP/COEP) are needed (ADR-009). The host serves only static files and stores no user data (D-06). The deployed commit must exist in the public repository github.com/lane4swim/learning (FR-127, D-10).

### 13.3 CI/CD
Stages: install (lockfile) → lint + type-check → unit tests (Node) → specification scenario tests (scheduler, template, search) and format fixture tests → build → E2E (Playwright: Chromium, Firefox, WebKit) → Lighthouse PWA/perf budget → licence check (all dependencies AGPL-compatible, ADR-008) → deploy (prod on a tag only; the build commit is embedded for FR-127). Before each release: the real-device iOS checklist TC-073…TC-075. Quality gates: all tests green, coverage thresholds (NFR-MAINT-001), bundle budget (NFR-PERF-005).

### 13.4 Logging, monitoring, backup, rollback
No server-side monitoring in R1 (no analytics, NFR-PRIV-001). Rollback = redeploy the previous static build. Clients update through the SW flow. Data migrations are forward-only, so a client-side downgrade is guarded: an older app version refuses to open a DB with a newer `appSchemaVersion` and shows "Please reload to update".

```mermaid
flowchart LR
  Dev[Git push] --> CI[CI: test, build, E2E] --> Host[(Static host/CDN)]
  Host -->|HTTPS| Browser[Browser: SW cache + OPFS]
```

---

## 14. Testing and Quality Assurance

### 14.1 Strategy
| Level | Scope | Tooling `[PROPOSED]` |
|---|---|---|
| Unit | Scheduler, template engine, search compiler, csum/guid/fuzz, JSON mapping | Vitest under Node |
| Specification scenarios | Tables of input → expected output written from §11 (and ts-fsrs reference values for FSRS) | Vitest, table-driven |
| Format compatibility | Packages from real Anki/AnkiDroid import correctly; exports open in Anki | Fixture packages created with Anki (pinned version AS-005) and committed; manual or scripted re-import into Anki |
| Integration | Worker + SQLite WASM + OPFS; import/export round trips | Vitest browser mode / Playwright |
| E2E | User journeys, offline, multi-tab, update flow | Playwright, 3 engines |
| Performance | NFR-PERF | Playwright traces on the reference data set |
| Security | Sanitiser, CSP, CSS containment, malicious packages | Playwright + crafted fixtures (DS-05) |
| A11y | WCAG checks | axe-core + manual screen reader pass |
| Real device (iOS) | iPhone and iPad, Safari and home-screen app: install, storage, import/export, audio, layout | Manual checklist per release (Playwright WebKit does not replace it, IOS-12) |

### 14.2 Test data
| ID | Data set | Content |
|---|---|---|
| DS-01 | Minimal fixtures per format | 1 note per stock type, each package format |
| DS-02 | Medium realistic collection | 5k notes, 3 presets, subdecks, mixed states, 50k revlog |
| DS-03 | Import corpus | 20+ public shared decks (licences checked) incl. media, cloze, image occlusion, scripts |
| DS-04 | FSRS history | Anonymised revlog of ≥ 10k reviews (synthetic or donated, OQ-013) |
| DS-05 | Malicious | ZIP bomb, path-traversal media names, script/tracker templates, corrupted SQLite |

### 14.3 Test cases (catalogue)
| ID | Title | Covers | Type |
|---|---|---|---|
| TC-001 | Schema matches §8.4 DDL | FR-001 | Unit |
| TC-005 | Answer survives a tab kill | FR-003, NFR-AVAIL-002 | E2E |
| TC-008 | Check database repairs the fixture | FR-009 | Integration |
| TC-020…TC-024 | SM-2 learning, graduation, review Hard/Good/Easy, lapse, relearning (scenario table) | BR-030…BR-033 | Spec scenario |
| TC-025 | Ease floor, maxIvl cap, ivlFct | BR-031, BR-032 | Unit |
| TC-026 | Fuzz range and determinism | BR-034, FR-088 | Unit |
| TC-027 | Leech tagging/suspension | BR-035 | Unit |
| TC-028…TC-031 | FSRS initial, success, lapse, same-day (scenario table, ts-fsrs values) | BR-037…BR-039 | Spec scenario |
| TC-032 | Deck counts with nested limits per BR-021 scenario table | BR-020, BR-021 | Spec scenario |
| TC-033 | Learn-ahead behaviour | BR-012, FR-073 | Unit |
| TC-034 | Day number across rollover and DST | BR-010 | Unit |
| TC-040 | Round trip Anki → Recall → Anki: counts and scheduling fields identical | BO-02, FR-019 | Format compatibility |
| TC-041 | FSRS memory state round trip | FR-085 | Format compatibility |
| TC-042 | Import of the latest format (anki21b, zstd, protobuf meta/media) | FR-010, FR-012 | Integration |
| TC-043 | Dummy collection.anki2 ignored | FR-011 | Integration |
| TC-044 | Merge matrix (new/newer/older/identical/conflict) | FR-013 | Integration |
| TC-045 | Same note type id, different structure | FR-015 | Integration |
| TC-046 | Cancelled import leaves the DB unchanged | FR-018 | Integration |
| TC-047 | CSV import with headers | FR-022 | Integration |
| TC-048 | Filtered deck preserved and emptied | FR-034 | Integration |
| TC-050 | Card generation on template add / conditional front | BR-050 | Unit |
| TC-060 | Template engine specification suite | FR-056 | Spec scenario |
| TC-061 | Filters | FR-057 | Unit |
| TC-062 | Cloze rendering incl. nested and hints | FR-058, BR-051 | Spec scenario |
| TC-063 | Type-answer comparison | FR-059 | Unit |
| TC-070 | Offline cold start and study | FR-112 | E2E |
| TC-071 | Update flow does not interrupt a review | FR-113 | E2E |
| TC-072 | Second tab, lock takeover | FR-116 | E2E |
| TC-073 | iOS: install via Add to Home Screen, standalone launch, safe areas, offline study, data still present after 8 days unused (installed) | FR-111, FR-128, FR-129, IOS-01 | Real device |
| TC-074 | iOS: import `.apkg` from the Files app; export via the share sheet to Files; re-import into Anki | FR-130, FR-131 | Real device |
| TC-075 | iOS: audio autoplay after reveal/answer, play button when no gesture, media via SW with `Range` | FR-060, IOS-05, IOS-07 | Real device |
| TC-080…TC-082 | Performance budgets | NFR-PERF-001…003 | Perf |
| TC-090 | Card with `<script>`, `on*` handlers, `javascript:` links, SVG script, `<iframe>`, `<meta refresh>`: nothing executes or navigates; indicator shown; stored note unchanged; CSP violation reports show no executed script | FR-063, BR-054, SEC-001 | Security |
| TC-091 | ZIP bomb / traversal rejected | SEC-005, SEC-006 | Security |
| TC-092 | Card CSS fidelity and containment: `body`/`html` selectors, `.card`, night mode, `@font-face`, `position: fixed` overlay stays inside the card area; screenshots of DS-03 decks compared with approved visual baselines | FR-062, BR-055, ADR-006 | E2E (visual) |
| TC-093 | No network request leaves the origin during a full study session with DS-03 decks that contain remote images | NFR-PRIV-001/002 | E2E |
| TC-100 | Search syntax table: query → expected card ids on DS-02 | FR-097 | Spec scenario |

---

## 15. Implementation Plan

### 15.1 Phases
| Phase | Goal | Epics | Exit criteria |
|---|---|---|---|
| P0 Foundations | Skeleton, storage, format | EP-01, EP-02 | TC-001, TC-005 green; empty collection persists offline |
| P1 Study MVP (internal) | Import an Anki deck and study it | EP-03, EP-04, EP-05 | TC-020…TC-034, TC-040…TC-046, TC-060…TC-063 green |
| P2 Authoring | Add/edit, note types, browser | EP-06, EP-07 | US-003, US-008…US-010 accepted |
| P3 Release 1 | Stats, backups, polish, a11y, perf | EP-08, EP-09 | All Must TCs green on C-04 browsers |
| R2 | Latest-format export, image occlusion authoring | — | [DEFERRED] |
Timelines are not estimated: team size and availability are unknown (OQ-014).

### 15.2 Epics
EP-01 Platform & PWA shell · EP-02 Storage & Anki format · EP-03 Import/Export · EP-04 Template rendering · EP-05 Scheduling & study · EP-06 Notes, note types & media · EP-07 Browser & search · EP-08 Statistics · EP-09 Backup, settings, hardening · EP-10 Sync *(withdrawn, D-06)*.

### 15.3 Critical path
```mermaid
flowchart LR
  IU001[IU-001 Skeleton/CI/PWA] --> IU002[IU-002 Worker RPC + SQLite OPFS]
  IU002 --> IU003[IU-003 Schema 11 + JSON models]
  IU003 --> IU010[IU-010 apkg legacy import]
  IU010 --> IU011[IU-011 latest format import]
  IU003 --> IU020[IU-020 Day/queue builder]
  IU020 --> IU021[IU-021 SM-2]
  IU021 --> IU022[IU-022 Study screen]
  IU030[IU-030 Template engine] --> IU022
  IU021 --> IU023[IU-023 FSRS]
  IU010 --> IU012[IU-012 Merge + export]
```

### 15.4 Implementation units (summary)
| IU | Objective | FR/BR | TC | Depends | Ready? |
|---|---|---|---|---|---|
| IU-001 | Vite + TS strict + Preact/Signals skeleton (§7.13 lint rules), lint, Vitest, Playwright, CI, manifest, SW precache, CSP headers | FR-111, FR-112, NFR-SEC-002 | TC-070 (shell) | — | Ready (D-12) |
| IU-002 | DB Worker: SQLite WASM with the opfs-sahpool VFS (ADR-009), RPC envelope, Web Lock single writer, persist() | FR-003, FR-007, FR-116 | TC-005, TC-072 | IU-001 | Ready (ADR-009) |
| IU-003 | `anki-format`: schema 11 DDL, typed JSON models with `extra`, defaults, stock note types, id generator, csum, guid | FR-001, FR-002, FR-004, FR-006, BR-061, BR-063 | TC-001 | IU-002 | Ready after AS-009 verification |
| IU-010 | Import legacy 1/2 `.apkg`/`.colpkg` (ZIP streaming, JSON media map) into an empty collection | FR-010, FR-011, FR-016, FR-018 | TC-040 (import half), TC-043, TC-046, TC-091 | IU-003 | Ready |
| IU-011 | Latest format: zstd, protobuf meta/media, schema 18 → 11 converter | FR-010, FR-012 | TC-042 | IU-010 | Ready (Anki `.proto` files reused, ADR-008) |
| IU-012 | Merge import + export legacy 2 | FR-013…FR-015, FR-017, FR-019, FR-020, BR-060, BR-062, BR-064 | TC-040, TC-044, TC-045 | IU-010 | Ready |
| IU-020 | Day number, rollover, queue builder, limits, counts | BR-010…BR-012, BR-020…BR-026, FR-089, FR-090, FR-093 | TC-032…TC-034 | IU-003 | Ready |
| IU-021 | SM-2 v3 answer function, fuzz, leech, revlog | BR-030…BR-036 | TC-020…TC-027 | IU-020 | Ready |
| IU-022 | Study screen, review screen using the card view, undo | FR-068…FR-080, FR-077 | TC-071, E2E study | IU-021, IU-030 | Ready |
| IU-023 | FSRS: scheduling, memory state, compute from revlog | FR-084…FR-086, BR-037…BR-039 | TC-028…TC-031, TC-041 | IU-021 | Ready |
| IU-030 | Template engine + cloze + filters + type-answer | FR-056…FR-059, BR-050, BR-051 | TC-050, TC-060…TC-063 | IU-003 | Ready |
| IU-031 | Card view: sanitiser (BR-054), CSS scoping (BR-055), Shadow DOM, audio buttons, type-answer input; media store + SW media route with `Range` support | FR-059…FR-063, FR-061, SEC-001…SEC-006, IOS-07 | TC-090, TC-092, TC-093, TC-075 | IU-002, IU-030 | Ready |
| IU-032 | iOS platform support: install guidance, safe areas, share-sheet export, picker without extension filter, About screen with licence and source link | FR-127…FR-131 | TC-073, TC-074 | IU-001, IU-012 | Ready |
| IU-033 | UI state foundation: store modules of §7.13 with unit tests, RPC client injection, route store, toast store | ADR-010 | Store unit tests | IU-001, IU-002 | Ready |
| IU-040…IU-046 | Deck list/options, Add/Edit, note types & template editor, browser & search, stats, backups, settings | M3–M5, M9–M12 | per FR | P1 | Detailed in v0.2 |

### 15.5 Definition of Ready / Done
DoR: objective, boundaries and completion criterion defined; referenced IDs `[CONFIRMED]`; no blocking `[OPEN]`. DoD: listed TCs automated and green; lint/type-check clean; no changes outside the declared modules; scenario tables and format fixtures are changed only together with the spec; the change log entry is written.

### 15.6 Implementation prompt pattern (example IU-021)
> You implement **IU-021** of "Recall SRS", spec **v0.3** (`docs/specification.md`). Authoritative: §11.2.3 (BR-030…BR-036), §8.4.1 (`cards`, `revlog` columns), §8.5.3 (preset keys), §7.12 (constraints). Build `src/domain/scheduler/sm2.ts` as a pure function `answer(card, rating, ctx) → {card, revlog}` with `ctx = {now, today, preset, collectionConf, fuzzSeed}`. Make TC-020…TC-027 pass using the scenario tables in `tests/scenarios/sched/`. Do not touch the UI or the storage modules. Write the code anew from this specification (D-11, ADR-008); do not try to reproduce Anki behaviour that the BR text does not state. If a scenario contradicts the BR text, **stop and report** the case. Do not change the scenario or the rule.

---

## 16. Risks, Assumptions, and Open Questions

### 16.1 Risks
| ID | Risk | P | I | Mitigation |
|---|---|---|---|---|
| RISK-001 | Users expect sync between devices, which is excluded (D-06) | M | M | Accepted. State it clearly in the app; make the file round trip easy (share sheet, FR-130) |
| RISK-002 | The Anki format changes (new schema, new FSRS version, new package version) | M | H | `anki-format` isolation; preserve unknown keys; format fixtures pinned to an Anki version; upgrade checklist per Anki release |
| RISK-003 | Users notice scheduling or rendering differences from Anki | M | L | Accepted (D-11); differences are documented in the release notes when known |
| RISK-004 | Browser storage eviction or limits (especially iOS Safari) | M | H | persist(), backups, export reminders, quota display |
| RISK-005 | Malicious shared decks | M | H | No script execution (D-07), sanitiser + CSP (ADR-006), TC-090 |
| RISK-006 | Licence and trademark: AGPL obligations not met (missing source offer, incompatible dependency); use of the "Anki" name | M | H | FR-127, CI licence check; product name without "Anki", described as "compatible with Anki" |
| RISK-007 | Large media collections exceed quota or memory during import/export | M | M | Streaming ZIP, per-file processing, quota pre-check |
| RISK-008 | Decks whose templates rely on JavaScript (e.g. randomised or interactive cards) do not work | H | L | Accepted (D-07); indicator FR-063 explains why |
| RISK-009 | iOS deletes the data of users who never install the app to the home screen | M | H | FR-128 install guidance, FR-007, backups and export reminders |
| RISK-010 | iOS terminates the app during a large import/export because of memory | M | M | Streaming, NFR-PERF-006, TC on a real device with the largest DS-03 deck |
| RISK-011 | A sanitiser bypass in DOMPurify | L | M | CSP blocks inline script anyway; dependency updates; TC-090 regression suite |

### 16.2 Assumptions
| ID | Assumption | Validation |
|---|---|---|
| AS-001 | Single user, personal use; no accounts | Confirmed as D-08 (v0.2) |
| AS-002 | Static hosting only; no backend | Confirmed as D-06 (v0.2) |
| AS-003 | Browser matrix as C-04 (iOS itself is confirmed; the minimum iOS 17 and the other browsers are assumed) | Product owner |
| AS-004 | Target collection size ≤ 200k cards, ≤ 2 GB media | Product owner |
| AS-005 | Reference Anki version = the latest stable release at the start of the project (to be pinned, e.g. 25.x) | Pin in IU-003 |
| AS-006 | "Check database" scope as in Anki | IU review |
| AS-007 | The FSRS optimiser can run acceptably in WASM/JS on mobile | Spike |
| AS-008 | Backup retention matches Anki defaults | Product owner |
| AS-009 | The format details in §8 (JSON keys, `cards.data`, schema 18 layout, package layout) are correct | Verify against Anki's source and fixtures in IU-003/IU-011 |
| AS-010 | The revlog is kept after a card is deleted | Verify |
| AS-011 | The day-number rule in BR-010 handles DST transitions acceptably | TC-034 |
| AS-012 | *(withdrawn in v0.3: exact Anki behaviour not required, D-11)* | — |
| AS-013 | *(withdrawn in v0.3: ts-fsrs is the FSRS reference, ADR-007)* | — |

### 16.3 Open questions
| ID | Question | Impacts | Priority | Blocking |
|---|---|---|---|---|
| OQ-001 | Who approves the spec and the releases? | Process | Low | No |
| OQ-002 | Product name and branding | §1, manifest | Low | No |
| OQ-003 | Licence of Recall | ADR-008, IU-011 | — | Answered: AGPL (D-05) |
| OQ-004 | Hosting target (GitHub Pages, Cloudflare Pages, Netlify, own server)? | §13 | Medium | Deploy only |
| OQ-005 | Is sync required? | R2 | — | Answered: no server, no sync (D-06) |
| OQ-006 | Must iOS Safari be supported in R1? | ADR-009, C-04 | — | Answered: yes (D-04) |
| OQ-007 | Should template JavaScript be supported? | FR-063 | — | Answered: no (D-07) |
| OQ-008 | Reference device for the performance NFRs | §6.1 | Medium | TC-080 |
| OQ-009 | UI framework | ADR-004 | — | Answered: Preact + Signals (D-12) |
| OQ-010 | Which UI languages are needed beyond English (e.g. German)? | FR-121 | Low | No |
| OQ-011 | Any analytics or crash reporting? | NFR-PRIV-001 | — | Answered by D-06: none (please object if you want opt-in crash reports) |
| OQ-012 | Is a passphrase lock or encryption at rest needed? | §12 | Low | No |
| OQ-013 | Source of FSRS test data (DS-04) | TC-028…TC-031 | Medium | No |
| OQ-014 | Team: who implements it (developers, AI agents), and in what time frame? | §15 | Medium | Planning |
| OQ-015 | Minimum iOS version | C-04, ADR-009 | — | Answered: iOS 17 (D-09) |
| OQ-016 | Public source repository for FR-127 | FR-127, §13 | — | Answered: github.com/lane4swim/learning (D-10) |

### 16.4 Implementation blockers
The AS-009 format verification (IU-003). OQ-003, OQ-005, OQ-006, OQ-007 (v0.2) and OQ-009, OQ-015, OQ-016 (v0.3/v0.4) are resolved.

---

## 17. Glossary and References

### 17.1 Domain terms
| Term | Definition |
|---|---|
| Collection | The user's complete data set (one SQLite DB + media) |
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
| usn | Update sequence number (sync bookkeeping) |
| Revlog | Review log; one row per answer |

### 17.2 Acronyms
SRS spaced repetition system · PWA progressive web app · SPA single-page app · OPFS Origin Private File System · SW service worker · FSRS Free Spaced Repetition Scheduler · SM-2 SuperMemo 2 algorithm · CSP Content Security Policy · WASM WebAssembly.

### 17.3 References
- Anki source code (AGPL-3.0-or-later; reused or ported under ADR-008): github.com/ankitects/anki — `rslib/src/storage/`, `rslib/src/import_export/`, `proto/anki/`.
- Anki manual: docs.ankiweb.net (deck options, searching, templates, FSRS).
- FSRS algorithm documentation and reference implementations: github.com/open-spaced-repetition (fsrs4anki wiki "The Algorithm", ts-fsrs).
- Anki database structure (community wiki): github.com/ankidroid/Anki-Android/wiki/Database-Structure.
- W3C/WHATWG: Web App Manifest, Service Workers, File System Standard (OPFS), Web Locks API, Storage API.
- WCAG 2.2.

---

## Appendix A — Traceability (excerpt)
| BO | FR | US | Screen/API | Entity | TC | IU |
|---|---|---|---|---|---|---|
| BO-01 | FR-010…FR-018 | US-002 | SCR-010/011, API-018/019 | all | TC-040…TC-046 | IU-010…IU-012 |
| BO-02 | FR-019, FR-020, FR-085 | US-013 | SCR-012, API-020 | all | TC-040, TC-041 | IU-012, IU-023 |
| BO-03 | FR-111…FR-116 | US-001 | SW, manifest | — | TC-070…TC-072 | IU-001, IU-002 |
| BO-04 | FR-083…FR-093 | US-005, US-012 | SCR-004, API-011/012 | Card, Revlog, DeckConfig | TC-020…TC-034 | IU-020…IU-023 |
| BO-05 | FR-070 | US-005 | API-012 | Card | TC-080 | IU-021, IU-022 |

## Appendix B — ADR log
ADR-001…ADR-008 (§7.11). ADR-002 and ADR-006 are written out in full. The others will be expanded once they are confirmed.

## Appendix C — Quality report (v0.1)
| Severity | Finding | Resolution |
|---|---|---|
| Major | Most functional requirements and all NFR targets are still `[PROPOSED]`; the platform-level decisions are now confirmed (D-01…D-08) | Product owner review of §1.8 scope and §3 priorities |
| Critical | The Anki data-format details (AS-009) have not been verified against Anki's source and real packages (scheduler formulas no longer need to match Anki, D-11) | IU-003 verification task with fixture packages from Anki and AnkiDroid |
| Major | Performance targets lack a reference device (OQ-008) | Decide |
| Minor | IU-040…IU-046 are only summarised | Detail in v0.2 |
| Minor | The fidelity of the Shadow DOM renderer against real decks is unproven | Spike with DS-03 during IU-031 (TC-092); fall back to option A of ADR-006 if needed |
| Minor | Screen specs exist only for SCR-004 in full form | Add SCR-001/002/005/008 in v0.2 |
| Improvement | Add a wireframe set for the mobile layouts | v0.2 |

**Verdict (v0.4):** all platform, licence, behaviour and framework decisions are settled. One Critical item remains: the AS-009 data-format verification, which is the first task of IU-003. IU-001, IU-002, IU-030 and IU-033 can start now.
