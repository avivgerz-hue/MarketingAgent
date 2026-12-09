# Edits

Generated from `packages/project/src/edits` by `node scripts/sync-edits-doc.mjs`. Do not edit by hand.

`marketingagent edit "<request>"` turns a plain request into concrete changes to `video.json`. It is the
fast path for changing a finished film: it changes **only what was asked**, proves it, records a version and
tells you which generated files are now out of date. Editing `video.json` by hand still works and is
recorded as a version too.

```
marketingagent edit "make it punchier" --dry-run    # see the exact changes first
marketingagent edit "make it punchier"              # apply, saved as a version
marketingagent edit "switch to Retro Synthwave and make it vertical" --render
marketingagent edit --list                          # every request
marketingagent versions                             # history, one line each
marketingagent diff 2 3                             # fields, scenes and a side by side sheet
marketingagent restore 2                            # bring a version back (as a new one)
```

## How a request is read

- Words are matched to the entries below. Several requests in one sentence are split at "and", "then", commas and
  semicolons (never inside quotes): "switch to retro synthwave and make it vertical" is two edits, applied in order.
- A request nothing matches is **refused with the closest requests**, never guessed at.
- Put exact copy in quotes: `edit 'new CTA "Start your free trial"'`.
- Scene names work where a scene is meant: `give the intro 2 more seconds`, `remove scene 3`, `trim the last scene by 1 second`.

## The change guard

After every edit the tool compiles the film before and after and compares the content hash of every scene.
A scene the request was not meant to change must keep its hash, and the edit is **refused** (nothing is written)
when one moves. So a sound edit leaves every picture byte for byte the same and re-renders nothing, a new
call to action re-renders one scene, and a look change (a pack, a pace, bigger text) re-renders all of them. The
result lists the scenes whose pictures change; `render` reuses every other clip from the cache.

## After an edit

`edit` prints `now run:` with the generated files that are out of date, in order. Voice changes need
`voice`, `retime`, `snap`, then `music`, `sfx`, `captions`, `mix`. Sound only edits need `music`, `sfx` or `mix`.
Then `check`, `render --draft`, `sheet`, `critique` and look, as for any film. `edit --render` renders the draft for you
and says how many clips came from the cache.

## Versions

Every state of `video.json` is a version: a snapshot and the patch from the one before (JSON Patch operations).
`versions` lists them with a plain summary ("scene cta (2 changes); audio music (1 change)"), `diff a b` shows the changed
fields, the scenes edited, the scenes whose pictures look different and a side by side sheet of those scenes
(`--no-sheet` skips the pictures), `restore v` writes an old version back as a new one. History is never rewritten.
Restoring changes `video.json` only: generated audio is not versioned, so rerun what `edit` would list.

## Everything it understands

### Pace and length

| Say | What changes |
| --- | --- |
| "faster voice"<br>"speed up the voice"<br>"make the narration faster" | Raises the voice speed by 10 percent (to a limit of 1.3). |
| "slower voice"<br>"slow down the narration"<br>"make the voiceover slower" | Lowers the voice speed by 10 percent (to a limit of 0.7). |
| "add more pauses"<br>"give it more breathing room"<br>"tighter pauses between lines" | Adds 0.2 s of silence between voice lines, or takes 0.15 s out for a tighter read. |
| "give the intro 2 more seconds"<br>"trim the last scene by 1 second"<br>"add 1.5 seconds to scene 2" | Gives one named scene N more seconds, or takes N off. Only that scene changes. |
| "make it 5 seconds shorter"<br>"shorter by 4 seconds"<br>"cut 3 seconds"<br>"trim 6 seconds" | Takes N seconds off the film. Unvoiced: trims scenes in proportion, never below 1.4 s. Voiced: speeds the voice and shortens the gaps, then asks you to rerun voice and retime. |
| "make it 3 seconds longer"<br>"longer by two seconds"<br>"add 4 seconds" | Adds N seconds to the last scene, the end card hold. The voice and every other scene stay as they are. |
| "use 60 fps"<br>"make it 24 fps"<br>"smoother motion at 60fps" | Sets the master frame rate: 24 for a filmic look, 30 standard, 60 for smooth motion. |
| "make it punchier"<br>"punch it up"<br>"snappier" | Shorter and sharper motion, tighter staggers, a harder ease, 10 percent shorter scenes (unvoiced films), faster and busier music, one step more sound effects, a slightly faster voice. |
| "make it calmer"<br>"more relaxed"<br>"chill it out" | Longer, softer motion, wider staggers, less overshoot, 20 percent longer scenes (unvoiced films), calmer and slower music, one step fewer sound effects, a slightly slower voice, a steady camera. |
| "make it slower"<br>"slow it down"<br>"slow down the pace" | Everything takes 20 percent longer: motion, scenes (unvoiced films) and the voice. Nothing else about the look or sound changes. |
| "make it faster"<br>"speed it up"<br>"quicker" | Everything takes about 15 percent less time: motion, scenes (unvoiced films) and the voice. Nothing else changes. |
| "try another take"<br>"give me a different variation"<br>"reroll the randomness" | Changes the seed, so everything random (particles, jitter, shake, blinks, music variation) takes a different but still deterministic path. |

### Tone

| Say | What changes |
| --- | --- |
| "make it more playful"<br>"more fun"<br>"make it more whimsical" | Bouncier motion (overshoot 0.35, a back ease), looser staggers, rounder shapes, playful music, more sound effects, a slightly brighter voice. |
| "make it feel more premium"<br>"more luxurious"<br>"more upscale and refined" | No overshoot, slower and smoother motion, tighter display type, squarer corners, a touch of grain and vignette, minimal music, fewer sound effects, a slower voice. |
| "make it more serious"<br>"less jokey, more professional"<br>"more sober" | No bounce, calm easing, slightly slower motion, emotional piano music, fewer sound effects. |
| "make it more dramatic"<br>"more cinematic"<br>"add some drama" | A 2.39 letterbox, grain, a deeper vignette, bloom, a faint handheld camera, a harder ease, tense building music. |
| "make it more minimal"<br>"strip it back"<br>"cleaner and simpler" | Removes texture, ground patterns, grain, glow, flare, aberration, light leaks and weave; flat surfaces; fewer sound effects. |

### Type

| Say | What changes |
| --- | --- |
| "bolder type"<br>"make the text bolder"<br>"use a lighter font weight" | Moves the weight of the display and text fonts by 200 and 100 (heavier for bolder, lighter for lighter), within what the font supports. |
| "bigger text"<br>"make the text larger"<br>"increase the font size" | Multiplies every type role by 1.15. |
| "smaller text"<br>"make the text smaller"<br>"decrease the font size" | Multiplies every type role by 0.88. |

### Color

| Say | What changes |
| --- | --- |
| "make the accent blue"<br>"use #ff5500 as the accent color"<br>"change the accent colour to coral" | Sets the accent color to a named color or a hex value. Everything that uses the accent follows. |
| "more contrast"<br>"increase the contrast"<br>"make the text pop more" | Pushes the ink to white (dark packs) or near black (light packs), deepens the ground and lifts the muted color toward the ink. |
| "less contrast"<br>"soften the contrast"<br>"make it softer" | Eases the ink and muted colors 12 and 10 percent toward the ground. |
| "more colorful"<br>"more saturated"<br>"less colorful"<br>"desaturate it a bit" | Moves the grade's saturation by 25 percent up or down, in the master finishing pass. |
| "make it warmer"<br>"cooler look"<br>"a warmer grade" | Moves the grade's warmth by 0.3 toward warm or cool, in the master finishing pass. |
| "make the background darker"<br>"darker"<br>"a brighter background"<br>"lighter background" | Moves the ground, lift and surface colors 40 percent toward black (darker) or white (brighter), then fixes the ink if the contrast fell under 7:1. |

### Style packs

| Say | What changes |
| --- | --- |
| "reset the style"<br>"undo my styling"<br>"back to the pack's own look" | Removes every style override and mix, so the film wears its pack exactly as designed. |
| "use the type of editorial serif"<br>"take the colors from retro synthwave"<br>"motion from swiss minimal"<br>"use the sound of terminal code" | Takes one part of the look (type, color, motion, shape, finish, audio, captions) from another pack and leaves the rest. |
| "switch to Retro Synthwave"<br>"change the style to swiss minimal"<br>"restyle it as playful cartoon"<br>"make it look like terminal code" | Changes the pack. Pack specific overrides and mixes are dropped; a faster or bigger feel you asked for earlier carries over as a ratio. Sound settings that were the old pack's defaults follow the new pack. |

### Shape and delivery

| Say | What changes |
| --- | --- |
| "add a progress bar"<br>"remove the progress bar"<br>"no progress bar" | Turns the thin progress bar across the film on or off. |
| "make it a social cut"<br>"optimise for social media"<br>"make it a short for socials" | Vertical 9:16 with a progress bar in the social safe area and captions on, for short feeds. |
| "also make a vertical version"<br>"add a square version too"<br>"also deliver square" | Adds a shape to what the film is delivered in, keeping the ones it has. |
| "make it vertical"<br>"turn it into a 9:16"<br>"for TikTok and Reels"<br>"portrait please" | Delivers 9:16 (1080 by 1920) instead of the current shapes. The scenes are not edited: the layout solver re-flows them. |
| "make it square"<br>"1:1 please"<br>"square for Instagram" | Delivers 1:1 (1080 by 1080). |
| "make it horizontal"<br>"back to widescreen"<br>"16:9 please"<br>"landscape" | Delivers 16:9 (1920 by 1080). |

### Sound

| Say | What changes |
| --- | --- |
| "louder voice"<br>"make the voiceover louder"<br>"I can't hear the narration" | Lifts the voice over the music: the music ducks 3 dB more under speech and sits 2 dB lower. |
| "quieter voice"<br>"turn the voice down"<br>"the narration is too loud" | Lets the music through: ducking is 3 dB lighter and the music sits 2 dB higher. |
| "use a male voice"<br>"change the voice to af_nova"<br>"the narrator should be male"<br>"different voice" | Picks another voice: a voice id (af_heart, am_michael, bf_emma), or male or female. |
| "faster music"<br>"slower music"<br>"speed up the music" | Raises or lowers the music tempo by 12 percent. |
| "make the music build"<br>"keep the music steady"<br>"music should peak early"<br>"make the music build and drop" | Sets the energy curve: build, steady, calm, arc or peak-early. |
| "louder music"<br>"turn the music up"<br>"I want more music" | Raises the music level by 3 dB and eases the ducking by 2 dB. |
| "quieter music"<br>"turn the music down"<br>"less music" | Lowers the music level by 3 dB. |
| "remove the music"<br>"no music"<br>"take the music out" | Removes the music block, so the film is voice and effects only. |
| "add music"<br>"put some music on it"<br>"it needs a soundtrack" | Adds a music block with the pack's own mood, ready for the music command. |
| "change the music mood to lo-fi"<br>"make the music more upbeat"<br>"music: something tense"<br>"use epic music"<br>"swap the soundtrack for chiptune" | Sets the music mood: corporate-uplifting, warm-acoustic, cinematic-tension, lo-fi, synthwave, playful, minimal-tech, emotional-piano, cinematic-hybrid, minimal-techno, chiptune or playful-pizzicato. Plain words work: upbeat, tense, chill, retro, sad, epic, 8-bit. |
| "more sound effects"<br>"fewer sfx"<br>"no sound effects"<br>"add more whooshes" | Moves the sound effect density one step (off, sparse, normal, rich), or off. |
| "make it louder overall"<br>"overall quieter"<br>"raise the master loudness" | Moves the master loudness target by 2 LU louder or quieter (limits -20 and -9 LUFS). |

### Captions

| Say | What changes |
| --- | --- |
| "put captions at the top"<br>"captions in the center"<br>"captions at the bottom" | Moves the captions to the upper area, the center or the lower third. |
| "karaoke captions"<br>"use static captions"<br>"highlight each word" | Switches between word-by-word highlight (karaoke) and static captions. |
| "add captions"<br>"turn off the captions"<br>"remove subtitles" | Turns burned in captions on or off. |

### Words

| Say | What changes |
| --- | --- |
| "replace "Orbit" with "Nova""<br>"rename Orbit to Nova" | Replaces one piece of copy with another across every scene, the voice lines and the title (not ids or settings). Say it in quotes: replace "Orbit" with "Nova". |
| "new CTA: Try it free"<br>"change the call to action to "Start your trial""<br>"make the CTA say Get early access" | Rewrites the button or action line of the closing scene (a cta template's action, a cta card's button, or a layer named cta). |
| "change the title to "Meet Orbit""<br>"new headline: Plan less, do more"<br>"make the title say Hello" | Rewrites the headline of the first scene. |
| "less text"<br>"use fewer words on screen"<br>"cut the small print"<br>"reduce the copy" | Drops the optional supporting lines (sub, body, eyebrow, caption, tagline and the like) from template scenes where the template still validates, and small supporting text layers from hand built scenes. Headlines stay. |

### Camera and transitions

| Say | What changes |
| --- | --- |
| "use hard cuts"<br>"softer transitions"<br>"more dynamic transitions"<br>"use dissolves" | Changes the type of every transition that exists: cuts, soft (dissolve), dynamic (whip pan) or the pack's own. Transitions that are not there are not added, so the timing does not move. |
| "lock the camera"<br>"steady camera"<br>"less camera movement"<br>"no camera shake" | Locks the camera: removes every camera move and the handheld shake. |
| "more camera movement"<br>"add camera motion"<br>"make the camera move more" | Adds a faint handheld shake and a slow 4 percent push in over each scene that has no camera moves yet. |

### Finish (grain, glow, bars)

| Say | What changes |
| --- | --- |
| "add letterbox bars"<br>"make it widescreen cinematic bars"<br>"remove the letterbox" | Puts the picture in a 2.39 widescreen window with bars, or removes the bars. The layout stays inside the window. |
| "add a glow"<br>"add some bloom"<br>"lens flare please"<br>"remove the glow" | Adds bloom (a soft glow around bright areas) and an anamorphic flare, or takes them away. |
| "add film grain"<br>"more grain"<br>"less grain"<br>"remove the grain" | More grain (0.18, within the pack's limit), or less (halved), or none. |
| "add a vignette"<br>"stronger vignette"<br>"remove the vignette" | A deeper vignette (+0.2), a lighter one (halved) or none. |

### Structure

| Say | What changes |
| --- | --- |
| "cut the intro"<br>"remove the last scene"<br>"delete scene 2"<br>"drop the opener" | Removes one scene (named by id, or first or last) and closes the gap by moving later fixed start times up. It refuses when another scene's timing points at it, and when it would leave one scene. |
| "set the poster frame to 4 seconds"<br>"use the frame at 6.5s as the thumbnail" | Sets the time of the poster and thumbnail frame. |

## When it cannot

Ask for the nearest thing, or edit `video.json` directly (`references/video-json.md`). Do not repeat a refused request:
each refusal says why (a voiced film's length follows its words, a hand built scene has no call to action to rewrite).