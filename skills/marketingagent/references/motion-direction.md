# Motion direction: decide how the film moves before you animate

A film that moves in one voice reads as confident. A film where every scene moves differently reads as noise.
Decide the language once, then let the engine apply it. Most of the choices below are already made by the
style pack's motion vector (`marketingagent styles show <pack>`: energy, bounce, precision, weight, rhythm),
so the main decision is the pack. This page is the thinking around that, and what to check.

## 1. The motion language (pick one of each, write it in one line)

| Choice | What to decide | Where it lives |
| --- | --- | --- |
| Easing family | soft and eased, snappy, or springy | the pack; never `linear` (`linear-easing` fails it) |
| Base timing | one entrance length and one exit length, exit about 65 percent of the entrance | animation `duration`; `exit-slower-than-entrance` checks |
| Transition family | two transitions at most, the same speed | the pack's list; `transition-off-style`, `transition-speed-mismatch` |
| Stagger rhythm | one gap (0.04 to 0.08 s) for every group | `stagger`; `simultaneous-starts` checks |
| Intensity | calm, steady or kinetic | the pack and `energy` in the concept |

Write it down before building: "snappy, 0.4 s in, 0.26 s out, push and dissolve only, 0.06 s stagger, kinetic."
Then audit each scene against that line, not against taste.

## 2. Who moves: hero, support, texture

Rank every element in a scene, then animate down the list and stop early.

| Tier | Moves how | In this engine |
| --- | --- | --- |
| Hero (one per scene) | boldest, slowest, lands on the beat | mark it `"focus": true`; `focal-conflict` fails two heroes entering together |
| Support | smaller and faster, never competes | enters about 0.4 s after the hero lands |
| Texture | barely moves: drift, grain, glow | the background and the pack's seeded idle drift; `shimmer` and `too-busy` guard it |

If two things fight for the eye in one frame, demote one. `attention.png` from `critique` shows where the eye
is pulled; open it.

## 3. Restraint: what not to animate

- Do not move everything at once. Hold one anchor so the eye has a home.
- Do not stack a wipe, a spin and a fade on one change. One transition per cut.
- Do not animate text while it is being read (`hold-too-short` protects the reading time).
- Do not add overshoot to serious content (finance, health, legal). Pick a precise pack, not a bouncy one.
- One wow moment per film. A second cancels the first (`pacing-peak-misplaced` looks for the peak).
- Silence and stillness are pacing. A deliberate stillness says `"hold": true`; never use it to hide a finding.

## 4. Rhythm across the film

Map energy before timing single moves: quiet open, build, one peak, settled end card. Cut on the beat in genres
that cut on it (`snap`, `off-beat-cut`). A film that never changes gear fails `pacing-flat`.

## 5. Avoid the generated look

The tell-tale film: a dark navy ground, a blue or purple accent with a glow, one small diagram in the middle,
a sentence under it, a step number in a corner. To avoid it:

- Choose the ground and accent from the subject, not from habit. Pick the pack by tone (`intake` does), and
  look at `styles` before keeping the default.
- The subject fills the frame: use the layout grid, not a small centered box. If a still shows more empty ground
  than subject, give it more grid cells or push the camera in.
- No step numbers, chapter tags or progress bars. The player already shows progress.
- About six words on screen per beat, set large, next to the action.
- What has arrived keeps working while the next thing enters, and an element becomes the start of the next scene
  (continuity across cuts, `animation.md`).

## 6. The audit (run before sign-off)

1. `marketingagent critique`, then open `strips/`, `graphs/`, `attention.png` and `timeline.png`.
2. Same easing family on comparable moves? Durations in one family? One transition family?
3. One hero per scene? Stagger identical across grouped reveals?
4. Does every move carry meaning? If not, hold it still.
5. Any `no`: fix the direction first, then polish.

Sources: informed by the motion-direction and animation-principles skills in iart-ai/motion-skills (MIT,
Copyright 2026 iart.ai) and the chart-animation skill's look rules. The text here is our own and every rule
named above exists in this tool.
