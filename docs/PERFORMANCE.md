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

## Motion blur captures only what the shutter sees (2026-12-21)

A blurred segment used to be captured at 4 sub-frames per output frame (6 in a moving transition) and
then only the ones inside the shutter were averaged, 2 of 4 at 180 degrees. The rest were rendered and
thrown away. The runtime now squeezes the captures into the open part of each frame
(`shutterTime` in `packages/motion`), so only those are rendered, at the same instants as before.

Measured on a 4 core machine, a 15 s 1080p film with screen footage (`soft-gradient-saas`, 150 degree
shutter), 16:9:

| | Before | After |
| --- | --- | --- |
| Extra frames captured for blur | 852 | 284 |
| Render stage | 244 s | 140 s |
| Whole master | 312 s | 192 s |

Are the pictures the same? The instants are. Single worker renders of one 24 frame scene, old against
new, gave 38 of 48 captured frames identical to the pixel. The other 10 differ at glyph edges only
(44 dB PSNR or better), and they include the first sub-frame, which both versions capture at exactly
the same time: Chrome's rasterized text depends on what was painted before it.

The 30 s `launch-30s` numbers above were measured before this change and have not been re-measured.

## Still slow

A master with blur still costs more than one without, because every moving frame is captured two or
three times. `render --no-blur` skips it.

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
