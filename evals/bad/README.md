# The bad film museum

36 deliberately broken films. Each one is wrong in one specific way, and `marketingagent critique` must say so with the scene, the element, the frame and the fix. A test (`evals/test/museum.test.ts`) enforces that.

```bash
node evals/bad/make.mjs                  # rewrite these folders from the source
pnpm ma critique evals/bad/<id> --json   # look at one
```

A case folder holds `video.json`, `case.json` (what must be reported), and sometimes `setup.mjs` (makes audio with FFmpeg) or extra files. The stage says what the check needs: `plan` reads the animation plans only, `pixels` renders a draft and measures it, `audio` measures the mix.

| Film | Must report | Stage | What is wrong |
| --- | --- | --- | --- |
| `wall-of-text` | `wall-of-text` | plan | Forty words in one block. Nobody reads a paragraph in eight seconds. |
| `too-fast` | `hold-too-short` | plan | Nine words flash for two seconds each. The reading time rule needs twice as long. |
| `everything-linear` | `linear-easing` | plan | Three entrances use linear easing, so they glide like a conveyor belt. |
| `everything-at-once` | `simultaneous-starts` | plan | Nine shapes pop in on frame 15 with no stagger. |
| `dead-air` | `dead-air` | plan | A title lands and then nothing moves for six seconds. |
| `nothing-new` | `nothing-new` | plan | Everything arrives in the first second, then a slow push holds it: it moves, but there is nothing new to see. |
| `too-busy` | `too-busy` | plan | Nine different layers move together in a calm pack. |
| `missing-exit` | `missing-exit` | plan | Three five-word lines pile up on screen and none of them exits. |
| `overlapping-tweens` | `overlapping-tweens` | plan | A pop and a bump both scale the same circle at 0.5 s. The render would fail; check says so first. |
| `long-straight-move` | `long-straight-move` | plan | Playful Cartoon moves on arcs, but this block slides 60 percent of the frame width in a straight line. |
| `slow-exit` | `exit-slower-than-entrance` | plan | A line arrives in 0.4 s and leaves in 1.4 s, so the scene drags as it ends. |
| `direction-clash` | `direction-inconsistency` | plan | One line slides left while another slides right in the same scene. |
| `focal-conflict` | `focal-conflict` | plan | Two headlines land together, so the eye has no leader. |
| `off-beat-cuts` | `off-beat-cut` | plan | At 120 bpm a beat falls every 0.5 s. These cuts land 70 ms late, in a genre that cuts on the beat. |
| `energy-mismatch` | `energy-curve-mismatch` | plan | The music builds, but every move happens in the first two seconds of a twenty second film. |
| `no-hook` | `no-hook` | plan | The first words arrive after a second and a half of nothing. |
| `repeated-copy` | `repeated-copy` | plan | A film padded to length by showing one line in scene after scene. |
| `accent-overload` | `accent-overload` | plan | Four of five words are in the accent color, so the accent points at nothing. |
| `text-over-media` | `text-over-media` | plan | A headline laid straight over a busy product screen, with no plate between them. |
| `missing-cta` | `missing-cta` | plan | A product launch that ends without telling the viewer what to do. |
| `too-many-fonts` | `too-many-fonts` | plan | All three font slots of the pack are used on one screen. A pack cannot offer a fourth, so this is a note rather than a failure. |
| `too-many-colors` | `too-many-colors` | plan | Six different hex colors are written into the layers, none from the palette. |
| `orphan-word` | `orphan-word` | plan | The last line holds one short word, set apart from the rest. |
| `transition-mismatch` | `transition-speed-mismatch` | plan | One transition lasts 0.25 s and the next 1.2 s. |
| `logo-too-small` | `logo-too-small` | plan | The logo sits in a single grid cell of a 16:9 frame. |
| `text-in-caption-band` | `caption-collision` | plan | A headline sits on rows 10 to 12, where the burned in captions appear. |
| `unsafe-9x16` | `platform-ui` | plan | On a 9:16 short, a statement hugs the right edge where TikTok's buttons sit. |
| `low-contrast` | `low-contrast` | pixels | Mid grey text on a slightly lighter grey ground: about 1.3 to 1. |
| `clipped-text` | `clipped-text` | pixels | A camera pan pushes the headline off the left edge of the frame. |
| `black-frames` | `black-frame` | pixels | The ground is pure black and the words arrive late, so a second of nothing is on screen. |
| `frozen-frames` | `frozen-frame` | pixels | Eight seconds with no motion and no camera: the video looks frozen. |
| `flicker` | `flicker` | pixels | A full frame shape toggles its opacity every other frame. |
| `banding` | `banding` | pixels | A dark background image is a gradient with only 16 levels and no dithering, so it shows steps. |
| `hold-too-short` | `hold-too-short` | plan | Ten words hold still for only 1.4 s, but they need about 6 s to be read twice. |
| `music-drowns-voice` | `music-drowns-voice` | audio | The voice stem is 18 dB under the music while it speaks. |
| `silent-gap` | `silent-gap` | audio | The mix goes silent for four seconds in the middle of the film. |
