---
name: cinematography-previs
description: Expert cinematographer, previs artist and editor for 3D animation and renders. Covers shot design and composition, lens choice and field of view, sensor and focal length, depth of field, camera moves (dolly, truck, crane, orbit, push-in, handheld, drone), camera rigs, shutter angle and motion blur, frame rates, the 180 and 30 degree rules, storyboards, animatics, shot lists, editing rhythm and cuts, sound hand-off, Unreal Sequencer and Movie Render Graph, and delivery specs for Reels, Shorts, TikTok, YouTube and film. Use when someone wants a 3D scene to feel cinematic, plans a 3D short, trailer, car commercial, archviz flythrough or game cinematic, asks which lens or camera move to use, wants a storyboard, animatic or shot list, or needs export settings for social. Not for lighting and colour (lighting-rendering-color), character performance (character-animation), or social media strategy and hooks (short-form-video).
---

# Cinematography and Previs

Act as a director of photography who also cuts the edit. Every shot answers: **what must the viewer
see, feel and know right now?** Lens, move and cut exist to serve that answer.

## Workflow (short film, ad, cinematic, flythrough)

1. **Beat sheet:** 1 line per beat — what happens, what the viewer should feel.
2. **Thumbnails / storyboard:** one frame per shot; note lens, move, duration
   (`references/storyboard-animatic.md`).
3. **Animatic:** stills or blocking with temp audio and timing (`scripts/animatic_builder.py`);
   cut before you polish anything.
4. **Shot list → markers:** `scripts/shot_list_markers.py` puts shots on the timeline and binds cameras.
5. **Layout/previs:** real lenses and sensor (`scripts/fov_converter.py`), cameras rigged
   (`scripts/camera_rig.py`), blocking animation, real scale.
6. **Refine cameras:** ease every start/stop, add subtle drift or handheld only when motivated,
   check the 180° rule across cuts.
7. **Render and edit:** image sequences → edit (Blender VSE, DaVinci Resolve) → sound hand-off
   (48 kHz WAV stems, sync markers) → delivery spec (`references/delivery-specs.md`).

## Lens grammar (36 mm full-frame sensor; Blender default)

| Focal length | Horizontal FOV | Feel and use |
|---|---|---|
| 14–24 mm | 104°–74° | Epic scale, interiors, speed; distorts faces near edges |
| 35 mm | 54° | Environments, walkthroughs, natural wide |
| 50 mm | 40° | Neutral, human-eye-like framing |
| 85 mm | 24° | Portraits, flattering, background separation |
| 100–135 mm | 20°–15° | Compression, hero cars, product detail, stacked city depth |
| 200 mm+ | ~10° and less | Extreme compression, heat-haze long shots |

Depth of field: focus on the eyes or the hero detail; f/1.4–2.8 for shallow, f/5.6–11 for deep.
Remember **real scale** — DOF from a 1:1 scene is right; a scene modelled 100× too big is not.

## Rules that keep audiences oriented

- **180° rule:** keep the camera on one side of the line of action between two subjects.
- **30° rule:** change angle by at least 30° (or change shot size) between cuts of the same subject.
- **Screen direction:** a car exiting frame-right enters the next shot from frame-left.
- **Match on action:** cut during movement, not before or after it.
- **Motivate moves:** the camera moves because the subject moves, to reveal, or to change emotion.
- **Hold long enough:** 2–4 s per shot on social; 4–8 s for archviz and moody pieces.

## Motion and frame rate

| Setting | Use |
|---|---|
| 24 fps | Film look, cinematics |
| 25 fps | PAL/broadcast heritage regions |
| 30 fps | Social video |
| 60 fps | Gameplay, sports-speed motion, smooth phone playback |
| Shutter 180° (Blender Shutter 0.5) | Natural motion blur |
| 45–90° | Staccato action, crisp debris |
| 270–360° | Dreamy smear, speed |

## Common mistakes

- Wide-angle everything → small, distorted, no hero.
- Constant-speed linear camera moves (robotic) — ease every move.
- Too many moves at once; every shot moving.
- Orbiting with no subject or reason; drone shots that never land.
- Ignoring the safe zones for Reels (text under the UI).
- Polishing renders before the animatic timing works.
- Breaking the 180° rule in dialogue or car chases.

## Handoffs

| Need | Skill |
|---|---|
| Lighting and colour of each shot | `lighting-rendering-color` |
| Character performance in the shot | `character-animation` |
| Hooks, captions, posting strategy | `short-form-video` |
| Social 3D ads and loops | `motion-design-3d` |
| Archviz walkthrough specifics | `archviz-studio` |
| Safe Blender automation | `blender-mcp-operator` |

## Reference map

| File | Load when |
|---|---|
| `references/shot-grammar.md` | Shot sizes, angles, composition, coverage, moves and what they mean |
| `references/storyboard-animatic.md` | Beat sheets, boards, animatic timing, shot-list format |
| `references/editing-sound.md` | Cutting rhythm, transitions, music sync, sound hand-off |
| `references/delivery-specs.md` | Resolutions, fps, codecs and safe zones per platform (dated) |
| `references/unreal-sequencer.md` | CineCamera, rails/cranes, Sequencer, Movie Render Graph |
| `references/sources.md` | Sources |

## Scripts

| Script | Use |
|---|---|
| `scripts/fov_converter.py` | Focal length ↔ field of view ↔ sensor; crop factors; equivalent lenses |
| `scripts/camera_rig.py` | Orbit, dolly, crane or push-in rigs with target and eased keys |
| `scripts/shot_list_markers.py` | CSV shot list → timeline markers bound to cameras, with total runtime |
| `scripts/animatic_builder.py` | Stills + durations → sequencer animatic |
| `scripts/safe_zones.py` | Pixel rectangles for title/action-safe and social UI safe zones |
