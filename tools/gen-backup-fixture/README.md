# DS-01 backup fixture generator: format version 1

```
npm run gen:backup-fixture   # rewrites tests/fixtures/backup/v1/basic.recall and basic.expected.json
```

## What the fixture contains

`fixture.ts` builds a small, deterministic collection and writes it with the real writer (`src/domain/backup/write.ts`). The collection has:

- the stock collection: config, settings, the Default deck, the default preset and the five stock note types;
- 3 notes: HTML, cloze, Unicode, and one note with an unknown field (BR-063);
- 4 cards in the states new, learning and review, one of them with an FSRS state;
- 5 review log entries;
- 2 media files.

## How TC-178 uses it

TC-178 (`src/domain/backup/fixture.test.ts`) checks that the generator still reproduces the committed fixture.

- The comparison is entry by entry, not byte for byte, because ZIP headers store local-time timestamps.
- The committed file is a released-format fixture (NFR-COMP-005). Do not regenerate it for format version 1 unless the writer's output for v1 must change on purpose.
- A new `formatVersion` gets a new folder: `tests/fixtures/backup/v<N>/`.
