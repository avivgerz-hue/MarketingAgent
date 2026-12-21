# Real material: demos, screenshots, brand, logo, repository

Use the user's own thing instead of a stand in. Each command below is **authoring time and opt in**:
it runs only when you call it, `render` never touches the network, and a local folder needs no
network at all. Say so when you use one on a URL.

| The user has | Run | You get |
| --- | --- | --- |
| A web app (URL, localhost, a built folder) | `capture <url|folder> --flow flow.yaml` | Hi-res shots, element boxes, typing frames, scroll pages and a manifest; then a `demo` scene |
| A screen recording or any video | `clip <video> --out assets/clips/x --trim-idle --auto-zoom` | Numbered frames and a `clip` layer with camera moves on the action |
| Screenshots | `screens ./shots/*.png` | A `screens-demo` scene; you write the hotspots |
| A website or brand folder | `brand --from <url|folder>` | `brand.json` and a custom style pack |
| A logo (SVG, PNG, JPG, WebP) | `logo <file>` | A 5 s sting with the sonic logo and a 2 s outro |
| A repository (folder or public GitHub address) | `repo <path|url>` | A 30 s film and a 15 s 9:16 short to edit |
| A release process | `init-action` | A GitHub Actions workflow that attaches a film to each release |

## A screen recording

The user records themself using the product with any screen recorder, at 1600x900 or larger, then:

```bash
marketingagent clip recording.mp4 --out assets/clips/demo --trim-idle --auto-zoom
```

- `--trim-idle` cuts stretches where nothing changes (loading, reading, thinking) down to 0.4 s.
- `--auto-zoom` looks at where the picture changes and writes camera moves: in on typing and menus, out
  for a new page or action all over the screen.
- Paste the printed layer into a scene, add `"window": true`, and give the scene `count / fps` seconds or
  more. One short title above the window is enough.
- **Look at the frames** (`sheet`, or the draft): a zoom can miss when a blinking cursor, a video or a
  toast changes at the same time. Fix the region or delete the move in `zooms`.
- A recording is not blurred for you, unlike `capture`. Look for emails, names, keys and other people's
  data before it goes in a film, and tell the user what you saw.

## capture and demo

```yaml
# flow.yaml
name: fieldnotes
viewport: { width: 1600, height: 800 }
steps:
  - goto: /
  - click: "#new-note"
    label: Start a note      # the callout the film shows
    name: new
  - type: "#title"
    text: Launch checklist   # typed into the real field, frame by frame
  - scroll: ".insights"      # a full page shot; the film scrolls smoothly
redact: [".account-email"]   # blurred in every shot
```

`marketingagent capture ./site --flow flow.yaml` writes `assets/capture/<name>/` with a `manifest.json`.
The capture opens a fresh profile (no cookies, no logins). Emails, phone numbers and key shaped strings
in the page are blurred on their own, and the command **prints how many were blurred where**: tell the
user. `blur: { auto: false }` turns that off, `blur: { allow: ["demo@example.com"] }` leaves chosen
strings alone, `redact` blurs elements you name.

```json
{ "id": "demo", "template": "demo",
  "params": { "capture": "assets/capture/fieldnotes/manifest.json", "device": "browser",
              "url": "fieldnotes.app", "pace": "brisk" } }
```

The scene has no `duration`: the plan sets it (about 1.8 s a step). `marketingagent demo plan` lists when
each step lands in film time; **write the voice lines to those times**, one beat ahead of the cursor.
Open `critique`'s strips and attention map for every demo scene. What the lint enforces: the cursor
never jumps, zoom never exceeds the pack's maximum, a zoom in holds 0.6 s or more, every action stays
visible long enough to read, typed text is readable at its zoom.

On 9:16 the device sits above the caption band, so it is about half the frame high. For a bigger device
set `"captions": "upper"` in the scene params **and** `captions.position` to `upper` in video.json: the
captions go to the top and the device fills the lower part. `check` reports `caption-collision` if the two
disagree. `examples/demo-app/short` is a finished 15 s example (phone screenshots from `flow-phone.yaml`
and `screens`), `examples/demo-app/film` the 30 s 16:9 one.

Known limits: a page with sticky chrome moves it when the film scrolls; a live filtered list updates
only at the swap after typing; callout chips can land on a field (move them with `overrides`).

## screens

`marketingagent screens ./shots/*.png` guesses the device from the aspect ratio (tall and narrow is a
phone), copies the shots to `assets/screens/` and adds a `screens-demo` scene. **Open every image** and
write its hotspots in `video.json`: `x, y, w, h` as shares of the image (0 to 1), a `label`, and
`action` (`tap` or `click`). The film taps each hotspot, zooms on it and moves to the next screen.

## brand

`marketingagent brand --from https://example.com` (or a folder with a site, a logo and a CSS file)
reads colors, fonts, logo, tagline and tone, writes `brand.json` and a pack under `styles/` that is
the nearest built-in pack in the brand's colors with every contrast pair fixed. Check
`styles validate <id>`, set `style.pack` to it, and open a `preview` before you commit to it. Fonts are
mapped to the closest bundled open family; say which ones in the delivery.

## logo

`marketingagent logo logo.svg [--text Name] [--tagline "..."]` picks the reveal: line art draws on, three
or more separate pieces assemble, one simple shape morphs out of a circle, a gradient or an intricate mark
takes a light sweep, overlapping shapes and wordmarks mask in. The command prints the choice and the
reason; override with `--style`. A PNG, JPG or WebP can only be masked or lit (**bitmaps are not traced**).
The sting puts the logo on a downbeat with the sonic logo on the hit: run `sfx`, `mix`, then look at the
sheet. `--sting 0` or `--outro 0` leaves either out.

## repo

```bash
marketingagent repo ./my-project --dir my-film           # or a public GitHub address
cd my-film && marketingagent check                       # the film; ./short is the 9:16 cut
```

It reads the README, manifest, license, changelog, tags, git history, pictures and code, writes
`brief.md`, `concepts.json` (three scaffolded concepts, the picked one filled in) and `repo.json`
(every fact it used), and two projects. Nothing is invented: a star count or a terminal session the
repository never showed is left out. It does not run the repository's code unless you pass
`--help-cmd "node bin/tool.js --help"`; use that to show a real help screen.

**It is a first draft. Do all of this before you render:**
1. Read `repo.json` and the printed "Left out" lines. If the README is thin, say so to the user.
2. Rewrite the voice lines in `video.json` (the draft's lines are the tagline cut to fit). A hook of at
   most 7 words, one idea a scene. Run `check` and `copy` after.
3. If a picture was refused (too wide for a device frame) or there is a web page, consider `capture`.
4. Then the normal sound and render steps for both projects, and `critique` both.

`--no-made-with` leaves out the closing "Made with" card (default on for repository films). `--no-voice`
writes no script. The pack comes from the concept; `--pack` overrides it.

## init-action and the badge

`marketingagent init-action` writes `.github/workflows/marketingagent-release.yml`. On a `v*` tag it
builds this tool at `--ref` (pin a tag), runs `repo . --no-voice`, renders both aspects and attaches
two mp4 files to the release. No secrets (only the run's own token). Silent, because the voice model
is a 350 MB download. About 10 minutes a run (the renders alone took 416 s on 4 cores).

`marketingagent badge` writes a local SVG and prints the README snippet. `badge --end-card` adds a
2.5 s "Made with" scene to a film, `--remove-end-card` takes it off. **Off by default for client work.**
