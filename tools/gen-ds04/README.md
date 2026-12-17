# DS-04 generator — synthetic FSRS review histories

DS-04 (spec §14.2, decision D-26) is a set of synthetic review histories generated from known
FSRS-6 parameters. The FSRS tests (TC-156, TC-157) use it.

```
npm run gen:ds04                 # rewrites tests/fixtures/ds04/summary.json
npm run gen:ds04 -- --out tmp/   # also writes tmp/<profile>.jsonl (do not commit)
```

The simulator lives in `src/domain/scheduler/fsrs/simulate.ts`. It is pure and seeded, and
the tests run it directly. Only the summary is committed. It holds the counts, the seeds, the
generator version and an FNV-1a checksum of each profile's JSON Lines output. TC-156 fails when
the code no longer reproduces the committed summary. If you change the output on purpose, bump
`GENERATOR_VERSION` and regenerate the summary.

## Simulator design

- **Profiles.** Each profile sets:
  - a seed;
  - the "true" FSRS-6 parameters the learner follows;
  - the number of simulated days and the new cards per day;
  - the desired retention used for scheduling;
  - the rating distributions.

  There are three profiles:
  - `default`: the ts-fsrs default parameters;
  - `forgetful`: initial stabilities halved, retention 0.85;
  - `strong`: initial stabilities doubled, retention 0.92.

- **Randomness.** All of it comes from one mulberry32 generator per profile, seeded with the
  profile seed. There is no `Math.random()`.
- **Each day:**
  1. Every due card, in creation order, is reviewed. Recall is drawn from the forgetting curve
     `R(t, S)` of the true parameters. Success picks Hard, Good or Easy from the profile's
     distribution. Failure is Again.
  2. Then `newPerDay` new cards get their first answer, drawn from the profile's first-answer
     distribution.
- **Memory state.** Every answer updates the state with ts-fsrs `next_state`; same-day answers
  use the short-term formula.
- **Scheduling.**
  - Again: the card is due the next day. Its next entry is learning (revlog type 0) if it
    never passed, else relearning (type 2), and a lapse is counted.
  - Otherwise: the card is due after the FSRS interval for the desired retention, without fuzz.
- **Revlog.**
  - `id` = 2024-01-01T08:00Z plus the day plus a per-day sequence in seconds, so ids are unique
    and ordered.
  - `ease` = the rating.
  - `ivl` and `lastIvl` are in days.
  - `factor` = the shifted difficulty (AS-009).
  - `time` is 3–15 s.
- **Cards.** Card records hold the final type, queue, due day, interval and counts. They have no
  `fsrs` field: computing it is what `fsrs.computeStates` (TC-157) does.
