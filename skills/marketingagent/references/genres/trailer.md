# Trailer and title sequence

A 30 to 90 second trailer built the way film trailers are built, for a fictional or real product, game or film.
Use with `marketingagent genres show trailer` and `genres plan trailer --duration 45`.

## How a professional approaches it

A trailer is sound design with pictures. The cuts follow the hits, the cards are short and slam in, the shots get
shorter as it builds, there is one breath of near silence before the reveal, and the title arrives lit.

## Structure

Default 45 s (allowed 30, 45, 60, 90). Under thirty seconds, drop the title sequence.

| Beat | Purpose | Template |
| --- | --- | --- |
| Cold open | An atmosphere, no title, at most one quiet line | `trailer-cold-open` |
| Title sequence | Opening credits that cut on the music | `title-name-cards` |
| Build (and breath) | Cards on slam cuts, getting shorter | `trailer-card` |
| Title | The name in extruded 3D, lit by a sweep of light | `trailer-title-3d` |
| Stinger | One last hit: a date or a promise | `trailer-stinger` |
| End card | End crawl or a last card | `credits-crawl`, `trailer-stinger` |

## Craft rules

- Cards are three to six words and are read at three words a second plus the slam. Never shorten a card for
  rhythm: `hold-too-short` is the check.
- Cuts land on hits (`markers.hits`, `snap`). Put a quiet moment of at least 0.3 s before a slam:
  `slam-no-silence` measures it in the mix. The `music` cues `breakdown`, `drop` and `sting` are read from the film.
- The look is `cinematic-dark`, optionally with `style.overrides.finish.letterbox: 2.39` for a wide frame. Text
  stays inside the window. Bloom, flare and weave are master only.
- 3D (`scene3d`) is for the title and the cold open. Measure it: `render --draft` first, and set `quality` to `low`
  while you work. A CPU renders a 45 s trailer; see `references/status.md` for the time on the reference machine.
- Credits are data. `title-name-cards` takes `cards` (a `role` and `names`), `over` (`dark` or `3d`), an `image`
  from the project to play under the type, and `each` (seconds per card). Or give `file`: a `credits.json` in the
  project, `{ "schema": 1, "cards": [...], "crawl": [...] }`, read by both `title-name-cards` (its `cards`) and `credits-crawl` (its `crawl`), so the opening
  and the end crawl share one list. `credits-crawl` rises through the frame at a steady pace.
- Voiceover: rare. If used, one line, low, early. Sound effects: `rich`. Captions: off.
