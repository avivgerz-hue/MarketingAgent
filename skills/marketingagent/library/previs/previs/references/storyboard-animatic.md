# Storyboards, animatics and shot lists

## Beat sheet
| # | Beat | Feeling | Duration |
|---|---|---|---|
| 1 | Desert road at dawn, silence | Anticipation | 3 s |

## Storyboard panel
Frame with aspect ratio drawn; arrows for subject and camera moves; shot ID (S010, S020 — gaps leave
room to insert S015); lens; duration; audio cue.

## Animatic
- Stills (sketches, viewport grabs, blockout renders) timed to the audio.
- Temp music and sound effects early — rhythm drives cuts.
- Review at full speed; cut ruthlessly; only then build final shots.
- `scripts/animatic_builder.py` builds a sequencer timeline from images and durations.

## Shot-list CSV (used by `scripts/shot_list_markers.py`)
```
shot,seconds,camera,lens_mm,move,description
S010,3.0,CAM_S010,24,crane up,Desert road reveal at dawn
S020,2.5,CAM_S020,85,static,Headlight detail
```
- Keep IDs stable; durations in seconds; camera names match objects in the scene.
- Total runtime check against the platform (e.g. ≤90 s for a Reel story).

## Previs levels
1. Pitch-vis: mood and a few key frames.
2. Previs: blocking cameras and timing.
3. Techvis: real lens, distances, rigs (what a real crew or engine needs).
4. Postvis: rough comps for editorial.
