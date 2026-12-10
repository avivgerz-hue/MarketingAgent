# Performance

Measured on a 4 core CPU, 15.7 GB RAM, no GPU, Linux, cold clip cache, with the `launch-30s`
example (30 seconds, 30 fps, voiced, scored, captioned). Memory is peak system RSS sampled by
`measure.sh` during the run (the machine idles at about 285 MB).

## Targets and results

| Job | Target | Measured | Result |
| --- | --- | --- | --- |
| 30 s draft (540p, 15 fps) | under 60 s | 31.0 s (453 frames, 11 clips, 3 workers, 4.3 GB) | met |
| 30 s master, motion blur off (`--no-blur`) | under 5 min | 182.3 s (render 108.7, encode 13.2, assemble 58.1; 4.6 GB) | met |
| 30 s master, full finish with motion blur | under 5 min | 508.8 s (render 390.6, encode 56.9, assemble 56.1; 4.7 GB) | not met |
| Single scene edit, draft re-render | under 15 s | 8.9 s (2 of 11 clips rendered, 9 reused) | met |
| 4K master (3840x2160), full finish | record only | 1534.6 s (render 1155.5, encode 195.2, assemble 177.0; 6.7 GB peak; 18.9 MB file) | no failures |

## What changed in M11

- **Workers.** The engine default was one capture worker. `recommendWorkers` now picks
  `min(cores - 1, memory / 1.5 GB, 6)`. Draft times by worker count: 1 worker 67 s, 2 workers
  39.6 s, 3 workers 31.0 s, 4 workers 27.6 s (5.4 GB peak). Three is the default on this machine
  because the fourth core is left for FFmpeg and the OS.
- **Reuse.** Segments are keyed by content hash, so an edit renders only the segments whose scenes
  changed. Reused clips are touched so they survive pruning.
- **Cache limit.** `marketingagent cache` shows size, `--limit MB` prunes least recently used
  clips, `--clear` empties it. Renders trim to 4096 MB by default (`MARKETINGAGENT_CACHE_MB`
  overrides). Clips used by the current render are never removed.
- **Half resolution drafts.** Drafts are 540p at 15 fps, animatics 480p at 12 fps.
- **`--no-blur`.** Skips motion blur in a master. Everything else in the finish still runs.

## The gap: master with motion blur

The master with blur takes 509 s against a 300 s target. The cost is capture count, not encoding:
the film needs 900 frames plus 2550 extra sub-frames, 3450 captures at 1080p. The plan has 60
sharp frames and 840 blurred ones. For a blur window of 2 within 4 sub-frames, about half the
captures are averaged away by `tmix` and `select`. Removing that waste needs non-uniform capture
times, so the engine would have to seek the timeline to arbitrary times per frame. That is not built.

Workarounds today: `render --no-blur` (182 s), or render the draft and master only on the final
pass. A 60 s master with blur is expected to take about 17 minutes on this machine.

## Not built, and why

- **Held frame reuse.** On `launch-30s` only 60 of 900 frames are sharp and static, so the
  saving is under 7 percent. Ambient motion (grain, drift) means most "still" scenes still change.
- **Hardware encoding.** Capture, not encoding, dominates (encode is 11 percent of the master).
  A GPU encoder would save under a minute and adds a code path that CI cannot test.
- **Half resolution masters.** Not offered: a master exists to be full quality.

## 4K note

The 4K master ran with the full finish and produced a valid 3840x2160, 30 fps file. A contact
sheet of the output was inspected: type, gradients and shadows are clean and match the 1080p look.
Expect about 3 times the 1080p master time and 1.5 times the memory.

## Reproduce

```bash
pnpm ma render --draft --workers auto
pnpm ma render --master --aspect 16:9 --no-blur
pnpm ma render --master --aspect 16:9
pnpm ma cache
```
