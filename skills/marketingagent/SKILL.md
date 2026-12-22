---
name: marketingagent
description: The all in one creative studio for marketing, video, animation, motion graphics, 3D, voice, sound and editing, locally and for free. Makes finished animated films (product launches, app demos, explainers, kinetic type, vertical shorts, data stories, logo stings, code walkthroughs) with a local voice, designed sound, music and captions; edits real recordings by their words (transcribe, cut, caption, crop to vertical); writes launch posts and weekly plans; and carries a searchable library of over 500 permissively licensed skills for strategy, copy, social, story, motion, 3D, design, editing and sound. Use for any marketing, video, animation, 3D, voiceover, sound or editing task. It does not generate live action or photoreal footage. It checks and looks at its own work before delivering.
---

# MarketingAgent

A creative studio on your own machine: marketing, motion, 3D, voice, sound and editing. Free, with no API
keys, no accounts and no network at render time. It makes animated and designed video, and it edits real
recordings the user gives it. It never generates live-action or photoreal footage.

**Start here by the kind of job:**

| The user wants | Go to |
| --- | --- |
| A film or animation | "The first five minutes" below |
| A change to a film that exists | step 12 below, `edit` |
| Their own recording edited | `transcribe`, then `cut` (`references/editing.md`); `clip` for screen recordings |
| Words, strategy, a launch, posts, a goal | `references/studio.md`, Strategy and Marketing |
| 3D, design, sound or anything else | `references/studio.md`: the pick to read and the command to run |

**Running it:** if `marketingagent` is not on your PATH, use `node <repository>/packages/cli/bin/marketingagent.mjs`
wherever this file says `marketingagent`. Every command takes `--json`, never asks a question, and exits 0 (ok),
1 (problem reported) or 2 (bad use). Project commands run inside the project folder (or take it as an argument).

## The first five minutes: a decision tree

1. **Is the machine ready?** `marketingagent doctor`. Any `[fail]`: run `marketingagent doctor --fix` (it installs FFmpeg,
   a browser and pnpm with the system package manager, never Node, never asks for a password) and look again; what it
   cannot do it lists with the exact line to run. If `marketingagent` is not found at all, the tool is not installed:
   `references/install.md`.
   Sound is checked separately: `marketingagent doctor --audio` says whether the voice model is installed
   (`doctor --install-models` fetches it once, 350 MB). A silent film needs none of it.
2. **What is the product?** If there is no `marketing-context.json` here or above, run `marketingagent context init "<product>"`,
   fill it from the user and the README, and `context check` it (`references/director.md`, section 1b).
   One file serves every film for the product.
3. **Is there a skill for this already?** `marketingagent library search "<what you need>"` searches over 500 skills by other
   authors that ship with this one (marketing, social, story, motion, 3D, design, editing, sound), each under its own
   license; `references/studio.md` names the best one for each job. Read the best match with `library show <source>/<skill>`
   before writing anything the user will see. Use the thinking, do the work with our commands (`references/library.md`).
4. **What did the user ask for?** Run `marketingagent intake "<their brief>"`. It says what the brief
   already answers (a length, a platform, a tone, a name are taken as asked) and lists at most three
   questions, each with the default it will use.
   - The user said "just make it", or is not there to answer: do not ask. Say the `justMakeIt` line in one
     sentence ("Making a 30 s launch film for X, 16:9 and 9:16, soft-gradient-saas, voice af_heart.") and go on.
   - Otherwise ask only the questions it lists, all at once, defaults shown, and go on with the defaults
     if the answer is "whatever".
5. **Does the user have real material?** A web app or URL, screenshots, a website to take the brand from,
   a logo, a repository: use it instead of a stand in. `references/real-material.md` has the command for
   each (`capture`, `screens`, `brand --from`, `logo`, `repo`). They are authoring time and opt in: say
   what you are about to open or fetch, and tell the user what a capture blurred.
6. **Is it something this tool does?** Check the list under "Not built yet" below. If not, say so in
   one line and offer the nearest thing that works. Never fake it with hand written HTML.
7. **Which genre?** `intake` names one. Read `references/genres/<genre>.md` and run
   `marketingagent genres plan <genre> --duration <s>` for the beat list with times.
8. **Is the idea decided?** If you cannot say the hook, the metaphor and why this angle, it is not.
   Go to "Decide" before touching `video.json`. A film with no idea is a slideshow with a voice.

## The workflow

**Decide** (read `references/director.md` first, it has good and bad examples)
1. `marketingagent concepts "<brief>"` writes `concepts.json`: three directions (problem first,
   then a scroll stopper built from story formats for feed genres, then transformation; `--n 4` adds bold
   claim) with real structure from the genre playbook. **You write** each one's title,
   logline, hook (at most 7 words, readable in 1.5 s), visual metaphor, and every scene's copy and spoken line.
   The scaffold starts every scene on another product's example copy: replace **every** param it lists under
   `write.keys` (`marketingagent templates show <id>` gives each param's limits; `marketingagent icons <word>` finds a valid icon name). Edit `concepts.json` directly.
   The hook text must be the first scene's headline or the start of its `line`.
   `marketingagent concepts --check` builds each concept and refuses it until the three are real, different
   and compile.
2. `marketingagent storyboard` draws one board: 6 to 9 captioned keyframes per concept, in each concept's real
   pack. Open `storyboard.png` and look. Choose with the board, give the user the choice if they are there, and
   write one line on why the winner won.
3. `marketingagent concepts --pick <id> --dir my-film` writes the project and its `video.json`. Then
   `cd my-film`: every command after this one runs inside the project.

**Build**
4. Fill and refine `video.json`. Scenes come from templates (`templates list`, `templates show <id>`);
   `references/templates.md`, `video-json.md` and `layout.md` say how. App demos need real screenshots or a
   capture first (`references/app-demo.md`, `references/real-material.md`); `marketingagent demo plan`
   gives the times to write the voice to. A repository gets `marketingagent repo` first, then you rewrite it. Use `"preset": "auto"` and `"type": "auto"` so the pack's own motion applies.
5. For the hook (or any scene you doubt): `marketingagent variants hook --n 4`, open the strip, pick with your
   eyes and the numbers, `variants hook --apply v3`.

**Sound** (skip for a silent film; `references/audio.md`)
6. In this order, and again in this order after any change to the words or the timing: `voice`, `retime [--to <seconds>]` (scenes follow the spoken lines; `--to` makes the film
   the length the user asked for, or says why it cannot), `music`, `snap`, `sfx`, `captions`, `mix`.
   Each reads its settings from `video.json`. `music` picks its tempo from the cut times, so `retime` first. `music` hears the film: it picks a tempo so the cuts land on beats,
   builds into the reveal, drops on it, thins under dense speech, stings on a `logo` hit and resolves on the
   last frame. `sfx` places a sound on every beat of motion and proves each peak lands on its picture.
7. You cannot listen. `marketingagent inspect audio/mix.wav --out review/mix.png` and open the picture.

**Goals** (when the owner wants a result, not just a film: "get 100 customers"; `references/goal.md`)
`marketingagent goal init "<what it counts>" --target <n> --by <date>`, then every week `goal next` and do what it says:
record the count and what each post got (`goal bet results`), judge old bets, then `goal week --add` ranks what
worked and writes a day by day `week.md` with at most two bets open at once. The owner posts; you prepare drafts. Before planning bets run `marketingagent research "<topic>"` (public sources, no keys; posts from X or
LinkedIn come in only if the owner pastes them with `--paste`; the search words are sent to those sites, so tell the owner). Results go back into the context learnings.

**Launch** (after the film is rendered; `references/marketing/launch.md`, `social.md`)
1. `marketingagent launch "<product>" --for x,hackernews,"any place" --link <url>` writes `launch.json`: for each
   place the slots (post, title, comment, subject), their character limits, link rules and a thumbnail
   command. Known places have real shapes (`launch --list`: X, Threads, Hacker News, Reddit, LinkedIn,
   Product Hunt, TikTok, Instagram, YouTube, Bluesky, Mastodon, Facebook, email, Discord or Slack). **Any other
   name works** and gets a generic place; its limit is a guess, so check the place yourself.
2. **You write** three hooks and every slot, different words per place, from `marketing-context.json`.
   Facts only: put every number you state in `--fact` or the context's `proof`.
3. `marketingagent launch --check` refuses limits, a missing or forbidden link, hype words, asks for votes,
   emoji on plain places, too many hashtags, an avoided word, identical text in two places; it warns on a number
   that is not a known fact. Then `launch --export` writes `launch.md` to copy from, and the `thumbnail` command
   of each place makes its still. It writes drafts: **never post for the user**.

**Check, look, fix** (`references/critique.md`)
8. `marketingagent check --aspect all`: fit, overlap, reading time, caption collisions, copy craft and pacing.
   Fix every error. A `hold-too-short` warning means too many words for the time: cut words, do not stretch
   the voice. Zero warnings is the goal, not a gate, for a first draft.
9. `marketingagent render --animatic` (a fast look at timing and the beat), then `render --draft --aspect all`.
10. `marketingagent critique --aspect all`: findings with scene, element, frame and fix, plus the pictures.
    Open `sheet.png`, `timeline.png` and `audio.png` first, then the `strips/` and `graphs/` of every scene a
    finding names, then `attention.png`; before delivering, **every image**. Score
    the rubric in `critique.json` with frame numbers, run `critique --verify`, fix the lowest scores, repeat
    up to three times. The bar is zero errors and a rubric average of 8.5.
11. `marketingagent render --master --aspect all` (minutes; look at drafts first), then `export` what is needed.
    A 30 second master takes about 8 minutes on 4 cores with motion blur and about 3 without (`render --no-blur`).
    Renders use several workers on their own. `marketingagent cache` shows the clip cache and `--limit MB` trims it.
    Measurements: docs/PERFORMANCE.md.

**Change a finished film** (`references/edits.md`)
12. For ANY change to a film that already exists, start with `marketingagent edit "<request>" --dry-run`, even for a
    small copy or title change (`meta.title` is only the file name, the words on screen are in the scenes). Edit
    `video.json` by hand only when `edit` refuses. Do not rewrite `video.json` for a request like "punchier", "calmer", "switch to <pack>", "make it vertical",
    "shorter by 5 seconds", "new CTA". Run `marketingagent edit "<request>" --dry-run`, read the changes, then run it
    without `--dry-run`. It refuses what it cannot do, proves unchanged scenes keep their hash, saves a version and
    lists the generated files that are now stale (rerun them in the order of step 6). Then `check`, `render --draft`,
    `sheet`, look. `versions`, `diff a b` and `restore v` are the undo.

**Deliver** (the whole message, in this order)
- The video files (and the concept board when there was a choice).
- One line on the choices made: the concept and why it won, the pack, the voice, the music mood.
- What the measurements say, in numbers: loudness, true peak, sync, critique errors. Never "it sounds good".
- What you looked at. Open the contact sheet of EVERY aspect you deliver (16:9, 9:16, 1:1) and `audio.png` before you
  say a film is done. If you did not open something, do not claim it, and do not deliver that aspect as checked.
- Three specific follow ups that work today, for example "a 15 second cut for TikTok", "the same film in
  paper-cutout", "swap the reveal for variant 3". Not "let me know if you want changes".

## Commands you will use

```bash
marketingagent doctor --audio                         # the machine, and whether the voice model is installed
marketingagent intake "<brief>"                       # at most 3 questions, defaults, the just-make-it line
marketingagent concepts "<brief>"                     # three directions to fill in; then check them
marketingagent storyboard                             # the concept board; then pick one into a project
marketingagent genres plan product-launch --duration 30
marketingagent capture ./site --flow flow.yaml        # a web app, driven and photographed; then demo plan
marketingagent screens ./shots/*.png                  # a demo from screenshots; write the hotspots
marketingagent clip recording.mp4 --out assets/clips/demo --trim-idle --auto-zoom  # a screen recording
marketingagent transcribe talk.mp4 --out talk.json    # the words and their times, then edit by them
marketingagent cut talk.mp4 --transcript talk.json --out short.mp4 --fillers --aspect 9:16 --captions neo-brutalist
marketingagent tighten talk.mp4 --out talk-tight.mp4  # pauses only, no speech model
marketingagent brand --from https://example.com       # palette, fonts, logo, tone, a style pack
marketingagent logo logo.svg                          # the reveal that fits the file, a sting and an outro
marketingagent repo ./project                         # a 30 s film and a 15 s short from a repository
marketingagent templates show hero-title
marketingagent variants hook --n 4                    # best of N for one scene; apply keeps one
marketingagent voice                                  # then: retime, music, snap, sfx, captions, mix
marketingagent retime --to 30
marketingagent music
marketingagent snap
marketingagent sfx
marketingagent captions --aspect all
marketingagent mix
marketingagent inspect audio/mix.wav --out review/mix.png
marketingagent check --aspect all
marketingagent render --animatic
marketingagent render --draft --aspect all
marketingagent critique --aspect all
marketingagent render --master --aspect all
marketingagent export --format mp4
marketingagent edit "make it punchier" --dry-run      # change a finished film: only what was asked changes
marketingagent versions                               # every state of video.json; diff a b, restore v
```
Every other command, and every option, is in `references/commands.md`.
Run commands inside the project, or pass the folder. `--help` on any command lists its options.
Render output is `renders/<aspect>/<id>-<mode>.mp4`; it carries `audio/mix.wav` and burned in captions when they exist.

## Rules you must follow

- Never use GSAP, Remotion, CDN scripts, remote fonts or any network request. Never add a dependency
  without the license check in the repository's `AGENTS.md`. Never commit video files.
- Never put pixel sizes in `video.json`: layout is grid cells, frames and anchors.
- Never ignore a `check` error. Do not set `layout.overlap` unless the overlap is the design.
- Set `meta.genre`: critique judges pace, beats and calls to action against it.
- `"hold": true` only when the stillness is the point, never to silence a warning.
- Leave the caption band free (rows 10 to 12 on 16:9, rows 9 to 12 in the social frame on 9:16).
- Never say a film is good, clean or fast until `critique` has zero errors and you opened every image it
  wrote. Never say you opened an image you did not. Cite frames for every rubric score under 9.
- Never say a mix sounds good. Say what the measurements and the spectrogram show.
- Do not claim a feature works if "Not built yet" or `references/status.md` says it does not.
- Write for people: concrete nouns and numbers, no filler, no em dashes (`copy` and `check` lint it). With
  captions on, big text must not repeat the spoken line: show the key word or the number.
- Without real screenshots a device shows a generic interface; pick the `screen` (dashboard, list, chat) that
  suits the product and say in the delivery that the screen is a stand in.

## Not built yet (say so plainly, offer the nearest thing)

Edits as versions ("punchier"), Lottie, transparent background video (alpha WebM or ProRes) and lower thirds or other overlays for an editor, a library of more than six characters or side-view animation of
them (they face the camera), languages other than English, singing or cloned voices, Rough.js
sketching, video clips with their sound (the `clip` component plays up to 600 JPEG frames, silent), tracing a bitmap logo into vectors,
logging in to an app to capture it (a capture starts from a fresh, logged out profile), GPU voice and music (written, **not tested on real hardware**). The full table of what works is `references/status.md`.

## References (read only what the step needs)

| When | Read |
| --- | --- |
| Deciding the idea, writing the words, choosing by looking | `references/director.md` |
| Which skill and command for any job: strategy, marketing, story, motion, 3D, voice, sound, editing, design | `references/studio.md` |
| A specialist task not in the studio table | `marketingagent library search "<words>"`, then `library show` (`references/library.md`) |
| A goal (100 customers, 1,000 users), bets, the weekly loop | `references/goal.md` |
| Marketing: positioning, hooks, launch, social, ad creative, copy editing (short playbooks, load only the one you need) | `references/marketing/<name>.md` |
| Starting a genre | `references/genres/<genre>.md` (product-launch, app-demo, explainer, kinetic-type, vertical-short, data-story, logo-sting, code-walkthrough, trailer, comedy, invitation) |
| Building scenes (3D `scene3d`, `character`, `hand`, `party` are in components) | `references/templates.md`, `video-json.md`, `components.md`, `layout.md`, `animation.md` |
| Real app screenshots, a capture, a screen recording, a repository, a brand, a logo | `references/app-demo.md`, `references/real-material.md` |
| Choosing or mixing a look | `references/styles.md`, `taste-rules.md`, `design-principles.md` |
| How the film should move: the motion language, hero and support, restraint, the audit | `references/motion-direction.md` (then `animation.md` for the controls) |
| Voice, several speakers and lip sync, punchlines, music, sound effects, mix | `references/audio.md` |
| Judging and fixing a film | `references/critique.md` |
| Changing a finished film, versions, undo | `references/edits.md` |
| Installing, fixing the machine, other agents | `references/install.md` |
| Something failed | `references/troubleshooting.md` |
| Raw HTML compositions | `references/composition-format.md` |
| What works and what does not | `references/status.md` |
| Every command and option | `references/commands.md` |
