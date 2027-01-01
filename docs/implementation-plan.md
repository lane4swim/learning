# Rekal — Implementation Plan v1.17
Based on Specification v0.35 (`docs/specification.md`) · 2026-12-31 · Status: Draft, for owner review · Machine-readable form: `docs/plan.json`

## 1. Purpose and scope

This plan turns the specification into **work packages (IUs)** that AI coding agents implement one at a time, test-first, each in its own branch and pull request, reviewed and merged by the product owner (D-24). The specification stays the single source of truth: the plan adds order, slicing, test-first sequences and completion rules and never redefines requirements. Where the plan needed a rule the spec did not have, the rule was added to the spec in v0.10 (§7).

- **Covered:** all of release 1 (phases P0–P3). P0 and P1 are fully specified and `Ready`. P2 and P3 are compact (`Draft`) and are refined to full detail in a later plan revision when P1 is done, against the then-current spec.
- **Listed but not planned for R1:** IU-036 stroke order (after R1, blocked by OQ-020) and IU-011 Anki packages (EP-11, deferred, D-14/D-18).
- **Not planned (Could in R1):** FR-024 file handler, FR-027, FR-031, FR-041 (editing), FR-044, FR-047, FR-066, FR-082, FR-098, FR-109, FR-125. They can be added as packages after release 1 or when capacity allows. Should items that are not in any package: none.

## 2. Input and readiness gate

### 2.1 Input
Specification v0.19 (status: draft, approved decisions D-01…D-53). 42 packages, 171 acceptance criteria, 83 Must requirements.

### 2.2 Gate

| Check | Result | Consequence |
|---|---|---|
| Spec version and status identified | v0.19, decisions D-01…D-53 confirmed by the owner | — |
| Tech stack and test tooling confirmed | Yes: D-12 (Preact + Signals), D-13 (ADR-010), D-16 (IndexedDB), D-30 (npm, Node 24 LTS, TypeScript strict, Vite, ESLint + Prettier, Vitest, Playwright). Pinned in IU-001: TypeScript 6.0, Preact 10, ESLint 9, because typescript-eslint, @testing-library/preact and eslint-plugin-jsx-a11y do not support the newer majors yet | Gate commands are concrete (§3.3) |
| No unresolved Critical findings in the spec quality report | None (Appendix C) | Plan is not provisional |
| Every Must-FR has acceptance criteria | Most FRs have compact ACs; 37 Must-FRs had none or "—" | The package ACs here refine them; adopted into the spec through the test catalogue (§6.2) |
| Every Must-FR AC has ≥ 1 test | Gaps closed by 143 new tests TC-101…TC-243 | Adopted into spec §14.3 in v0.10 |
| Permission matrix | Single role (D-08); no authorisation tests needed | — |
| Data model and interfaces | §8.4 records, §8.5 backup format, §9.2 RPC catalogue | Contracts are frozen per package; RPC methods register per area without a central file |
| Blocking open questions | OQ-020 blocks only IU-036 (OQ-002, the name, was answered in spec v0.28: Rekal, D-72) | IU-036 `Blocked`; everything else can start |

### 2.3 Owner actions (cannot be done by an agent)

| When | Action |
|---|---|
| Before merging IU-001 | Repository → Settings → Pages → Source: **GitHub Actions** (one-time) |
| IU-031 | Approve the visual baselines of the DS-03 decks in the pull request |
| IU-034, IU-050 | Open the bench page on the reference iPhone and paste the figures into the PR (IU-050: `https://lane4swim.github.io/learning/bench/bench.html` in Safari, D-73) |
| After IU-022 (P1 exit) | Try the deployed build on an iPhone: install, import a CSV, study offline |
| IU-051 | Run the real-device checklist TC-073…TC-075 (the product name is decided: Rekal, D-72) |
| Every package | Review and merge the pull request (D-24) |

## 3. Test strategy for implementation

### 3.1 Levels and tools (D-30)

| Level | Tool | Runs where | Used for |
|---|---|---|---|
| Unit / scenario | Vitest (Node) | `npm test` | Domain modules (`scheduler`, `template`, `search`, `backup`, `csv`, `stats`, `media`, `model`), scripts. Scenario tables in `tests/scenarios/` |
| Integration | Vitest + fake-indexeddb (Node) | `npm test` | Worker services, repository, RPC, import/restore |
| Component | Vitest (jsdom) + @testing-library/preact | `npm test` | Views and stores (ADR-010 rule 10) |
| E2E | Playwright: Chromium, Firefox, WebKit, against `vite preview` of the production build | `npm run e2e` | Journeys, service worker, multi-tab, card view security and visuals |
| Accessibility | @axe-core/playwright | `npm run e2e` | WCAG 2.2 AA per screen |
| Performance | Playwright + bench page on DS-06 | `npm run perf` (CI on main, not on every PR) | NFR-PERF budgets; iPhone figures by the owner |
| CI checks | ESLint, tsc, licence check, `npm audit`, i18n coverage, bundle size | `npm run check`, CI | NFR-MAINT-002, ADR-008, FR-121, NFR-PERF-005 |
| Real device | Manual checklist | Owner, per release | TC-073…TC-075 (IOS-12) |

Order inside a package: domain logic inside-out (unit → integration → RPC); user journeys outside-in (the E2E test first as the target, then the component tests). Each package names the order in its test-first sequence.

### 3.2 Test data
Synthetic only (§14.2). DS-01 fixtures are committed per format version (IU-010, IU-012); DS-02 and DS-06 are generated from seeds (IU-015, DS-06 not committed); DS-03 is hand-made (IU-031); DS-04 from the FSRS simulator (IU-023); DS-05 malicious files (IU-016, IU-031).

### 3.3 Gate commands
`npm run lint` · `npm run typecheck` · `npm test` · `npm run build` · `npm run e2e` · `npm run check` (= lint + typecheck + test + build + i18n + licences). CI runs all of them on every pull request.

### 3.4 Definition of Done (DoD-default)
1. All tests of the package's test-first sequence implemented and passing.
2. The full suite passes; no test skipped, deleted or weakened without the owner's approval in the PR.
3. `npm run check` and `npm run e2e` green in CI.
4. Changes confined to the write set; deviations justified in the report.
5. Security criteria of the package verified (sanitiser, CSP, limits) where listed.
6. Schema migrations are forward-only and covered by a test (§8.9).
7. UI strings in English and German (FR-121); new screens pass axe.
8. One pull request per package with the implementation report: changed files, new tests with their red-phase failure line, gate result, deviations, spec questions, follow-ups (D-24).

### 3.5 NFR mapping

| NFR | Checked in |
|---|---|
| NFR-PERF-001, -002, -004, -006, -007 | IU-050 (budgets); streaming design checked in IU-012, IU-016 |
| NFR-PERF-003 | IU-034 (spike first, TC-054), IU-046 (scrolling), IU-050 |
| NFR-PERF-005 | IU-038, IU-048 (lazy loading), IU-050 (budget check; Lighthouse report of §13.3, non-blocking, D-70) |
| FR-111 installability (Chromium installability check, D-70) | IU-050 (moved from IU-004 in plan v1.2; `tests/e2e/a11y/installable.spec.ts`); IU-004 covers the manifest members and tags (TC-115, TC-116) |
| NFR-AVAIL-001/002/003 | IU-004 (offline), IU-002 + IU-022 (durability), IU-016 + IU-049 (recovery) |
| NFR-SEC-001/002, NFR-PRIV-001/002 | IU-004 (CSP, origin), IU-031 (card isolation), IU-037 (media), IU-050 (TC-093) |
| NFR-MAINT-001/002/003 | IU-001 (lint), coverage per domain package, IU-002 (repository layer) |
| NFR-COMP-001…005 | Three engines in every E2E; IU-032 + IU-051 (iOS); IU-016 (TC-051 backups) |
| NFR-A11Y-001…003 | IU-005 (frame), each UI package (axe), IU-022 (review keyboard), IU-050 |
| NFR-L10N-001 | IU-005 (infrastructure and CI check), every UI package |

### 3.6 Repository layout (fixed by IU-001)

```
src/domain/<module>/     pure TypeScript, no browser APIs (§7.12): model, scheduler, template, search, backup, csv, stats, media
src/worker/              main.ts, rpc/methods/<area>.ts (auto-registered), store/ (repository layer), services/, services/io/<kind>/handler.ts
src/ui/                  app/, state/ (stores), views/<view>/ (one folder per route), components/, cardview/, i18n/<locale>/<area>.json, styles/
src/sw/                  service worker; routes/<route>.ts
src/shared/              RPC types and error codes shared by UI and worker
tests/                   scenarios/, integration/, e2e/, perf/, fixtures/
tools/                   data generators (DS-02, DS-04, DS-06, backup fixtures)
docs/                    specification, plan, backup-format/v<N>/, perf/, release/
```
Unit tests sit next to the code (`*.test.ts`). Registration by `import.meta.glob` for RPC methods, io handlers, service-worker routes, views and message files means parallel packages never edit the same central file.

### 3.7 Shared files

A few files are touched by many packages and cannot belong to one write set: `package.json` and `package-lock.json` (dependencies, scripts), `tsconfig*.json` (a new config per execution context: `tsconfig.worker.json` for `src/worker/` and `src/shared/`, `tsconfig.sw.json` for `src/sw/`), and the two startup files `src/main.tsx` (page) and `src/worker/main.ts` (worker, owned by IU-002). A package may change them only as listed in its *Shared files* row (plan.json: `sharedFiles`), and keeps the change minimal. The validator does not count shared files as write-set overlap, so parallel packages can still collide there. Rule: when another package merged first and the pull request conflicts, merge `main` into the branch (no rebase, no force-push), keep both sides' changes, regenerate `package-lock.json` with `npm install`, and rerun the gate. Merge order within a step: the package with the fewest shared files first.

### 3.8 Prompts

Agent prompts per package are kept in `docs/prompts/IU-xxx.md`, written against the spec and plan versions they name. Written so far: IU-001…IU-006, IU-033, all P1 packages (plan v1.3), all P2 packages (plan v1.4), all P3 packages (plan v1.7; IU-051 written while blocked by OQ-002) and IU-053…IU-055 (plan v1.17). Pattern: Appendix B.

```
PLAN STATUS — Rekal — plan v1.17 (spec v0.35) — 2026-12-31
Packages: 45 total · Ready 3 · Draft 0 · Blocked 1 · Done 41 (P0, P1, P2, P3.1, P3.2 and R1.1.1: IU-001…IU-006, IU-010, IU-012…IU-017, IU-020…IU-025, IU-030…IU-035, IU-037…IU-050, IU-052, IU-053)
Critical path: IU-001 → IU-002 → IU-003 → IU-006 → IU-021 → IU-023 → IU-024 → IU-025 → IU-022 → IU-042 → IU-046 → IU-047 → IU-050 → IU-051
Coverage: Must-FR 83/83 · ACs with tests 177/177
Blocking items: OQ-020 (IU-036)
Next step: release 1 — IU-051 owner steps (tag v1.0.0-rc.2, checklist, v1.0.0). Release 1.1 — IU-053 is Done (PR #94; TC-258 budgets per D-81); IU-054 is next (the brand header of PR #92 is merged), then IU-055. Earlier: P3.1 is done (PRs #54…#58; interpretations confirmed as spec D-63…D-67). IU-050 (P3.2, release 1 verification) is Done: every container budget is met since #80 and D-71, the owner's iPhone run (iPhone 13, iOS 27.2.1, #83) meets every budget it measured, and the VoiceOver pass passes. Next is IU-051 (P3.3; the name is Rekal, D-72). Still open from P2: the owner's acceptance of US-003, US-006 and US-008…US-012 on the deployed build; follow-ups: record `originalPosition` on a new card's first answer (D-58), deep-offset sort speed in the search executor, TC-229 runtime (about 2.5 min) and the card-mode outcome wording of note actions. From P3.1, for IU-050: count the MathJax chunk as on-demand JavaScript in the bundle check (D-63), measure NFR-PERF-007 (statistics within 2 s on DS-06, D-71) and the optimiser's runtime on a real phone (AS-007); optional: reverse-mode or sparse gradients for the optimiser if phones need it
```

## 4. Plan overview

### 4.1 Phases

| Phase | Goal | Packages | Exit criterion |
|---|---|---|---|
| P0 Foundations | Toolchain, PWA shell, worker, data model, UI state | IU-001…IU-006, IU-033 | `npm run check` and E2E green; the empty app is live on GitHub Pages, installable and offline-capable; TC-001, TC-070 (shell), TC-072 green |
| P1 Study MVP | Import CSV, study, back up and restore | IU-010, IU-012…IU-017, IU-020…IU-025, IU-030…IU-032, IU-034, IU-035, IU-037, IU-040 | Spec §15.1 P1 criteria (TC-020…TC-034, TC-041, TC-046, TC-047, TC-049, TC-051…TC-055, TC-060…TC-063) plus the IU-022 journey green on three engines; owner tried it on an iPhone |
| P2 Authoring | Notes, note types, deck options, browser | IU-041…IU-047 | US-003, US-006, US-008…US-012 accepted by the owner |
| P3 Release 1 | Statistics, backups UI, settings, polish, verification | IU-038, IU-039, IU-048…IU-052 | All Must TCs green on C-04 browsers; IU-050 report; real-device checklist; v1.0.0 tagged |
| R1.1 Motivation | Daily goal, streak, session summary, deck progress, memory forecast, achievements (EP-12, D-79) | IU-053…IU-055 | TC-251…TC-258 green; US-018 accepted by the owner; deployed as v1.1.0 |
| Later | Stroke order; Anki packages | IU-036; IU-011 (EP-11) | After release 1 (D-18, D-29) |

### 4.2 Epics → packages

| Epic | Packages |
|---|---|
| EP-01 Platform & PWA shell | IU-001, IU-004, IU-005, IU-033, IU-032 |
| EP-02 Storage & data model | IU-002, IU-003, IU-006 |
| EP-03 CSV/TSV & JSON backups | IU-010, IU-012, IU-013, IU-015, IU-016, IU-017 |
| EP-04 Template rendering | IU-030, IU-031, IU-038, IU-036 (later) |
| EP-05 Scheduling & study | IU-020…IU-025, IU-040, IU-045, IU-039 |
| EP-06 Notes, note types & media | IU-037, IU-041…IU-044 |
| EP-07 Browser & search | IU-034, IU-046, IU-047 |
| EP-08 Statistics | IU-035, IU-048 |
| EP-09 Backup UI, settings, hardening | IU-014, IU-049, IU-050, IU-051, IU-052 |
| EP-11 Anki packages (deferred) | IU-011 |
| EP-12 Motivation (release 1.1) | IU-053, IU-054, IU-055 |

### 4.3 Schedule (parallel groups)

Phases run in order: a phase starts when the previous phase's exit criterion holds. Inside a phase, the packages of one step can run in parallel (no dependency between them, disjoint write sets, checked by the validator); a step starts when the hard dependencies of its packages are merged. Contract dependencies (dashed in the graph) only need the contract, so the consumer may start against a stub.

| Phase | Step | Packages (parallel) | Sizes |
|---|---|---|---|
| P0 | P0.1 | IU-001 Toolchain, CI and test harness | M |
| P0 | P0.2 | IU-002 DB worker, RPC and writer lock, IU-004 PWA shell: manifest, service worker, CSP, offline, IU-005 App frame: navigation, routing, i18n, theme tokens | M M M |
| P0 | P0.3 | IU-003 Collection schema, record types, ids and migrations, IU-033 UI state foundation: RPC client, toasts, lock and update banners | M M |
| P0 | P0.4 | IU-006 Derived note fields and stock collection content | M |
| P1 | P1.1 | IU-012 Backup writer and backup format v1, IU-020 Day number, rollover and queue builder, IU-021 SM-2 answer function, fuzz, leech and revlog, IU-030 Template engine, cloze, card generation and render service, IU-032 iOS install guidance, safe areas and About screen, IU-035 Daily statistics aggregates, IU-037 Media store and service-worker media route | M L M L S M M |
| P1 | P1.2 | IU-010 CSV/TSV import and TSV export (worker), IU-016 Backup validation and atomic restore, IU-023 FSRS scheduling, memory state and synthetic histories, IU-031 Card view: sanitiser, CSS scoping, Shadow DOM, audio, type-answer, IU-040 Deck list, deck overview and deck management | L L M L M |
| P1 | P1.3 | IU-013 Import screen: CSV mapping and backup restore, IU-014 Automatic backups and retention, IU-015 Test data generators DS-02 and DS-06, IU-017 Export screen and file delivery, IU-024 Study session service: start, answer, waiting, leech | M M M S L |
| P1 | P1.4 | IU-025 Card actions and undo, IU-034 Search engine: parser, index planner, streaming executor | M L |
| P1 | P1.5 | IU-022 Review screen and congratulations | L |
| P2 | P2.1 | IU-041 Notes service: add, update, delete, tags, duplicates, IU-045 Deck options: presets service and screen | M M |
| P2 | P2.2 | IU-042 Add/Edit note screen, field editor, media and preview, IU-043 Note type service: fields, templates, CSS | L M |
| P2 | P2.3 | IU-044 Note types and template editor screens, IU-046 Browser: search, list and bulk actions | M L |
| P2 | P2.4 | IU-047 Browser extras: card info, find and replace, reset and reposition | M |
| P3 | P3.1 | IU-038 MathJax rendering, IU-039 FSRS parameter optimiser, IU-048 Statistics service and screen, IU-049 Backups screen, check collection and check media, IU-052 Settings screen, collection options and wipe | S M M M M |
| P3 | P3.2 | IU-050 Release 1 verification: journeys, performance, privacy, accessibility | L |
| P3 | P3.3 | IU-051 Release 1 readiness: real devices, name, tag deploy | S |
| R1.1 | R1.1.1 | IU-053 Motivation core: rules and motivation.* service | L |
| R1.1 | R1.1.2 | IU-054 Daily goal, streak and session summary UI | M |
| R1.1 | R1.1.3 | IU-055 Deck progress, memory forecast and achievements UI | M |
| later | later.1 | IU-036 Stroke-order component {{strokes:…}} | L |

Serialised by choice: IU-021 → IU-023 (both edit `src/domain/scheduler/answer.ts`); IU-012 → IU-016 (both edit the backup io handler); IU-001 → IU-004 (both edit `index.html` and `vite.config.ts`); IU-001 → IU-005 → IU-033 (all edit `src/ui/app/App.tsx`).

### 4.4 Dependency graph and critical path

Waves here are computed from dependencies only (phases ignored); solid arrow = hard dependency, dashed = contract dependency, thick = critical path.

```mermaid
flowchart LR
  subgraph W0[Wave 0]
    IU_001["IU-001 Toolchain, CI and test harness"]
  end
  subgraph W1[Wave 1]
    IU_002["IU-002 DB worker, RPC and writer lock"]
    IU_004["IU-004 PWA shell: manifest, service worker, CSP, offline"]
    IU_005["IU-005 App frame: navigation, routing, i18n, theme tokens"]
  end
  subgraph W2[Wave 2]
    IU_003["IU-003 Collection schema, record types, ids and migrations"]
    IU_032["IU-032 iOS install guidance, safe areas and About screen"]
    IU_033["IU-033 UI state foundation: RPC client, toasts, lock and update banners"]
  end
  subgraph W3[Wave 3]
    IU_006["IU-006 Derived note fields and stock collection content"]
  end
  subgraph W4[Wave 4]
    IU_012["IU-012 Backup writer and backup format v1"]
    IU_020["IU-020 Day number, rollover and queue builder"]
    IU_021["IU-021 SM-2 answer function, fuzz, leech and revlog"]
    IU_030["IU-030 Template engine, cloze, card generation and render service"]
    IU_035["IU-035 Daily statistics aggregates"]
    IU_037["IU-037 Media store and service-worker media route"]
  end
  subgraph W5[Wave 5]
    IU_010["IU-010 CSV/TSV import and TSV export (worker)"]
    IU_016["IU-016 Backup validation and atomic restore"]
    IU_023["IU-023 FSRS scheduling, memory state and synthetic histories"]
    IU_031["IU-031 Card view: sanitiser, CSS scoping, Shadow DOM, audio, type-answer"]
    IU_040["IU-040 Deck list, deck overview and deck management"]
  end
  subgraph W6[Wave 6]
    IU_013["IU-013 Import screen: CSV mapping and backup restore"]
    IU_014["IU-014 Automatic backups and retention"]
    IU_015["IU-015 Test data generators DS-02 and DS-06"]
    IU_017["IU-017 Export screen and file delivery"]
    IU_024["IU-024 Study session service: start, answer, waiting, leech"]
    IU_036["IU-036 Stroke-order component {{strokes:…}}"]
    IU_038["IU-038 MathJax rendering"]
    IU_045["IU-045 Deck options: presets service and screen"]
  end
  subgraph W7[Wave 7]
    IU_025["IU-025 Card actions and undo"]
    IU_034["IU-034 Search engine: parser, index planner, streaming executor"]
    IU_039["IU-039 FSRS parameter optimiser"]
    IU_048["IU-048 Statistics service and screen"]
    IU_049["IU-049 Backups screen, check collection and check media"]
  end
  subgraph W8[Wave 8]
    IU_022["IU-022 Review screen and congratulations"]
    IU_041["IU-041 Notes service: add, update, delete, tags, duplicates"]
  end
  subgraph W9[Wave 9]
    IU_042["IU-042 Add/Edit note screen, field editor, media and preview"]
    IU_043["IU-043 Note type service: fields, templates, CSS"]
    IU_052["IU-052 Settings screen, collection options and wipe"]
  end
  subgraph W10[Wave 10]
    IU_044["IU-044 Note types and template editor screens"]
    IU_046["IU-046 Browser: search, list and bulk actions"]
    IU_053["IU-053 Motivation core: rules and motivation.* service"]
  end
  subgraph W11[Wave 11]
    IU_047["IU-047 Browser extras: card info, find and replace, reset and reposition"]
    IU_054["IU-054 Daily goal, streak and session summary UI"]
  end
  subgraph W12[Wave 12]
    IU_050["IU-050 Release 1 verification: journeys, performance, privacy, accessibility"]
    IU_055["IU-055 Deck progress, memory forecast and achievements UI"]
  end
  subgraph W13[Wave 13]
    IU_051["IU-051 Release 1 readiness: real devices, name, tag deploy"]
  end
  IU_001 ==> IU_002
  IU_002 ==> IU_003
  IU_001 --> IU_004
  IU_001 --> IU_005
  IU_003 ==> IU_006
  IU_030 --> IU_010
  IU_002 --> IU_010
  IU_006 --> IU_012
  IU_010 --> IU_013
  IU_016 --> IU_013
  IU_033 --> IU_013
  IU_016 --> IU_014
  IU_016 --> IU_015
  IU_012 --> IU_016
  IU_035 --> IU_016
  IU_037 --> IU_016
  IU_012 --> IU_017
  IU_010 --> IU_017
  IU_033 --> IU_017
  IU_006 --> IU_020
  IU_006 ==> IU_021
  IU_024 --> IU_022
  IU_025 ==> IU_022
  IU_031 --> IU_022
  IU_040 --> IU_022
  IU_013 --> IU_022
  IU_021 ==> IU_023
  IU_020 --> IU_024
  IU_023 ==> IU_024
  IU_030 --> IU_024
  IU_035 --> IU_024
  IU_024 ==> IU_025
  IU_006 --> IU_030
  IU_030 -.-> IU_031
  IU_037 --> IU_031
  IU_005 --> IU_031
  IU_005 --> IU_032
  IU_004 --> IU_032
  IU_002 --> IU_033
  IU_004 --> IU_033
  IU_005 --> IU_033
  IU_015 --> IU_034
  IU_020 --> IU_034
  IU_006 --> IU_035
  IU_031 --> IU_036
  IU_006 --> IU_037
  IU_004 --> IU_037
  IU_031 --> IU_038
  IU_045 --> IU_039
  IU_023 --> IU_039
  IU_020 --> IU_040
  IU_033 --> IU_040
  IU_030 --> IU_041
  IU_025 --> IU_041
  IU_041 --> IU_042
  IU_031 --> IU_042
  IU_022 ==> IU_042
  IU_041 --> IU_043
  IU_043 --> IU_044
  IU_031 --> IU_044
  IU_023 --> IU_045
  IU_040 --> IU_045
  IU_034 --> IU_046
  IU_042 ==> IU_046
  IU_014 --> IU_046
  IU_046 ==> IU_047
  IU_035 --> IU_048
  IU_024 --> IU_048
  IU_005 --> IU_048
  IU_014 --> IU_049
  IU_016 --> IU_049
  IU_017 --> IU_049
  IU_035 --> IU_049
  IU_037 --> IU_049
  IU_022 --> IU_050
  IU_032 --> IU_050
  IU_038 --> IU_050
  IU_039 --> IU_050
  IU_044 --> IU_050
  IU_045 --> IU_050
  IU_047 ==> IU_050
  IU_048 --> IU_050
  IU_049 --> IU_050
  IU_052 --> IU_050
  IU_050 ==> IU_051
  IU_033 --> IU_052
  IU_006 --> IU_052
  IU_022 --> IU_052
  IU_045 --> IU_052
  IU_035 --> IU_053
  IU_048 --> IU_053
  IU_052 --> IU_053
  IU_053 --> IU_054
  IU_053 --> IU_055
  IU_054 --> IU_055
  style IU_001 stroke-width:3px
  style IU_002 stroke-width:3px
  style IU_003 stroke-width:3px
  style IU_006 stroke-width:3px
  style IU_021 stroke-width:3px
  style IU_023 stroke-width:3px
  style IU_024 stroke-width:3px
  style IU_025 stroke-width:3px
  style IU_022 stroke-width:3px
  style IU_042 stroke-width:3px
  style IU_046 stroke-width:3px
  style IU_047 stroke-width:3px
  style IU_050 stroke-width:3px
  style IU_051 stroke-width:3px
```

**Critical path** (size-weighted): IU-001 → IU-002 → IU-003 → IU-006 → IU-021 → IU-023 → IU-024 → IU-025 → IU-022 → IU-042 → IU-046 → IU-047 → IU-050 → IU-051. The scheduler chain (IU-021 → IU-023 → IU-024 → IU-025 → IU-022) is the longest stretch of P1; start IU-021 as early as IU-006 is merged.

## 5. Work packages

Field order per package: test-first sequence before implementation steps (TDD). Test ids TC-101 and higher are new and listed in §6.2. `DoD-default` = §3.4.

### 5.1 P0 Foundations

#### IU-001 Toolchain, CI and test harness
Status: Done · Spec v0.10 · Plan v1.1 · Phase P0 · EP-01 · Size M · Step P0.1 · Parallel-safe with: —

| Field | Content |
|---|---|
| Objective | An empty Preact + Signals app builds with the confirmed toolchain (D-30). CI runs lint, type-check, unit tests, build, E2E on three engines, licence and audit checks, and is proven to fail on a failing test. Every merge to main deploys to GitHub Pages under /learning/ (D-31). |
| Traceability | ADR-003, ADR-004, ADR-008, ADR-010, NFR-MAINT-002, §7.12, §7.13, §13.3, D-21, D-24, D-30, D-31 |
| Test-first sequence | 1. TC-101 (unit) Harness smoke: a domain unit test runs under Vitest (Node) and a component test renders the App root with @testing-library/preact (jsdom) — red: no Vitest configuration and no App component · 2. TC-102 (ci) Red proof: a deliberately failing unit test on a throwaway branch makes the CI job fail with the test name; after removal the job passes — red: intentional assertion failure · 3. TC-103 (unit) Lint rules of ADR-010: a fixture importing useState/useReducer from preact/hooks or preact/compat, and a fixture with `any` under src/domain/, are reported by ESLint (Node API) — red: rules not configured, ESLint reports nothing · 4. TC-104 (e2e) E2E smoke: the built site served by `vite preview` under /learning/ renders the app root without console errors in Chromium, Firefox and WebKit — red: no Playwright configuration · 5. TC-105 (unit) Licence check: the script fails for a fixture dependency whose licence is not on the AGPL-compatible allowlist and passes for the real lockfile — red: script missing · 6. TC-106 (ci) Deploy smoke: after a merge to main the deploy job publishes to GitHub Pages and a follow-up step fetches the live index.html and finds the build-commit meta tag equal to the merged SHA; pull requests only upload the built site as an artifact — red: no deploy workflow |
| Acceptance criteria | **AC-IU-001-1** (D-30) → TC-101: Given a clean checkout and Node 24 LTS, when `npm ci && npm run check` runs, then lint, type-check, unit tests and build all pass.<br>**AC-IU-001-2** (§13.3) → TC-102: Given a pull request containing a failing unit test, when CI runs, then the CI job fails and names the test; after the test is removed the job passes.<br>**AC-IU-001-3** (ADR-010, NFR-MAINT-002) → TC-103: Given a source file that imports useState or useReducer, or uses `any` in src/domain/, when `npm run lint` runs, then ESLint reports an error for each case.<br>**AC-IU-001-4** (C-04) → TC-104: Given the production build served under /learning/, when `npm run e2e` runs, then the app root renders without console errors in Chromium, Firefox and WebKit.<br>**AC-IU-001-5** (ADR-008, SEC-007) → TC-105: Given a dependency whose licence is not AGPL-compatible, when the licence check runs in CI, then CI fails and names the package and licence.<br>**AC-IU-001-6** (D-21, D-31, FR-127) → TC-106: Given a merge to main with green CI, when the deploy workflow runs, then https://lane4swim.github.io/learning/ serves the new build, whose build-commit meta tag equals the merged commit; pull requests do not deploy. |
| Implementation steps | package.json (type module, engines node >= 24, scripts: dev, build, preview, lint, format, typecheck, test, e2e, check, licenses) and .nvmrc.<br>Vite with @preact/preset-vite, base '/learning/' (overridable for local preview), build-commit meta tag injected from the CI SHA.<br>tsconfig strict (+ noUncheckedIndexedAccess, exactOptionalPropertyTypes), separate configs for app, worker, sw and node scripts.<br>ESLint flat config: typescript-eslint strict-type-checked, eslint-plugin-jsx-a11y, no-restricted-imports for useState/useReducer (ADR-010), no-explicit-any under src/domain/; Prettier; eslint-config-prettier.<br>Vitest projects: 'node' (src/domain, src/worker, scripts) and 'jsdom' (src/ui); coverage provider v8 (thresholds are switched on per module by later packages, NFR-MAINT-001).<br>Playwright: Chromium, Firefox, WebKit; webServer = `vite preview` on the production build; trace off by default.<br>Folder skeleton of plan §3.6 (src/domain, src/worker, src/ui, src/sw, src/shared, tests/...).<br>GitHub Actions: ci.yml (PR + main: install, lint, typecheck, unit, build, e2e, licences, npm audit --audit-level=high, upload site artifact); deploy.yml (main only, after CI: configure-pages, upload-pages-artifact, deploy-pages, live smoke).<br>LICENSE (AGPL-3.0-or-later full text, also copied into the build output), CLAUDE.md from plan Appendix A, README development section. |
| Write set | `package.json`, `package-lock.json`, `.nvmrc`, `tsconfig files`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `eslint.config.js`, `.prettierrc`, `.github/workflows/`, `scripts/check-licenses.mjs`, `index.html`, `src/main.tsx`, `src/ui/app/App.tsx`, `tests/e2e/smoke.spec.ts`, `tests/fixtures/lint/`, `LICENSE`, `CLAUDE.md`, `.gitignore`, `README.md` |
| Must not change | docs/specification.md, docs/implementation-plan.md, docs/plan.json |
| Dependencies | — |
| Fixed decisions | D-30: npm, Node 24 LTS, TypeScript strict, Vite, Preact + @preact/signals, ESLint + Prettier, Vitest, Playwright; D-31: deploy every merge to main to GitHub Pages; pull requests upload an artifact only; ADR-010 lint rules; base path /learning/; AGPL-3.0-or-later LICENSE |
| Developer discretion | Exact ESLint rule set beyond the fixed rules; Script names beyond those listed; CI job layout and caching |
| Completion criterion | DoD-default; CI green on the pull request including E2E on three engines; the report links the red-proof CI run; the owner has enabled GitHub Pages with source 'GitHub Actions' (owner action, see plan §2.3) and the live smoke step passed after merge. |
| Open items | None |

#### IU-002 DB worker, RPC and writer lock
Status: Done (PR #4) · Spec v0.10 · Plan v1.1 · Phase P0 · EP-02 · Size M · Step P0.2 · Parallel-safe with: IU-004, IU-005

| Field | Content |
|---|---|
| Objective | A dedicated worker owns all IndexedDB access behind the typed RPC of §9.1. Only the tab that holds the writer lock can write. The active database is resolved through the recall-meta pointer, leftover databases from unfinished restores are removed, and persistent storage is requested. |
| Traceability | FR-003, FR-007, FR-116, BR-066, §7.4, §7.10, §8.4.3, §9.1, §9.5, §11.4, ADR-002, NFR-MAINT-003, IOS-02, NFR-AVAIL-002 |
| Test-first sequence | 1. TC-107 (integration) RPC envelope: a registered method round-trips {id, ok, result}; a method throwing a coded error returns {ok:false, error:{code}}; an unexpected exception returns INTERNAL — red: worker RPC module missing · 2. TC-108 (integration) Long operations stream {id, progress} events and cancel(id) ends them with error code CANCELLED — red: no progress or cancel support · 3. TC-109 (integration) Repository command helper: when one request of a multi-store command fails, no store of that command is changed (fake-indexeddb) — red: transaction helper missing · 4. TC-110 (integration) Startup: with no pointer a new recall-<id> database and the pointer are created; a recall-* database that is not active (and not recall-backups or recall-meta) is deleted; recall-backups is never touched — red: pointer module missing · 5. TC-111 (integration) Opening an active database with a higher version than the app's returns DB_VERSION_NEWER and does not modify it — red: no version guard · 6. TC-112 (integration) Writer lock: a second worker instance without the lock rejects writes with DB_LOCKED_ELSEWHERE; after steal the first instance is notified (BroadcastChannel) and switches to read-only — red: lock module missing · 7. TC-113 (unit) persist() is requested once on first start; storage.status returns {persisted, usage, quota} — red: storage service missing · 8. TC-114 (e2e) A write confirmed by the RPC survives terminating the worker and reloading the page (Chromium, Firefox, WebKit) — red: no worker to write through |
| Acceptance criteria | **AC-IU-002-1** (§9.1, §9.5) → TC-107: Given the worker is running, when the page calls a registered method, a method that throws a coded error, and a method that throws an unexpected exception, then the responses are {ok:true,result}, {ok:false,error.code=<code>} and {ok:false,error.code=INTERNAL}.<br>**AC-IU-002-2** (§9.1) → TC-108: Given a long-running method, when it runs and the page calls cancel(id), then progress events arrive in order and the call ends with CANCELLED.<br>**AC-IU-002-3** (FR-003, §8.4.3) → TC-109: Given a command that writes to several stores, when one of its requests fails, then none of the stores is changed and the caller receives an error.<br>**AC-IU-002-4** (BR-066) → TC-110: Given IndexedDB contains recall-meta, recall-backups, the active recall-<id> and a leftover recall-<other>, when the worker starts, then the leftover database is deleted and the others are unchanged; on a fresh profile a database and the pointer are created.<br>**AC-IU-002-5** (§8.9, §13.4) → TC-111: Given the active database has a higher version than the app supports, when the worker opens it, then the call fails with DB_VERSION_NEWER and the database is unchanged.<br>**AC-IU-002-6** (FR-116, §11.4) → TC-112: Given two worker instances on the same origin, when the second requests the lock with steal and then writes, then the first is notified and rejects further writes with DB_LOCKED_ELSEWHERE; the second's write succeeds.<br>**AC-IU-002-7** (FR-007, FR-003, NFR-AVAIL-002) → TC-113, TC-114: Given a fresh profile, when the app starts, writes a record and the worker is terminated before reload, then persist() was requested once, storage.status reports the result, and the record is present after reload. |
| Implementation steps | src/shared/rpc.ts: envelope, method type map, error type with codes of §9.5 (+ CANCELLED, spec v0.10).<br>src/worker/main.ts: message loop, serial command queue, method discovery via import.meta.glob('./rpc/methods/*.ts').<br>src/worker/rpc/methods/io.ts: import.inspect / import.run / export.run dispatching by `kind` to handlers discovered via import.meta.glob('../../services/io/*/handler.ts') (tested with a fake handler).<br>src/worker/store/: db.ts (open via pointer, version guard), pointer.ts (recall-meta, cleanup), tx.ts (command helper per §8.4.3 rules 1-4, durability 'strict' where supported), lock.ts (Web Locks + BroadcastChannel).<br>src/worker/services/storage.ts + methods/storage.ts: persist(), estimate().<br>src/ui/worker-client/: low-level client that spawns the worker and correlates responses (the signals-based client comes in IU-033). |
| Write set | `src/shared/rpc.ts`, `src/shared/errors.ts`, `src/worker/main.ts`, `src/worker/rpc/`, `src/worker/store/db.ts`, `src/worker/store/pointer.ts`, `src/worker/store/tx.ts`, `src/worker/store/lock.ts`, `src/worker/services/storage.ts`, `src/ui/worker-client/`, `tests/integration/worker/`, `tests/e2e/durability.spec.ts` |
| Shared files (§3.7) | package.json / package-lock.json (idb, fake-indexeddb); new tsconfig.worker.json (WebWorker lib) + exclude src/worker/ in tsconfig.app.json + typecheck script; src/main.tsx (start the worker client; e2e-mode-only test hook) |
| Must not change | CI workflows, lint configuration, docs/ |
| Dependencies | IU-001 (hard) |
| Fixed decisions | idb (ISC) as the only IndexedDB wrapper (ADR-002); One method file per area under src/worker/rpc/methods/ and one handler per io kind under src/worker/services/io/<kind>/, both discovered by import.meta.glob: later packages never edit a central registry; Error codes of §9.5; Lock name recall-db-writer (§11.4) |
| Developer discretion | Internal module structure; Whether read-only tabs run their own worker or show only the takeover screen (§11.4) |
| Completion criterion | DoD-default; integration tests green under fake-indexeddb; durability E2E green on three engines. |
| Open items | None |

#### IU-004 PWA shell: manifest, service worker, CSP, offline
Status: Done (PR #6) · Spec v0.10 · Plan v1.1 · Phase P0 · EP-01 · Size M · Step P0.2 · Parallel-safe with: IU-002, IU-005

| Field | Content |
|---|---|
| Objective | The app is installable, starts offline after the first visit, serves deep links offline, enforces the CSP of §12.3 through a meta tag, and signals new versions to the page without reloading on its own. |
| Traceability | FR-111, FR-112, FR-113, NFR-SEC-002, NFR-PRIV-001, NFR-AVAIL-001, §9.4, §11.5, §12.3, §13.2, IOS-11, D-21, TC-070 |
| Test-first sequence | 1. TC-115 (unit) Built manifest: name, short_name, start_url './', scope './', display standalone, icons 192/512 + maskable, file_handlers as §9.4 — red: no manifest in the build · 2. TC-116 (unit) Built index.html: CSP meta equal to §12.3, viewport-fit=cover, apple-touch-icon and apple-mobile-web-app tags; 404.html is byte-identical to index.html — red: tags and 404.html missing · 3. TC-070 (e2e) TC-070 (shell part): after the first load, the app shell and a deep link (/learning/stats) load with the network offline — red: no service worker · 4. TC-117 (e2e) Update: when a second build is deployed, the page receives an update-available event; nothing reloads until applyUpdate() is called, which activates the new worker and reloads — red: no update handling · 5. TC-118 (e2e) An inline script and an inline event handler injected into the page do not run and raise securitypolicyviolation — red: CSP not set · 6. TC-119 (e2e) During the first load and an offline restart no request leaves the origin — red: request log check missing |
| Acceptance criteria | **AC-IU-004-1** (FR-111, §9.4) → TC-115, TC-116: Given the production build, when the manifest and index.html are inspected, then all manifest members of §9.4 and the Apple tags are present (the installability check moved to IU-050 in plan v1.2; D-70).<br>**AC-IU-004-2** (FR-112, TC-070, §13.2) → TC-070, TC-116: Given the app was loaded once, when the network goes offline and the user reloads or opens /learning/stats directly, then the app shell renders with the right route.<br>**AC-IU-004-3** (FR-113) → TC-117: Given a newer build is published while the app is open, when the service worker finds it, then the page gets update-available and keeps running; only applyUpdate() activates and reloads.<br>**AC-IU-004-4** (NFR-SEC-002, §12.3) → TC-118: Given the CSP meta tag is active, when an inline script or event-handler attribute is injected, then it does not run and a CSP violation is reported.<br>**AC-IU-004-5** (NFR-PRIV-001) → TC-119: Given a first load followed by an offline restart, when all requests are recorded, then every request targets the app origin. |
| Implementation steps | public/manifest.webmanifest and placeholder icons ('Recall' placeholder name, OQ-002).<br>index.html head: CSP meta (§12.3), viewport, Apple tags; post-build step copies index.html to 404.html.<br>src/sw/: precache of hashed assets, network-first index.html with cache fallback, navigation fallback for deep links, routes split into src/sw/routes/*.ts so IU-037 can add the media route without touching the core.<br>src/ui/pwa/register.ts: registration with scope /learning/, update detection, applyUpdate(); exposes events only (the banner UI is IU-033). |
| Write set | `public/manifest.webmanifest`, `public/icons/`, `index.html`, `vite.config.ts`, `src/sw/sw.ts`, `src/sw/routes/precache.ts`, `src/ui/pwa/`, `scripts/postbuild.mjs`, `tests/e2e/pwa/`, `tests/unit/build-output/` |
| Shared files (§3.7) | package.json / package-lock.json (service-worker tooling, postbuild step); new tsconfig.sw.json (WebWorker lib) + exclude src/sw/ in tsconfig.app.json + typecheck script; src/main.tsx (register the service worker) |
| Must not change | src/worker/, src/ui/state/, CI workflows |
| Dependencies | IU-001 (hard) |
| Fixed decisions | CSP text of §12.3 delivered as a meta tag (§13.2); Network-first for index.html, cache-first for hashed assets (§11.5); No automatic reload (FR-113) |
| Developer discretion | Workbox via vite-plugin-pwa (injectManifest) or a hand-written service worker (§7.3), as long as custom routes can be added in src/sw/routes/ and all licences are AGPL-compatible |
| Completion criterion | DoD-default; E2E green on three engines (Firefox: service-worker tests may be skipped only where Playwright does not support them, with the reason in the report). |
| Open items | None |

#### IU-005 App frame: navigation, routing, i18n, theme tokens
Status: Done (PR #7) · Spec v0.10 · Plan v1.1 · Phase P0 · EP-01 · Size M · Step P0.2 · Parallel-safe with: IU-002, IU-004

| Field | Content |
|---|---|
| Objective | The app has its navigation (§10.1), a URL-driven route store, placeholder views for every route, English and German UI strings with ICU messages and a CI coverage check, light/dark design tokens and safe-area-aware layout. |
| Traceability | FR-121, NFR-L10N-001, NFR-COMP-003, NFR-A11Y-001, NFR-A11Y-003, §7.13, §10.1, §10.7, §10.8, §10.9, D-23, ADR-010 |
| Test-first sequence | 1. TC-120 (unit) routeStore: every path of §10.1 parses to a route with params (base /learning/); navigate() updates the URL; back/forward update the signal; unknown paths map to a not-found route — red: route store missing · 2. TC-121 (unit) Locale selection: de-AT → de, en-GB → en, fr → en; override() switches immediately; ICU plurals format correctly in both languages — red: i18n module missing · 3. TC-122 (unit) String coverage script fails when a key exists in one locale only and passes for the committed message files — red: script missing · 4. TC-123 (e2e) Navigation renders as bottom bar below 640 px and as left rail from 1024 px; every item navigates; the navigation is a labelled landmark — red: no navigation · 5. TC-124 (e2e) axe-core finds no WCAG 2.2 AA violations on the app frame in light and dark mode — red: no frame to test · 6. TC-125 (e2e) prefers-color-scheme dark applies the dark tokens; prefers-reduced-motion disables transitions — red: no tokens |
| Acceptance criteria | **AC-IU-005-1** (§10.1, ADR-010 rule 9) → TC-120: Given the app is open, when the user follows a link, uses back/forward, or opens any §10.1 path directly, then the route signal and the rendered view match the URL; unknown paths show the not-found view.<br>**AC-IU-005-2** (FR-121, NFR-L10N-001) → TC-121: Given a device language of de-AT, en-GB or fr, when the app starts, then the UI is in German, English and English respectively, and plural messages are correct.<br>**AC-IU-005-3** (FR-121) → TC-122: Given a message key missing from one locale, when CI runs the coverage check, then CI fails naming the key and locale.<br>**AC-IU-005-4** (NFR-COMP-003, §10.7) → TC-123: Given viewports of 320, 800 and 1280 px, when the frame renders, then navigation is a bottom bar below 640 px and a left rail from 1024 px, and all items are reachable by keyboard.<br>**AC-IU-005-5** (NFR-A11Y-001, NFR-A11Y-003, §10.8) → TC-124, TC-125: Given light, dark and reduced-motion preferences, when the frame renders, then axe reports no AA violations, dark tokens apply in dark mode and transitions are off with reduced motion. |
| Implementation steps | src/ui/state/routeStore.ts (History API sync, base path aware).<br>src/ui/routes.ts: route table → lazy views; one folder per view under src/ui/views/<view>/ with a placeholder; later packages replace only their own folder.<br>src/ui/i18n/: locale detection, ICU formatter, message files per area per locale (src/ui/i18n/<locale>/<area>.json, discovered by glob).<br>src/ui/styles/: tokens (CSS custom properties), light/dark, safe-area insets, 44 px touch targets.<br>src/ui/components/nav/ and src/ui/app/Frame.tsx; App.tsx mounts the frame. |
| Write set | `src/ui/state/routeStore.ts`, `src/ui/routes.ts`, `src/ui/views/`, `src/ui/i18n/`, `src/ui/styles/`, `src/ui/components/nav/`, `src/ui/app/Frame.tsx`, `src/ui/app/App.tsx`, `scripts/check-i18n.mjs`, `tests/e2e/frame/` |
| Shared files (§3.7) | package.json / package-lock.json (i18n library if any, @axe-core/playwright; check-i18n in the check script) |
| Must not change | index.html, vite.config.ts, src/worker/, src/sw/ |
| Dependencies | IU-001 (hard) |
| Fixed decisions | ADR-010 conventions; ICU message format (NFR-L10N-001); Routes of §10.1; One view folder per route; one message file per area and locale |
| Developer discretion | i18n library (ICU-capable, small, AGPL-compatible) or a minimal own formatter on Intl APIs; CSS approach (plain CSS with custom properties or CSS modules) |
| Completion criterion | DoD-default; i18n coverage check part of `npm run check`; axe E2E green. |
| Open items | None |

#### IU-003 Collection schema, record types, ids and migrations
Status: Done (PR #5) · Spec v0.10 · Plan v1.1 · Phase P0 · EP-02 · Size M · Step P0.3 · Parallel-safe with: IU-033

| Field | Content |
|---|---|
| Objective | The active database has exactly the stores and indexes of §8.4.1, records are typed as §8.4.2, ids and mod times follow FR-004/FR-006, unknown fields survive, and a migration framework upgrades the schema before the UI loads. |
| Traceability | FR-001, FR-004, FR-006, FR-114, BR-063, ENT-Collection, ENT-Deck, ENT-DeckConfig, ENT-Notetype, ENT-Note, ENT-Card, ENT-Revlog, ENT-DailyStats, ENT-Media, ENT-Undo, §8.4, §8.9, TC-001 |
| Test-first sequence | 1. TC-001 (integration) TC-001: stores, key paths and indexes (incl. unique and multiEntry flags) of a new database match §8.4.1 — red: schema not defined · 2. TC-126 (unit) Id generator: millisecond ids, strictly increasing within a store; a collision takes the next free value — red: id module missing · 3. TC-127 (integration) Repository save sets mod (epoch seconds, injected clock) on every changed record and never writes usn — red: save helper missing · 4. TC-128 (unit) Records with unknown fields keep them under `extra` through read → write — red: no extra handling · 5. TC-129 (integration) Migration runner: a v1 database with records is upgraded to a test v2 schema; store/index changes run in onupgradeneeded, data rewrites run chunked with progress; the pre-upgrade hook is called before the version change — red: no migration runner |
| Acceptance criteria | **AC-IU-003-1** (FR-001, TC-001) → TC-001: Given a fresh profile, when the worker opens the collection, then the store layout equals §8.4.1.<br>**AC-IU-003-2** (FR-006) → TC-126: Given many records created within the same millisecond, when ids are generated, then all ids are unique and increasing.<br>**AC-IU-003-3** (FR-004) → TC-127: Given a record is changed through the repository, when it is saved, then mod equals the injected clock in epoch seconds and no usn field exists.<br>**AC-IU-003-4** (BR-063) → TC-128: Given a record with a field unknown to this version, when it is read and written back, then the unknown field is unchanged.<br>**AC-IU-003-5** (FR-114, §8.9) → TC-129: Given a database at an older schema version, when a newer app opens it, then the pre-upgrade hook runs first, then the upgrade and data migrations, and the UI starts only afterwards. |
| Implementation steps | src/domain/model/types.ts: record types of §8.4.2 (CollectionConfig, Deck, Preset, Notetype from Appendix F.2 shapes without usn).<br>src/domain/model/ids.ts.<br>src/worker/store/schema.ts and src/worker/store/migrations/ (v1 = initial schema; runner with pre-upgrade hook interface used by IU-014).<br>src/worker/store/repo/: typed get/put/index queries per store, mod stamping, extra preservation. |
| Write set | `src/domain/model/types.ts`, `src/domain/model/ids.ts`, `src/worker/store/schema.ts`, `src/worker/store/migrations/`, `src/worker/store/repo/`, `tests/integration/store/` |
| Shared files (§3.7) | src/worker/main.ts (the writer runs the migration runner after the active database is resolved and before `ready`; owner decision 2026-12-16, recorded in plan v1.2) |
| Must not change | src/worker/store/tx.ts public API, src/worker/store/pointer.ts, src/ui/ |
| Dependencies | IU-002 (hard) |
| Fixed decisions | Store layout §8.4.1; Record shapes §8.4.2; IndexedDB version = app schema version (§8.9) |
| Developer discretion | Repository API shape inside src/worker/store/repo/ |
| Completion criterion | DoD-default; TC-001 green. |
| Open items | None |

#### IU-006 Derived note fields and stock collection content
Status: Done (PR #9) · Spec v0.11 · Plan v1.2 · Phase P0 · EP-02 · Size M · Step P0.4 · Parallel-safe with: —

| Field | Content |
|---|---|
| Objective | A new collection is created with Anki's defaults (Default deck, default preset, the five stock note types of §8.7), and every note write maintains guid, sfld, csum and searchText. |
| Traceability | FR-002, BR-052, BR-053, BR-061, BR-070, §8.7, API-001, ENT-Note |
| Test-first sequence | 1. TC-130 (integration) collection.open on an empty profile creates config, settings, the collection id, the Default deck, the default preset and the five stock note types with fields, templates and CSS of §8.7; a second open creates nothing — red: collection service missing · 2. TC-131 (unit) BR-053 table: tags removed, entities decoded, media references replaced by file names, trimmed — red: strip function missing · 3. TC-132 (unit) BR-061 table: csum values for known first fields (computed independently with SHA-1) — red: csum function missing · 4. TC-133 (unit) BR-052: sfld from field sortf; numeric strings stored as numbers — red: sfld function missing · 5. TC-134 (unit) searchText = stripped, NFC-normalised, lower-cased fields joined by U+001F — red: searchText function missing · 6. TC-135 (unit) guid generator: 10 characters from Anki's base91 alphabet, no collisions in 100k draws (seeded) — red: guid function missing |
| Acceptance criteria | **AC-IU-006-1** (FR-002, §8.7, API-001) → TC-130: Given a fresh profile, when collection.open runs twice, then the first call returns created=true with the stock content of §8.7; the second returns created=false and changes nothing.<br>**AC-IU-006-2** (BR-053, BR-061) → TC-131, TC-132: Given the scenario table of first fields, when csum and the stripped text are computed, then every row matches the expected value.<br>**AC-IU-006-3** (BR-052) → TC-133: Given a note type with sortf = 1 and a numeric second field, when sfld is derived, then it is the number, not the string.<br>**AC-IU-006-4** (BR-070) → TC-134: Given a note with HTML, accents in NFD form and upper-case text, when searchText is derived, then it equals the stripped, NFC, lower-cased fields joined by U+001F.<br>**AC-IU-006-5** (BR-060) → TC-135: Given 100k generated guids with a fixed seed, when they are compared, then all are unique and use the base91 alphabet. |
| Implementation steps | src/domain/model/derive.ts (strip, csum, sfld, searchText, guid).<br>src/domain/model/stock.ts (§8.7 note types, default deck/preset/config).<br>src/worker/services/collection.ts + rpc/methods/collection.ts (API-001), including the shared helper that opens and caches the connection to the active collection database for later services. |
| Write set | `src/domain/model/derive.ts`, `src/domain/model/derive.test.ts`, `src/domain/model/stock.ts`, `src/domain/model/stock.test.ts`, `src/worker/services/collection.ts`, `src/worker/rpc/methods/collection.ts`, `tests/scenarios/model/`, `tests/integration/collection/` |
| Shared files (§3.7) | tsconfig.worker.json (include tests/scenarios; added during IU-006) |
| Must not change | src/domain/model/types.ts apart from adding `crt` to CollectionConfig (spec v0.11, §8.4.2), src/worker/store/ |
| Dependencies | IU-003 (hard) |
| Fixed decisions | §8.7 stock note types and default CSS; BR-052/053/061 rules; Web Crypto for SHA-1, called in the worker and passed into src/domain like time and randomness (§7.12); Derived fields are computed before the command transaction opens (§8.4.3 rule 2) |
| Developer discretion | Default preset values follow Anki defaults where §8.7 and Appendix F.2.3 are silent; list each chosen value in the report |
| Completion criterion | DoD-default; scenario tables committed under tests/scenarios/model/. |
| Open items | None |

#### IU-033 UI state foundation: RPC client, toasts, lock and update banners
Status: Done (PR #11) · Spec v0.12 · Plan v1.3 · Phase P0 · EP-01 · Size M · Step P0.3 · Parallel-safe with: IU-003

| Field | Content |
|---|---|
| Objective | UI code reaches the worker only through an injected, signals-based RPC client with async status and stale-response protection. Shared stores for toasts, the writer lock and app updates exist, including the takeover screen and the update banner. |
| Traceability | FR-113, FR-116, ADR-010, §7.10, §7.13, §9.5, TC-072, WF-06, FR-002 |
| Test-first sequence | 1. TC-136 (unit) RPC client: responses are matched by id; with the latest-wins helper an older response arriving after a newer one is ignored — red: client missing · 2. TC-137 (unit) Async status helper: status goes idle → loading → idle or error, and error holds the RPC error — red: helper missing · 3. TC-138 (unit) toastStore: push, dismiss, auto-timeout; INTERNAL errors produce a toast with a 'copy diagnostics' action — red: store missing · 4. TC-072 (e2e) TC-072: a second tab shows 'Open in another tab — take over?'; after takeover the first tab shows the read-only banner and its writes are refused — red: no takeover screen · 5. TC-139 (component) Update banner: an update-available event shows 'Update available — reload'; while a blocker is registered (review in progress) applyUpdate is deferred — red: no update store · 6. TC-140 (integration) Worker crash: the client restarts the worker, rejects the pending call with INTERNAL and shows a notice — red: no crash handling |
| Acceptance criteria | **AC-IU-033-1** (§7.13 rule 6) → TC-136, TC-137: Given two requests for the same view are in flight, when the older response arrives last, then the store keeps the newer result and status reflects only the latest request.<br>**AC-IU-033-2** (§9.5) → TC-138: Given an RPC call fails with INTERNAL, when the error reaches the UI, then a toast with 'copy diagnostics' appears.<br>**AC-IU-033-3** (FR-116, TC-072) → TC-072: Given the app is open in tab A, when tab B opens the app and the user takes over, then tab B can write; tab A shows a read-only banner and refuses writes.<br>**AC-IU-033-4** (FR-113, WF-06) → TC-139: Given an update is available, when a review is running, then the banner is shown but the reload waits until the review ends or the user leaves it.<br>**AC-IU-033-5** (§7.10) → TC-140: Given the worker terminates unexpectedly, when a call is pending, then the call fails with INTERNAL, the worker restarts and a notice is shown. |
| Implementation steps | src/ui/state/rpcClient.ts, asyncStatus.ts, toastStore.ts, lockStore.ts, updateStore.ts.<br>src/ui/app/RpcContext.tsx (injection, test double).<br>Banner and toast components; takeover view.<br>Follow-ups of IU-002/IU-003 (plan v1.2): startup migration progress shown before the app frame; a takeover in a tab that started read-only makes it a full writer (covered by TC-072: the tab can write after takeover).<br>After the worker reports ready, call collection.open once (FR-002), so a new profile gets the stock collection before any view needs it. |
| Write set | `src/ui/state/rpcClient.ts`, `src/ui/state/asyncStatus.ts`, `src/ui/state/toastStore.ts`, `src/ui/state/lockStore.ts`, `src/ui/state/updateStore.ts`, `src/ui/app/RpcContext.tsx`, `src/ui/components/toast/`, `src/ui/components/banner/`, `src/ui/views/takeover/`, `src/ui/app/App.tsx`, `tests/e2e/lock.spec.ts`, `src/ui/i18n/en/app.json`, `src/ui/i18n/de/app.json` |
| Shared files (§3.7) | src/shared/rpc.ts (a startup-progress worker event); src/worker/main.ts (forward migration progress from prepareCollection; after a successful takeover in a tab that started read-only, resolve the active database and prepare the collection as writer); src/main.tsx (hand the worker client and the PWA controller to the stores; keep the e2e hooks) |
| Must not change | src/worker/ apart from the shared file src/worker/main.ts, src/ui/pwa/register.ts public API |
| Dependencies | IU-002 (hard), IU-004 (hard), IU-005 (hard) |
| Fixed decisions | ADR-010 store rules; §9.5 UI behaviours |
| Developer discretion | Store internals; Diagnostics content (no user data beyond counts) |
| Completion criterion | DoD-default; TC-072 green on three engines. |
| Open items | None |

### 5.2 P1 Study MVP

#### IU-030 Template engine, cloze, card generation and render service
Status: Done (PR #19) · Spec v0.12 · Plan v1.3 · Phase P1 · EP-04 · Size L · Step P1.1 · Parallel-safe with: IU-012, IU-020, IU-021, IU-032, IU-035, IU-037

| Field | Content |
|---|---|
| Objective | Anki templates render to RenderedCard (API-015) with fields, sections, filters, cloze and type-answer comparison; card generation decides which cards a note has; parse errors surface as TEMPLATE_ERROR. |
| Traceability | FR-056, FR-057, FR-058, FR-059, BR-050, BR-051, API-015, §9.2, TC-050, TC-060, TC-061, TC-062, TC-063 |
| Test-first sequence | 1. TC-060 (scenario) TC-060 template specification suite: fields, {{#}}, {{^}}, {{FrontSide}}, special fields, unknown field handling — red: engine missing · 2. TC-061 (unit) TC-061 filters: text, hint, type, cloze-only, furigana/kana/kanji, right-to-left chaining — red: filters missing · 3. TC-062 (scenario) TC-062 cloze: hints, nested clozes, several numbers per card, front [...] and back highlighting — red: cloze missing · 4. TC-063 (unit) TC-063 type-answer comparison: typeGood/typeBad/typeMissed diff, NFC, whitespace rules — red: comparison missing · 5. TC-050 (unit) TC-050 card generation: conditional fronts, empty fronts, cloze numbers, template deck override — red: generation missing · 6. TC-141 (integration) render.card returns RenderedCard with html, css, bodyClasses (card, cardN), audio list from [sound:] and the typeAnswer slot — red: render service missing · 7. TC-142 (unit) An unclosed section yields TEMPLATE_ERROR with a readable message instead of throwing — red: no error handling |
| Acceptance criteria | **AC-IU-030-1** (FR-056, TC-060) → TC-060: Given the template scenario table, when each row is rendered, then the output equals the expected HTML.<br>**AC-IU-030-2** (FR-057, TC-061) → TC-061: Given the filter scenario table, when each row is rendered, then the output equals the expected HTML.<br>**AC-IU-030-3** (FR-058, BR-051, TC-062) → TC-062: Given the cloze scenario table, when each card side is rendered, then front and back equal the expected HTML.<br>**AC-IU-030-4** (FR-059, TC-063) → TC-063: Given expected and typed answers from the table, when they are compared, then the diff markup equals the expected markup.<br>**AC-IU-030-5** (BR-050, BR-051, TC-050) → TC-050: Given notes of standard and cloze note types, when card generation runs, then exactly the expected (ord, deck) pairs are produced; a cloze note without clozes reports 'no cloze found'.<br>**AC-IU-030-6** (API-015) → TC-141: Given a stored card with [sound:a.mp3] and {{type:Back}}, when render.card is called for front and back, then the result lists a.mp3 in audio, marks the type-answer slot and carries the classes card and card<N>.<br>**AC-IU-030-7** (§9.5) → TC-142: Given a template with an unclosed section, when it is rendered, then the result is TEMPLATE_ERROR with the position of the problem. |
| Implementation steps | src/domain/template/: tokenizer, parser (AST), renderer, filters, cloze, typeAnswer compare, generation.<br>src/worker/services/render.ts + rpc/methods/render.ts (API-015).<br>Scenario tables under tests/scenarios/template/ (written from FR-056…FR-059 and BR-050/051 text, D-11). |
| Write set | `src/domain/template/`, `src/worker/services/render.ts`, `src/worker/rpc/methods/render.ts`, `tests/scenarios/template/` |
| Must not change | src/domain/model/, src/worker/store/ |
| Dependencies | IU-006 (hard) |
| Fixed decisions | Written anew from the spec (ADR-008, D-11); Pure domain module without browser APIs (§7.12); RenderedCard shape §9.2 |
| Developer discretion | Parser technique; Internal AST |
| Completion criterion | DoD-default; ≥ 90 % line coverage for src/domain/template (NFR-MAINT-001). |
| Open items | None |

#### IU-037 Media store and service-worker media route
Status: Done (PR #20) · Spec v0.12 · Plan v1.3 · Phase P1 · EP-06 · Size M · Step P1.1 · Parallel-safe with: IU-012, IU-020, IU-021, IU-030, IU-032, IU-035

| Field | Content |
|---|---|
| Objective | Media files are stored in IndexedDB under normalised, de-duplicated names with SVG files cleaned, and the service worker serves them under /learning/media/<name> with Range support and the security headers of FR-135; a blob-URL fallback works without an active service worker. |
| Traceability | FR-053, FR-061, FR-135, FR-136, BR-056, API-009, IOS-07, SEC-008, TC-094, TC-096, ENT-Media |
| Test-first sequence | 1. TC-143 (unit) FR-053 normalisation table: NFC, reserved characters removed, length capped; identical content returns the existing name; same name with different content gets a unique name — red: normaliser missing · 2. TC-144 (unit) BR-056 file rule: script, foreignObject, SMIL, event handlers and external href are removed from SVG files; CSS animations stay; the result reports what was removed — red: cleaner missing · 3. TC-094 (e2e) TC-094: opening /learning/media/x.svg and x.html containing scripts runs no script, cannot reach IndexedDB, and the response has the CSP sandbox header, nosniff and an allowlisted MIME type — red: no media route · 4. TC-145 (e2e) A Range request for an audio file returns 206 with correct Content-Range; a missing file returns 404 — red: no media route · 5. TC-146 (integration) Without a controlling service worker, media URLs resolve to blob URLs that are revoked when the card view releases them — red: no fallback · 6. TC-147 (integration) TC-096 (media.add path): an SVG with script added via media.add is stored cleaned and the cleaning is reported — red: no cleaning on store |
| Acceptance criteria | **AC-IU-037-1** (FR-053) → TC-143: Given the name normalisation table, when media.add stores each file, then the stored names equal the expected names and identical content is stored once.<br>**AC-IU-037-2** (FR-136, BR-056, TC-096) → TC-144, TC-147: Given an SVG file with script, foreignObject, SMIL and a stroke animation, when it is stored, then the stored file has no active content, keeps the animation, and the removed kinds are reported.<br>**AC-IU-037-3** (FR-135, SEC-008, TC-094) → TC-094: Given media files that contain scripts, when a user opens them as pages, then no script runs and the security headers of FR-135 are present.<br>**AC-IU-037-4** (IOS-07) → TC-145: Given an audio file in the media store, when the page requests a byte range, then the response is 206 with the requested bytes.<br>**AC-IU-037-5** (FR-061) → TC-146: Given no service worker controls the page, when the card view asks for media URLs, then blob URLs are returned and revoked on release. |
| Implementation steps | src/domain/media/: name normalisation, MIME allowlist, SVG cleaner (own allowlist sanitiser per BR-056, no DOM).<br>src/worker/services/media.ts + rpc/methods/media.ts (API-009, URL resolution).<br>src/sw/routes/media.ts: reads media through src/worker/store/media-read.ts (pointer → active database, read-only, never creates or upgrades a database), serves bytes with headers and Range.<br>src/ui/media/resolve.ts: SW route or blob URL fallback. |
| Write set | `src/domain/media/`, `src/worker/services/media.ts`, `src/worker/rpc/methods/media.ts`, `src/sw/routes/media.ts`, `src/ui/media/`, `tests/e2e/media/`, `src/worker/store/media-read.ts` |
| Must not change | src/sw/sw.ts core (add the route file only), src/worker/store/ |
| Dependencies | IU-006 (hard), IU-004 (hard) |
| Fixed decisions | Media URL path /learning/media/<encoded name> (spec v0.10 makes §9.3/BR-054 base-relative); Headers of FR-135; SVG files are cleaned in the worker by an allowlist sanitiser in src/domain/media (pure string/XML code, BR-056 rule): workers have no DOM, so DOMPurify (which needs one) stays for card HTML in the page (IU-031) |
| Developer discretion | Chunking strategy for Range reads from Blobs |
| Completion criterion | DoD-default; TC-094 green on three engines. |
| Open items | None |

#### IU-035 Daily statistics aggregates
Status: Done (PR #18) · Spec v0.12 · Plan v1.3 · Phase P1 · EP-08 · Size M · Step P1.1 · Parallel-safe with: IU-012, IU-020, IU-021, IU-030, IU-032, IU-037

| Field | Content |
|---|---|
| Objective | Pure functions update and invert the per-day, per-deck aggregates for each answer, and a worker service rebuilds them from the revlog; the property test proves aggregates always equal a recomputation. |
| Traceability | BR-071, ADR-012, ENT-DailyStats, TC-055, FR-105, FR-106, FR-110 |
| Test-first sequence | 1. TC-055 (unit) TC-055 property test: after random answer/undo/delete sequences the aggregates equal a recomputation from the revlog — red: aggregate functions missing · 2. TC-148 (unit) apply/invert for each revlog type, young/mature boundary (21 days), introduced count for first-seen new cards — red: functions missing · 3. TC-149 (integration) stats.rebuild over 50k revlog rows writes aggregates equal to the incremental result, in chunks with progress — red: rebuild service missing |
| Acceptance criteria | **AC-IU-035-1** (BR-071, TC-055) → TC-055: Given random sequences of answers, undos and deletions, when aggregates are maintained incrementally, then they always equal a full recomputation.<br>**AC-IU-035-2** (BR-071) → TC-148: Given one answer of each type, a young and a mature card, and a first answer of a new card, when apply and then invert run, then the counts change as specified and invert restores the previous record exactly.<br>**AC-IU-035-3** (BR-071, FR-009) → TC-149: Given a collection with revlog rows and missing aggregates, when stats.rebuild runs, then the aggregates equal the incremental result and progress events are reported. |
| Implementation steps | src/domain/stats/aggregate.ts (apply, invert, recompute).<br>src/worker/services/statsRebuild.ts + rpc/methods/stats.ts (rebuild only; stats.get comes with IU-048). |
| Write set | `src/domain/stats/`, `src/worker/services/statsRebuild.ts`, `src/worker/rpc/methods/stats.ts`, `tests/scenarios/stats/` |
| Shared files (§3.7) | package.json / package-lock.json (fast-check, dev only, if chosen) |
| Must not change | src/worker/store/, src/domain/model/ |
| Dependencies | IU-006 (hard) |
| Fixed decisions | Aggregate fields of §8.4.2 DailyStats; Young/mature boundary 21 days (Anki convention) [PROPOSED in plan, confirm in spec v0.10] |
| Developer discretion | Property-test library (fast-check or own generator) |
| Completion criterion | DoD-default; ≥ 90 % coverage of src/domain/stats. |
| Open items | None |

#### IU-020 Day number, rollover and queue builder
Status: Done (PR #17) · Spec v0.12 · Plan v1.3 · Phase P1 · EP-05 · Size L · Step P1.1 · Parallel-safe with: IU-012, IU-021, IU-030, IU-032, IU-035, IU-037

| Field | Content |
|---|---|
| Objective | The scheduler day, rollover and the v3 queue (selection, nested limits, order options, sibling rules, learn-ahead) are pure, scenario-tested functions, and a worker adapter feeds them from the card indexes; counts use the same code (BR-025). |
| Traceability | FR-089, FR-090, FR-093, BR-010, BR-011, BR-012, BR-020, BR-021, BR-022, BR-023, BR-024, BR-025, BR-026, FR-091, FR-073, WF-04, TC-032, TC-033, TC-034 |
| Test-first sequence | 1. TC-034 (unit) TC-034: day number across rollover hours and DST transitions (Europe/Berlin, America/New_York, Australia/Sydney offsets injected) — red: day module missing · 2. TC-032 (scenario) TC-032: deck counts with nested limits (BR-020/021) for the scenario table — red: queue builder missing · 3. TC-033 (unit) TC-033: learn-ahead returns intraday learning cards due within collapseTime only when nothing else is available — red: learn-ahead missing · 4. TC-150 (scenario) Order options of §11.2.6 and BR-022/023 defaults produce the expected card sequences — red: order logic missing · 5. TC-151 (unit) BR-024: siblings not shown on the same day with bury options on; the same card is never shown twice in a row unless it is the only one left — red: sibling rule missing · 6. TC-152 (integration) WF-04: at the first activity after rollover, queues -2/-3 are restored per §11.1 and per-deck today counters reset — red: rollover service missing |
| Acceptance criteria | **AC-IU-020-1** (BR-010, FR-089, TC-034) → TC-034: Given times around rollover and DST changes, when the day number is computed, then it equals the expected value in every row.<br>**AC-IU-020-2** (BR-020, BR-021, FR-090, TC-032) → TC-032: Given the nested-limits scenario collection, when counts are computed for each deck, then they equal the expected new/learn/review counts.<br>**AC-IU-020-3** (BR-012, FR-073, TC-033) → TC-033: Given only intraday learning cards remain, some within collapseTime, when the next card is requested, then a card due within collapseTime is returned, otherwise a waitUntil time.<br>**AC-IU-020-4** (BR-022, BR-023, FR-091) → TC-150: Given each order option of §11.2.6, when the queue is built, then the card sequence equals the expected sequence.<br>**AC-IU-020-5** (BR-024) → TC-151: Given a note with several due cards and bury options on, when the queue is built and a card is answered, then no sibling follows on the same day and no card repeats back-to-back unless alone.<br>**AC-IU-020-6** (FR-093, WF-04, BR-011) → TC-152: Given buried cards and today counters from yesterday, when the first activity after rollover happens, then the cards are back in their queues and the counters are zero. |
| Implementation steps | src/domain/scheduler/day.ts, queue.ts, limits.ts, order.ts.<br>src/worker/services/queue.ts: loads candidates via the sched and queueDue indexes per deck subtree and calls the domain.<br>src/worker/services/rollover.ts.<br>Scenario tables in tests/scenarios/queue/. |
| Write set | `src/domain/scheduler/day.ts`, `src/domain/scheduler/queue.ts`, `src/domain/scheduler/limits.ts`, `src/domain/scheduler/order.ts`, `src/worker/services/queue.ts`, `src/worker/services/rollover.ts`, `tests/scenarios/queue/` |
| Must not change | src/domain/scheduler/sm2/, src/domain/scheduler/answer.ts |
| Dependencies | IU-006 (hard) |
| Fixed decisions | Time passed explicitly (§7.12); BR-025: counts and queue share one implementation |
| Developer discretion | Candidate loading strategy, as long as no more than the needed cards are loaded |
| Completion criterion | DoD-default; ≥ 90 % coverage of the scheduler queue modules. |
| Open items | None |

#### IU-021 SM-2 answer function, fuzz, leech and revlog
Status: Done (PR #13) · Spec v0.12 · Plan v1.3 · Phase P1 · EP-05 · Size M · Step P1.1 · Parallel-safe with: IU-012, IU-020, IU-030, IU-032, IU-035, IU-037

| Field | Content |
|---|---|
| Objective | answer(card, rating, ctx) implements BR-030…BR-036 as a pure function returning the new card state, the revlog entry and the interval labels for all four buttons. |
| Traceability | FR-083, FR-088, BR-030, BR-031, BR-032, BR-033, BR-034, BR-035, BR-036, TC-020, TC-021, TC-022, TC-023, TC-024, TC-025, TC-026, TC-027, §15.6 |
| Test-first sequence | 1. TC-020 (scenario) TC-020…TC-024: learning, graduation, review Hard/Good/Easy, lapse and relearning scenario tables — red: answer function missing · 2. TC-025 (unit) TC-025: ease floor, maxIvl cap, interval modifier — red: rules missing · 3. TC-026 (unit) TC-026: fuzz ranges per interval band and determinism per (card id, reps) — red: fuzz missing · 4. TC-027 (unit) TC-027: leech tagging and suspension at threshold and every half-threshold after — red: leech rule missing · 5. TC-153 (unit) BR-036: revlog type, ivl/lastIvl encoding (−seconds for intraday), factor after answer, time capped at maxTaken — red: revlog builder missing · 6. TC-154 (unit) nextIntervals labels equal the intervals actually applied for each rating — red: labels missing |
| Acceptance criteria | **AC-IU-021-1** (BR-030, BR-031, BR-033, TC-020) → TC-020: Given the SM-2 scenario tables, when each row is answered, then card state and due equal the expected values.<br>**AC-IU-021-2** (BR-031, BR-032, TC-025) → TC-025: Given cards near the ease floor and maxIvl, when they are answered, then ease never drops below 1.30 and intervals never exceed maxIvl.<br>**AC-IU-021-3** (BR-034, FR-088, TC-026) → TC-026: Given the same card and reps answered twice, when fuzz is applied, then the result is identical and inside the band of BR-034.<br>**AC-IU-021-4** (BR-035, TC-027) → TC-027: Given a card reaching the leech threshold, when it lapses, then the result asks to tag the note leech and suspends the card when leechAction = 0.<br>**AC-IU-021-5** (BR-036) → TC-153: Given answers in each card state, when revlog entries are built, then type, ivl, lastIvl, factor and time follow BR-036.<br>**AC-IU-021-6** (BR-034) → TC-154: Given a card about to be shown, when labels for all ratings are computed, then each label equals the interval applied when that rating is chosen. |
| Implementation steps | src/domain/scheduler/sm2/ (steps, review, lapse, fuzz, leech).<br>src/domain/scheduler/answer.ts facade (SM-2 now; IU-023 adds FSRS routing).<br>Scenario tables in tests/scenarios/sched/ written from BR-030…BR-036 (D-11). |
| Write set | `src/domain/scheduler/sm2/`, `src/domain/scheduler/answer.ts`, `tests/scenarios/sched/` |
| Must not change | src/domain/scheduler/queue.ts, src/worker/ |
| Dependencies | IU-006 (hard) |
| Fixed decisions | Pure function, time via ctx (§7.12); If a scenario contradicts the BR text: stop and report (§15.6) |
| Developer discretion | Internal decomposition |
| Completion criterion | DoD-default; ≥ 90 % coverage of src/domain/scheduler/sm2. |
| Open items | None |

#### IU-023 FSRS scheduling, memory state and synthetic histories
Status: Done (PR #15) · Spec v0.12 · Plan v1.3 · Phase P1 · EP-05 · Size M · Step P1.2 · Parallel-safe with: IU-010, IU-016, IU-031, IU-040

| Field | Content |
|---|---|
| Objective | With FSRS on, the answer facade schedules with FSRS-6 via ts-fsrs while learning steps keep Anki semantics; memory states are stored and can be computed for existing cards from their revlog; DS-04 is generated reproducibly. |
| Traceability | FR-084, FR-085, FR-086, BR-037, BR-038, BR-039, ADR-007, DS-04, D-26, API-022, TC-028, TC-029, TC-030, TC-031 |
| Test-first sequence | 1. TC-028 (scenario) TC-028…TC-031: FSRS initial, success, lapse and same-day scenarios against ts-fsrs reference values — red: FSRS routing missing · 2. TC-155 (unit) BR-039: learning and relearning steps still follow BR-030 with FSRS on; factor keeps the last SM-2 ease — red: steps integration missing · 3. TC-156 (unit) DS-04 generator: the same seed produces byte-identical histories; ≥ 10k reviews per profile — red: generator missing · 4. TC-157 (integration) fsrs.computeStates over DS-04 histories stores s, d, dr, lrt per card and reports progress; cards without usable history get states derived from SM-2 fields — red: compute service missing · 5. TC-158 (unit) BR-040: parameter arrays of the wrong length or with non-finite values fall back to defaults with a warning — red: validation missing |
| Acceptance criteria | **AC-IU-023-1** (BR-038, FR-084, TC-028) → TC-028: Given the FSRS scenario tables, when cards are answered with FSRS on, then stability, difficulty and intervals equal the reference values.<br>**AC-IU-023-2** (BR-039) → TC-155: Given a new card with learning steps and FSRS on, when it is answered through the steps, then steps follow BR-030 and graduation uses the FSRS interval.<br>**AC-IU-023-3** (DS-04, D-26) → TC-156: Given a seed, when the generator runs twice, then both outputs are byte-identical.<br>**AC-IU-023-4** (FR-085, FR-086) → TC-157: Given a collection with review histories, when FSRS is switched on and computeStates runs, then every reviewed card has a memory state, and progress is reported.<br>**AC-IU-023-5** (BR-040) → TC-158: Given invalid FSRS parameters in a preset, when a card is scheduled, then default parameters are used and a warning is returned. |
| Implementation steps | src/domain/scheduler/fsrs/ (adapter over ts-fsrs, parameter validation, SM-2 → FSRS state derivation).<br>answer.ts routes by preset/collection FSRS switch.<br>src/worker/services/fsrsStates.ts + rpc/methods/fsrs.ts (computeStates; optimise is IU-039).<br>tools/gen-ds04/ generator + committed seed and output summary. |
| Write set | `src/domain/scheduler/fsrs/`, `src/domain/scheduler/answer.ts`, `src/worker/services/fsrsStates.ts`, `src/worker/rpc/methods/fsrs.ts`, `tools/gen-ds04/`, `tests/fixtures/ds04/`, `tests/scenarios/fsrs/` |
| Shared files (§3.7) | package.json / package-lock.json (ts-fsrs; generator script); tsconfig.node.json (include tools/gen-ds04/) |
| Must not change | src/domain/scheduler/sm2/ |
| Dependencies | IU-021 (hard) |
| Fixed decisions | ts-fsrs pinned to an FSRS-6 release (ADR-007); Parameters stored in the Anki preset keys |
| Developer discretion | Simulator design for DS-04, documented in tools/gen-ds04/README.md |
| Completion criterion | DoD-default; ≥ 90 % coverage of src/domain/scheduler/fsrs. |
| Open items | None |

#### IU-024 Study session service: start, answer, waiting, leech
Status: Done (PR #27) · Spec v0.12 · Plan v1.3 · Phase P1 · EP-05 · Size L · Step P1.3 · Parallel-safe with: IU-013, IU-014, IU-015, IU-017

| Field | Content |
|---|---|
| Objective | study.start and study.answer (API-011/012) run a review session: each answer updates card, revlog, daily aggregates, deck counters, leech tag and the undo entry in one transaction, returns the next rendered card with interval labels, and handles waiting and rollover. |
| Traceability | FR-068, FR-070, FR-071, FR-073, FR-081, FR-003, FR-083, BR-011, BR-026, BR-035, BR-071, §8.4.3, §11.3, API-011, API-012, WF-01 |
| Test-first sequence | 1. TC-159 (integration) study.answer writes card, revlog, dailyStats, deck today counters, leech tag and undo entry in one transaction; with a failure injected into any store nothing is written and the error is returned — red: study service missing · 2. TC-160 (integration) study.start returns counts equal to decks.tree counts and the first rendered card with nextIntervals — red: start missing · 3. TC-161 (integration) When only learning cards not yet due remain, answer returns next=null and waitUntil; when one becomes due it is returned — red: waiting logic missing · 4. TC-162 (integration) A rollover during a session rebuilds the queue before the next card (BR-011) — red: no rollover check · 5. TC-163 (unit) Answer time above maxTaken is stored as maxTaken·1000 — red: cap missing · 6. TC-164 (integration) BR-026: after an answer, siblings in the configured queues are buried (−2) for the day — red: sibling burying missing |
| Acceptance criteria | **AC-IU-024-1** (FR-070, FR-003, §8.4.3) → TC-159: Given a session with a due card, when the user answers and a write fails in any store, then no store changes and the UI receives an error; without the failure all six effects are committed together.<br>**AC-IU-024-2** (FR-068, API-011, BR-025) → TC-160: Given a deck with subdecks, when study.start is called, then counts equal the deck list counts and the first card carries interval labels.<br>**AC-IU-024-3** (FR-073) → TC-161: Given only learning cards remain that are due in 3 minutes, when the user answers the last available card, then the response has next=null and waitUntil = their due time.<br>**AC-IU-024-4** (BR-011) → TC-162: Given a session that crosses the rollover hour, when the next card is requested, then the queue is rebuilt for the new day first.<br>**AC-IU-024-5** (FR-071) → TC-163: Given an answer after 95 s with maxTaken 60, when it is stored, then revlog.time = 60000.<br>**AC-IU-024-6** (BR-026, FR-081, BR-035) → TC-164, TC-159: Given a note with siblings and a card reaching the leech threshold, when the cards are answered, then siblings are buried per preset and the leech note is tagged (and the card suspended if configured). |
| Implementation steps | src/worker/services/study.ts + rpc/methods/study.ts (start, answer).<br>src/worker/services/undoLog.ts: write undo entries in the command transaction (applying undo is IU-025).<br>Uses IU-020 queue, IU-021/IU-023 answer facade, IU-030 render, IU-035 aggregates. |
| Write set | `src/worker/services/study.ts`, `src/worker/rpc/methods/study.ts`, `src/worker/services/undoLog.ts`, `tests/integration/study/` |
| Must not change | src/domain/, src/worker/store/ |
| Dependencies | IU-020 (hard), IU-023 (hard), IU-030 (hard), IU-035 (hard) |
| Fixed decisions | One transaction per command (§8.4.3); Undo entries per §11.3 |
| Developer discretion | Session state kept in the worker (in-memory) as long as it can be rebuilt from the database |
| Completion criterion | DoD-default; integration suite green under fake-indexeddb. |
| Open items | None |

#### IU-025 Card actions and undo
Status: Done (PR #33) · Spec v0.12 · Plan v1.3 · Phase P1 · EP-05 · Size M · Step P1.4 · Parallel-safe with: IU-034

| Field | Content |
|---|---|
| Objective | Bury, suspend, flag and mark (API-013) work for cards and notes, and undo (API-014) reverts the last of at least 30 commands, including answers, in one transaction. |
| Traceability | FR-074, FR-075, FR-077, FR-076, FR-080, §11.1, §11.3, API-013, API-014, TC-055 |
| Test-first sequence | 1. TC-165 (integration) Bury card/note (−3), suspend card/note (−1), flag 1–7, mark (tag marked) change exactly the targeted records — red: actions missing · 2. TC-166 (integration) Undo after an answer restores the card row, deletes the revlog row and inverts the aggregates — red: undo missing · 3. TC-167 (integration) 31 commands: the first is no longer undoable; import, note type structure change and restore clear the stack — red: stack rules missing · 4. TC-168 (unit) Restoring a queue after unsuspend/unbury follows §11.1 (type 1/3 → 1 or 3 by due magnitude) — red: restore rule missing |
| Acceptance criteria | **AC-IU-025-1** (FR-074, FR-075, FR-076, FR-080) → TC-165: Given a note with two cards, when each action is applied to a card and to the note, then only the targeted cards change queue, flags or tags.<br>**AC-IU-025-2** (FR-077, §11.3) → TC-166: Given an answered card, when undo is called, then card, revlog and aggregates are exactly as before the answer and the label names the action.<br>**AC-IU-025-3** (§11.3) → TC-167: Given 31 undoable commands, then an import, when undo is called repeatedly, then only the last 30 are undoable before the import and none after it.<br>**AC-IU-025-4** (§11.1) → TC-168: Given suspended and buried cards of every type, when they are unsuspended or unburied, then their queue equals the rule of §11.1. |
| Implementation steps | src/worker/services/cardActions.ts + rpc/methods/cardActions.ts (API-013).<br>src/worker/services/undo.ts + rpc/methods/undo.ts (API-014). |
| Write set | `src/worker/services/cardActions.ts`, `src/worker/rpc/methods/cardActions.ts`, `src/worker/services/undo.ts`, `src/worker/rpc/methods/undo.ts`, `tests/integration/actions/` |
| Must not change | src/worker/services/study.ts, src/worker/services/undoLog.ts format |
| Dependencies | IU-024 (hard) |
| Fixed decisions | Undo limit 30, clearing rules of §11.3 |
| Developer discretion | Undo labels wording (i18n keys) |
| Completion criterion | DoD-default. |
| Open items | None |

#### IU-010 CSV/TSV import and TSV export (worker)
Status: Done (PR #29) · Spec v0.12 · Plan v1.3 · Phase P1 · EP-03 · Size L · Step P1.2 · Parallel-safe with: IU-016, IU-023, IU-031, IU-040

| Field | Content |
|---|---|
| Objective | Text files are inspected (encoding, separator, Anki # headers, preview) and imported as notes with generated cards in one cancellable transaction with duplicate policies; notes export as Anki-compatible TSV. |
| Traceability | FR-022, FR-017, FR-018, FR-023, BR-060, BR-061, BR-062, BR-064, WF-07, §8.6, API-018, API-019, API-020, TC-046, TC-047, DS-01 |
| Test-first sequence | 1. TC-047 (integration) TC-047: an Anki 'Notes in Plain Text' export with all # headers imports into the right note types and decks with tags — red: text importer missing · 2. TC-169 (unit) Separator and encoding detection: comma/tab/semicolon/pipe, UTF-8 with and without BOM, RFC 4180 quoting incl. embedded newlines — red: parser missing · 3. TC-170 (integration) Duplicate policies skip / update / import as duplicate (BR-061) and #guid column updates (BR-060) — red: policies missing · 4. TC-171 (integration) Rows with too many or too few columns are skipped and listed in the report — red: row validation missing · 5. TC-172 (integration) TC-046 (CSV): cancelling at 50 % leaves the collection unchanged — red: no cancel · 6. TC-173 (integration) BR-062: new cards from an import get consecutive positions in file order — red: positions missing · 7. TC-174 (integration) BR-064: TSV export of a collection re-imports into an empty collection with identical fields, tags, note types and decks — red: exporter missing |
| Acceptance criteria | **AC-IU-010-1** (FR-022, TC-047, §8.6) → TC-047, TC-169: Given DS-01 text fixtures with Anki # headers, when import.inspect then import.run, then headers preselect the mapping and the notes, cards, tags and decks match the fixture's expectation file.<br>**AC-IU-010-2** (BR-060, BR-061, FR-022) → TC-170: Given a file whose rows match existing notes by first field or guid, when each duplicate policy is used, then notes are skipped, updated or added as specified and the report counts them.<br>**AC-IU-010-3** (FR-017) → TC-171: Given a file with malformed rows, when it is imported, then valid rows are imported and the report lists each skipped row with its line number.<br>**AC-IU-010-4** (FR-018, TC-046) → TC-172: Given a 30k-row import, when the user cancels halfway, then no note or card from the file exists.<br>**AC-IU-010-5** (BR-062) → TC-173: Given an import into a collection with nextPos = 100, when it completes, then new cards have positions 100… in file order and nextPos is advanced.<br>**AC-IU-010-6** (FR-023, BR-064) → TC-174: Given a collection, when it is exported as TSV and imported into an empty collection, then fields, tags, note types and decks are identical. |
| Implementation steps | src/domain/csv/: streaming parser, header recognition, mapping model, TSV writer.<br>src/worker/services/io/text/handler.ts: inspect, run (single transaction, chunked per §8.4.3 rule 4), export.<br>DS-01 text fixtures in tests/fixtures/text/. |
| Write set | `src/domain/csv/`, `src/worker/services/io/text/`, `tests/fixtures/text/`, `tests/integration/text/` |
| Shared files (§3.7) | package.json / package-lock.json (papaparse, only if chosen instead of an own parser) |
| Must not change | src/worker/rpc/methods/io.ts, src/domain/template/ |
| Dependencies | IU-030 (hard), IU-002 (hard) |
| Fixed decisions | Papa Parse (MIT) or an own streaming parser (spec §7.6: developer discretion); behaviour per §8.6; Single transaction per import (FR-018) |
| Developer discretion | Parser choice (see fixed); Preview size (10 rows, §WF-07) layout of inspect result |
| Completion criterion | DoD-default; ≥ 90 % coverage of src/domain/csv. |
| Open items | None |

#### IU-012 Backup writer and backup format v1
Status: Done (PR #21) · Spec v0.12 · Plan v1.3 · Phase P1 · EP-03 · Size M · Step P1.1 · Parallel-safe with: IU-020, IU-021, IU-030, IU-032, IU-035, IU-037

| Field | Content |
|---|---|
| Objective | The whole collection streams into a .recall file (§8.5) with JSON, JSON Lines, media and a manifest written last with counts and SHA-256 per entry; JSON Schemas for format version 1 and the first DS-01 backup fixture are committed. |
| Traceability | FR-132, ADR-011, WF-03, §8.5, NFR-PERF-006, API-020, DS-01 |
| Test-first sequence | 1. TC-175 (integration) Writer: entries collection.json, notes/cards/revlog.jsonl and media/<name>; derived fields, dailyStats and undo excluded; manifest last with correct counts, sizes and SHA-256 — red: writer missing · 2. TC-176 (unit) JSON Schemas under docs/backup-format/v1/ validate a written backup and reject records with wrong types — red: schemas missing · 3. TC-177 (integration) Option 'without media' omits media entries and sets includesMedia=false — red: option missing · 4. TC-178 (unit) The committed v1 fixture (tests/fixtures/backup/v1/) is produced by the generator script and matches its expectation file — red: fixture missing · 5. TC-179 (integration) The writer consumes records through cursors in chunks; a 50k-card collection is written without collecting all records in arrays (spy on repository calls) — red: writer reads everything at once |
| Acceptance criteria | **AC-IU-012-1** (FR-132, §8.5) → TC-175: Given a collection with notes, cards, revlog and media, when export.run(kind 'backup') completes, then the ZIP has the entries of §8.5, manifest.json is the last entry and its counts and SHA-256 values match the entries.<br>**AC-IU-012-2** (§8.5) → TC-176: Given the written backup, when it is validated with the v1 JSON Schemas, then it passes, and a record with a wrong type fails.<br>**AC-IU-012-3** (FR-132) → TC-177: Given the option without media, when a backup is written, then no media entries exist and includesMedia is false.<br>**AC-IU-012-4** (NFR-COMP-005, DS-01) → TC-178: Given the fixture generator, when it is run, then the committed v1 fixture is reproduced.<br>**AC-IU-012-5** (NFR-PERF-006) → TC-179: Given a 50k-card collection, when a backup is written, then records are read in chunks through cursors only. |
| Implementation steps | src/domain/backup/: manifest, entry naming, JSON Lines writer, zip stream adapter (fflate).<br>src/worker/services/io/backup/writer.ts registered as io handler 'backup' (export part).<br>docs/backup-format/v1/*.schema.json.<br>tools/gen-backup-fixture/ and tests/fixtures/backup/v1/. |
| Write set | `src/domain/backup/`, `src/worker/services/io/backup/writer.ts`, `src/worker/services/io/backup/handler.ts`, `docs/backup-format/v1/`, `tools/gen-backup-fixture/`, `tests/fixtures/backup/v1/` |
| Shared files (§3.7) | package.json / package-lock.json (fflate; a dev-only JSON Schema validator; tsx if the generator runs from the command line); tsconfig.node.json (include tools/gen-backup-fixture/) |
| Must not change | src/worker/rpc/methods/io.ts, docs/specification.md |
| Dependencies | IU-006 (hard) |
| Fixed decisions | Format of §8.5, formatVersion 1; fflate (MIT) for ZIP (spec §7.6); SHA-256: own streaming implementation instead of Web Crypto (owner decision, spec D-40) |
| Developer discretion | Chunk sizes |
| Completion criterion | DoD-default; ≥ 90 % coverage of src/domain/backup. |
| Open items | None |

#### IU-016 Backup validation and atomic restore
Status: Done (PR #28) · Spec v0.12 · Plan v1.3 · Phase P1 · EP-03 · Size L · Step P1.2 · Parallel-safe with: IU-010, IU-023, IU-031, IU-040

| Field | Content |
|---|---|
| Objective | A .recall file is inspected and validated (BR-065), and on confirmation restored into a new database that becomes active only after all checks pass (BR-066); derived data is rebuilt and every failure leaves the current collection unchanged. |
| Traceability | FR-133, FR-017, FR-018, BR-063, BR-065, BR-066, WF-02, SEC-005, SEC-006, FR-136, TC-041, TC-046, TC-049, TC-051, TC-052, TC-053, TC-091, UC-001 |
| Test-first sequence | 1. TC-049 (integration) TC-049: backup → restore on an empty profile → deep-equal records and identical media SHA-256 — red: restore missing · 2. TC-051 (integration) TC-051: every DS-01 backup fixture restores and passes the integrity check — red: restore missing · 3. TC-052 (integration) TC-052: tampered checksum, missing entry, bad JSON line and dangling reference are rejected with IMPORT_CORRUPT; collection unchanged — red: validation missing · 4. TC-091 (integration) TC-091: ZIP bomb, too many entries, oversized line and traversal entry names are rejected — red: limits missing · 5. TC-053 (e2e) TC-053: page killed before and after the pointer switch; after reload the collection is consistent and the leftover database is gone — red: no atomic switch · 6. TC-041 (integration) TC-041: FSRS memory states and unknown fields (BR-063) survive the round trip — red: fields dropped · 7. TC-180 (integration) A backup with a higher formatVersion gives BACKUP_VERSION_UNSUPPORTED; insufficient quota gives STORAGE_QUOTA before writing; cancel (TC-046) leaves everything unchanged — red: checks missing |
| Acceptance criteria | **AC-IU-016-1** (FR-133, TC-049, BO-06) → TC-049: Given a backup of DS-02, when it is restored on an empty profile, then all records are deep-equal, media hashes match, and derived fields and aggregates are rebuilt.<br>**AC-IU-016-2** (NFR-COMP-005, TC-051) → TC-051: Given each DS-01 fixture, when it is restored, then it succeeds and passes the integrity check.<br>**AC-IU-016-3** (BR-065, TC-052, TC-091) → TC-052, TC-091: Given the malformed and malicious DS-05 backups, when each is inspected or restored, then each is rejected with the specified code and the active collection is unchanged.<br>**AC-IU-016-4** (BR-066, TC-053) → TC-053: Given a restore interrupted before or after the pointer switch, when the app restarts, then the active collection is either the old or the new one, complete, and the leftover database is deleted.<br>**AC-IU-016-5** (BR-063, TC-041) → TC-041: Given cards with FSRS states and records with unknown fields, when backup and restore run, then states and unknown fields are unchanged.<br>**AC-IU-016-6** (FR-018, TC-046, §9.5) → TC-180: Given a newer formatVersion, too little quota, or a cancel during restore, when restore is attempted, then BACKUP_VERSION_UNSUPPORTED, STORAGE_QUOTA or CANCELLED is returned and nothing changed. |
| Implementation steps | src/domain/backup/validate.ts (BR-065 incl. limits of SEC-005/006, schema validation).<br>src/worker/services/io/backup/restore.ts: inspect + run into recall-<timestamp>, chunked writes, SVG cleaning via IU-037, derive fields via IU-006, aggregates via IU-035, integrity check, pointer switch, pre-restore backup hook (no-op until IU-014).<br>DS-05 backup files in tests/fixtures/malicious/backup/.<br>src/worker/store/restore.ts: create the target database, delete the previous one after the pointer switch (BR-066); the worker then sets services.activeDatabase and drops the shared connection (closeCollectionDb, IU-006). |
| Write set | `src/domain/backup/validate.ts`, `src/worker/services/io/backup/restore.ts`, `src/worker/services/io/backup/handler.ts`, `tests/fixtures/malicious/backup/`, `tests/integration/restore/`, `tests/e2e/restore.spec.ts`, `src/worker/store/restore.ts` |
| Shared files (§3.7) | package.json / package-lock.json (only for a JSON Schema validator that needs no eval at runtime, see §12.3) |
| Must not change | src/worker/services/io/backup/writer.ts output format, src/worker/store/pointer.ts semantics |
| Dependencies | IU-012 (hard), IU-035 (hard), IU-037 (hard) |
| Fixed decisions | BR-065 checks and BR-066 sequence; Default decompressed-size limit 4 GB or the quota (SEC-005) |
| Developer discretion | Integrity-check implementation (shared with FR-009 later) |
| Completion criterion | DoD-default; TC-053 green on three engines. |
| Open items | None |

#### IU-014 Automatic backups and retention
Status: Done (PR #36) · Spec v0.12 · Plan v1.3 · Phase P1 · EP-09 · Size M · Step P1.3 · Parallel-safe with: IU-013, IU-015, IU-017, IU-024

| Field | Content |
|---|---|
| Objective | Backups are created automatically into recall-backups (activity timer, before restore, before destructive bulk actions, before schema upgrades), pruned by the retention policy, and can be listed, restored and downloaded through API-023; failures never block studying. |
| Traceability | FR-117, FR-118, WF-05, §8.9, AS-008, API-023, ENT-Backup |
| Test-first sequence | 1. TC-181 (integration) Triggers: 30 minutes of activity, pre-restore, pre-destructive-bulk and pre-upgrade create backups of the right kind; without media by default, with media at most weekly — red: auto backup service missing · 2. TC-182 (unit) Retention table: keep 20 most recent, one per day for 7 days, one per week for 4 weeks (injected clock) — red: retention missing · 3. TC-183 (integration) backup.list/restore/download: list returns metadata; restore uses IU-016; download returns the stored blob — red: API missing · 4. TC-184 (integration) A failing backup (quota) is logged and reported in status but the triggering command succeeds — red: error propagates · 5. TC-185 (unit) Reminder state: no backup file saved for 30 days → reminderDue=true — red: reminder missing |
| Acceptance criteria | **AC-IU-014-1** (FR-117, WF-05) → TC-181: Given each trigger, when it fires, then one backup of the matching kind is stored in recall-backups.<br>**AC-IU-014-2** (FR-117, AS-008) → TC-182: Given stored backups spread over 6 weeks, when retention runs, then exactly the backups of the policy remain.<br>**AC-IU-014-3** (FR-118, API-023) → TC-183: Given stored backups, when list, restore and download are called, then metadata, a restore via BR-066 and the file blob are returned.<br>**AC-IU-014-4** (WF-05) → TC-184: Given a backup that fails, when the user answers a card, then the answer succeeds and the failure is visible in backup status.<br>**AC-IU-014-5** (FR-118) → TC-185: Given no backup file saved for 30 days, when status is read, then reminderDue is true. |
| Implementation steps | src/worker/services/autoBackup.ts (triggers, retention), registers the pre-restore and pre-upgrade hooks.<br>src/worker/rpc/methods/backup.ts (API-023).<br>src/worker/store/backups.ts: all access to the recall-backups database (§8.4.1). |
| Write set | `src/worker/services/autoBackup.ts`, `src/worker/rpc/methods/backup.ts`, `src/domain/backup/retention.ts`, `tests/integration/autobackup/`, `src/worker/store/backups.ts` |
| Must not change | src/worker/services/io/backup/ |
| Dependencies | IU-016 (hard) |
| Fixed decisions | Retention per FR-117 (AS-008); Separate database recall-backups (§8.4.1) |
| Developer discretion | Timer mechanism inside the worker |
| Completion criterion | DoD-default. |
| Open items | None |

#### IU-015 Test data generators DS-02 and DS-06
Status: Done (PR #34) · Spec v0.12 · Plan v1.3 · Phase P1 · EP-03 · Size M · Step P1.3 · Parallel-safe with: IU-013, IU-014, IU-017, IU-024

| Field | Content |
|---|---|
| Objective | Seeded generators produce the medium (DS-02) and large (DS-06) collections as backups that restore and pass the integrity check. |
| Traceability | DS-02, DS-06, §14.2, TC-054, TC-080, TC-100 |
| Test-first sequence | 1. TC-186 (unit) Generators are deterministic: the same seed yields byte-identical backups — red: generators missing · 2. TC-187 (integration) DS-02 has 5k notes, 3 presets, subdecks, mixed states, 50k revlog; DS-06 has 100k notes, 200k cards, 2M revlog; both restore and pass the integrity check — red: generators missing |
| Acceptance criteria | **AC-IU-015-1** (§14.2) → TC-186: Given a seed, when each generator runs twice, then the outputs are byte-identical.<br>**AC-IU-015-2** (DS-02, DS-06) → TC-187: Given the generated backups, when they are restored, then their counts match §14.2 and the integrity check passes. |
| Implementation steps | tools/gen-collections/ (DS-02, DS-06) writing via the IU-012 writer in Node; DS-06 is generated in CI, not committed. |
| Write set | `tools/gen-collections/`, `tests/fixtures/ds02/` |
| Shared files (§3.7) | package.json (generator scripts); tsconfig.node.json (include tools/gen-collections/) |
| Must not change | src/ |
| Dependencies | IU-016 (hard) |
| Fixed decisions | Only synthetic or compatibly licensed content (§14.2) |
| Developer discretion | Distribution of states and texts |
| Completion criterion | DoD-default; generator commands documented in tools/gen-collections/README.md. |
| Open items | None |

#### IU-034 Search engine: parser, index planner, streaming executor
Status: Done (PR #38) · Spec v0.12 · Plan v1.3 · Phase P1 · EP-07 · Size L · Step P1.4 · Parallel-safe with: IU-025

| Field | Content |
|---|---|
| Objective | Anki-style queries (FR-097) parse to an AST, run through the most selective index plus a JavaScript filter, and stream pages with a later total (BR-070); a performance spike on DS-06 checks NFR-PERF-003 before the rest is built. |
| Traceability | FR-096, FR-097, FR-102, BR-070, ADR-012, RISK-012, API-016, NFR-PERF-003, TC-054, TC-100 |
| Test-first sequence | 1. TC-188 (nfr) Spike first: index-backed and free-text queries on DS-06 in Playwright Chromium and WebKit, plus a bench page for the owner's iPhone; results recorded in docs/perf/search-spike.md — red: no search to measure · 2. TC-189 (unit) Parser table: every FR-097 construct, precedence, quoting, escaping, errors with positions — red: parser missing · 3. TC-100 (scenario) TC-100: search syntax table → expected card ids on DS-02 — red: executor missing · 4. TC-190 (unit) Planner chooses deck/tag/note/is/flag/nid/cid indexes per BR-070 and falls back to a primary-store scan — red: planner missing · 5. TC-191 (integration) First page returns as soon as full; total arrives later; non-indexed sort collects ids and keys only — red: streaming missing · 6. TC-054 (nfr) TC-054: on DS-06, index-backed first page p95 ≤ 500 ms and free-text first page p95 ≤ 1.5 s (CI engines; iPhone figure from the bench page reported by the owner) — red: no executor |
| Acceptance criteria | **AC-IU-034-1** (RISK-012, ADR-012) → TC-188: Given DS-06, when the spike runs before the full implementation, then measured figures are recorded; if they miss NFR-PERF-003 by more than 2x, work stops and the agent reports with the ADR-012 alternative.<br>**AC-IU-034-2** (FR-097) → TC-189: Given the parser table, when each query is parsed, then the AST or error equals the expectation.<br>**AC-IU-034-3** (FR-097, TC-100) → TC-100: Given DS-02 and the search table, when each query runs, then the result ids equal the expected ids.<br>**AC-IU-034-4** (BR-070) → TC-190: Given queries with several conditions, when a plan is built, then the most selective index-backed condition is used.<br>**AC-IU-034-5** (FR-096, FR-102, BR-070) → TC-191: Given a query over 100k cards, when search.run is called with limit 200, then the first page arrives before the total and sorting works on every column of FR-096.<br>**AC-IU-034-6** (NFR-PERF-003, TC-054) → TC-054: Given DS-06 in CI, when the benchmark runs, then the p95 budgets are met in Chromium and WebKit. |
| Implementation steps | Spike (time-boxed, half the package at most).<br>src/domain/search/ parser, AST, planner, evaluator.<br>src/worker/services/search.ts + rpc/methods/search.ts (API-016).<br>tests/perf/search.bench.spec.ts and a bench route only in preview builds.<br>src/worker/store/repo/cursor.ts: resumable cursor reads over indexes (non-unique keys continue by primary key), used by the streaming executor. |
| Write set | `src/domain/search/`, `src/worker/services/search.ts`, `src/worker/rpc/methods/search.ts`, `tests/scenarios/search/`, `tests/perf/search/`, `docs/perf/search-spike.md`, `src/worker/store/repo/cursor.ts` |
| Shared files (§3.7) | playwright.config.ts (a perf project for tests/perf/, excluded from the default run); package.json (a script for the perf run) |
| Must not change | src/worker/store/schema.ts (index changes need a spec change) |
| Dependencies | IU-015 (hard), IU-020 (hard) |
| Fixed decisions | BR-070 strategy (ADR-012); Page size ≤ 200 (§7.12) |
| Developer discretion | Evaluator design; Bench page details |
| Completion criterion | DoD-default; ≥ 90 % coverage of src/domain/search; spike report committed. |
| Open items | None |

#### IU-040 Deck list, deck overview and deck management
Status: Done (PR #25) · Spec v0.12 · Plan v1.3 · Phase P1 · EP-05 · Size M · Step P1.2 · Parallel-safe with: IU-010, IU-016, IU-023, IU-031

| Field | Content |
|---|---|
| Objective | Users see the deck tree with counts, create, rename/move and delete decks with validation and confirmation, open the deck overview and start studying; an empty collection shows the welcome card. |
| Traceability | FR-025, FR-026, FR-033, FR-028, FR-032, API-003, API-004, SCR-001, SCR-003, §10.5, §10.6, US-004 |
| Test-first sequence | 1. TC-192 (integration) decks.tree returns the :: tree with counts equal to the queue builder — red: decks service missing · 2. TC-193 (integration) Create, rename (incl. moving by renaming the path) and delete (deletes cards after confirmation, returns the card count); VALIDATION for empty, duplicate (case-insensitive) or badly spaced names — red: deck commands missing · 3. TC-194 (component) SCR-001: tree renders with collapse state (persisted), counts with colours, loading/empty/error states — red: view is a placeholder · 4. TC-195 (component) SCR-003: counts, sanitised description, Study now, options link — red: view is a placeholder · 5. TC-196 (e2e) Create a deck, rename it into a subdeck, delete it with typed confirmation; the welcome card offers import, restore and create — red: screens missing |
| Acceptance criteria | **AC-IU-040-1** (FR-025, BR-025) → TC-192, TC-194: Given DS-02, when the deck list opens, then every deck shows the same counts as the queue builder.<br>**AC-IU-040-2** (FR-026, §10.5) → TC-193, TC-196: Given existing decks, when the user creates, renames, moves and deletes decks, including invalid names, then valid changes persist, invalid names show inline errors, and deletion shows the card count before confirming.<br>**AC-IU-040-3** (FR-033, FR-032) → TC-195: Given a deck with a description containing HTML, when the user opens its overview, then counts, the sanitised description and Study now are shown.<br>**AC-IU-040-4** (§10.6) → TC-196: Given an empty collection, when the app opens, then the welcome card links to CSV import, restore and create deck. |
| Implementation steps | src/worker/services/decks.ts + rpc/methods/decks.ts (API-003/004).<br>src/ui/state/deckTreeStore.ts.<br>src/ui/views/decks/ and src/ui/views/deck/ (SCR-001, SCR-003). |
| Write set | `src/worker/services/decks.ts`, `src/worker/rpc/methods/decks.ts`, `src/ui/state/deckTreeStore.ts`, `src/ui/views/decks/`, `src/ui/views/deck/`, `src/ui/i18n/en/decks.json`, `src/ui/i18n/de/decks.json`, `tests/e2e/decks.spec.ts` |
| Shared files (§3.7) | package.json / package-lock.json (dompurify for the deck description, if IU-031 has not added it yet) |
| Must not change | src/domain/scheduler/ |
| Dependencies | IU-020 (hard), IU-033 (hard) |
| Fixed decisions | ADR-010; Deck name rules §10.5; Confirm dialog with typed confirmation for destructive operations (§10.4) |
| Developer discretion | Visual design within the tokens |
| Completion criterion | DoD-default; E2E green on three engines; strings in en and de. |
| Open items | None |

#### IU-031 Card view: sanitiser, CSS scoping, Shadow DOM, audio, type-answer
Status: Done (PR #30) · Spec v0.12 · Plan v1.3 · Phase P1 · EP-04 · Size L · Step P1.2 · Parallel-safe with: IU-010, IU-016, IU-023, IU-040

| Field | Content |
|---|---|
| Objective | RenderedCard content displays in a Shadow DOM after allowlist sanitising and CSS scoping, cannot run script, load remote resources or escape the card area, and offers app-controlled audio buttons and the type-answer input. |
| Traceability | FR-059, FR-060, FR-062, FR-063, FR-061, BR-054, BR-055, BR-056, ADR-006, §9.3, DS-03, NFR-SEC-001, NFR-PRIV-002, SEC-001, SEC-003, SEC-004, IOS-05, IOS-08, TC-090, TC-092, TC-095, TC-075 |
| Test-first sequence | 1. TC-090 (e2e) TC-090: script, on* handlers, javascript: links, SVG script, iframe and meta refresh do not execute or navigate; the indicator shows; stored data unchanged — red: card view missing · 2. TC-092 (e2e) TC-092: body/html selectors, .card, night mode, @font-face, position:fixed overlay stays in the card area; DS-03 screenshots match approved baselines — red: no CSS scoping · 3. TC-095 (e2e) TC-095: inline SVG stroke animation renders and animates; script, foreignObject, SMIL and external href removed — red: no SVG rule · 4. TC-197 (unit) BR-054 table: kept and removed elements/attributes/URL schemes; remote URLs → placeholder; relative media → /learning/media/; removed kinds reported — red: sanitiser missing · 5. TC-198 (component) Audio buttons: play on tap; autoplay only inside the reveal/answer gesture; without gesture a play button is shown; R replays — red: audio missing · 6. TC-199 (unit) DS-03 starter corpus: at least 10 hand-made note types covering real-world HTML/CSS, cloze, media and script cases of §14.2, with an inventory and licence file — red: corpus missing · 7. TC-200 (component) Type-answer input: font-size ≥ 16 px, Enter emits typed(value), only Enter is handled while focused — red: input missing |
| Acceptance criteria | **AC-IU-031-1** (FR-063, BR-054, TC-090) → TC-090, TC-197: Given DS-05 cards with active content, when they are displayed, then nothing executes or navigates, the indicator is shown and the stored note is unchanged.<br>**AC-IU-031-2** (FR-062, BR-055, TC-092) → TC-092, TC-199: Given DS-03 decks and the overlay test card, when they are displayed in light and night mode, then screenshots match the baselines and no card content covers the app UI.<br>**AC-IU-031-3** (BR-056, TC-095) → TC-095: Given a card with inline SVG and stroke animation plus forbidden SVG content, when it is displayed, then the animation plays and the forbidden content is gone.<br>**AC-IU-031-4** (NFR-PRIV-002) → TC-197: Given a card with remote images and CSS url(), when it is displayed, then no request leaves the origin and placeholders are shown.<br>**AC-IU-031-5** (FR-060, IOS-05) → TC-198: Given a card with [sound:] references, when it appears after a reveal gesture or after a wait, then audio autoplays only within the gesture; otherwise a play button is shown.<br>**AC-IU-031-6** (FR-059, IOS-08) → TC-200: Given a type-answer card, when the user types and presses Enter, then typed(value) is emitted and the input never triggers page zoom. |
| Implementation steps | src/ui/cardview/sanitize.ts (DOMPurify config under test), scopeCss.ts, CardView.tsx (shadow root, classes, font-face hoisting, containment), audio controller, type-answer input.<br>DS-03 starter corpus in tests/fixtures/ds03/ and visual baselines from it (approved by the owner in the pull request). |
| Write set | `src/ui/cardview/`, `tests/e2e/cardview/`, `tests/fixtures/malicious/cards/`, `tests/fixtures/ds03/` |
| Shared files (§3.7) | package.json / package-lock.json (dompurify) |
| Must not change | src/domain/template/, index.html CSP |
| Dependencies | IU-030 (contract), IU-037 (hard), IU-005 (hard) |
| Fixed decisions | ADR-006 option B; BR-054/055/056 rules; Card view contract §9.3 |
| Developer discretion | Implementation of CSS rewriting (parser or tokenizer) |
| Completion criterion | DoD-default; visual baselines approved by the owner in the pull request; if fidelity fails on DS-03, stop and report (ADR-006 fallback is a spec decision). |
| Open items | None |

#### IU-013 Import screen: CSV mapping and backup restore
Status: Done (PR #37) · Spec v0.12 · Plan v1.3 · Phase P1 · EP-03 · Size M · Step P1.3 · Parallel-safe with: IU-014, IU-015, IU-017, IU-024

| Field | Content |
|---|---|
| Objective | Users pick or drop a file, see the backup contents or the CSV preview and mapping, confirm, follow progress, can cancel, and see the report; on iOS the picker does not filter by extension. |
| Traceability | FR-024, FR-131, FR-017, FR-018, FR-022, FR-133, SCR-010, SCR-011, UC-001, UC-003, WF-02, WF-07, IOS-03, IOS-04, API-018, API-019 |
| Test-first sequence | 1. TC-201 (component) File picker: on iOS user agents the input has no accept filter; elsewhere it lists .recall,.csv,.tsv,.txt; drag-and-drop accepts the same files — red: view is a placeholder · 2. TC-202 (component) CSV preview shows 10 rows; mapping of note type, deck, fields, tags, duplicate policy; # headers preselect — red: mapping UI missing · 3. TC-203 (component) Backup: date, app version and counts shown; restore requires confirmation; errors map to §9.5 messages — red: restore UI missing · 4. TC-204 (e2e) Journey: import a DS-01 CSV fixture and a v1 backup, cancel one import midway, view the report with links to the imported cards — red: screens missing |
| Acceptance criteria | **AC-IU-013-1** (FR-024, FR-131, IOS-04) → TC-201: Given the import screen on iOS and desktop user agents, when the user opens the picker or drops a file, then iOS shows all files; desktop filters by the four extensions; dropped files are accepted.<br>**AC-IU-013-2** (FR-022, UC-003) → TC-202: Given a CSV file with # headers, when it is selected, then the preview and preselected mapping are shown and can be changed.<br>**AC-IU-013-3** (FR-133, UC-001) → TC-203: Given a backup file, a corrupt file and a newer-version file, when each is selected, then contents with a confirmation, IMPORT_CORRUPT and BACKUP_VERSION_UNSUPPORTED messages are shown respectively.<br>**AC-IU-013-4** (FR-017, FR-018) → TC-204: Given a running import, when the user cancels or it completes, then cancel leaves the collection unchanged; completion shows the report of SCR-011. |
| Implementation steps | src/ui/views/import/ (SCR-010, SCR-011), src/ui/state/importStore.ts, i18n files. |
| Write set | `src/ui/views/import/`, `src/ui/state/importStore.ts`, `src/ui/i18n/en/import.json`, `src/ui/i18n/de/import.json`, `tests/e2e/import.spec.ts` |
| Must not change | src/worker/ |
| Dependencies | IU-010 (hard), IU-016 (hard), IU-033 (hard) |
| Fixed decisions | Restore always confirms and replaces (FR-133) |
| Developer discretion | Layout |
| Completion criterion | DoD-default; E2E green on three engines; real-device part is TC-074 in IU-051. |
| Open items | None |

#### IU-017 Export screen and file delivery
Status: Done (PR #35) · Spec v0.12 · Plan v1.3 · Phase P1 · EP-03 · Size S · Step P1.3 · Parallel-safe with: IU-013, IU-014, IU-015, IU-024

| Field | Content |
|---|---|
| Objective | Users export a backup (with or without media) or TSV notes and receive the file through the save picker, the iOS share sheet or a download link. |
| Traceability | FR-130, FR-132, FR-023, SCR-012, IOS-03, WF-03, API-020 |
| Test-first sequence | 1. TC-205 (unit) Delivery chooser: showSaveFilePicker where available, navigator.share({files}) where canShare(files) is true, else <a download> — red: delivery module missing · 2. TC-206 (component) SCR-012: kind, media option, TSV options (HTML, columns), progress and cancel — red: view is a placeholder · 3. TC-207 (e2e) Exporting a backup and TSV produces downloadable files whose names follow §8.5 and that re-import — red: screen missing |
| Acceptance criteria | **AC-IU-017-1** (FR-130) → TC-205: Given browsers with save picker, with file sharing, and with neither, when the user exports, then the matching delivery path is used.<br>**AC-IU-017-2** (FR-132, FR-023) → TC-206: Given the export screen, when the user chooses backup without media or TSV with options, then the options reach export.run and progress is shown.<br>**AC-IU-017-3** (FR-132, §8.5) → TC-207: Given a collection, when a backup and a TSV export are made in the browser, then the files are named per §8.5 and import back. |
| Implementation steps | src/ui/files/deliver.ts; src/ui/views/export/ (SCR-012). |
| Write set | `src/ui/files/`, `src/ui/views/export/`, `src/ui/i18n/en/export.json`, `src/ui/i18n/de/export.json`, `tests/e2e/export.spec.ts` |
| Must not change | src/worker/ |
| Dependencies | IU-012 (hard), IU-010 (hard), IU-033 (hard) |
| Fixed decisions | Delivery order of FR-130 |
| Developer discretion | Layout |
| Completion criterion | DoD-default. |
| Open items | None |

#### IU-032 iOS install guidance, safe areas and About screen
Status: Done (PR #22) · Spec v0.12 · Plan v1.3 · Phase P1 · EP-01 · Size S · Step P1.1 · Parallel-safe with: IU-012, IU-020, IU-021, IU-030, IU-035, IU-037

| Field | Content |
|---|---|
| Objective | Safari on iOS/iPadOS explains how to install the app until it runs standalone, layouts respect safe areas in all orientations, and the About screen shows licence, attributions and the source link of the running build. |
| Traceability | FR-127, FR-128, FR-129, FR-007, IOS-01, IOS-09, IOS-11, RISK-009, D-05, D-10, TC-073, SCR-018 |
| Test-first sequence | 1. TC-208 (component) Install banner shown for iOS Safari when navigator.standalone is false; dismissible; not shown in standalone or on other platforms — red: banner missing · 2. TC-209 (e2e) WebKit iPhone and iPad emulation, portrait and landscape: navigation and the review rating bar sit inside safe-area insets (CSS env values injected) — red: safe areas not applied · 3. TC-210 (component) About shows AGPL notice, copyright, third-party licences (generated at build) and a link to github.com/lane4swim/learning/tree/<build commit> — red: view is a placeholder |
| Acceptance criteria | **AC-IU-032-1** (FR-128, IOS-11) → TC-208: Given iOS Safari not in standalone mode, when the deck list opens, then the install guidance is shown and can be dismissed.<br>**AC-IU-032-2** (FR-129, IOS-09) → TC-209: Given iPhone and iPad viewports in both orientations, when the app frame renders, then interactive elements stay inside the safe-area insets.<br>**AC-IU-032-3** (FR-127, D-10) → TC-210: Given a deployed build, when the user opens About, then licence, attributions and a source link with the build commit are shown. |
| Implementation steps | src/ui/components/installBanner/, src/ui/views/about/, build step generating third-party licence list. |
| Write set | `src/ui/components/installBanner/`, `src/ui/views/about/`, `scripts/gen-third-party.mjs`, `src/ui/i18n/en/about.json`, `src/ui/i18n/de/about.json`, `tests/e2e/ios-layout.spec.ts` |
| Shared files (§3.7) | src/ui/state/routeStore.ts (add the about route, spec v0.12); src/ui/routes.ts (VIEWS and TITLES entry for about); src/ui/components/nav/Nav.tsx (About as the last More item); src/ui/i18n/<locale>/views.json and nav.json (title and label of About) |
| Must not change | src/sw/, src/worker/ |
| Dependencies | IU-005 (hard), IU-004 (hard) |
| Fixed decisions | Source link format of FR-127 |
| Developer discretion | Banner wording within the i18n files |
| Completion criterion | DoD-default; real-device check is TC-073 in IU-051. |
| Open items | None |

#### IU-022 Review screen and congratulations
Status: Done (PR #40) · Spec v0.12 · Plan v1.3 · Phase P1 · EP-05 · Size L · Step P1.5 · Parallel-safe with: —

| Field | Content |
|---|---|
| Objective | Users study a deck on SCR-004 with keyboard and touch, see counts and interval labels, use the review menu (bury, suspend, flag, mark, info link, undo), wait for learning cards, and reach the congratulations screen; answers survive a tab kill and updates never interrupt a review. |
| Traceability | FR-069, FR-072, FR-079, FR-071, FR-073, FR-074, FR-075, FR-076, FR-077, FR-080, FR-113, SCR-004, SCR-015, §10.3, NFR-A11Y-002, TC-005, TC-071, WF-01, UC-002, US-005, US-007 |
| Test-first sequence | 1. TC-005 (e2e) TC-005: kill the page within 100 ms after rating; after reload the revlog row exists — red: review screen missing · 2. TC-071 (e2e) TC-071: an update arriving during a review shows the banner but does not reload until the session ends — red: no blocker registered · 3. TC-211 (component) Keyboard map of §10.3 (Space/Enter, 1–4, -, =, @, !, Ctrl+1…7, Ctrl/Cmd+Z, Esc) calls the right store actions — red: key handling missing · 4. TC-212 (unit) sessionStore phases front/back/waiting/done; counts signals; answer timer from front shown to rating — red: store missing · 5. TC-213 (e2e) Rating buttons form a labelled group with intervals in their names, focus moves to Good after reveal, axe clean — red: screen missing · 6. TC-214 (e2e) Journey: import CSV → study a deck to the congratulations screen → reload → counts reflect the answers (Chromium, Firefox, WebKit) — red: screens missing |
| Acceptance criteria | **AC-IU-022-1** (FR-069, §10.3) → TC-211, TC-214: Given a deck with due cards, when the user reveals and rates by tap and by keys, then the back and four buttons with interval labels appear, and the next card follows.<br>**AC-IU-022-2** (FR-072, FR-071, FR-073) → TC-212: Given a running session, when cards are answered until only learning cards wait, then counts update after every answer, the measured time is sent, and the waiting state shows a countdown.<br>**AC-IU-022-3** (FR-074, FR-075, FR-076, FR-077, FR-080) → TC-211: Given the review menu and shortcuts, when the user buries, suspends, flags, marks and undoes, then the card changes as specified and undo restores the previous card.<br>**AC-IU-022-4** (FR-003, TC-005) → TC-005: Given an answered card, when the page is killed within 100 ms, then after reload the answer is stored.<br>**AC-IU-022-5** (FR-113, TC-071) → TC-071: Given an update during a review, when the session continues, then no reload happens before the session ends.<br>**AC-IU-022-6** (NFR-A11Y-002, FR-079) → TC-213, TC-214: Given the review and congratulations screens, when they are used by keyboard and checked with axe, then all actions are operable, labels include intervals, no violations; the congratulations screen shows the next due time. |
| Implementation steps | src/ui/state/sessionStore.ts; src/ui/views/study/ (SCR-004), src/ui/views/congrats/ (SCR-015); registers an update blocker. |
| Write set | `src/ui/state/sessionStore.ts`, `src/ui/views/study/`, `src/ui/views/congrats/`, `src/ui/i18n/en/study.json`, `src/ui/i18n/de/study.json`, `tests/e2e/study/` |
| Must not change | src/ui/cardview/, src/worker/ |
| Dependencies | IU-024 (hard), IU-025 (hard), IU-031 (hard), IU-040 (hard), IU-013 (hard) |
| Fixed decisions | Layout and keyboard map of §10.3; ADR-010 rule 5 for hot paths |
| Developer discretion | Animation details (respecting reduced motion) |
| Completion criterion | DoD-default; P1 exit: the journey test is green on three engines; the owner tries the deployed build on an iPhone (informal, formal check in IU-051). |
| Open items | None |

### 5.3 P2 Authoring (refined in plan v1.4)

#### IU-041 Notes service: add, update, delete, tags, duplicates
Status: Done (PR #43) · Spec v0.19 · Plan v1.4 · Phase P2 · EP-06 · Size M · Step P2.1 · Parallel-safe with: IU-045

| Field | Content |
|---|---|
| Objective | notes.add/update/delete/get (API-007, API-008) create and maintain notes with their generated cards, tags and the duplicate warning, each as one undoable command; tag helpers give normalisation, rename and the autocomplete source. |
| Traceability | FR-048, FR-049, FR-050, FR-051, FR-045, BR-050, BR-051, BR-052, BR-061, BR-062, API-007, API-008, §10.5, §11.3, D-45, D-52 |
| Test-first sequence | 1. TC-215 (integration) notes.add creates the note and its cards for every stock note type (standard and cloze), new-card positions from config.nextPos (BR-062), template deck override honoured, duplicate flag per FR-048 (same note type and first field, not blocked); refused: cloze note without clozes (BR-051), empty first field (VALIDATION, §10.5), unknown note type or deck (NOT_FOUND), filtered target deck (VALIDATION) — red: notes service missing · 2. TC-216 (integration) notes.update rewrites fields and tags, recomputes sfld/csum/searchText and adds cards only for templates that became non-empty (never deletes cards; a cloze edit without clozes warns); notes.delete removes the notes and their cards, keeps the revlog, and undo restores notes and cards exactly; notes.get returns the note with its card ids — red: update/delete missing · 3. TC-217 (unit) Tags (src/domain/model/tags.ts): split on whitespace, drop empties, case-insensitive uniqueness keeping the first spelling, hierarchical a::b matching and rename (renaming a renames a::b), stored as string[] (D-52); notes.tags lists distinct tags by prefix for autocomplete; notes.renameTag rewrites every note in one undoable command — red: tag rules missing |
| Acceptance criteria | **AC-IU-041-1** (FR-045, FR-048, BR-050, BR-051, BR-062) → TC-215: Given each stock note type, when a note is added, including a duplicate and each refused case, then the expected cards exist with the next positions, duplicates are flagged and saved, and refused notes write nothing.<br>**AC-IU-041-2** (FR-049, FR-050, FR-077) → TC-216: Given an existing note, when it is edited, deleted and the deletion undone, then new cards appear only for newly non-empty templates, the revlog survives the deletion and undo restores note and cards.<br>**AC-IU-041-3** (FR-051) → TC-217: Given tags with mixed case, duplicates and hierarchy, when they are saved, listed and a parent tag is renamed, then they are normalised per FR-051 and D-52 and the rename reaches every child tag. |
| Implementation steps | src/domain/model/tags.ts: normaliseTags, sameTag (case-insensitive), tagMatches (hierarchical), renameTagIn (parent and children); pure, unit-tested.<br>src/worker/services/notes.ts: addNote, updateNote, deleteNotes, getNote, listTags, renameTag. Validate first, derive outside the transaction (deriveNoteFields, newGuid, generateCards), then one runCommand per command with an undo entry (createUndoLog; labels notes.add, notes.update, notes.delete, notes.renameTag). The config record (nextPos) is part of the undo entry.<br>Duplicate check: the notes index dup [mid, csum], then an exact compare of the stripped first field; the result is returned, never an error.<br>src/worker/rpc/methods/notes.ts: notes.add, notes.update, notes.delete, notes.get, notes.tags, notes.renameTag with parameter validation (VALIDATION with details.field). |
| Write set | `src/domain/model/tags.ts`, `src/worker/services/notes.ts`, `src/worker/rpc/methods/notes.ts`, `tests/integration/notes/` |
| Must not change | src/worker/services/io/ (the import keeps its own writer), src/domain/template/ (use generateCards and the renderer as they are), src/worker/services/undoLog.ts format, src/worker/services/cardActions.ts |
| Dependencies | IU-030 (hard), IU-025 (hard) |
| Fixed decisions | One readwrite transaction per command, awaiting only IndexedDB requests inside it (§8.4.3); hashing and rendering happen before it; Duplicates warn, never block (FR-048); edits never delete cards (FR-049); a deletion keeps the revlog (Anki behaviour) and is undoable (FR-050, §11.3); Tags are string[] in records (§8.4, D-52); the tag `marked` is matched case-insensitively, as cardActions does; New cards get due = config.nextPos, one position per note shared by its cards (BR-062, D-54) |
| Developer discretion | notes.get result shape beyond {note, cardIds}; Limit and order of notes.tags results |
| Completion criterion | DoD-default. |
| Open items | None |

#### IU-042 Add/Edit note screen, field editor, media and preview
Status: Done (PR #46) · Spec v0.19 · Plan v1.4 · Phase P2 · EP-06 · Size L · Step P2.2 · Parallel-safe with: IU-043

| Field | Content |
|---|---|
| Objective | Users add and edit notes on SCR-002 with rich-text field editors that run in a closed shadow root, tags with autocomplete, image media and a card preview, and edit the current note during review. |
| Traceability | FR-045, FR-046, FR-052, FR-067, FR-078, FR-049, FR-050, FR-051, SCR-002, §10.4, §10.5, §12 SEC-002, IOS-08, US-003, US-006, D-51, D-43 |
| Test-first sequence | 1. TC-218 (component) Field editor: bold/italic/underline, the cloze shortcut Ctrl/Cmd+Shift+C with auto-numbering, HTML source toggle, sanitised on save; sticky fields kept after Add; an empty first field shows an inline error; font-size ≥ 16 px (IOS-08) — red: editor missing · 2. TC-244 (component) Field editor isolation (D-51): field HTML with <script>, event handlers, javascript: and remote URLs, iframes, forms and style elements is cleaned by the rich-text profile before it enters the editor and again on save; the editable area is in a closed shadow root; page and card CSS do not reach it — red: editor isolation missing · 3. TC-219 (e2e) Paste and pick an image: stored via media.add, inserted as <img src="name">, shown in the editor and in review, also offline — red: media insertion missing · 4. TC-220 (e2e) Add Basic and Cloze notes with a duplicate warning, preview front and back, then edit a note from the review screen (E) and see the card re-render after saving; axe clean on both screens — red: screen missing |
| Acceptance criteria | **AC-IU-042-1** (FR-045, FR-046, §10.5) → TC-218: Given the Add screen, when the user fills fields, formats text, adds a cloze and submits, including with an empty first field, then the note is saved with sanitised HTML, sticky fields remain, and an empty first field shows an inline error.<br>**AC-IU-042-2** (§12 SEC-002, D-51) → TC-244: Given field HTML that contains scripts, handlers, remote URLs and styles, when it is loaded into the editor and saved, then none of it reaches the page or the stored note, and no outside CSS styles the editor.<br>**AC-IU-042-3** (FR-052, FR-061) → TC-219: Given an image on the clipboard or in the file picker, when it is inserted, then the stored media file renders in the editor and in review, also offline.<br>**AC-IU-042-4** (FR-067, FR-078, US-006) → TC-220: Given an existing note during review, when the user edits it and saves, then the preview matched before saving and the current card re-renders. |
| Implementation steps | src/ui/components/fieldEditor/: FieldEditor with a closed shadow root that holds the contenteditable and the toolbar styles; sanitizeField (DOMPurify rich-text profile) on load and on save; HTML source toggle (textarea); B/I/U, sub/sup, colours, lists, links, clear formatting; cloze button and Ctrl/Cmd+Shift+C (next number; with Alt the same number, as Anki); images shown through the media route, stored as bare names.<br>src/ui/components/tagInput/: tag chips with autocomplete from notes.tags.<br>src/ui/state/editorStore.ts: note type, deck, fields, tags, sticky values per note type, duplicate state, preview side and template.<br>src/ui/views/add/ (route add): note type and deck selects (notetypes.list, decks.tree), editors, tags, Add (Ctrl/Cmd+Enter) → notes.add, duplicate warning, preview with render.card noteDraft in CardView.<br>src/ui/views/edit/ (route edit/:noteId): notes.get, the same editor, Save → notes.update, Delete note → notes.delete with an undo toast; after saving it returns to the previous screen (the review screen rebuilds its session and shows the edited card first, D-43).<br>Media: paste, drop and file picker → media.add {name, bytes} → insert <img src="storedName">. |
| Write set | `src/ui/views/add/`, `src/ui/views/edit/`, `src/ui/components/fieldEditor/`, `src/ui/components/tagInput/`, `src/ui/state/editorStore.ts`, `src/ui/i18n/en/editor.json`, `src/ui/i18n/de/editor.json`, `tests/e2e/editor/` |
| Must not change | src/ui/cardview/, src/worker/ (UI packages call the worker only through RPC), src/ui/views/study/ (its E key already opens edit/:noteId) |
| Dependencies | IU-041 (hard), IU-031 (hard), IU-022 (hard) |
| Fixed decisions | D-51: the editable area lives in a closed shadow root; field HTML passes the DOMPurify rich-text profile before it enters the editor and again before notes.add/update. No collection data goes into innerHTML anywhere else; Media references are <img src="name"> with the stored name (FR-052); the editor shows them through the service-worker media route; Preview uses render.card with noteDraft and the card view (IU-031); ADR-010 signals only; strings in en and de |
| Developer discretion | Toolbar layout and icons; How execCommand gaps inside a shadow root are bridged per engine (Range-based fallbacks are fine); Audio recording and camera (FR-052 Should) may follow in a later package |
| Completion criterion | DoD-default. |
| Open items | None |

#### IU-043 Note type service: fields, templates, CSS
Status: Done (PR #45) · Spec v0.19 · Plan v1.4 · Phase P2 · EP-06 · Size M · Step P2.2 · Parallel-safe with: IU-042

| Field | Content |
|---|---|
| Objective | notetypes.* (API-006) get, list with note counts, clone, save and delete note types with the Anki "Fields" semantics: field and template changes rewrite notes, template references and cards in one command, added templates generate cards, and structure changes clear the undo stack. |
| Traceability | FR-035, FR-036, FR-037, FR-039, FR-040, FR-038, FR-042, BR-050, §11.3, API-006, TC-050, D-44, D-45 |
| Test-first sequence | 1. TC-221 (integration) Add, rename, reorder and delete fields: note fields are rewritten and {{Old}} → {{New}} in all four template formats, including {{#Old}}, {{^Old}}, {{/Old}} and filter forms such as {{type:Old}} and {{cloze:Old}}; the sort field follows its field; the pure rename helper has its own unit table — red: service missing · 2. TC-222 (integration) Adding a template generates cards for notes whose front is non-empty (TC-050 cases) at the next positions; deleting a template removes its cards and is refused (VALIDATION) if a note would have no cards; reordering templates remaps card ords; the template deck override is honoured; a template that does not parse is refused with TEMPLATE_ERROR naming template and side — red: template ops missing · 3. TC-223 (integration) Clone from a stock type and from an existing type (new ids, independent copies); list with note counts; CSS-only and template-text changes keep the undo stack, structure changes clear it; deleting a note type deletes its notes and cards after a pre-destructive backup and is refused for the last note type — red: clone missing |
| Acceptance criteria | **AC-IU-043-1** (FR-037) → TC-221: Given a note type with notes, when a field is renamed, moved and deleted, then notes and templates are rewritten consistently.<br>**AC-IU-043-2** (FR-039, FR-042, BR-050) → TC-222: Given a note type with notes, when a template is added, reordered or deleted, then cards are generated or remapped as specified and a deletion that would orphan notes is refused.<br>**AC-IU-043-3** (FR-035, FR-036, §11.3) → TC-223: Given stock and custom note types, when the user lists, clones, edits and deletes them, then counts are correct, clones are independent, structure changes clear the undo history and deletion is backed up first. |
| Implementation steps | src/domain/template/rename.ts: renameFieldRefs(template, from, to) and removeFieldRefs; pure, unit-tested (part of TC-221).<br>src/worker/services/notetypes.ts: getNotetype, listNotetypes (note counts from the notes index mid), cloneNotetype (stock definitions from src/domain/model/stock.ts or an existing type), saveNotetype (diff by the stored ord of each field and template, which the client sends back unchanged; new items have ord null), deleteNotetype.<br>saveNotetype prepares everything outside the transaction (parse templates, rewrite fields, generate cards), then writes in one command; structure changes call clearUndo (D-45); returns {schemaChanged, cardsAdded} (API-006).<br>src/worker/rpc/methods/notetypes.ts: extend the read-only file of IU-013 with get, save, clone, delete; notetypes.list gains a notes count. |
| Write set | `src/domain/template/rename.ts`, `src/worker/services/notetypes.ts`, `src/worker/rpc/methods/notetypes.ts`, `tests/integration/notetypes/` |
| Must not change | src/domain/template/parse.ts, render.ts, generate.ts (use them as they are), src/worker/services/undo.ts (call clearUndo), src/worker/services/io/ |
| Dependencies | IU-041 (hard) |
| Fixed decisions | Anki "Fields" semantics (FR-037): a field keeps its identity through rename and reorder; deleting a field deletes its content in every note; Structure changes (fields or templates added, deleted or reordered) clear the undo stack (§11.3, D-45); text and CSS edits do not; Broken templates are never saved: TEMPLATE_ERROR with the template name and side; Deleting a note type runs backupBeforeDestructive first (FR-117) |
| Developer discretion | Internal diff representation; Clone naming ("<name> copy") |
| Completion criterion | DoD-default. |
| Open items | None |

#### IU-044 Note types and template editor screens
Status: Done (PR #48) · Spec v0.19 · Plan v1.4 · Phase P2 · EP-06 · Size M · Step P2.3 · Parallel-safe with: IU-046

| Field | Content |
|---|---|
| Objective | Users manage note types on SCR-006 (/notetypes) and edit fields, card templates and CSS on SCR-007 (/notetypes/:id) with a live preview for a selected note that renders the unsaved draft in the page. |
| Traceability | FR-040, FR-035, FR-036, FR-037, FR-038, FR-039, FR-067, SCR-006, SCR-007, §7 template engine (pure, also for preview), US-010 |
| Test-first sequence | 1. TC-224 (e2e) Create a note type by cloning, add and rename a field by keyboard, add a template, edit the back template and the CSS, see the live preview update for a selected note, see TEMPLATE_ERROR inline with Save refused, save a valid change and study a generated card; axe clean on both screens — red: screens missing |
| Acceptance criteria | **AC-IU-044-1** (FR-040, US-010) → TC-224: Given a note type with notes, when the user edits fields, templates and CSS, then the preview updates live for a selected note, errors show inline and broken templates are not saved. |
| Implementation steps | src/ui/views/notetypes/ handles both routes: without id the SCR-006 list (name, note count, clone from stock or existing, rename, delete with typed confirmation); with id the SCR-007 editor.<br>Fields panel: add, rename, reorder with buttons (not drag only), delete with the note count in the confirmation; field options sort field and sticky (FR-038 Should: font, size, RTL, description as time allows).<br>Templates panel (standard types): list with add, rename, reorder, delete; Front, Back and CSS tabs as monospace textareas (font-size ≥ 16 px).<br>Live preview: a sample note chosen from the type's notes (search.run note:"Name", then notes.get) or field names as placeholders; the draft note type is rendered in the page with the pure renderer of src/domain/template/ and shown in the card view; parse errors appear inline.<br>Save → notetypes.save; TEMPLATE_ERROR and VALIDATION shown next to the template or field. |
| Write set | `src/ui/views/notetypes/`, `src/ui/i18n/en/notetypes.json`, `src/ui/i18n/de/notetypes.json`, `tests/e2e/notetypes.spec.ts` |
| Must not change | src/ui/cardview/, src/worker/ (UI packages call the worker only through RPC), src/domain/template/ (import the renderer, do not change it), src/ui/routes.ts (both routes already map to views/notetypes) |
| Dependencies | IU-043 (hard), IU-031 (hard) |
| Fixed decisions | Both screens live in src/ui/views/notetypes/ (one folder per route name; plan v1.4 replaces the former templateEditor folder); The preview of unsaved templates runs the pure template engine in the page (§7: the engine is used in the worker and for preview); it never saves; Destructive actions use typed confirmation (§10.4) |
| Developer discretion | Panel layout at each breakpoint; Editor niceties (line numbers, field insertion helper) |
| Completion criterion | DoD-default. |
| Open items | None |

#### IU-045 Deck options: presets service and screen
Status: Done (PR #44) · Spec v0.19 · Plan v1.4 · Phase P2 · EP-05 · Size M · Step P2.1 · Parallel-safe with: IU-041

| Field | Content |
|---|---|
| Objective | presets.* (API-005) list, get, save, clone, delete and assign deck-options presets with BR-040 validation, and SCR-008 edits every option of FR-030 including the collection-wide FSRS switch, which starts the memory-state computation with progress. |
| Traceability | FR-029, FR-030, FR-086, FR-091, FR-092, BR-040, SCR-008, API-005, API-022, §10.5, US-011, US-012, D-37 |
| Test-first sequence | 1. TC-225 (integration) presets.list (with the decks using each), get, save, clone, delete and assign: assign to several decks persists, deleting a preset moves its decks to the default preset, deleting the default preset (id 1) is refused, assigning to a filtered deck is refused (VALIDATION), presets.setFsrs switches config.fsrs; every command is undoable — red: service missing · 2. TC-226 (unit) BR-040 table (src/domain/scheduler/validateOptions.ts): step strings "1m 10m 1d" parse to minutes and back, 1–20 steps each > 0 and ≤ 365 d, limits 0…9999, desired retention 0.70–0.99, maxIvl 1–36500, initialFactor ≥ 1300, hardFactor outside 1.0–2.0 warns only, FSRS parameters of the exact count (19 or 21) and finite, otherwise "use default parameters" — red: validation missing · 3. TC-227 (e2e) Change new cards/day and the learning steps, see the study counts change; switch FSRS on and see fsrs.computeStates progress and its result; invalid values show inline errors and are not saved; axe clean — red: screen missing |
| Acceptance criteria | **AC-IU-045-1** (FR-029) → TC-225: Given several decks, when the user creates, clones, assigns and deletes presets, then assignments persist, decks of a deleted preset use the default preset, and the default preset cannot be deleted.<br>**AC-IU-045-2** (FR-030, BR-040, §10.5) → TC-226: Given the option table, when values are entered, then valid values save, invalid ones show inline errors and warnings do not block.<br>**AC-IU-045-3** (US-011, US-012, FR-086) → TC-227: Given a deck in study, when limits change or FSRS is switched on, then the next queue reflects the change and memory states are computed with progress. |
| Implementation steps | src/domain/scheduler/validateOptions.ts: parseSteps/formatSteps and validatePreset returning field errors and warnings (BR-040).<br>src/worker/services/presets.ts: listPresets, getPreset, savePreset (validate, then one command), clonePreset, deletePreset, assignPreset {presetId, deckIds[]}, setFsrs {enabled}; undo entries for each.<br>src/worker/rpc/methods/presets.ts: presets.list/get/save/clone/delete/assign/setFsrs.<br>src/ui/views/options/ (route options/:presetId): preset selector with rename, clone and delete; "Used by" deck list with assign checkboxes; sections of SCR-008 (daily limits, new cards, lapses, display order, burying, audio, timer, FSRS, advanced); FSRS switch on → fsrs.computeStates with a progress dialog (cancellable). |
| Write set | `src/domain/scheduler/validateOptions.ts`, `src/worker/services/presets.ts`, `src/worker/rpc/methods/presets.ts`, `src/ui/views/options/`, `src/ui/i18n/en/options.json`, `src/ui/i18n/de/options.json`, `tests/integration/presets/`, `tests/e2e/options.spec.ts` |
| Must not change | src/domain/scheduler/ files other than validateOptions.ts, src/worker/services/fsrsStates.ts (call fsrs.computeStates as it is), src/ui/views/deck/ (its options link already targets options/:presetId) |
| Dependencies | IU-023 (hard), IU-040 (hard) |
| Fixed decisions | The preset record shape is Appendix F.2.3 (src/domain/model/types.ts Preset); steps are stored in minutes, as Anki does; FSRS is collection-wide (config.fsrs, Anki behaviour); switching it on runs fsrs.computeStates (API-022, D-37); The default preset (id 1, DEFAULT_PRESET_ID) cannot be deleted |
| Developer discretion | Section layout and which advanced options are collapsed; Wording of option help texts |
| Completion criterion | DoD-default. |
| Open items | None |

#### IU-046 Browser: search, list and bulk actions
Status: Done (PR #49) · Spec v0.19 · Plan v1.4 · Phase P2 · EP-07 · Size L · Step P2.3 · Parallel-safe with: IU-044

| Field | Content |
|---|---|
| Objective | Users search with Anki syntax (also from ?q=), scroll a virtualised card or note list with sortable columns, edit the selected note in the side pane and apply the bulk actions of FR-099 through browse.bulk, whose actions are registered per file. |
| Traceability | FR-096, FR-099, FR-102, FR-097, FR-103, FR-104, SCR-005, API-016, API-017, §10.7, NFR-PERF-003, US-008, US-009, D-44, D-50 |
| Test-first sequence | 1. TC-228 (integration) browse.bulk with card ids, note ids and a {query, mode} selection: change deck, add and remove tags, suspend and unsuspend, bury and unbury, flag, delete (a pre-bulk backup first); each run is one undoable command; unknown actions and bad arguments are VALIDATION; actions come from src/worker/services/browse/actions/ by import.meta.glob — red: bulk service missing · 2. TC-229 (e2e) Over a DS-06-sized collection the result list scrolls with p95 frame time ≤ 20 ms in Chromium (requestAnimationFrame timing), pages load on demand while scrolling, selection works across pages and column sort reorders; runs in the perf project if loading DS-06 exceeds the e2e budget — red: list missing · 3. TC-230 (e2e) Open browse?q=…, search, sort, select, bulk-tag and edit in the side pane at desktop width (three panes) and phone width (list → detail); syntax errors point at their position; axe clean — red: screen missing |
| Acceptance criteria | **AC-IU-046-1** (FR-099) → TC-228: Given a selection of cards or notes, when each Must bulk action is applied, then the records change, undo reverts them in one step, and delete creates a backup first.<br>**AC-IU-046-2** (FR-102, NFR-PERF-003) → TC-229: Given a collection of DS-06 size, when the user scrolls the result list, then scrolling stays smooth and pages load on demand.<br>**AC-IU-046-3** (FR-096, US-008, §10.7) → TC-230: Given desktop and phone viewports and a ?q= link, when the user searches, sorts, edits and bulk-tags, then results, sorting, the editor pane and the action work in both layouts. |
| Implementation steps | src/worker/services/browse/bulk.ts: selection → card or note ids (searchIds for {query, mode}), then the registered action; src/worker/services/browse/actions/<name>.ts each export {name, validate(args), run(...)} and write one command with an undo entry; delete runs backupBeforeDestructive first.<br>src/worker/rpc/methods/browse.ts: browse.bulk {ids[] | {query, mode}, mode, action, args} → {affected}.<br>src/ui/components/virtualTable/: fixed-height rows, windowed rendering, keyboard row navigation, aria grid semantics, page loader callback.<br>src/ui/state/browserStore.ts: query (synced with ?q= by replace), mode, sort, pages from search.run (offset/limit 200; total null → a later limit 0 call), selection (click, Shift range, Ctrl/Cmd toggle, all matches).<br>src/ui/views/browse/: search bar with syntax-error position, table columns of D-50, sidebar (decks, note types, tags, flags, states; FR-104 Should), card/note mode toggle (FR-103 Should), editor pane with FieldEditor and notes.update, action menu; ≥ 1024 px three panes, 640–1023 px table + pane, < 640 px list → detail.<br>Extension point for IU-047: the action menu and dialogs also list modules found by import.meta.glob('./extras/*.tsx'), none yet. |
| Write set | `src/worker/services/browse/`, `src/worker/rpc/methods/browse.ts`, `src/ui/views/browse/`, `src/ui/state/browserStore.ts`, `src/ui/components/virtualTable/`, `src/ui/i18n/en/browse.json`, `src/ui/i18n/de/browse.json`, `tests/integration/browse/`, `tests/e2e/browse/` |
| Must not change | src/worker/services/search.ts and src/domain/search/ (call search.run and searchIds), src/worker/services/cardActions.ts (reuse restoreQueue), src/ui/components/fieldEditor/, src/ui/cardview/ |
| Dependencies | IU-034 (hard), IU-042 (hard), IU-014 (hard) |
| Fixed decisions | Collection data is rendered as text in the table (SEC-002); the editor pane is the IU-042 FieldEditor; browse.bulk actions are registered by file (src/worker/services/browse/actions/*.ts) so IU-047 adds actions without editing this package's files; Bulk delete runs backupBeforeDestructive (FR-117, D-48) before its command; search.run defaults and semantics of D-50; the total may arrive later (D-44) |
| Developer discretion | Column set shown by default and column widths; Sidebar grouping |
| Completion criterion | DoD-default. |
| Open items | None |

#### IU-047 Browser extras: card info, find and replace, reset and reposition
Status: Done (PR #50) · Spec v0.19 · Plan v1.4 · Phase P2 · EP-07 · Size M · Step P2.4 · Parallel-safe with: —

| Field | Content |
|---|---|
| Objective | Should features of the Browser: the card info dialog (SCR-016, D-53), find and replace, reset/forget, reposition and set due date, added as browse.bulk actions and Browser extras without editing IU-046's files. |
| Traceability | FR-094, FR-100, FR-101, SCR-016, API-017, API-025, D-53 |
| Test-first sequence | 1. TC-231 (integration) card.info returns the card, its note summary, the revlog newest first, the FSRS memory state and the retrievability now (null without a memory state); unknown card → NOT_FOUND — red: card info missing · 2. TC-232 (integration) Find and replace (plain, regex, match case) in chosen fields or all fields of the selected notes: only matching fields change, derived fields are recomputed, an invalid regex is VALIDATION, and one undo restores everything — red: find/replace missing · 3. TC-233 (integration) Reset/forget (new queue, position at the end or restored, optional counts reset), reposition new cards (start, step, randomise, shift others) and set due date ("0", "1-7", "3!" also sets the interval) per Anki semantics; each is one undoable command — red: actions missing · 4. TC-245 (e2e) The review screen's Card info link (browse?q=cid:N&info=1) opens the card info dialog; it also opens from the selection; find and replace, reset and set due run from the action menu; axe clean — red: dialog missing |
| Acceptance criteria | **AC-IU-047-1** (FR-101) → TC-231, TC-245: Given a reviewed card, when card info opens from the Browser or the review screen, then history, state, memory state and retrievability are shown.<br>**AC-IU-047-2** (FR-100) → TC-232: Given a selection, when find and replace runs, then only matching fields change and undo restores them.<br>**AC-IU-047-3** (FR-094) → TC-233: Given selected cards, when reset, reposition or set due runs, then the cards' scheduling fields change as specified and undo restores them. |
| Implementation steps | src/worker/services/cardInfo.ts + src/worker/rpc/methods/cardInfo.ts: card.info (API-025); retrievability with the FSRS forgetting curve of ts-fsrs and the preset's parameters.<br>src/worker/services/browse/actions/: findReplace.ts, reset.ts, reposition.ts, setDue.ts as browse.bulk actions (registered by file, IU-046).<br>src/ui/views/browse/extras/: CardInfo dialog, Find and replace, Reset, Reposition and Set due dialogs, registered through the IU-046 extension point; the card info dialog also opens for browse?q=cid:N&info=1.<br>src/ui/views/study/StudyScreen.tsx: the Card info link and the I key add info=1 (one-line change). |
| Write set | `src/worker/services/cardInfo.ts`, `src/worker/rpc/methods/cardInfo.ts`, `src/worker/services/browse/actions/findReplace.ts`, `src/worker/services/browse/actions/reset.ts`, `src/worker/services/browse/actions/reposition.ts`, `src/worker/services/browse/actions/setDue.ts`, `src/ui/views/browse/extras/`, `src/ui/views/study/StudyScreen.tsx (info=1 only)`, `src/ui/i18n/en/browseExtras.json`, `src/ui/i18n/de/browseExtras.json`, `tests/integration/browseExtras/`, `tests/e2e/browse/extras.spec.ts` |
| Must not change | src/worker/services/browse/bulk.ts and the other IU-046 files, src/ui/views/browse/ outside extras/, src/domain/scheduler/ |
| Dependencies | IU-046 (hard) |
| Fixed decisions | Card info is a dialog of the Browser, opened by selection or browse?q=cid:N&info=1; no route of its own (D-53); New actions are browse.bulk actions registered by file; every one is a single undoable command; Anki semantics for reset, reposition and set due (FR-094) |
| Developer discretion | Dialog layouts; Which revlog columns card info shows |
| Completion criterion | DoD-default. |
| Open items | None |

### 5.4 P3 Release 1 (refined in plan v1.7)

Merge order within P3.1 (shared files, §3.7): IU-038 and IU-048 first (one shared file each or none), then IU-039 (options view), IU-049 (App.tsx), IU-052 last (App.tsx, StudyScreen.tsx, theme CSS). Each later package merges `main` into its branch and keeps both sides.

#### IU-048 Statistics service and screen
Status: Done (PR #55) · Spec v0.23 · Plan v1.7 · Phase P3 · EP-08 · Size M · Step P3.1 · Parallel-safe with: IU-038, IU-039, IU-049, IU-052

| Field | Content |
|---|---|
| Objective | SCR-009 shows today, the due forecast, reviews per day with a calendar heatmap, card counts and the interval and ease/difficulty distributions for a deck subtree or the whole collection; daily figures come from the aggregates (BR-071), never from a revlog scan, and the charts are own SVG components in a lazily loaded chunk. |
| Traceability | FR-105, FR-106, FR-110, FR-107, FR-108, BR-071, SCR-009, API-021, NFR-PERF-005, NFR-PERF-007, US-015 |
| Test-first sequence | 1. TC-234 (integration) stats.get {deckId?, range} on a seeded fixture with a known revlog: today (studied, time, again, correct % young/mature), forecast per day over the range, reviews per day by type, card counts by state and the interval and ease/difficulty buckets equal hand-computed values for a deck subtree (home deck of filtered cards) and for the collection; no revlog read; invalid range → VALIDATION, unknown deck → NOT_FOUND — red: stats.get missing · 2. TC-235 (e2e) Statistics screen for DS-02: scope picker (collection and a deck), range switch (1 month, 3 months, 1 year) and every panel render with text alternatives; the chart chunk is requested only when the screen opens and is not in the initial bundle; axe clean in light and dark — red: screen missing |
| Acceptance criteria | **AC-IU-048-1** (FR-105, FR-106, FR-107, FR-108, FR-110, BR-071) → TC-234: Given a fixture with known reviews and cards, when stats.get runs for a deck subtree and for the collection, then every panel's figures equal the expected values and no revlog entry is read.<br>**AC-IU-048-2** (NFR-PERF-005, US-015, SCR-009) → TC-235: Given the statistics screen, when it is opened and the scope and range change, then all panels render with text alternatives and the chart code loads only then. |
| Implementation steps | src/worker/services/stats.ts: `getStats(ctx, {deckId?, range})` with range `1m \| 3m \| 1y` (forecast and reviews window; the heatmap always covers one year). Scope: the deck and its descendants by home deck (`odid \|\| did`, as BR-071 records answers), or the whole collection. Read-only through `createReader` (no lock, no transaction of its own beyond IndexedDB reads).<br>Daily panels (today, reviews per day by type, heatmap) read `dailyStats` through its `day` index for the window and sum the records of the scope's decks; today is `today()` of the collection config (src/domain/stats/aggregate.ts).<br>Card panels read `cards`: forecast through the `sched` index per deck (queue 2 and 3 by day; queue 1 counts as today), counts by state (new, learning, relearning, young < 21 d, mature, suspended, buried), interval buckets and ease buckets (SM-2 factor) or difficulty buckets (FSRS memory state) in one cursor pass over the scope's cards. Pure bucketing and summing in src/domain/stats/ (new file, e.g. panels.ts) with unit tests.<br>src/worker/rpc/methods/stats.ts: add `stats.get` next to the existing `stats.rebuild`; validate deckId (integer, NOT_FOUND when unknown) and range.<br>src/ui/views/stats/: the screen (scope picker with the deck tree, range switch, panels: Today, Forecast, Reviews, Calendar, Card counts, Intervals, Ease/Difficulty), loading and empty states; charts as own SVG components in src/ui/views/stats/charts/, imported with `import()` so they form their own chunk; every chart has a text alternative (a visually hidden table or summary).<br>Strings in src/ui/i18n/{en,de}/stats.json. |
| Write set | `src/worker/services/stats.ts`, `src/domain/stats/panels.ts`, `src/domain/stats/panels.test.ts`, `src/worker/rpc/methods/stats.ts (add stats.get; stats.rebuild unchanged)`, `src/ui/views/stats/`, `src/ui/i18n/en/stats.json`, `src/ui/i18n/de/stats.json`, `tests/integration/stats/get.test.ts`, `tests/e2e/stats.spec.ts` |
| Must not change | src/domain/stats/aggregate.ts and src/worker/services/statsRebuild.ts (IU-035); the store schema and indexes (src/worker/store/migrations/); package.json (no chart dependency) |
| Dependencies | IU-035 (hard), IU-024 (hard), IU-005 (hard) |
| Fixed decisions | Daily figures only from `dailyStats` (BR-071); the forecast and the distributions from `cards` through its indexes; stats.get never reads the revlog (NFR-PERF-007). Deck scope is the deck and its descendants by home deck (`odid \|\| did`). Charts are own SVG components without a new dependency, in a lazily loaded chunk (NFR-PERF-005). A card is mature when its interval is ≥ 21 days (BR-071). FR-109 (Could: true retention table, retrievability distribution) is not part of this package. |
| Developer discretion | Bucket widths of the distributions; Panel layout and chart styling within the design tokens; The exact `Stats` field names (record them in the report for spec API-021) |
| Completion criterion | DoD-default. |
| Open items | None |

#### IU-049 Backups screen, check collection and check media
Status: Done (PR #57) · Spec v0.23 · Plan v1.7 · Phase P3 · EP-09 · Size M · Step P3.1 · Parallel-safe with: IU-038, IU-039, IU-048, IU-052

| Field | Content |
|---|---|
| Objective | SCR-014 lists, creates, restores and downloads the local backups, and a banner reminds the user to save a backup file after 30 days; 'Check collection' repairs damage and rebuilds the derived data; 'Check media' lists missing and unused media and deletes unused files. |
| Traceability | FR-117, FR-118, FR-009, FR-054, SCR-014, API-002, API-010, API-023, TC-008, US-014 |
| Test-first sequence | 1. TC-008 (integration) Check collection on a deliberately corrupted fixture (orphaned cards, notes of a missing note type, cards in a missing deck, invalid due/odue, wrong field counts, stale searchText/csum, wrong dailyStats) reports each fix, rebuilds searchText, csum and dailyStats, clears the undo stack, and a second run reports nothing to fix — red: collection.check missing · 2. TC-246 (integration) media.check lists missing files (referenced by notes, with the note ids) and unused files (stored, referenced by no note or note type); media.deleteUnused deletes only files that are still unused, after an automatic backup — red: media.check missing · 3. TC-236 (e2e) Backups screen: create a backup, see it listed, download it, restore it (confirmation; the restore of IU-016 runs); run Check collection and Check media and see their reports; the reminder banner appears when no backup file was saved for 30 days and leads to saving one; axe clean — red: screen missing |
| Acceptance criteria | **AC-IU-049-1** (FR-009, TC-008) → TC-008: Given a corrupted fixture, when Check collection runs, then the report lists every fix and a second run finds nothing to fix.<br>**AC-IU-049-2** (FR-054) → TC-246: Given missing and unused media, when Check media runs and the user deletes the unused files, then the lists are correct and only unused files are deleted.<br>**AC-IU-049-3** (FR-117, FR-118, US-014) → TC-236: Given the backups screen, when the user creates, downloads and restores backups and 30 days pass without a saved backup file, then each action works and the reminder follows FR-118. |
| Implementation steps | src/worker/services/check.ts: `checkCollection(ctx)` → CheckReport {fixed: {orphanedCards, notesWithoutNotetype, cardsWithoutDeck, invalidDue, invalidOdue, fieldCounts, missingCards}, rebuilt: {notes, dailyStats}, durationMs}. Calls `backupBeforeDestructive(ctx)` first; reads in chunks of BULK_CHUNK and writes each chunk in one command (`runCommand`), with progress and cancel between chunks; repairs as Anki's Check Database (orphaned cards and notes without a note type are deleted, cards of a missing deck move to the Default deck, invalid `due` of new cards is renumbered at the end, `odue`/`odid` outside a filtered deck are restored, fields padded or truncated to the note type, missing cards generated); recomputes `sfld`/`csum`/`searchText` with `deriveNoteFields`; then rebuilds the aggregates with `rebuildStats` (IU-035) and calls `clearUndo`.<br>Media check in the same service: references from note fields and note type templates/CSS (the reference extraction of the media and render code), compared with the `media` store; `deleteUnused({names})` re-checks each name inside the deleting command and calls `backupBeforeDestructive` first.<br>src/worker/rpc/methods/check.ts: `collection.check {}` (API-002), `media.check {}` → {missing: [{name, noteIds}], unused: [name]}, `media.deleteUnused {names[]}` → {deleted} (API-010). Writer only (READ_ONLY in a read-only tab, as every write).<br>src/ui/views/backups/: list from `backup.list` (date, kind, size, with/without media), Create backup (`backup.create`), Download (`backup.download` and the file delivery of IU-017), Restore (confirmation, then the restore flow of IU-016), last saved file and status from `backup.status`; a Maintenance section with Check collection and Check media (progress, cancel, report, delete unused with confirmation).<br>src/ui/components/banner/BackupReminderBanner.tsx: shown in the writer tab when `backup.status` reports `reminderDue`; actions 'Save backup file' (download the newest backup, then `backup.markSaved` as the export screen does) and 'Later' (hidden for this session). Mounted in the banners of src/ui/app/App.tsx (shared, one line).<br>Strings in src/ui/i18n/{en,de}/backups.json (screen and banner). |
| Write set | `src/worker/services/check.ts`, `src/worker/rpc/methods/check.ts`, `src/ui/views/backups/`, `src/ui/components/banner/BackupReminderBanner.tsx`, `src/ui/components/banner/BackupReminderBanner.test.tsx`, `src/ui/i18n/en/backups.json`, `src/ui/i18n/de/backups.json`, `tests/integration/check/`, `tests/e2e/backups.spec.ts` |
| Shared files (§3.7) | src/ui/app/App.tsx (mount BackupReminderBanner in the banners; one line and its import); src/ui/components/banner/banner.css (only if the banner needs a variant) |
| Must not change | src/worker/services/autoBackup.ts, src/worker/services/io/backup/ and src/worker/rpc/methods/backup.ts (IU-012, IU-014, IU-016, IU-017): the backups screen only calls their methods; src/worker/services/statsRebuild.ts (called, not changed); src/worker/services/media.ts and src/worker/rpc/methods/media.ts (IU-037); src/ui/views/export/ and src/ui/views/import/ |
| Dependencies | IU-014 (hard), IU-016 (hard), IU-017 (hard), IU-035 (hard), IU-037 (hard) |
| Fixed decisions | Check collection and Check media live in a Maintenance section of the backups screen (SCR-014); Settings links to it. Check collection takes an automatic backup first, repairs in chunked commands, rebuilds the aggregates with IU-035's rebuild and clears the undo stack (§11.3); it is not undoable. Repairs follow Anki's Check Database; nothing a user wrote is deleted except orphaned cards and notes whose note type is gone, and each deletion is counted in the report. media.deleteUnused deletes only names that are still unused when the command runs, after an automatic backup. The reminder uses `backup.status.reminderDue` (FR-118, 30 days); the banner is not shown in read-only tabs. |
| Developer discretion | Layout of the list and the reports; How the banner's 'Later' is remembered within the session; Exact CheckReport field names (record them in the report for spec API-002) |
| Completion criterion | DoD-default. |
| Open items | None |

#### IU-052 Settings screen, collection options and wipe
Status: Done (PR #58) · Spec v0.23 · Plan v1.7 · Phase P3 · EP-09 · Size M · Step P3.1 · Parallel-safe with: IU-038, IU-039, IU-048, IU-049

| Field | Content |
|---|---|
| Objective | SCR-013 sets the theme (light, dark, system; night mode on cards), the UI language, and the collection options (next day starts at, learn ahead limit, timebox, show intervals on buttons, show remaining counts, FSRS on/off); it shows storage persistence and usage, opens the keyboard shortcut reference (also with `?`), and wipes all local data after typed confirmation. |
| Traceability | FR-120, FR-121, FR-122, FR-124, FR-007, FR-008, FR-123, SCR-013, API-024, API-026, §8.8 |
| Test-first sequence | 1. TC-237 (integration) settings.get returns the app settings and the collection options with defaults; settings.set validates and persists partial changes (VALIDATION for unknown keys and out-of-range values); a changed learn-ahead limit and next-day hour reach the queue and the rollover; settings survive a backup and restore — red: settings service missing · 2. TC-247 (component) Settings store and screen: theme applies data-theme on the document and nightMode classes to cards; language override switches every string immediately and persists; show intervals, show remaining counts and timebox take effect on the review screen; `?` opens the shortcut reference outside text inputs — red: settings store missing · 3. TC-238 (e2e) Settings screen: theme and language persist across a reload; storage shows persistence and usage; wipe requires the typed confirmation, then deletes recall-<id>, recall-backups, recall-meta and the user-data caches, and the app restarts empty with the welcome card; axe clean in both themes — red: wipe missing |
| Acceptance criteria | **AC-IU-052-1** (FR-122, API-024) → TC-237: Given the settings service, when options are read and changed, then valid changes persist and reach the scheduler, invalid ones are rejected.<br>**AC-IU-052-2** (FR-120, FR-121, FR-123) → TC-247, TC-238: Given the settings screen, when the user changes theme, language and the review options or presses `?`, then the change applies immediately, persists across reloads, and the shortcut reference opens.<br>**AC-IU-052-3** (FR-007, FR-008) → TC-238: Given the storage section, when it is shown, then persistence (granted or may be evicted) and usage/quota are displayed.<br>**AC-IU-052-4** (FR-124, §8.8) → TC-238: Given a collection with backups, when the user wipes with the typed confirmation, then all recall databases and user-data caches are gone and the welcome card shows. |
| Implementation steps | src/worker/services/settings.ts: `getSettings` → {settings: {theme: 'system'\|'light'\|'dark', language: 'auto'\|'en'\|'de'}, options: {rollover 0–23, learnAheadMinutes 0–1440 (config.collapseTime in seconds), timeboxMinutes 0–1440 (config.timeLim in seconds), showIntervals (estTimes), showRemaining (dueCounts), fsrs}}; `setSettings({settings?, options?})` validates and writes `meta` key `settings` and the collection config in one command (not undoable). FSRS on/off is only read here; switching it calls `presets.setFsrs` (IU-045). Unknown keys already in the stored settings are kept.<br>src/worker/rpc/methods/settings.ts: `settings.get`, `settings.set` (API-024).<br>src/worker/store/wipe.ts + src/worker/services/wipe.ts + src/worker/rpc/methods/wipe.ts: `collection.wipe {}` (API-026, writer only): closes the worker's connections, deletes every `recall-*` database (indexedDB.databases(), else the names the pointer knows; other tabs close on versionchange), deletes every CacheStorage cache that is not the precache (`recall-precache-*`), then resolves; the page clears the app's localStorage entries and reloads.<br>src/ui/state/settingsStore.ts: loads settings after the collection opens; read-only signals `theme`, `nightMode` (resolved from theme and prefers-color-scheme), `locale`, `options`; actions `set…`; applies `data-theme` and `color-scheme` on <html> and `i18n().override(locale)`; may mirror theme and language in localStorage so the first paint matches.<br>Theme CSS: `:root[data-theme='dark']` gets the dark tokens and the existing `prefers-color-scheme: dark` blocks apply only when `data-theme` is not `light` (src/ui/styles/tokens.css, src/ui/views/decks/decks.css, src/ui/views/add/editor.css; shared, selectors only).<br>src/ui/views/study/StudyScreen.tsx (shared): nightMode from settingsStore instead of prefersDark(); interval labels only when showIntervals; counts only when showRemaining; a timebox toast ('N cards in M minutes') each time the timebox elapses.<br>src/ui/components/shortcuts/: the shortcut reference dialog (review, Browser, editor keys as implemented) opened by `?` outside text inputs and from Settings; mounted in src/ui/app/App.tsx (shared, one line).<br>src/ui/views/settings/: sections Appearance, Review, Storage (FR-007 persistence with the install hint on iOS, FR-008 usage/quota from `storage.status`), Maintenance (link to the backups screen), Shortcuts, Danger zone (wipe: dialog with a typed confirmation word from the strings).<br>Strings in src/ui/i18n/{en,de}/settings.json. |
| Write set | `src/worker/services/settings.ts`, `src/worker/rpc/methods/settings.ts`, `src/worker/store/wipe.ts`, `src/worker/services/wipe.ts`, `src/worker/rpc/methods/wipe.ts`, `src/ui/state/settingsStore.ts`, `src/ui/state/settingsStore.test.ts`, `src/ui/components/shortcuts/`, `src/ui/views/settings/`, `src/ui/i18n/en/settings.json`, `src/ui/i18n/de/settings.json`, `tests/integration/settings/`, `tests/e2e/settings.spec.ts` |
| Shared files (§3.7) | src/ui/app/App.tsx (load the settings store; mount the shortcut reference); src/ui/styles/tokens.css, src/ui/views/decks/decks.css, src/ui/views/add/editor.css (data-theme selectors only); src/ui/views/study/StudyScreen.tsx (nightMode from the store, showIntervals, showRemaining, timebox toast); src/ui/i18n/index.ts (only if the override needs a hook for persistence) |
| Must not change | src/worker/services/presets.ts and src/ui/views/options/ (IU-045): FSRS switching goes through presets.setFsrs; src/worker/services/queue.ts, rollover.ts and study.ts: they already read the config; src/worker/store/pointer.ts and src/worker/store/backups.ts (call their exports; add none); src/sw/ (the worker deletes the caches); src/ui/cardview/ (CardView already takes nightMode) |
| Dependencies | IU-033 (hard), IU-006 (hard), IU-022 (hard), IU-045 (hard) |
| Fixed decisions | App settings live in the collection's `meta` record `settings` (spec §8.4, ENT-Settings), so they travel with backups; collection options are the collection config. Settings changes are not undoable and do not take an automatic backup. FSRS on/off uses presets.setFsrs (API-005); the settings service does not write `config.fsrs` itself. Wipe deletes every recall-* database, the user-data caches (all caches except the precache) and the app's localStorage entries, then reloads; it is offered only in the writer tab; the typed confirmation word is localised. FR-125 (Could: editor paste preferences) is not part of this package; the screen has no editor section in release 1. |
| Developer discretion | Screen layout and section order; The confirmation word; Whether theme and language are mirrored in localStorage for the first paint; Timebox toast wording within the strings |
| Completion criterion | DoD-default. |
| Open items | None |

#### IU-038 MathJax rendering
Status: Done (PR #54) · Spec v0.23 · Plan v1.7 · Phase P3 · EP-04 · Size S · Step P3.1 · Parallel-safe with: IU-039, IU-048, IU-049, IU-052

| Field | Content |
|---|---|
| Objective | Math in cards (\(…\) and \[…\]) renders offline as SVG inside the card view's shadow root with a bundled MathJax that is loaded only when a card contains math and cannot create links, styles or network requests from card content. |
| Traceability | FR-064, NFR-PERF-005, NFR-PRIV-001, BR-054 |
| Test-first sequence | 1. TC-248 (unit) The math module typesets inline and display TeX to SVG; \href, \class, \style, \cssId, \unicode, \require and unknown macros produce no link, attribute or request (error output instead); text outside delimiters and code inside <code>/<pre> is left alone — red: math module missing · 2. TC-239 (e2e) Cards with \( \) and \[ \] render as SVG in the shadow root offline (network blocked) in review, preview and the template editor; a card without math loads no MathJax chunk; the initial bundle is unchanged (MathJax is its own chunk) — red: MathJax not integrated |
| Acceptance criteria | **AC-IU-038-1** (FR-064, NFR-PRIV-001) → TC-248, TC-239: Given a card with inline and display math, when it is shown offline, then the math renders as SVG in the shadow root and no request leaves the origin.<br>**AC-IU-038-2** (NFR-PERF-005) → TC-239: Given the production build, when the app starts and a card without math is shown, then no MathJax code is loaded and the initial bundle size is unchanged.<br>**AC-IU-038-3** (BR-054) → TC-248: Given TeX that tries links, classes, styles or extensions, when it is typeset, then no link, attribute or request results. |
| Implementation steps | Dependency: MathJax 3 or 4 as an npm package (Apache-2.0), TeX input and SVG output only, with a fixed list of TeX packages imported statically (base, ams, newcommand, noundefined, boldsymbol, color, cancel, mhchem if it loads statically); no autoload, require, html, unicode or bbox-with-style package; no font or extension loading at run time. Licence and size in the PR.<br>src/ui/cardview/math/: `typesetMath(root: ShadowRoot \| Element)`: finds delimited TeX in text nodes outside code/pre/style, converts each with MathJax's TeX→SVG conversion (local font cache, one shared document instance) and replaces the text with the SVG; adds the SVG style sheet to the shadow root once; errors render as the escaped source with an error class.<br>src/ui/cardview/CardView.tsx (shared, a few lines): after `shadow.replaceChildren(...)`, when the rendered HTML contains `\(` or `\[`, `import('./math')` and typeset the root; a newer render cancels a pending typeset; card content stays sanitised first (BR-054).<br>Tests: unit tests next to the module (jsdom); E2E with network blocked by route and a check of the requested chunks. |
| Write set | `src/ui/cardview/math/`, `tests/e2e/cardview/mathjax.spec.ts` |
| Shared files (§3.7) | package.json / package-lock.json (MathJax); src/ui/cardview/CardView.tsx (lazy typeset hook after the shadow content is set); src/ui/cardview/cardview.css or shadowCss.ts (only if MathJax output needs a base rule); vite.config.ts (only if the MathJax chunk needs a manualChunks entry) |
| Must not change | src/ui/cardview/sanitize.ts and its allowlist; the CSP in vite.config.ts; src/domain/template/ (rendering stays text in, HTML out) |
| Dependencies | IU-031 (hard) |
| Fixed decisions | MathJax (Apache-2.0) is the bundled library, TeX input and SVG output, typeset in the page inside the card's shadow root after sanitising (FR-064, BR-054). Loaded with import() only when the card contains a math delimiter (NFR-PERF-005). Packages that can create links, classes, styles, ids or load code (html, autoload, require, unicode, bbox styles) are not included; nothing is fetched at run time (NFR-PRIV-001). The CSP stays as it is; if MathJax needs more than style-src 'unsafe-inline', stop and report. |
| Developer discretion | MathJax 3 or 4; The exact list of safe TeX packages beyond base and ams; Error display |
| Completion criterion | DoD-default. |
| Open items | None |

#### IU-039 FSRS parameter optimiser
Status: Done (PR #56) · Spec v0.23 · Plan v1.7 · Phase P3 · EP-05 · Size M · Step P3.1 · Parallel-safe with: IU-038, IU-048, IU-049, IU-052

| Field | Content |
|---|---|
| Objective | Users optimise a preset's FSRS-6 parameters from their own revlog in the worker (chunked, with progress, cancellable) and choose whether to save them; the optimiser is own TypeScript in the domain core, checked against DS-04 first (AS-007). |
| Traceability | FR-087, AS-007, API-022, DS-04, D-26, D-37, NFR-MAINT-001 |
| Test-first sequence | 1. TC-240 (integration) fsrs.optimize on each DS-04 profile: the optimised parameters' log loss is lower than the default parameters' and not worse than the generating parameters' loss plus the tolerance; progress events arrive and cancel ends the run with CANCELLED and nothing saved; too few reviews → VALIDATION; runtime per profile recorded — red: optimiser missing · 2. TC-249 (unit) Optimiser core: the training set (first review per card and day, manual entries type 4/5 skipped, reviews after a reset start a new history), the FSRS-6 forward pass equal to ts-fsrs's memory states for the same parameters, the gradient matching finite differences, and parameter clamping to the FSRS-6 bounds — red: optimiser core missing · 3. TC-250 (e2e) Deck options: 'Optimise' on a preset with enough reviews shows progress, the old and new log loss, and saves the parameters only on confirmation; cancel works; axe clean — red: button missing |
| Acceptance criteria | **AC-IU-039-1** (FR-087, AS-007, DS-04) → TC-240, TC-249: Given DS-04 histories, when optimise runs, then the log loss beats the defaults and meets the tolerance against the generating parameters, and the runtime is recorded.<br>**AC-IU-039-2** (API-022) → TC-240, TC-250: Given a running optimisation, when the user cancels or confirms, then cancel stops it with nothing saved, confirm saves the parameters to the preset as one undoable change. |
| Implementation steps | src/domain/scheduler/fsrs/optimize/: pure TypeScript, no browser APIs. `buildTrainingSet(revlog, cards)` (Anki's rules: per card in id order, one review per day for the long-term model, manual and rescheduled entries skipped, a reset starts a new history); `logLoss(params, set)` with the FSRS-6 formulas (21 parameters, same-day terms w17–w19, trainable decay w20) matching ts-fsrs 5.4.2; analytic gradient (reverse mode through each card's sequence); Adam with the FSRS bounds and a fixed epoch/batch schedule; initial stability pretraining from first ratings. Time and randomness passed in (seeded shuffle).<br>src/worker/services/fsrsOptimize.ts: reads the revlog of the preset's cards in chunks (by `cid` index or id order), builds the set, runs epochs in slices with `ctx.progress({phase: 'fsrs.optimize', done, total})` and `ctx.throwIfCancelled()` between slices; returns {params, logLoss, defaultLogLoss, reviews}; minimum review count (e.g. 400, Anki's threshold) else VALIDATION. Saving is a separate `presets.save` by the UI (undoable through IU-045).<br>src/worker/rpc/methods/fsrsOptimize.ts: `fsrs.optimize {presetId}` (API-022) as a new method file (methods/fsrs.ts stays unchanged).<br>src/ui/views/options/optimize/: the Optimise control for the FSRS section (progress, cancel, result with old and new log loss, Save) mounted in the options view's FSRS section (shared, one line); strings in src/ui/i18n/{en,de}/optimize.json.<br>Record AS-007: runtime on DS-04 per profile in CI engines and an estimate for 100k reviews in the report (and docs/perf/fsrs-optimizer.md). |
| Write set | `src/domain/scheduler/fsrs/optimize/`, `src/worker/services/fsrsOptimize.ts`, `src/worker/rpc/methods/fsrsOptimize.ts`, `src/ui/views/options/optimize/`, `src/ui/i18n/en/optimize.json`, `src/ui/i18n/de/optimize.json`, `tests/integration/fsrs/optimize.test.ts`, `tests/e2e/options-optimize.spec.ts`, `docs/perf/fsrs-optimizer.md` |
| Shared files (§3.7) | src/ui/views/options/index.tsx (mount the Optimise control in the FSRS section next to FsrsSwitch; one line and its import) |
| Must not change | src/domain/scheduler/fsrs/ outside optimize/ (the scheduler and simulate.ts are used, not changed); src/worker/rpc/methods/fsrs.ts and src/worker/services/fsrsStates.ts; src/worker/services/presets.ts (save through presets.save); tests/fixtures/ds04/ and tools/gen-ds04/ (DS-04 is fixed; D-26); package.json (no new dependency) |
| Dependencies | IU-045 (hard), IU-023 (hard) |
| Fixed decisions | Own TypeScript optimiser in src/domain/scheduler/fsrs/optimize/, no WebAssembly (the CSP has no 'wasm-unsafe-eval') and no new dependency. FSRS-6 with 21 parameters; results are clamped to the FSRS-6 bounds and saved as `fsrsParams6` (D-37). AS-007 acceptance: on DS-04 the optimised log loss is lower than the defaults' and within the tolerance of the generating parameters' loss; the tolerance and runtimes are recorded. The optimiser never saves by itself; the user confirms and the UI saves through presets.save (undoable). |
| Developer discretion | Optimiser schedule (epochs, batch size, learning rate) within the runtime budget; The tolerance value (justified in the report); Whether to show the review count used |
| Completion criterion | DoD-default. |
| Open items | None |

#### IU-050 Release 1 verification: journeys, performance, privacy, accessibility
Status: Done (PR #60) · Spec v0.23 · Plan v1.7 · Phase P3 · EP-09 · Size L · Step P3.2 · Parallel-safe with: —

| Field | Content |
|---|---|
| Objective | The release-1 build passes the E2E journeys of all workflows on three engines, the performance budgets on DS-06, the privacy check, the accessibility checks in both languages and themes, the Chromium installability check and the Lighthouse report (D-70), the bundle budget and the coverage thresholds; the results are written to docs/perf/release-1.md. |
| Traceability | WF-01, WF-02, WF-03, WF-05, WF-06, WF-07, NFR-PERF-001, NFR-PERF-002, NFR-PERF-004, NFR-PERF-005, NFR-PERF-006, NFR-PERF-007, NFR-PRIV-001, NFR-A11Y-001, NFR-MAINT-001, FR-111, §13.3 Lighthouse report and installability check (moved from IU-004 in plan v1.2; D-70), TC-080, TC-081, TC-082, TC-093, SC-1, SC-2, SC-3, SC-4, D-73 |
| Test-first sequence | 1. TC-080 (nfr) TC-080…TC-082 in the perf project on DS-06: answer latency p95 (NFR-PERF-001), cold start to deck list (NFR-PERF-002), CSV import and backup restore throughput (NFR-PERF-004), peak memory during backup and restore where the engine reports it (NFR-PERF-006), statistics screen within 2 s (NFR-PERF-007, D-71); the bench page lets the owner record the iPhone figures — red: budgets not measured · 2. TC-093 (e2e) No request leaves the origin during a full study session with DS-03 decks containing remote images, audio and CSS urls (all requests recorded; only same-origin URLs) — red: privacy test missing · 3. TC-241 (e2e) Journey suite WF-01, WF-02, WF-03, WF-05, WF-06, WF-07 end to end on Chromium, Firefox and WebKit — red: suite missing · 4. TC-242 (e2e) axe on every screen and dialog in en and de and in light and dark; Chromium reports the app installable (DevTools protocol) and a CI-only Lighthouse job reports performance, accessibility and best-practice scores, non-blocking until budgets are set (D-70); the bundle check (initial JS ≤ 250 kB gzip) and the coverage thresholds (NFR-MAINT-001) run in CI; the manual screen-reader pass (VoiceOver) is documented — red: a11y suite missing |
| Acceptance criteria | **AC-IU-050-1** (NFR-PERF-001, NFR-PERF-002, NFR-PERF-004, NFR-PERF-006, NFR-PERF-007, TC-080) → TC-080: Given DS-06, when the performance suite runs, then every budget is met in the CI engines and the iPhone figures are recorded.<br>**AC-IU-050-2** (NFR-PRIV-001, TC-093) → TC-093: Given a full study session, when requests are recorded, then all stay on the origin.<br>**AC-IU-050-3** (SC-1, SC-2, SC-3) → TC-241: Given the release candidate, when the journey suite runs, then all journeys pass on three engines.<br>**AC-IU-050-4** (FR-111, NFR-A11Y-001, NFR-PERF-005, NFR-MAINT-001) → TC-242: Given the release candidate, when axe, the installability check, bundle and coverage checks run, then there are no AA violations, the app is installable (FR-111), initial JS ≤ 250 kB gzip and the coverage thresholds are met. |
| Implementation steps | tests/e2e/journeys/: one spec per workflow (WF-01 study, WF-02 add and edit, WF-03 import and export, WF-05 backup and restore, WF-06 browse and bulk edit, WF-07 settings and statistics), using the screens only (seeding through window.__recall only where a workflow starts from data).<br>tests/e2e/privacy.spec.ts (TC-093): record every request of the page, workers and the service worker during a study session over DS-03 decks; assert same origin.<br>tests/e2e/a11y/: axe over every route and the main dialogs in en/de × light/dark (theme and language through the settings of IU-052).<br>tests/perf/release/: bench page and specs for TC-080…TC-082 on DS-06 (generator of IU-015), run by `npm run perf`; figures to docs/perf/release-1.md together with the owner's iPhone run. The bench page is built into `bench/` and deployed with the app (D-73).<br>scripts/check-bundle.mjs (initial JS gzip budget from the build manifest) and coverage thresholds for src/domain/{scheduler,template,search,backup,csv} in vitest.config.ts; tests/e2e/a11y/installable.spec.ts (Chromium installability check over the DevTools protocol); a non-blocking Lighthouse job in .github/workflows/ci.yml that runs Lighthouse 12 through npx and uploads the report (shared, D-70).<br>docs/perf/release-1.md: all results, the manual VoiceOver pass and open findings. |
| Write set | `tests/e2e/journeys/`, `tests/e2e/privacy.spec.ts`, `tests/e2e/a11y/`, `tests/perf/release/`, `scripts/check-bundle.mjs`, `scripts/check-bundle.test.ts`, `docs/perf/release-1.md` |
| Shared files (§3.7) | package.json (scripts: bundle check in `check`; no Lighthouse dependency, D-70); vitest.config.ts (coverage thresholds); .github/workflows/ci.yml (bundle and coverage steps; the non-blocking Lighthouse job, D-70); playwright.config.ts (only if the perf project needs the release bench) |
| Must not change | Application code under src/: a failing budget or journey is a finding for the owning package, reported, not fixed here unless a one-line fix is agreed; Existing tests (never weaken, skip or delete) |
| Dependencies | IU-022 (hard), IU-032 (hard), IU-038 (hard), IU-039 (hard), IU-044 (hard), IU-045 (hard), IU-047 (hard), IU-048 (hard), IU-049 (hard), IU-052 (hard) |
| Fixed decisions | Budgets as in spec §6.1 (NFR-PERF-001…007) on DS-06; CI engines prove them, the owner's iPhone run is recorded, not gated (SC-4). This package adds tests, checks and reports only; findings go to follow-up fixes with the owner's approval. Firefox and WebKit run in CI; local runs use Chromium only (CLAUDE.md). |
| Developer discretion | Journey granularity within each workflow; Lighthouse options within the CI-only job (D-70); Bench page design |
| Completion criterion | DoD-default. |
| Open items | None |

#### IU-051 Release 1 readiness: real devices, name, tag deploy
Status: Ready · Spec v0.31 · Plan v1.16 · Phase P3 · EP-09 · Size M · Step P3.3 · Parallel-safe with: —

| Field | Content |
|---|---|
| Objective | The owner runs the iOS real-device checklist, the product name is set, deployment switches to release tags, and v1.0.0 is tagged. |
| Traceability | TC-073, TC-074, TC-075, SC-5, OQ-002, D-27, D-31, §13.3, D-72, D-74, FR-024, FR-132, §8.5, §9.4 |
| Test-first sequence | 1. TC-073 (manual) TC-073…TC-075 real-device checklist on iPhone and iPad (owner) — red: not yet run · 2. TC-243 (ci) Deploy workflow runs only for v* tags; main merges no longer deploy — red: deploy still on main |
| Acceptance criteria | **AC-IU-051-1** (SC-5, TC-073) → TC-073: Given the release candidate on the reference iPhone and an iPad, when the owner runs the checklist, then every item passes and the signed checklist is committed.<br>**AC-IU-051-2** (D-31, §13.3) → TC-243: Given the release workflow, when a v1.0.0 tag is pushed, then only then is the site deployed; manifest, page title, About and the strings show the chosen name. |
| Implementation steps | docs/release/checklist-r1.md: TC-073…TC-075 as a checklist with device, iOS version, date and result per item; the owner fills it in.<br>Backup files .rekal (D-74): backupFileName writes `rekal-backup-….rekal` and the TSV export `rekal-notes-….txt`; the backup io handler, the import extensions, the file handler (manifest) and the stored automatic backups accept `.rekal` and `.recall`; the save picker offers the matching type; the product name in the strings that name the app.<br>Product name Rekal (D-72): replace the placeholder 'Recall' in public/manifest.webmanifest, index.html title, the About screen strings and the app strings; icons in public/icons/ if the name brings new artwork.<br>.github/workflows/deploy.yml: trigger on push of tags `v*` only (D-31); a test (TC-243) reads the workflow and asserts the trigger.<br>Tag v1.0.0 after the owner signs the checklist (the owner pushes the tag or approves it). |
| Write set | `index.html` (favicon link), `src/ui/styles/tokens.css` (accent colours), the welcome illustration in `src/ui/views/decks/` (index.tsx, decks.css), `docs/artwork/` (D-75, plan v1.16), `src/domain/csv/tsv.ts` (export file name), `docs/release/`, `.github/workflows/deploy.yml`, `public/manifest.webmanifest`, `public/icons/`, `tests/ci/deploy-trigger.test.ts`, `src/domain/backup/format.ts`, `src/worker/services/io/backup/handler.ts`, `src/worker/services/autoBackup.ts`, `src/worker/store/backups.ts`, `src/ui/state/importStore.ts`, `src/ui/files/deliver.ts`, the tests that assert backup file names or the product name, `src/domain/backup/validate.ts` (a message), `src/ui/state/toastStore.ts` (the app name in bug reports), README.md, and comments that name the app or the extension (D-74, plan v1.15) |
| Shared files (§3.7) | index.html (title); src/ui/i18n/{en,de}/*.json (the product name and the backup extension); vitest.config.ts (include tests/ci/) |
| Must not change | Application behaviour other than the backup file name (D-74); the backup format inside the file; reading `.recall` backups; The CI workflow other than what TC-243 needs |
| Dependencies | IU-050 (hard) |
| Fixed decisions | Deploy only from v* tags from release 1 on (D-31). The product name is Rekal (D-72, answers OQ-002). Backup files are `.rekal`; `.recall` stays readable (D-74). |
| Developer discretion | Checklist layout |
| Completion criterion | DoD-default; v1.0.0 tagged and deployed. |
| Open items | None |

### 5.5 After release 1

#### IU-036 Stroke-order component {{strokes:…}}
Status: Blocked · Spec v0.12 · Plan v1.3 · Phase later · EP-04 · Size L · Step later.1 · Parallel-safe with: —

| Field | Content |
|---|---|
| Objective | A template filter renders an app component that animates the stroke order of Japanese, Chinese and Korean characters from optional downloadable data packs. |
| Traceability | FR-137, D-29, RISK-016, RISK-017, TC-097 |
| Test-first sequence | 1. TC-097 (e2e) TC-097: correct stroke sequence, next/previous/replay, keyboard and touch — red: component missing |
| Acceptance criteria | **AC-IU-036-1** (FR-137, TC-097) → TC-097: Given a card with {{strokes:Kanji}} and an installed data pack, when it is shown, then strokes animate in order and the controls work by keyboard and touch. |
| Write set | `src/ui/cardview/strokes/`, `public/strokes/`, `tests/e2e/strokes.spec.ts` |
| Must not change | Modules owned by other packages unless listed in the write set |
| Dependencies | IU-031 (hard) |
| Fixed decisions | ADR-010; Spec rules referenced in Traceability |
| Developer discretion | Internal structure and layout |
| Completion criterion | DoD-default. |
| Open items | OQ-020 (blocking) |

#### IU-011 Anki package import/export
Status: Deferred (EP-11, D-14, D-18). Not planned in this version; Appendix F of the spec is the starting point.

### 5.6 Release 1.1 Motivation (added in plan v1.17)

EP-12 (spec D-79, defaults D-80). The packages run in order: IU-053 adds the rules and the worker methods; IU-054 the daily goal, streak, summary and settings switch; IU-055 the deck progress, forecast and achievements panels. IU-054 needs the brand header of D-78 (PR #92) on main. All three start after v1.0.0 is tagged or earlier by owner decision; they do not change release-1 behaviour except the new screens' elements, which the switch hides.

#### IU-053 Motivation core: rules and motivation.* service
Status: Done (PR #94) · Spec v0.35 · Plan v1.17 · Phase R1.1 · EP-12 · Size L · Step R1.1.1 · Parallel-safe with: —

| Field | Content |
|---|---|
| Objective | Pure rules for the daily goal, streak, session summary, memory forecast and achievements (BR-072…BR-076) and the worker methods motivation.today, motivation.session, motivation.deck, motivation.forecast, motivation.achievements and motivation.pause (API-027…API-030), with the motivation switch in the app settings; everything derived from dailyStats, the revlog and the cards, unlocks and pauses stored in meta.settings. |
| Traceability | FR-138, FR-139, FR-140, FR-141, FR-142, FR-143, FR-144, BR-072, BR-073, BR-074, BR-075, BR-076, API-024, API-027, API-028, API-029, API-030, D-79, D-80, NFR-PERF-005 |
| Test-first sequence | 1. TC-251 (unit) Daily goal: done and remaining per queue, shares, the three states on fixed aggregates and deck counts (BR-072) — red: src/domain/motivation/goal.ts missing · 2. TC-252 (unit) Streak: runs, rest days every 7th counted day capped at 2, rest-day use, run end, today not breaking, pauses skipped, best; property test against a day-by-day simulation (BR-073) — red: src/domain/motivation/streak.ts missing · 3. TC-253 (unit) Session summary (interval gain per card, retention, manual entries skipped) and achievement conditions with once-only unlocks (BR-074, BR-076) — red: summary.ts and achievements.ts missing · 4. TC-255 (unit) Memory forecast: retrievability equal to the FSRS-6 curve (same formula as the queue's retrievability order) for cards with a memory state and to the fallback for SM-2 cards; new and suspended cards excluded (BR-075) — red: src/domain/motivation/forecast.ts missing · 5. TC-254 (integration) motivation.* on a seeded collection: today, session, deck, forecast, achievements and pause give the expected figures; forecast reads no revlog; unlocks written once to meta.settings and only in the writer tab; switch off → nothing evaluated or written; the after-call hook unlocks firstImport after import.run and firstBackupFile after backup.markSaved; settings.get/set carry `motivation` — red: motivation methods not registered · 6. TC-258 (perf) motivation.today ≤ the deck list's `decks.tree` time on the same machine + 100 ms, and motivation.forecast ≤ 2 s, for DS-06 (200k cards, 2M revlog) (D-81) — red: methods missing |
| Acceptance criteria | **AC-IU-053-1** (FR-138, FR-139, FR-140, FR-143) → TC-251, TC-252, TC-253: Given fixed aggregates, deck counts, day sets with pauses and session revlogs, when the pure rules run, then goal shares and states, streak, best and rest days, interval gain, retention and achievement conditions equal the hand-computed values of BR-072…BR-074 and BR-076.<br>**AC-IU-053-2** (FR-142, BR-075) → TC-255, TC-254: Given cards with and without an FSRS memory state, when the forecast is computed for today and 30 days, then each retrievability follows BR-075 and the expected count is their rounded sum without new or suspended cards.<br>**AC-IU-053-3** (FR-141, FR-143, FR-144, API-024) → TC-254: Given a seeded collection in the writer tab and in a read-only tab, when the motivation methods, import.run and backup.markSaved run with the switch on and off, then the results match API-027…API-030, unlocks are stored once in meta.settings by the writer only, and with the switch off nothing is evaluated or written.<br>**AC-IU-053-4** (NFR-PERF-005) → TC-258: Given DS-06, when motivation.today and motivation.forecast run, then motivation.today stays within the deck list's time + 100 ms and motivation.forecast within 2 s (D-81). |
| Implementation steps | src/domain/motivation/: goal.ts (`dailyGoal(todayStats, remaining)` → done, remaining, shares, state), streak.ts (`streak(countedDays: number[], pauses, today)` → {current, best, restDays, paused}), summary.ts (`sessionSummary(entries)`), forecast.ts (`retrievability(card, preset?, today, horizon)`, `expectedRemembered(cards, presets, today, days)`), achievements.ts (ids, conditions, `newUnlocks(state, stored, now)`). Pure, time passed in, unit tests next to each file.<br>src/worker/services/motivation.ts: today reads dailyStats for today through the `day` index and the top-level counts from the deck tree service (loadDeckTree at `now`); the streak reads the counted days from dailyStats (keys or a cursor over the `day` index, summed per day); session reads revlog by id ≥ since and the entries' cards; deck and forecast use one cursor pass over the scope's cards (home deck `odid || did`), deck's maturedLast7Days reads the last 7 days of revlog (lastIvl < 21 ≤ ivl); achievements evaluates BR-076 and writes new unlocks with one runCommand over `meta`. Reads through createReader; writes only in the writer tab.<br>Self-registering after-call hook (registerAfterCallHook, D-44) for `import.run` and `backup.markSaved`: unlock firstImport and firstBackupFile (backupStatus().lastSaved). No per-answer work.<br>src/worker/rpc/methods/motivation.ts: the six methods with parameter validation (VALIDATION, NOT_FOUND for unknown decks).<br>src/worker/services/settings.ts (shared): `motivation: boolean` in AppSettings, default true, validated in parseChange; `motivationPauses` and `achievements` are kept as unknown keys by settings.set (D-67) and written only by the motivation service.<br>Perf test tests/perf/motivation/ on DS-06 as tests/perf/search/ does. |
| Write set | `src/domain/motivation/`, `src/worker/services/motivation.ts`, `src/worker/rpc/methods/motivation.ts`, `tests/integration/motivation/`, `tests/perf/motivation/` |
| Shared files (§3.7) | src/worker/services/settings.ts (motivation flag in AppSettings); src/worker/services/settings.test.ts or tests/integration/settings/ (the flag) |
| Must not change | src/domain/stats/ and src/worker/services/stats.ts, statsRebuild.ts (IU-035, IU-048); src/worker/services/study.ts and src/domain/scheduler/ (no work per answer; scheduling untouched); the store schema and indexes (src/worker/store/migrations/); src/worker/services/autoBackup.ts (read backupStatus only); card and note records (D-79) |
| Dependencies | IU-035 (hard), IU-048 (hard), IU-052 (hard) |
| Fixed decisions | Derived figures only; no new store, index or card field (D-79). Defaults of D-80 (streak day = at least one answer; on by default; interval gain; 30 days; rest day per 7 counted days, at most 2). Unlocks are written once and never removed (BR-076). No network, no timers in the worker; time is passed in (src/domain purity). |
| Developer discretion | Internal function signatures; How counted days are read (cursor or keys) within TC-258; Whether today's and the streak's results are cached per day in the worker |
| Completion criterion | DoD-default. |
| Open items | None (D-80 confirmed, D-81 sets the TC-258 budgets) |

#### IU-054 Daily goal, streak and session summary UI
Status: Ready · Spec v0.35 · Plan v1.17 · Phase R1.1 · EP-12 · Size M · Step R1.1.2 · Parallel-safe with: —

| Field | Content |
|---|---|
| Objective | The three dots of the brand motif and a goal line on the deck list show today's progress and the streak; the congratulations screen shows the session summary; Settings › Motivation switches everything off and pauses the streak. |
| Traceability | FR-138, FR-139, FR-140, FR-144, US-018, SCR-001, SCR-013, SCR-015, API-027, API-028, API-030, D-78, D-79, NFR-A11Y |
| Test-first sequence | 1. TC-256 (e2e) Journey: study a deck to the end; the header dots and the goal line fill, the summary shows answers and memory strengthened, the streak counts; Settings switch off hides everything; pause and resume; axe clean, reduced motion without animation — red: goal line, summary and settings section missing |
| Acceptance criteria | **AC-IU-054-1** (FR-138, FR-140) → TC-256: Given a collection with due cards, when the user studies until nothing is left, then the dots and the goal line move to Done for today and the summary shows answers, time and memory strengthened, announced politely.<br>**AC-IU-054-2** (FR-139, FR-144) → TC-256: Given Settings › Motivation, when the switch is turned off, or the streak is paused and resumed, then no motivation element is shown anywhere, or the streak shows paused and continues afterwards. |
| Implementation steps | src/ui/state/motivationStore.ts: read-only signals for today (API-027), refreshed after a study session ends, on day rollover and on settings change; actions pause/resume.<br>src/ui/components/motivation/: GoalLine (dots, text, streak, rest days) for SCR-001; the dot shares for the header motif.<br>BrandHeader (shared, D-78): IntervalMotif takes optional shares and fills each dot (CSS only; the motif stays aria-hidden; the goal line carries the text).<br>src/ui/views/congrats/: Summary from motivation.session with `since` = the session start the study screen passes; retention only from 5 review answers; newly unlocked achievements named once.<br>src/ui/views/settings/Motivation.tsx: switch and pause, mounted by SettingsScreen.<br>Strings in src/ui/i18n/{en,de}/motivation.json; aria-live polite for the summary; prefers-reduced-motion disables the fill transition. |
| Write set | `src/ui/state/motivationStore.ts`, `src/ui/state/motivationStore.test.ts`, `src/ui/components/motivation/`, `src/ui/views/congrats/`, `src/ui/views/settings/Motivation.tsx`, `src/ui/views/settings/Motivation.test.tsx`, `src/ui/i18n/en/motivation.json`, `src/ui/i18n/de/motivation.json`, `tests/e2e/motivation/journey.spec.ts` |
| Shared files (§3.7) | src/ui/components/brand/BrandHeader.tsx and brand.css (dot shares; D-78, PR #92); src/ui/views/decks/index.tsx (mount GoalLine); src/ui/views/settings/SettingsScreen.tsx (mount the section); src/ui/views/study/StudyScreen.tsx (pass the session start to Congrats); src/ui/state/settingsStore.ts (motivation flag) |
| Must not change | src/worker/ (IU-053 owns the methods); src/ui/views/stats/ and src/ui/views/deck/ (IU-055); the deck tree's counts and layout beyond the goal line |
| Dependencies | IU-053 (hard); the brand header of D-78 (PR #92) merged |
| Fixed decisions | No points, sounds, confetti, loss messages or notifications (D-79). The motif stays decorative; text alternatives live in the goal line. Signals only (ADR-010). |
| Developer discretion | Wording within the strings; Goal line layout within the design tokens |
| Completion criterion | DoD-default. |
| Open items | None |

#### IU-055 Deck progress, memory forecast and achievements UI
Status: Ready · Spec v0.35 · Plan v1.17 · Phase R1.1 · EP-12 · Size M · Step R1.1.3 · Parallel-safe with: —

| Field | Content |
|---|---|
| Objective | The deck overview shows the deck's progress bar and the cards matured in the last 7 days; the statistics screen gets a memory forecast panel and a quiet achievements panel. |
| Traceability | FR-141, FR-142, FR-143, SCR-003, SCR-009, API-029, API-030, BR-075, BR-076, NFR-A11Y, NFR-PERF-005 |
| Test-first sequence | 1. TC-257 (e2e) Deck progress, memory forecast and achievements panels render with text alternatives for DS-02; scope changes update the forecast; axe clean in light and dark; reduced motion without animation; nothing shown with the switch off — red: panels missing |
| Acceptance criteria | **AC-IU-055-1** (FR-141) → TC-257: Given a deck with new, learning, young and mature cards, when its overview opens, then the progress bar and its text alternative show the four counts, suspended cards and the cards matured in 7 days.<br>**AC-IU-055-2** (FR-142, FR-143) → TC-257: Given the statistics screen, when it opens for the collection and for a deck, then the forecast panel shows the expected remembered cards today and in 30 days and the achievements panel lists unlocked ones with dates and the others with their conditions. |
| Implementation steps | src/ui/views/deck/progress/: DeckProgress (stacked bar as own SVG or CSS, a visually hidden table), mounted in the deck overview.<br>src/ui/views/stats/motivation/: ForecastPanel and AchievementsPanel, mounted by StatsScreen in the lazily loaded chunk.<br>Strings in src/ui/i18n/{en,de}/achievements.json (achievement names and conditions, panel texts). |
| Write set | `src/ui/views/deck/progress/`, `src/ui/views/stats/motivation/`, `src/ui/i18n/en/achievements.json`, `src/ui/i18n/de/achievements.json`, `tests/e2e/motivation/panels.spec.ts` |
| Shared files (§3.7) | src/ui/views/deck/index.tsx (mount DeckProgress); src/ui/views/stats/StatsScreen.tsx (mount the two panels) |
| Must not change | src/worker/ (IU-053); stats.get and its panels (IU-048); src/ui/components/motivation/ and src/ui/state/motivationStore.ts (IU-054; read the store's enabled flag only) |
| Dependencies | IU-053 (hard), IU-054 (hard) |
| Fixed decisions | Quiet: no pop-ups or toasts for achievements (FR-143). Charts without a new dependency (as IU-048). |
| Developer discretion | Bar colours within the tokens (new → mature from soft to accent); Panel order on SCR-009 |
| Completion criterion | DoD-default. |
| Open items | None |

## 6. Traceability

### 6.1 Must requirements → packages

Primary package first (the one whose objective delivers the requirement); further packages reference the FR in their traceability.

| FR | Packages (primary) | Also referenced in |
|---|---|---|
| FR-001 | IU-003 | — |
| FR-002 | IU-006 | — |
| FR-003 | IU-002 | IU-024 |
| FR-004 | IU-003 | — |
| FR-006 | IU-003 | — |
| FR-007 | IU-002, IU-052 | IU-032 |
| FR-017 | IU-010, IU-016, IU-013 | — |
| FR-018 | IU-010, IU-016, IU-013 | — |
| FR-022 | IU-010, IU-013 | — |
| FR-024 | IU-013 | — |
| FR-025 | IU-040 | — |
| FR-026 | IU-040 | — |
| FR-029 | IU-045 | — |
| FR-030 | IU-045 | — |
| FR-033 | IU-040 | — |
| FR-035 | IU-043 | IU-044 |
| FR-036 | IU-043 | IU-044 |
| FR-037 | IU-043 | IU-044 |
| FR-039 | IU-043 | IU-044 |
| FR-040 | IU-043, IU-044 | — |
| FR-045 | IU-042 | IU-041 |
| FR-046 | IU-042 | — |
| FR-048 | IU-041 | — |
| FR-049 | IU-041 | IU-042 |
| FR-050 | IU-041 | — |
| FR-051 | IU-041 | IU-042 |
| FR-052 | IU-042 | — |
| FR-053 | IU-037 | — |
| FR-056 | IU-030 | — |
| FR-057 | IU-030 | — |
| FR-058 | IU-030 | — |
| FR-059 | IU-031 | IU-030 |
| FR-060 | IU-031 | — |
| FR-061 | IU-037 | IU-031 |
| FR-062 | IU-031 | — |
| FR-063 | IU-031 | — |
| FR-067 | IU-042 | — |
| FR-068 | IU-024 | — |
| FR-069 | IU-022 | — |
| FR-070 | IU-024 | — |
| FR-071 | IU-024 | IU-022 |
| FR-072 | IU-022 | — |
| FR-073 | IU-024 | IU-020, IU-022 |
| FR-074 | IU-025 | IU-022 |
| FR-075 | IU-025 | IU-022 |
| FR-077 | IU-025 | IU-022 |
| FR-078 | IU-042 | — |
| FR-079 | IU-022 | — |
| FR-081 | IU-024 | — |
| FR-083 | IU-021 | IU-024 |
| FR-084 | IU-023 | — |
| FR-085 | IU-023 | — |
| FR-086 | IU-023 | IU-045 |
| FR-088 | IU-021 | — |
| FR-089 | IU-020 | — |
| FR-090 | IU-020 | — |
| FR-093 | IU-020 | — |
| FR-096 | IU-034, IU-046 | — |
| FR-099 | IU-046 | — |
| FR-102 | IU-034, IU-046 | — |
| FR-105 | IU-048 | IU-035 |
| FR-106 | IU-048 | IU-035 |
| FR-110 | IU-048 | IU-035 |
| FR-111 | IU-004 | — |
| FR-112 | IU-004 | — |
| FR-113 | IU-004, IU-033 | IU-022 |
| FR-114 | IU-003 | — |
| FR-116 | IU-002, IU-033 | — |
| FR-117 | IU-014, IU-049 | — |
| FR-118 | IU-014, IU-049 | — |
| FR-120 | IU-052 | — |
| FR-121 | IU-005, IU-052 | — |
| FR-122 | IU-052 | — |
| FR-124 | IU-052 | — |
| FR-127 | IU-032 | — |
| FR-128 | IU-032 | — |
| FR-129 | IU-032 | — |
| FR-130 | IU-017 | — |
| FR-131 | IU-013 | — |
| FR-132 | IU-012, IU-017 | — |
| FR-133 | IU-016, IU-013 | — |
| FR-135 | IU-037 | — |
| FR-136 | IU-037 | IU-016 |

### 6.2 Test catalogue (new tests, adopted into spec §14.3 in v0.10)

Existing spec tests (TC-001…TC-100) are used under their own ids in the packages.

| ID | Title | Level | Package |
|---|---|---|---|
| TC-101 | Harness smoke: a domain unit test runs under Vitest (Node) and a component test renders the App root with @testing-library/preact (jsdom) | unit | IU-001 |
| TC-102 | Red proof: a deliberately failing unit test on a throwaway branch makes the CI job fail with the test name; after removal the job passes | ci | IU-001 |
| TC-103 | Lint rules of ADR-010: a fixture importing useState/useReducer from preact/hooks or preact/compat, and a fixture with `any` under src/domain/, are reported by ESLint (Node API) | unit | IU-001 |
| TC-104 | E2E smoke: the built site served by `vite preview` under /learning/ renders the app root without console errors in Chromium, Firefox and WebKit | e2e | IU-001 |
| TC-105 | Licence check: the script fails for a fixture dependency whose licence is not on the AGPL-compatible allowlist and passes for the real lockfile | unit | IU-001 |
| TC-106 | Deploy smoke: after a merge to main the deploy job publishes to GitHub Pages and a follow-up step fetches the live index.html and finds the build-commit meta tag equal to the merged SHA; pull requests only upload the built site as an artifact | ci | IU-001 |
| TC-107 | RPC envelope: a registered method round-trips {id, ok, result}; a method throwing a coded error returns {ok:false, error:{code}}; an unexpected exception returns INTERNAL | integration | IU-002 |
| TC-108 | Long operations stream {id, progress} events and cancel(id) ends them with error code CANCELLED | integration | IU-002 |
| TC-109 | Repository command helper: when one request of a multi-store command fails, no store of that command is changed (fake-indexeddb) | integration | IU-002 |
| TC-110 | Startup: with no pointer a new recall-<id> database and the pointer are created; a recall-* database that is not active (and not recall-backups or recall-meta) is deleted; recall-backups is never touched | integration | IU-002 |
| TC-111 | Opening an active database with a higher version than the app's returns DB_VERSION_NEWER and does not modify it | integration | IU-002 |
| TC-112 | Writer lock: a second worker instance without the lock rejects writes with DB_LOCKED_ELSEWHERE; after steal the first instance is notified (BroadcastChannel) and switches to read-only | integration | IU-002 |
| TC-113 | persist() is requested once on first start; storage.status returns {persisted, usage, quota} | unit | IU-002 |
| TC-114 | A write confirmed by the RPC survives terminating the worker and reloading the page (Chromium, Firefox, WebKit) | e2e | IU-002 |
| TC-115 | Built manifest: name, short_name, start_url './', scope './', display standalone, icons 192/512 + maskable, file_handlers as §9.4 | unit | IU-004 |
| TC-116 | Built index.html: CSP meta equal to §12.3, viewport-fit=cover, apple-touch-icon and apple-mobile-web-app tags; 404.html is byte-identical to index.html | unit | IU-004 |
| TC-117 | Update: when a second build is deployed, the page receives an update-available event; nothing reloads until applyUpdate() is called, which activates the new worker and reloads | e2e | IU-004 |
| TC-118 | An inline script and an inline event handler injected into the page do not run and raise securitypolicyviolation | e2e | IU-004 |
| TC-119 | During the first load and an offline restart no request leaves the origin | e2e | IU-004 |
| TC-120 | routeStore: every path of §10.1 parses to a route with params (base /learning/); navigate() updates the URL; back/forward update the signal; unknown paths map to a not-found route | unit | IU-005 |
| TC-121 | Locale selection: de-AT → de, en-GB → en, fr → en; override() switches immediately; ICU plurals format correctly in both languages | unit | IU-005 |
| TC-122 | String coverage script fails when a key exists in one locale only and passes for the committed message files | unit | IU-005 |
| TC-123 | Navigation renders as bottom bar below 640 px and as left rail from 1024 px; every item navigates; the navigation is a labelled landmark | e2e | IU-005 |
| TC-124 | axe-core finds no WCAG 2.2 AA violations on the app frame in light and dark mode | e2e | IU-005 |
| TC-125 | prefers-color-scheme dark applies the dark tokens; prefers-reduced-motion disables transitions | e2e | IU-005 |
| TC-126 | Id generator: millisecond ids, strictly increasing within a store; a collision takes the next free value | unit | IU-003 |
| TC-127 | Repository save sets mod (epoch seconds, injected clock) on every changed record and never writes usn | integration | IU-003 |
| TC-128 | Records with unknown fields keep them under `extra` through read → write | unit | IU-003 |
| TC-129 | Migration runner: a v1 database with records is upgraded to a test v2 schema; store/index changes run in onupgradeneeded, data rewrites run chunked with progress; the pre-upgrade hook is called before the version change | integration | IU-003 |
| TC-130 | collection.open on an empty profile creates config, settings, the collection id, the Default deck, the default preset and the five stock note types with fields, templates and CSS of §8.7; a second open creates nothing | integration | IU-006 |
| TC-131 | BR-053 table: tags removed, entities decoded, media references replaced by file names, trimmed | unit | IU-006 |
| TC-132 | BR-061 table: csum values for known first fields (computed independently with SHA-1) | unit | IU-006 |
| TC-133 | BR-052: sfld from field sortf; numeric strings stored as numbers | unit | IU-006 |
| TC-134 | searchText = stripped, NFC-normalised, lower-cased fields joined by U+001F | unit | IU-006 |
| TC-135 | guid generator: 10 characters from Anki's base91 alphabet, no collisions in 100k draws (seeded) | unit | IU-006 |
| TC-136 | RPC client: responses are matched by id; with the latest-wins helper an older response arriving after a newer one is ignored | unit | IU-033 |
| TC-137 | Async status helper: status goes idle → loading → idle or error, and error holds the RPC error | unit | IU-033 |
| TC-138 | toastStore: push, dismiss, auto-timeout; INTERNAL errors produce a toast with a 'copy diagnostics' action | unit | IU-033 |
| TC-139 | Update banner: an update-available event shows 'Update available — reload'; while a blocker is registered (review in progress) applyUpdate is deferred | component | IU-033 |
| TC-140 | Worker crash: the client restarts the worker, rejects the pending call with INTERNAL and shows a notice | integration | IU-033 |
| TC-141 | render.card returns RenderedCard with html, css, bodyClasses (card, cardN), audio list from [sound:] and the typeAnswer slot | integration | IU-030 |
| TC-142 | An unclosed section yields TEMPLATE_ERROR with a readable message instead of throwing | unit | IU-030 |
| TC-143 | FR-053 normalisation table: NFC, reserved characters removed, length capped; identical content returns the existing name; same name with different content gets a unique name | unit | IU-037 |
| TC-144 | BR-056 file rule: script, foreignObject, SMIL, event handlers and external href are removed from SVG files; CSS animations stay; the result reports what was removed | unit | IU-037 |
| TC-145 | A Range request for an audio file returns 206 with correct Content-Range; a missing file returns 404 | e2e | IU-037 |
| TC-146 | Without a controlling service worker, media URLs resolve to blob URLs that are revoked when the card view releases them | integration | IU-037 |
| TC-147 | TC-096 (media.add path): an SVG with script added via media.add is stored cleaned and the cleaning is reported | integration | IU-037 |
| TC-148 | apply/invert for each revlog type, young/mature boundary (21 days), introduced count for first-seen new cards | unit | IU-035 |
| TC-149 | stats.rebuild over 50k revlog rows writes aggregates equal to the incremental result, in chunks with progress | integration | IU-035 |
| TC-150 | Order options of §11.2.6 and BR-022/023 defaults produce the expected card sequences | scenario | IU-020 |
| TC-151 | BR-024: siblings not shown on the same day with bury options on; the same card is never shown twice in a row unless it is the only one left | unit | IU-020 |
| TC-152 | WF-04: at the first activity after rollover, queues -2/-3 are restored per §11.1 and per-deck today counters reset | integration | IU-020 |
| TC-153 | BR-036: revlog type, ivl/lastIvl encoding (−seconds for intraday), factor after answer, time capped at maxTaken | unit | IU-021 |
| TC-154 | nextIntervals labels equal the intervals actually applied for each rating | unit | IU-021 |
| TC-155 | BR-039: learning and relearning steps still follow BR-030 with FSRS on; factor keeps the last SM-2 ease | unit | IU-023 |
| TC-156 | DS-04 generator: the same seed produces byte-identical histories; ≥ 10k reviews per profile | unit | IU-023 |
| TC-157 | fsrs.computeStates over DS-04 histories stores s, d, dr, lrt per card and reports progress; cards without usable history get states derived from SM-2 fields | integration | IU-023 |
| TC-158 | BR-040: parameter arrays of the wrong length or with non-finite values fall back to defaults with a warning | unit | IU-023 |
| TC-159 | study.answer writes card, revlog, dailyStats, deck today counters, leech tag and undo entry in one transaction; with a failure injected into any store nothing is written and the error is returned | integration | IU-024 |
| TC-160 | study.start returns counts equal to decks.tree counts and the first rendered card with nextIntervals | integration | IU-024 |
| TC-161 | When only learning cards not yet due remain, answer returns next=null and waitUntil; when one becomes due it is returned | integration | IU-024 |
| TC-162 | A rollover during a session rebuilds the queue before the next card (BR-011) | integration | IU-024 |
| TC-163 | Answer time above maxTaken is stored as maxTaken·1000 | unit | IU-024 |
| TC-164 | BR-026: after an answer, siblings in the configured queues are buried (−2) for the day | integration | IU-024 |
| TC-165 | Bury card/note (−3), suspend card/note (−1), flag 1–7, mark (tag marked) change exactly the targeted records | integration | IU-025 |
| TC-166 | Undo after an answer restores the card row, deletes the revlog row and inverts the aggregates | integration | IU-025 |
| TC-167 | 31 commands: the first is no longer undoable; import, note type structure change and restore clear the stack | integration | IU-025 |
| TC-168 | Restoring a queue after unsuspend/unbury follows §11.1 (type 1/3 → 1 or 3 by due magnitude) | unit | IU-025 |
| TC-169 | Separator and encoding detection: comma/tab/semicolon/pipe, UTF-8 with and without BOM, RFC 4180 quoting incl. embedded newlines | unit | IU-010 |
| TC-170 | Duplicate policies skip / update / import as duplicate (BR-061) and #guid column updates (BR-060) | integration | IU-010 |
| TC-171 | Rows with too many or too few columns are skipped and listed in the report | integration | IU-010 |
| TC-172 | TC-046 (CSV): cancelling at 50 % leaves the collection unchanged | integration | IU-010 |
| TC-173 | BR-062: new cards from an import get consecutive positions in file order | integration | IU-010 |
| TC-174 | BR-064: TSV export of a collection re-imports into an empty collection with identical fields, tags, note types and decks | integration | IU-010 |
| TC-175 | Writer: entries collection.json, notes/cards/revlog.jsonl and media/<name>; derived fields, dailyStats and undo excluded; manifest last with correct counts, sizes and SHA-256 | integration | IU-012 |
| TC-176 | JSON Schemas under docs/backup-format/v1/ validate a written backup and reject records with wrong types | unit | IU-012 |
| TC-177 | Option 'without media' omits media entries and sets includesMedia=false | integration | IU-012 |
| TC-178 | The committed v1 fixture (tests/fixtures/backup/v1/) is produced by the generator script and matches its expectation file | unit | IU-012 |
| TC-179 | The writer consumes records through cursors in chunks; a 50k-card collection is written without collecting all records in arrays (spy on repository calls) | integration | IU-012 |
| TC-180 | A backup with a higher formatVersion gives BACKUP_VERSION_UNSUPPORTED; insufficient quota gives STORAGE_QUOTA before writing; cancel (TC-046) leaves everything unchanged | integration | IU-016 |
| TC-181 | Triggers: 30 minutes of activity, pre-restore, pre-destructive-bulk and pre-upgrade create backups of the right kind; without media by default, with media at most weekly | integration | IU-014 |
| TC-182 | Retention table: keep 20 most recent, one per day for 7 days, one per week for 4 weeks (injected clock) | unit | IU-014 |
| TC-183 | backup.list/restore/download: list returns metadata; restore uses IU-016; download returns the stored blob | integration | IU-014 |
| TC-184 | A failing backup (quota) is logged and reported in status but the triggering command succeeds | integration | IU-014 |
| TC-185 | Reminder state: no backup file saved for 30 days → reminderDue=true | unit | IU-014 |
| TC-186 | Generators are deterministic: the same seed yields byte-identical backups | unit | IU-015 |
| TC-187 | DS-02 has 5k notes, 3 presets, subdecks, mixed states, 50k revlog; DS-06 has 100k notes, 200k cards, 2M revlog; both restore and pass the integrity check | integration | IU-015 |
| TC-188 | Spike first: index-backed and free-text queries on DS-06 in Playwright Chromium and WebKit, plus a bench page for the owner's iPhone; results recorded in docs/perf/search-spike.md | nfr | IU-034 |
| TC-189 | Parser table: every FR-097 construct, precedence, quoting, escaping, errors with positions | unit | IU-034 |
| TC-190 | Planner chooses deck/tag/note/is/flag/nid/cid indexes per BR-070 and falls back to a primary-store scan | unit | IU-034 |
| TC-191 | First page returns as soon as full; total arrives later; non-indexed sort collects ids and keys only | integration | IU-034 |
| TC-192 | decks.tree returns the :: tree with counts equal to the queue builder | integration | IU-040 |
| TC-193 | Create, rename (incl. moving by renaming the path) and delete (deletes cards after confirmation, returns the card count); VALIDATION for empty, duplicate (case-insensitive) or badly spaced names | integration | IU-040 |
| TC-194 | SCR-001: tree renders with collapse state (persisted), counts with colours, loading/empty/error states | component | IU-040 |
| TC-195 | SCR-003: counts, sanitised description, Study now, options link | component | IU-040 |
| TC-196 | Create a deck, rename it into a subdeck, delete it with typed confirmation; the welcome card offers import, restore and create | e2e | IU-040 |
| TC-197 | BR-054 table: kept and removed elements/attributes/URL schemes; remote URLs → placeholder; relative media → /learning/media/; removed kinds reported | unit | IU-031 |
| TC-198 | Audio buttons: play on tap; autoplay only inside the reveal/answer gesture; without gesture a play button is shown; R replays | component | IU-031 |
| TC-199 | DS-03 starter corpus: at least 10 hand-made note types covering real-world HTML/CSS, cloze, media and script cases of §14.2, with an inventory and licence file | unit | IU-031 |
| TC-200 | Type-answer input: font-size ≥ 16 px, Enter emits typed(value), only Enter is handled while focused | component | IU-031 |
| TC-201 | File picker: on iOS user agents the input has no accept filter; elsewhere it lists .recall,.csv,.tsv,.txt; drag-and-drop accepts the same files | component | IU-013 |
| TC-202 | CSV preview shows 10 rows; mapping of note type, deck, fields, tags, duplicate policy; # headers preselect | component | IU-013 |
| TC-203 | Backup: date, app version and counts shown; restore requires confirmation; errors map to §9.5 messages | component | IU-013 |
| TC-204 | Journey: import a DS-01 CSV fixture and a v1 backup, cancel one import midway, view the report with links to the imported cards | e2e | IU-013 |
| TC-205 | Delivery chooser: showSaveFilePicker where available, navigator.share({files}) where canShare(files) is true, else <a download> | unit | IU-017 |
| TC-206 | SCR-012: kind, media option, TSV options (HTML, columns), progress and cancel | component | IU-017 |
| TC-207 | Exporting a backup and TSV produces downloadable files whose names follow §8.5 and that re-import | e2e | IU-017 |
| TC-208 | Install banner shown for iOS Safari when navigator.standalone is false; dismissible; not shown in standalone or on other platforms | component | IU-032 |
| TC-209 | WebKit iPhone and iPad emulation, portrait and landscape: navigation and the review rating bar sit inside safe-area insets (CSS env values injected) | e2e | IU-032 |
| TC-210 | About shows AGPL notice, copyright, third-party licences (generated at build) and a link to github.com/lane4swim/learning/tree/<build commit> | component | IU-032 |
| TC-211 | Keyboard map of §10.3 (Space/Enter, 1–4, -, =, @, !, Ctrl+1…7, Ctrl/Cmd+Z, Esc) calls the right store actions | component | IU-022 |
| TC-212 | sessionStore phases front/back/waiting/done; counts signals; answer timer from front shown to rating | unit | IU-022 |
| TC-213 | Rating buttons form a labelled group with intervals in their names, focus moves to Good after reveal, axe clean | e2e | IU-022 |
| TC-214 | Journey: import CSV → study a deck to the congratulations screen → reload → counts reflect the answers (Chromium, Firefox, WebKit) | e2e | IU-022 |
| TC-215 | notes.add creates the note and its cards for every stock note type (standard and cloze), new-card positions from config.nextPos (BR-062), template deck override honoured, duplicate flag per FR-048 (same note type and first field, not blocked); refused: cloze note without clozes (BR-051), empty first field (VALIDATION, §10.5), unknown note type or deck (NOT_FOUND), filtered target deck (VALIDATION) | integration | IU-041 |
| TC-216 | notes.update rewrites fields and tags, recomputes sfld/csum/searchText and adds cards only for templates that became non-empty (never deletes cards; a cloze edit without clozes warns); notes.delete removes the notes and their cards, keeps the revlog, and undo restores notes and cards exactly; notes.get returns the note with its card ids | integration | IU-041 |
| TC-217 | Tags (src/domain/model/tags.ts): split on whitespace, drop empties, case-insensitive uniqueness keeping the first spelling, hierarchical a::b matching and rename (renaming a renames a::b), stored as string[] (D-52); notes.tags lists distinct tags by prefix for autocomplete; notes.renameTag rewrites every note in one undoable command | unit | IU-041 |
| TC-218 | Field editor: bold/italic/underline, the cloze shortcut Ctrl/Cmd+Shift+C with auto-numbering, HTML source toggle, sanitised on save; sticky fields kept after Add; an empty first field shows an inline error; font-size ≥ 16 px (IOS-08) | component | IU-042 |
| TC-219 | Paste and pick an image: stored via media.add, inserted as <img src="name">, shown in the editor and in review, also offline | e2e | IU-042 |
| TC-220 | Add Basic and Cloze notes with a duplicate warning, preview front and back, then edit a note from the review screen (E) and see the card re-render after saving; axe clean on both screens | e2e | IU-042 |
| TC-221 | Add, rename, reorder and delete fields: note fields are rewritten and {{Old}} → {{New}} in all four template formats, including {{#Old}}, {{^Old}}, {{/Old}} and filter forms such as {{type:Old}} and {{cloze:Old}}; the sort field follows its field; the pure rename helper has its own unit table | integration | IU-043 |
| TC-222 | Adding a template generates cards for notes whose front is non-empty (TC-050 cases) at the next positions; deleting a template removes its cards and is refused (VALIDATION) if a note would have no cards; reordering templates remaps card ords; the template deck override is honoured; a template that does not parse is refused with TEMPLATE_ERROR naming template and side | integration | IU-043 |
| TC-223 | Clone from a stock type and from an existing type (new ids, independent copies); list with note counts; CSS-only and template-text changes keep the undo stack, structure changes clear it; deleting a note type deletes its notes and cards after a pre-destructive backup and is refused for the last note type | integration | IU-043 |
| TC-224 | Create a note type by cloning, add and rename a field by keyboard, add a template, edit the back template and the CSS, see the live preview update for a selected note, see TEMPLATE_ERROR inline with Save refused, save a valid change and study a generated card; axe clean on both screens | e2e | IU-044 |
| TC-225 | presets.list (with the decks using each), get, save, clone, delete and assign: assign to several decks persists, deleting a preset moves its decks to the default preset, deleting the default preset (id 1) is refused, assigning to a filtered deck is refused (VALIDATION), presets.setFsrs switches config.fsrs; every command is undoable | integration | IU-045 |
| TC-226 | BR-040 table (src/domain/scheduler/validateOptions.ts): step strings "1m 10m 1d" parse to minutes and back, 1–20 steps each > 0 and ≤ 365 d, limits 0…9999, desired retention 0.70–0.99, maxIvl 1–36500, initialFactor ≥ 1300, hardFactor outside 1.0–2.0 warns only, FSRS parameters of the exact count (19 or 21) and finite, otherwise "use default parameters" | unit | IU-045 |
| TC-227 | Change new cards/day and the learning steps, see the study counts change; switch FSRS on and see fsrs.computeStates progress and its result; invalid values show inline errors and are not saved; axe clean | e2e | IU-045 |
| TC-228 | browse.bulk with card ids, note ids and a {query, mode} selection: change deck, add and remove tags, suspend and unsuspend, bury and unbury, flag, delete (a pre-bulk backup first); each run is one undoable command; unknown actions and bad arguments are VALIDATION; actions come from src/worker/services/browse/actions/ by import.meta.glob | integration | IU-046 |
| TC-229 | Over a DS-06-sized collection the result list scrolls with p95 frame time ≤ 20 ms in Chromium (requestAnimationFrame timing), pages load on demand while scrolling, selection works across pages and column sort reorders; runs in the perf project if loading DS-06 exceeds the e2e budget | e2e | IU-046 |
| TC-230 | Open browse?q=…, search, sort, select, bulk-tag and edit in the side pane at desktop width (three panes) and phone width (list → detail); syntax errors point at their position; axe clean | e2e | IU-046 |
| TC-231 | card.info returns the card, its note summary, the revlog newest first, the FSRS memory state and the retrievability now (null without a memory state); unknown card → NOT_FOUND | integration | IU-047 |
| TC-232 | Find and replace (plain, regex, match case) in chosen fields or all fields of the selected notes: only matching fields change, derived fields are recomputed, an invalid regex is VALIDATION, and one undo restores everything | integration | IU-047 |
| TC-233 | Reset/forget (new queue, position at the end or restored, optional counts reset), reposition new cards (start, step, randomise, shift others) and set due date ("0", "1-7", "3!" also sets the interval) per Anki semantics; each is one undoable command | integration | IU-047 |
| TC-234 | stats.get {deckId?, range} on a seeded fixture with a known revlog: today (studied, time, again, correct % young/mature), forecast per day over the range, reviews per day by type, card counts by state and the interval and ease/difficulty buckets equal hand-computed values for a deck subtree (home deck of filtered cards) and for the collection; no revlog read; invalid range → VALIDATION, unknown deck → NOT_FOUND | integration | IU-048 |
| TC-235 | Statistics screen for DS-02: scope picker (collection and a deck), range switch (1 month, 3 months, 1 year) and every panel render with text alternatives; the chart chunk is requested only when the screen opens and is not in the initial bundle; axe clean in light and dark | e2e | IU-048 |
| TC-236 | Backups screen: create a backup, see it listed, download it, restore it (confirmation; the restore of IU-016 runs); run Check collection and Check media and see their reports; the reminder banner appears when no backup file was saved for 30 days and leads to saving one; axe clean | e2e | IU-049 |
| TC-237 | settings.get returns the app settings and the collection options with defaults; settings.set validates and persists partial changes (VALIDATION for unknown keys and out-of-range values); a changed learn-ahead limit and next-day hour reach the queue and the rollover; settings survive a backup and restore | integration | IU-052 |
| TC-238 | Settings screen: theme and language persist across a reload; storage shows persistence and usage; wipe requires the typed confirmation, then deletes recall-<id>, recall-backups, recall-meta and the user-data caches, and the app restarts empty with the welcome card; axe clean in both themes | e2e | IU-052 |
| TC-239 | Cards with \( \) and \[ \] render as SVG in the shadow root offline (network blocked) in review, preview and the template editor; a card without math loads no MathJax chunk; the initial bundle is unchanged (MathJax is its own chunk) | e2e | IU-038 |
| TC-240 | fsrs.optimize on each DS-04 profile: the optimised parameters' log loss is lower than the default parameters' and not worse than the generating parameters' loss plus the tolerance; progress events arrive and cancel ends the run with CANCELLED and nothing saved; too few reviews → VALIDATION; runtime per profile recorded | integration | IU-039 |
| TC-241 | Journey suite WF-01, WF-02, WF-03, WF-05, WF-06, WF-07 end to end on Chromium, Firefox and WebKit | e2e | IU-050 |
| TC-242 | axe on every screen and dialog in en and de and in light and dark; Chromium reports the app installable (DevTools protocol) and a CI-only Lighthouse job reports performance, accessibility and best-practice scores, non-blocking until budgets are set (D-70); the bundle check (initial JS ≤ 250 kB gzip) and the coverage thresholds (NFR-MAINT-001) run in CI; the manual screen-reader pass (VoiceOver) is documented | e2e | IU-050 |
| TC-243 | Deploy workflow runs only for v* tags; main merges no longer deploy | ci | IU-051 |
| TC-244 | Field editor isolation (D-51): field HTML with <script>, event handlers, javascript: and remote URLs, iframes, forms and style elements is cleaned by the rich-text profile before it enters the editor and again on save; the editable area is in a closed shadow root; page and card CSS do not reach it | component | IU-042 |
| TC-245 | The review screen's Card info link (browse?q=cid:N&info=1) opens the card info dialog; it also opens from the selection; find and replace, reset and set due run from the action menu; axe clean | e2e | IU-047 |
| TC-246 | media.check lists missing files (with note ids) and unused files; media.deleteUnused deletes only still-unused files after an automatic backup | integration | IU-049 |
| TC-247 | Settings store and screen: theme (data-theme, nightMode on cards), language override, show intervals, show remaining counts and timebox on the review screen, `?` opens the shortcut reference | component | IU-052 |
| TC-248 | Math module: inline and display TeX to SVG; \href, \class, \style, \cssId, \unicode, \require and unknown macros create no link, attribute or request; code and pre are left alone | unit | IU-038 |
| TC-249 | Optimiser core: training set rules, FSRS-6 forward pass equal to ts-fsrs, gradient against finite differences, parameter bounds | unit | IU-039 |
| TC-250 | Deck options Optimise: progress, old and new log loss, save on confirmation only, cancel; axe clean | e2e | IU-039 |
| TC-251 | Daily goal: done and remaining per queue, shares, the three states on fixed aggregates and deck counts (BR-072) | unit | IU-053 |
| TC-252 | Streak: runs, rest days every 7th counted day capped at 2, rest-day use, run end, today not breaking, pauses skipped, best; property test against a day-by-day simulation (BR-073) | unit | IU-053 |
| TC-253 | Session summary (interval gain per card, retention, manual entries skipped) and achievement conditions with once-only unlocks (BR-074, BR-076) | unit | IU-053 |
| TC-255 | Memory forecast: retrievability equal to the FSRS-6 curve (same formula as the queue's retrievability order) for cards with a memory state and to the fallback for SM-2 cards; new and suspended cards excluded (BR-075) | unit | IU-053 |
| TC-254 | motivation.* on a seeded collection: today, session, deck, forecast, achievements and pause give the expected figures; forecast reads no revlog; unlocks written once to meta.settings and only in the writer tab; switch off → nothing evaluated or written; the after-call hook unlocks firstImport after import.run and firstBackupFile after backup.markSaved; settings.get/set carry `motivation` | integration | IU-053 |
| TC-258 | motivation.today ≤ the deck list's `decks.tree` time on the same machine + 100 ms, and motivation.forecast ≤ 2 s, for DS-06 (200k cards, 2M revlog) (D-81) | perf | IU-053 |
| TC-256 | Journey: study a deck to the end; the header dots and the goal line fill, the summary shows answers and memory strengthened, the streak counts; Settings switch off hides everything; pause and resume; axe clean, reduced motion without animation | e2e | IU-054 |
| TC-257 | Deck progress, memory forecast and achievements panels render with text alternatives for DS-02; scope changes update the forecast; axe clean in light and dark; reduced motion without animation; nothing shown with the switch off | e2e | IU-055 |

## 7. Additions to the specification (applied in spec v0.10)

| # | Change in the spec | Reason |
|---|---|---|
| 1 | D-30 toolchain; ADR-003 and §14.1 tooling `[CONFIRMED]` | Owner answer (gate check) |
| 2 | D-31 deploy every merge to main during development, tags from release 1 (§13.1, §13.3) | Owner answer |
| 3 | §15 rewritten: phases, package list and critical path follow this plan; IU-001 split into IU-001 (toolchain) and IU-004 (PWA shell); IU-012 split into writer (IU-012) and restore (IU-016); IU-022 into service (IU-024), actions/undo (IU-025) and screen (IU-022); IU-031 media part moved to IU-037; new IU-005, IU-006, IU-013…IU-017, IU-024, IU-025, IU-037…IU-039, IU-041…IU-052; IU-040 moved to P1 (needed to start studying) | Size and parallelism rules |
| 4 | §14.3: test cases TC-101…TC-243 adopted (catalogue in plan §6.2) | Must-FRs without tests |
| 5 | §9.5: error code `CANCELLED` (user cancelled a long operation) | Used by FR-018 and §9.1 but missing |
| 6 | §9.3, BR-054, BR-055, FR-135: media URLs are relative to the app base (`/learning/media/<name>` on GitHub Pages) | D-21 base path |
| 7 | §10.6: "OPFS unavailable" banner → "IndexedDB unavailable" banner (§7.10) | SQLite-era leftover |
| 8 | §12.1: "`PRAGMA` limits" removed | SQLite-era leftover |
| 9 | BR-071: young/mature boundary = interval of 21 days `[PROPOSED]` | Needed for the aggregates; Anki convention |
| 10 | New OQ-021 (non-blocking): keep the in-memory fallback of §7.10 for browsers without IndexedDB, or show only the banner and offer a backup? No package implements the fallback until answered | §7.10 fallback is costly and rarely needed |
| 11 | Appendix C refreshed (v0.10) | IU-040…IU-046 are now detailed in the plan |

## 8. Risks and assumptions affecting the plan

| ID | Item | Effect on the plan |
|---|---|---|
| RISK-012 | Search/statistics too slow on iPhones | IU-034 starts with a time-boxed spike and stops if the budgets are missed by more than 2x |
| RISK-013 | WebKit IndexedDB quirks | Every worker package runs integration tests under fake-indexeddb and E2E on WebKit; real-device checks in IU-051 |
| ADR-006 fidelity | Shadow DOM rendering may not match real decks | IU-031 stops and reports if DS-03 visuals fail; switching to the iframe option is a spec decision |
| AS-007 | FSRS optimiser speed on mobile | IU-039 checks it on DS-04 first |
| PLAN-A1 | Agents can run Playwright with three engines in CI and locally (Chromium, Firefox, WebKit installed by `npx playwright install --with-deps` in CI) | If an engine is unavailable locally, the agent relies on CI and says so in the report |
| PLAN-A2 | One package per session fits the agent's context; L packages may need two sessions | The agent stops at a green intermediate state and reports what remains |
| PLAN-R1 | Parallel packages edit shared files despite the registration rules | The validator checks declared write sets; reviewers reject changes outside the write set |

## 9. Plan review report

```
PLAN REVIEW — plan v1.4 / spec v0.19
Critical: 0
Major: 1 — P3 packages are compact (by decision); they need full detail before they start → a later plan revision after P2
Minor: 3 — L-sized packages (IU-042, IU-046, IU-050) may need two sessions;
          execCommand inside a shadow root differs between engines (IU-042: Range-based fallbacks allowed);
          TC-229 needs a DS-06-sized collection in the browser (may run in the perf project)
Improvement: 1 — add a wireframe set for SCR-002/005/008 before IU-042, IU-045 and IU-046 (spec Appendix C)
Verdict: Ready — P2 can start; refine P3 before it starts.
```

Checks: every Must-FR is covered by ≥ 1 package (83/83); every package has ≥ 1 automated test with a red reason; every AC is Given/When/Then and mapped to tests; no dependency cycles; no write-set overlap within a wave; no `Ready` package carries a blocking open item; every NFR is mapped (§3.5); final verification and release packages exist (IU-050, IU-051).

## 10. Change log

| Plan | Spec | Date | Change | Affected IUs | Reason |
|---|---|---|---|---|---|
| 1.0 | 0.10 | 2026-12-16 | First plan: 42 packages, P0/P1 full detail, P2/P3 compact | all | Owner request |
| 1.1 | 0.10 | 2026-12-16 | IU-001 done (PR #2, deployed; TC-106 green). Shared-files rule §3.7 and `sharedFiles` for IU-002, IU-004, IU-005; prompts in `docs/prompts/` (§3.8); Lighthouse owners named (IU-004 installability, IU-050 performance budget); version pins of IU-001 recorded in §2.2 | IU-001, IU-002, IU-004, IU-005, IU-050 | Parallel start of P0.2; IU-001 report |
| 1.2 | 0.11 | 2026-12-17 | IU-002…IU-005 done (PRs #4…#7, deployed). Owner decisions: `src/worker/main.ts` is a shared file (§3.7; IU-003, IU-033); TC-125 runs as E2E; routes `/notetypes` and `/help` (spec D-32), compact rail (spec D-33). Lighthouse installable check moved from IU-004 to IU-050 (TC-242). IU-006: collection id in TC-130, `crt` added to CollectionConfig (spec v0.11) and written by collection.open, unit-test files and `tests/integration/collection/` added to the write set, hashing and randomness injected into src/domain. IU-033: shared files and the follow-ups of IU-002/IU-003. Prompt IU-006 written | IU-002…IU-006, IU-033, IU-050 | Implementation reports of IU-002…IU-005 |
| 1.3 | 0.12 | 2026-12-18 | IU-006 done (PR #9). Gaps found while writing the P1 prompts: IU-033 calls collection.open at start and owns its strings (app.json) and src/main.tsx wiring; IU-032 adds the /about route (spec v0.12); IU-037 cleans SVG files with an own allowlist sanitiser (no DOM in workers) and reads media for the service worker through src/worker/store/media-read.ts; IU-014, IU-016 and IU-034 get their IndexedDB code under src/worker/store/ (backups.ts, restore.ts, repo/cursor.ts); package.json, tsconfig.node.json and playwright.config.ts listed as shared files where a package needs a dependency, a tools/ folder or a perf project. Prompts for IU-033 and all P1 packages | IU-006, IU-010, IU-012, IU-014, IU-015, IU-016, IU-023, IU-031, IU-032, IU-033, IU-034, IU-035, IU-037, IU-040 | Prompt drafting for P0 exit and P1 |
| 1.4 | 0.19 | 2026-12-18 | P1 done (27 packages). P2 packages IU-041…IU-047 refined to full detail against the merged code and set Ready: implementation steps, negative cases, concrete must-not-change lists and fixed decisions. Owner decisions D-51 (field editor in a closed shadow root with a DOMPurify rich-text profile; new TC-244), D-52 (tags as string[]), D-53 (card info as a Browser dialog; new TC-245). IU-044 keeps both screens in views/notetypes/ and previews unsaved templates with the pure engine in the page; IU-046 registers browse.bulk actions and Browser extras per file so IU-047 adds its own; IU-047 changes only the Card info link of the review screen. API-005, API-008, API-017 and API-025 named in spec v0.19. Prompts for IU-041…IU-047 | IU-041…IU-047 | Owner request after P1 |
| 1.5 | 0.20 | 2026-12-19 | IU-041, IU-045, IU-043 and IU-042 done (PRs #43…#46); their interpretations confirmed as spec D-54…D-57. IU-041's fixed decision on new-card positions follows D-54 (one position per note, as BR-062 now says) | IU-041, IU-042, IU-043, IU-045 | Implementation reports of IU-041, IU-045, IU-043, IU-042 |
| 1.6 | 0.22 | 2026-12-19 | IU-044, IU-046 and IU-047 done (PRs #48…#50), so all P2 packages are done; their interpretations confirmed as spec D-59…D-61, owner decisions on IU-047 as D-58 (`originalPosition` on cards, reset one position per card, set due logs type 5). IU-047 changed `src/domain/model/types.ts` and `src/worker/store/repo/extra.ts` for D-58, outside its write set, by owner decision. The TC-244 timing fix (PR #51) is test-only. PLAN STATUS updated | IU-044, IU-046, IU-047 | Implementation reports of IU-044, IU-046, IU-047 |
| 1.7 | 0.23 | 2026-12-19 | P3 packages IU-038, IU-039, IU-048, IU-049, IU-050 and IU-052 refined to full detail against the merged code and set Ready (IU-051 stays Blocked by OQ-002): implementation steps, shared files, merge order, concrete must-not-change lists and fixed decisions. FR-054 (Check media, previously in no package) joins IU-049; FR-008 (storage usage) moves from IU-049 to IU-052 (Settings › Storage, as FR-008 says); new tests TC-246…TC-250; owner decisions recorded as spec D-62; spec v0.23 adds API-026 `collection.wipe` and the shapes of API-010 and API-024 | IU-038, IU-039, IU-048, IU-049, IU-050, IU-052 | Owner request: prompts for P3 |
| 1.8 | 0.24 | 2026-12-20 | IU-038, IU-048, IU-039, IU-049 and IU-052 done (PRs #54…#58), so step P3.1 is done; their interpretations confirmed as spec D-63…D-67, with the implemented shapes of API-002, API-010, API-021, API-022, API-024 and API-026. Changes outside the write sets, approved by the owner: IU-038's licence-text fallback in `scripts/gen-third-party.mjs`; IU-052's data-theme selectors in `src/ui/views/stats/stats.css` and `charts/charts.css` and the TC-250 Firefox race fix in `tests/e2e/options-optimize.spec.ts`. Next: IU-050 | IU-038, IU-039, IU-048, IU-049, IU-052 | Implementation of P3.1 (PRs #54…#58) |
| 1.9 | 0.25 | 2026-12-20 | Spec v0.25 (D-68: decks report `hasCards` instead of a card count, issue #61); no package changes | IU-040 | Owner decision on PR #71 (issue #61) |
| 1.11 | 0.27 | 2026-12-21 | Spec v0.27 (D-70, issue #68): Lighthouse is a non-blocking CI-only job outside the lockfile; FR-111 installability is the Chromium installability check. IU-050 objective, traceability, steps, acceptance, shared files and discretion, TC-242 and the coverage rows updated | IU-050 | Issue #68 |
| 1.12 | 0.28 | 2026-12-21 | Spec v0.28: NFR-PERF-007 is 2 s (D-71), so IU-050's statistics budget follows; the product name is Rekal (D-72), so OQ-002 no longer blocks IU-051, which becomes Ready (it still depends on IU-050). Status block, gate, owner actions and IU-051 updated | IU-050, IU-051 | Owner decisions, 2026-12-21 |
| 1.13 | 0.29 | 2026-12-22 | Spec v0.29 (D-73): the release bench page is built with the app into `bench/` and deployed to GitHub Pages for the owner's iPhone run; vite.config.ts (IU-004) and its build-output test change for it, with the owner's approval. IU-050 step and owner actions updated | IU-050, IU-004 | Owner decision: no local server for the iPhone run |
| 1.14 | 0.29 | 2026-12-22 | IU-050 Done: the owner's iPhone figures and VoiceOver pass are recorded in docs/perf/release-1.md (#83). Status block updated; IU-051 is next | IU-050 | Owner results, 2026-12-22 |
| 1.15 | 0.30 | 2026-12-22 | Spec v0.30 (D-74): IU-051 also renames the backup files to `.rekal` and keeps `.recall` readable; its write set grows by the backup naming, import and delivery files and the tests that assert file names, its shared files by vitest.config.ts (tests/ci/), and its size from S to M | IU-051 | Owner decision: backup files `.rekal` |
| 1.16 | 0.31 | 2026-12-23 | Spec v0.31 (D-75): IU-051 also brings the release-1 visual identity (option B "Interval"): icons, theme colour, accent tokens, SVG favicon and the welcome illustration; write set widened accordingly. Delivered as a second PR stacked on the first. |
| 1.17 | 0.35 | 2026-12-31 | Spec v0.35 (D-79, D-80): epic EP-12 Motivation for release 1.1 with packages IU-053 (rules and motivation.* service), IU-054 (daily goal, streak, session summary, settings switch) and IU-055 (deck progress, memory forecast, achievements); tests TC-251…TC-258; prompts written. D-80 confirmed by the owner; D-81 sets the TC-258 budgets after the IU-053 measurement (#94) | IU-053, IU-054, IU-055 | Owner request: gamification ideas 1–6 |
| 1.10 | 0.26 | 2026-12-21 | Spec v0.26 (D-69: `study.start` returns `deckName`, issue #63); no package changes | IU-022, IU-024 | Issue #63 |

---

## Appendix A — Agent context file (`CLAUDE.md`, created by IU-001)

```markdown
# Recall — notes for coding agents

Authoritative: docs/specification.md (spec) and docs/implementation-plan.md (plan, with docs/plan.json).
They win over this file and over any prompt. Report conflicts instead of resolving them yourself.

## How work is done
- One work package (IU) per session, on its own branch, delivered as one pull request.
- Test-first: write the package's tests, run them and record each red-phase failure line,
  then implement, then refactor with tests green.
- Stay inside the package's write set. Never weaken, skip or delete existing tests.
- Stop and report if an ID is missing or contradictory, an [OPEN] item affects the work,
  the work needs files outside the write set, or a test contradicts the spec.
- PR description = implementation report: files changed, tests added with red-phase lines,
  gate results, deviations, spec questions, follow-ups.

## Commands
npm ci · npm run check (lint, typecheck, test, build, i18n, licences) · npm run e2e · npm run dev

## Architecture rules (spec §7.12, §7.13, §8.4.3)
- src/domain/: pure TypeScript, no browser APIs, no Date.now() (time is passed in), no `any`.
- All IndexedDB access only in src/worker/store/. One readwrite transaction per command;
  never await anything but IndexedDB requests inside a transaction.
- UI state: signals only (ADR-010). No useState/useReducer. Stores expose read-only signals
  and actions; replace values, never mutate them.
- Register RPC methods in src/worker/rpc/methods/<area>.ts, io handlers in
  src/worker/services/io/<kind>/handler.ts, SW routes in src/sw/routes/, views in
  src/ui/views/<view>/, strings in src/ui/i18n/<locale>/<area>.json. Do not edit central lists.
- Card content is untrusted: never put collection data into innerHTML outside the card view
  (one exception: the deck description, after DOMPurify, spec D-39).
- Every UI string exists in en and de.
- No network requests except to the app's own origin. New dependencies need an
  AGPL-compatible licence and must be named in the PR.
```

## Appendix B — Agent prompt for IU-001 (first package)

This is the pattern for every package prompt. The prompts actually used are in `docs/prompts/` (IU-001, IU-002, IU-004, IU-005 so far).

```markdown
# Task IU-001 — Toolchain, CI and test harness

Authoritative sources: docs/specification.md v0.10 and docs/implementation-plan.md v1.0
(package IU-001 in §5.1, DoD-default in §3.4, repository layout in §3.6, CLAUDE.md draft in
Appendix A). If this prompt conflicts with them, they win; report the conflict.

Read first: plan IU-001 and §2.3, §3; spec D-21, D-24, D-30, D-31, ADR-003, ADR-004, ADR-008,
ADR-010, §7.12, §7.13, §13.1–§13.3.

Context: the repository lane4swim/learning contains only README.md and docs/. You create the
project from scratch. Work on a new branch iu-001-toolchain and open one pull request to main.

Working method (mandatory order):
1. Write the tests of the test-first sequence first: TC-101 (harness smoke), TC-103 (lint rules
   with fixtures in tests/fixtures/lint/), TC-104 (Playwright smoke), TC-105 (licence check
   with a fixture). Run each and record the failure line (red) before implementing.
2. Implement the steps of IU-001 until they pass.
3. TC-102 (red proof): push a commit with a deliberately failing unit test, let CI fail,
   then remove it in the next commit. Link both CI runs in the report.
4. TC-106 (deploy smoke): the deploy workflow runs on main only after CI and checks that
   the live index.html carries the merged commit in <meta name="build-commit">. It can only
   run after the owner merges; describe how to verify it in the report.
5. Run the full gate: npm run check and npm run e2e.

Fixed: npm; Node 24 LTS (.nvmrc, engines); TypeScript strict; Vite with @preact/preset-vite,
base "/learning/"; Preact + @preact/signals; ESLint flat config (typescript-eslint,
jsx-a11y, no-restricted-imports for useState/useReducer from preact/hooks and preact/compat,
no-explicit-any in src/domain/) + Prettier; Vitest projects node + jsdom; Playwright with
Chromium, Firefox, WebKit against vite preview, trace off; GitHub Actions ci.yml and
deploy.yml (official Pages actions); licence allowlist check; npm audit --audit-level=high;
LICENSE with the full AGPL-3.0-or-later text (also copied into the build output);
CLAUDE.md from plan Appendix A.

Scope: only the write set of IU-001. Do not change docs/. No service worker, manifest or
app features (those are IU-004 and later). Keep every dependency on an AGPL-compatible
licence and list each new dependency with its licence in the report.

Stop and report instead of guessing if: a fixed decision cannot be implemented as stated,
a dependency needed has a non-allowlisted licence, or the work needs changes outside the
write set.

Done when: the completion criterion of IU-001 holds (CI green incl. E2E on three engines,
red-proof runs linked; Pages deploy verified after merge — the owner enables Pages with
source "GitHub Actions" first).

Report (PR description): files changed; tests added with their red-phase failure lines;
final gate result; deviations with reasons; spec ambiguities; follow-up suggestions.
```

## Appendix C — plan.json

`docs/plan.json` holds the same packages in machine-readable form (schema of the planning skill: id, status, tests with red reasons, acceptance criteria with test ids, write set, dependencies with type hard/contract, open items). Validate after every change with the planning skill's `validate_plan.py`; it checks ids, cycles, AC–test mapping, Must coverage, write-set conflicts per wave and blocked items, and prints waves and the critical path.
