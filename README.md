![Rekal](docs/artwork/proposals/b-interval/png/banner-1200x630.png)

# learning

**Rekal** is an offline-first spaced-repetition web app (PWA) with an Anki-style data model.
All data stays on the device; the server only delivers static files.

- [Specification: spaced repetition PWA (Anki-style data model)](docs/specification.md)
- [Implementation plan (work packages for coding agents)](docs/implementation-plan.md) · [machine-readable plan](docs/plan.json)
- Live app (deployed from release tags `v*`, D-31): https://lane4swim.github.io/learning/

## Development

Requirements: Node 24 LTS (see `.nvmrc`) and npm.

```sh
npm ci                     # install exact dependencies
npm run dev                # dev server at http://localhost:5173/learning/
npm run check              # format check, lint, type-check, unit tests, build, licence check
npx playwright install     # once: browsers for the E2E tests
npm run e2e                # E2E tests in Chromium, Firefox and WebKit (builds and serves dist/)
```

Rules for contributors and coding agents: [CLAUDE.md](CLAUDE.md).

## Licence

AGPL-3.0-or-later, see [LICENSE](LICENSE).
