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

## Local E2E without Playwright browser downloads

Set PW_CHROMIUM_PATH to a local Chromium binary and run `npm run e2e -- --project=chromium`;
Firefox and WebKit then run in CI only. Say so in the PR report.
