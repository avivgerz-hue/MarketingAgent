# R2 stills

Before and after contact sheets for the two packs that had the lowest mean MA Score after R1, from the same brief
(`vertical-short-fernly` for retro synthwave, `vertical-short-northwind` for neo brutalist). The sheets are draft quality
(480 px wide frames). The reasoning is in `docs/DECISIONS.md` (D123 to D127).

| Pack | Before | After | What changed |
| --- | --- | --- | --- |
| Retro synthwave | `pack-retro-synthwave-before.png` | `pack-retro-synthwave-after.png` | The light sweep peaks at 120 percent brightness instead of 140, so a headline is no longer blown out to white. Solid accent cards draw the perspective floor, so hook and loop cards keep the pack's identity. |
| Neo brutalist | `pack-neo-brutalist-before.png` | `pack-neo-brutalist-after.png` | `beat-card` content sits lower in the frame. The lower half of a card is still empty; a taller composition is the next step. |

No per technique still strips: a breath, tidy exit or eased camera move is a small change in time, and a still frame
at matching times showed no difference (the statement scene already carries its own bump). The three techniques are
covered by unit tests in `packages/compiler/test/techniques.test.ts` and by the eval scores in `docs/PROGRESS.md`.
