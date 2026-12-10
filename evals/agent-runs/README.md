# Real agent runs

`node evals/agent-runs/run.mjs [--kind prompts|edits] [--only p01,e03] [--turns 150]` installs the
skill into a fresh project, runs the real `claude` CLI headless with one prompt, and judges the result
with our own tools (`check`, `versions`, renders on disk). One JSON file per case lands in `results/`.

The agent gets a scoped tool allowlist (our CLI, ffmpeg, python3, node, file tools), not a permission
bypass. It uses the user's own agent quota, so it is not part of CI.

## Result (M11)

| Set | Passed | Notes |
| --- | --- | --- |
| 10 one-line prompts (`p01` to `p10`) | 10 of 10 | 337 s to 1271 s each, 82 turns at most for a full film. No help beyond the intake defaults. |
| 10 edit requests (`e01` to `e10`) | 10 of 10 | 17 s to 65 s each. `e09` asks to remove music from a silent film, so the right answer is no change. |

"Passed" means: a project exists, `check` reports no errors, a render exists, and for edits a new
version was recorded (or, for `noop` cases, none was).

## What the runs found

| Finding | Where it was | Fix |
| --- | --- | --- |
| The agent changed `meta.title` by hand for "change the title", which is only a file name, and never tried `edit`. | `e03` | SKILL.md step 12 now says to start with `edit --dry-run` for any change to an existing film and names `meta.title` as not on screen. Rerun passed. |
| The agent was cut off by the turn limit at 61 turns. A full film needs 30 to 80 turns. | `p02` | Default cap raised to 150 in the harness. The skill is long because the pipeline has many steps. |
| The agent reports skipping looks it should take: it said it did not open the audio spectrogram or the 9:16 and 1:1 pictures, and did not fill in the rubric. | `p05` | SKILL.md "Deliver" now requires opening every delivered aspect and `audio.png`, and forbids claiming what was not opened. `p10` showed the same gap (it said it never opened a 9:16 frame). Not rerun yet. |
| Harness bugs: judged a project with `lint` (HTML only), looked only at the run folder, ignored a project made in a subfolder, and expected a change from an already silent film. | `p01`, `p04`, `p05`, `e09` | Fixed in `run.mjs`. `p01` and `p05` were first marked failed and judged again by hand (see the `note` field in their JSON). |

## Known limits

- The prompts were answered with intake defaults chosen by the agent. A person would answer some of those
  questions differently.
- Quality was not scored here. Several agents reported MA Scores between 76 and 94 from `critique` on
  draft renders. The eval suite is the quality gate, not this harness.
- Only Claude Code was driven. The installers for the other agents write to documented locations but were
  not run against live installs of those agents.
