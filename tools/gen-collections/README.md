# tools/gen-collections — DS-02 and DS-06 (spec §14.2)

Seeded generators for the medium (DS-02) and large (DS-06) test collections. They write Recall
backups through the IU-012 writer (`src/domain/backup/writer.ts`), so the format stays
single-sourced. All content is synthetic. The same seed gives byte-identical output (TC-186).

| Command                            | Output                                                                                |
| ---------------------------------- | ------------------------------------------------------------------------------------- |
| `npm run gen:ds02`                 | `tests/fixtures/ds02/ds02.recall` and `ds02.expected.json` (committed)                |
| `npm run gen:ds06 -- --out <file>` | DS-06 backup, about 250 MB; default `<tmp>/recall-ds06.recall`. Never commit it.      |
| `npm run test:ds06`                | TC-186 and TC-187 including DS-06 (generates in memory, restores into fake-indexeddb) |

Seed: `DEFAULT_SEED` (20261218) in `collection.ts`; the clock is fixed at `NOW_MS`
(2026-12-18 12:00 UTC). Change `GENERATOR_VERSION` and regenerate DS-02 whenever the output
changes.

## Content

- DS-02: 5 000 notes (Basic 60 %, Basic (and reversed card) 25 %, Cloze 15 % with 1–3
  deletions), about 7 000 cards, 50 000 revlog entries.
- DS-06: 100 000 notes, all "Basic (and reversed card)", so 200 000 cards; 2 000 000 revlog.
- Both: the stock Default deck plus 10 decks in three levels; presets 1 (Default),
  2 (Languages), 3 (Science); card states new, learning, review, relearning, suspended, buried
  and flagged; FSRS memory states on part of the review cards; no media.
- Revlog entries are spread evenly over cards that were reviewed and follow a simple SM-2 walk;
  ids rise in key order.
- Guids are unique by construction: three characters encode the note index.

## CI

The default `npm run check` runs DS-02 only (about 3 s). DS-06 takes about 100 s locally
(generate plus restore under fake-indexeddb), so it runs with `npm run test:ds06`, which sets
`RECALL_DS06=1`. A CI job that calls it is a follow-up (`.github/workflows/` is outside IU-015).
