# FSRS-6 optimiser — quality and runtime on DS-04 (IU-039, AS-007, TC-240)

Question (AS-007): can a parameter optimiser written in TypeScript, without WebAssembly, fit
FSRS-6 parameters well enough and fast enough to run in the app's worker, mobile included?

## Method

- Code: `src/domain/scheduler/fsrs/optimize/`. The training set has one item per card, ordered
  by card id. It contains the answers (ease 1–4, type 0–3) and the day deltas from the
  collection's day boundary. A reset starts a new history. The loss is computed on every answer
  with a delta of at least 1 day after the first.
- The forward pass uses the FSRS-6 formulas of ts-fsrs 5.4.2 with short-term terms. TC-249 checks
  that it equals `FSRSAlgorithm.next_state`.
- The gradient comes from dual numbers (forward mode, 21 tangents). TC-249 checks it against
  central finite differences.
- Training:
  - Pretraining fits w0–w3 by golden-section search on the second answer of each card (at least
    30 samples per first rating; the result is kept non-decreasing).
  - Then 5 epochs of Adam (β 0.9 / 0.999). Batches hold at least 512 predicted reviews, in a
    seeded shuffle of the cards.
  - Learning rate 0.01 with cosine annealing. Parameters are clamped to the FSRS-6 bounds after
    every step.
- Learning rate: 0.04, the FSRS reference rate, overshot after pretraining. Its first epochs were
  worse than the pretrained start on every profile. 0.01 converged smoothly. Losses after epochs
  1–5 (2026-12-19):

  | Profile   | 0.04                                   | 0.01                                   |
  | --------- | -------------------------------------- | -------------------------------------- |
  | default   | 0.34049 / 0.33992 / 0.33950 / … 0.33913 | 0.33936 / 0.33926 / 0.33918 / … 0.33911 |
  | forgetful | 0.44232 / 0.43993 / 0.44057 / … 0.43957 | 0.44004 / 0.44001 / 0.43974 / … 0.43974 |
  | strong    | 0.29077 / 0.28799 / 0.28788 / … 0.28790 | 0.28815 / 0.28794 / 0.28788 / … 0.28787 |

- Data: DS-04 from `simulateProfile`, the committed generator (checksums in
  tests/fixtures/ds04/summary.json).

## Quality (TC-240)

Mean log loss on each profile's own reviews:

| Profile   | Reviews in the loss | Defaults | Generating parameters | Optimised |
| --------- | ------------------: | -------: | --------------------: | --------: |
| default   |              13 935 |  0.33920 |               0.33920 |   0.33911 |
| forgetful |              15 532 |  0.44228 |               0.43996 |   0.43974 |
| strong    |              11 872 |  0.29138 |               0.28813 |   0.28787 |

- Tolerance: TC-240 accepts an optimised loss up to the generating parameters' loss + 0.002. All
  three profiles end below the generating loss, because the fit is to a finite sample.
- For 'forgetful' and 'strong', TC-240 also requires a loss strictly below the defaults' loss.
- For 'default', the generating parameters are the defaults, so TC-240 requires the defaults'
  loss + 0.002 instead.

## Runtime

Node 24 (V8, the engine of Chromium), Linux container, Intel Xeon 2.1 GHz, one thread, 5 epochs
including pretraining, measured 2026-12-19:

| Profile   | Revlog entries | Reviews | Batches | Time  | ms per 1 000 reviews |
| --------- | -------------: | ------: | ------: | ----: | -------------------: |
| default   |         16 635 |  13 935 |     140 | 5.0 s |                  358 |
| forgetful |         18 532 |  15 532 |     155 | 5.6 s |                  363 |
| strong    |         14 872 |  11 872 |     120 | 3.9 s |                  327 |

- Runtime grows linearly with the reviews. 100 000 reviews take about 36 s on this machine.
- Phones are typically 2–4 times slower in single-thread JavaScript, so 100 000 reviews take about
  1–2.5 minutes on a phone. The job runs in the worker in about 1 000 batches. It reports progress
  after each batch, can be cancelled between any two, and keeps the UI responsive.
- TC-240 runs the full optimisation of each profile against fake-indexeddb in Vitest, in 4–6 s per
  profile.
- TC-250 runs it twice in Chromium on about 2 300 cards of one DS-02 preset.
- Firefox and WebKit run TC-250 in CI only and record no times.
- Not measured: a real phone. Run TC-250 or the options screen on a device to record one.

## Verdict

AS-007 holds for the release:

- The optimised loss beats the defaults on every profile where they differ and meets the
  tolerance on all three.
- The runtime is acceptable for an occasional, cancellable background job.

Computing the parameter-only terms (decay, factor, e^w8, D0, the same-day factors) once per pass
instead of once per review took about 40 % off the runtime. Further speed-ups, if phones need
them: reverse-mode gradients, or sparse tangents (most of the 21 tangents are zero early in a
card's history).
