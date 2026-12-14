# evals

Two things live here: a suite that scores films, and a museum of films that must be rejected.

```bash
pnpm eval                       # the quick subset: 8 briefs, about 10 minutes on 4 cores
pnpm eval --subset full         # all 48 briefs
pnpm eval --only tessera-ids    # named briefs, comma separated
pnpm eval:accept                # raise the baseline to this run (never over a regression)
pnpm eval:museum                # the bad film museum, as a test
```

## Briefs (`evals/briefs/`)

48 briefs: 40 one line briefs (eight genres by five fictional campaigns, each with its own shape, length and
style), 3 that start from real material (see below) and 5 single briefs for the other genres (comedy, invitation, title, trailer, whiteboard). A brief says what a finished film must have: its duration range, its aspect, its genre, and
`mustHave` (a hook, a call to action, a chart, a device, code, a logo). `evals/briefs/make.mjs`
writes them from the playbooks; the campaigns' copy is in `evals/lib/subjects.mjs`. The 8 briefs
with `"quick": true` are the CI subset.

There is no model in the loop. `evals/lib/build.mjs` stands in for an agent that follows the skill:
the genre's playbook plans the scenes, each beat takes the first template the builder knows, and
the campaign fills it. If a template or a playbook gets worse, the films it builds get worse, and
the score says so.

### Briefs from real material

`app-demo-fieldnotes` captures the sample app in `examples/demo-app` with its flow file and plays the
film in `examples/demo-app/film/video.json` (a `demo` scene). `repo-pocket` runs `repo` on the fixture
in `evals/fixtures/pocket` (our own small library, with a README, a license, a screenshot and a terminal
session). `repo-fieldnotes` runs `repo` on `examples/demo-app`, which also captures its page. They belong
to the full subset only: they open a browser before the animatic. The voice is dropped (the model is not
used here), so these briefs measure picture, copy, cuts and music, like the others.

## What a run does

For each brief: build `video.json`, make the music, snap cuts to the beat (genres that cut on the
beat), place sound effects, mix to -14 LUFS, `critique` with a 270p animatic render (the pictures are
not drawn), and compute the MA Score. Nothing needs a network or a GPU. Voice is not used (it needs a
350 MB model), so caption drift is not measured here; `examples/` covers it.

## The MA Score (0 to 100)

Objective measurements only. Every part is a number between 0 and 1; the score is the weighted
average of the parts that apply. A part that cannot be measured for a film (no captions means no
drift) is left out and the rest scale up.

| Part | Weight | Measured as | Full marks | Zero |
| --- | --- | --- | --- | --- |
| check | 10 | errors and warnings from the compiler (`check`) | none | one error costs half |
| lint | 25 | errors and warnings from motion, structure, pixel and audio lint | none | one error costs 0.3, a warning 0.05 |
| reading | 8 | the smallest hold time over the time needed to read twice | 1.3 or more | 0.8 or less |
| contrast | 10 | the lowest measured text contrast against the pixels behind it | 7:1 | 3:1 |
| motion | 15 | share of linear moves (35 percent), most elements starting on one frame (25), too many moving at once (20), still time (20) | all clean | all bad |
| energy | 7 | distance of the picture's energy curve from the genre's target | 0.3 or less | 0.8 or more |
| loudness | 8 | distance from -14 LUFS, and the true peak under -0.9 dBTP | within 0.5 LU | 3 LU away, or any peak over |
| captions | 5 | mean caption drift in milliseconds | 40 or less | 150 or more |
| cutsOnBeat | 7 | mean distance of scene cuts from a beat in milliseconds | 20 or less | 80 or more |
| speed | 5 | render seconds per second of film | 1.5 or less | 8 or more |

The weights are `SCORE_WEIGHTS` and the formulas are `scoreLines` in
`packages/critique/src/score.ts`.

## The ratchet

`evals/baseline.json` holds every brief's score and metrics. `pnpm eval` compares its run with it
and exits 1 when anything regressed beyond these tolerances (`TOLERANCES` in the same file):

| Metric | May get worse by |
| --- | --- |
| score | 1.0 point |
| lint errors, lint warnings, check errors, check warnings | 0 (no new findings) |
| minimum contrast | 0.3 |
| reading margin | 0.05 |
| energy distance | 0.03 |
| loudness error | 0.3 LU |
| caption drift | 15 ms |
| cut on beat error | 10 ms |
| render speed | 1.6 times (and never under 6 s per film second) |
| brief expectations missed | 0 |

`evals/test/ratchet.test.ts` tests the comparison, checks that the baseline is complete and that
every stored score still follows from its metrics, and, when a run has just written
`evals/results/latest.json`, fails if that run regressed. The baseline only moves up:
`pnpm eval:accept` refuses to run over a regression.

## The bad film museum (`evals/bad/`)

30 films that are each wrong in one way. A test makes `critique` look at every one and requires the
right rule, the right scene, the element, a frame number and a fix. See `evals/bad/README.md`.
