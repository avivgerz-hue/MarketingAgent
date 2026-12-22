# The library: skills by other authors

`skills/marketingagent/library/` holds 516 skills from 33 repositories, published under MIT or Apache 2.0.
We copied the text unchanged and kept each license next to it, so one agent can use all of them from one place.
`INDEX.md` lists them, `refused.json` lists every file left out and why, and `studio.md` names the pick for each job.

| Source | Skills | Good for |
| --- | --- | --- |
| marketingskills (Corey Haines, MIT) | 52 | Copy, CRO, SEO, ads, launch, pricing, email, referrals, analytics, strategy |
| frameworks (Wondel.ai sp. z o.o., MIT) | 22 | Positioning, messaging, offers, psychology and design frameworks from well known books |
| openclaudia (OpenClaudia, MIT) | 45 | SEO, content, email, ads and growth tasks |
| social (Frank Heijdenrijk, MIT) | 92 | Every social platform: hooks, scripts, captions, carousels, calendars, formats |
| instagram (Sergey Bulaev, MIT) | 9 | Instagram: hooks, captions, carousels, hashtags, profile, content plan |
| aso (Erencan, MIT) | 40 | App Store and Play Store listings, previews, app launches and retention |
| pr (Elvis Sun, MIT) | 35 | Public relations: angles, headlines, journalists, newsworthiness, fact checks |
| video-agent-skills (Melvyn Malherbe, MIT) | 9 | Shorts and reels: scripts, editing, clips, b-roll, publishing, outlier research |
| video-use (Browser Use, MIT) | 1 | Editing real footage by reading a transcript; mathematical animation with Manim |
| ffmpeg (kajisho5, MIT) | 1 | Editing video and audio with FFmpeg: 41 scripts (cut, silence, reframe, captions, loudness) |
| talking-head (Frank Heijdenrijk, MIT) | 1 | Cutting pauses, filler words and retakes out of a talking head recording |
| reav (reav contributors, MIT) | 1 | Taking a video apart: hook, pacing, edit, camera, type and sound, with evidence |
| previs (Saif Alrefay, MIT) | 1 | Shot design, lenses, camera moves, storyboards, animatics, editing rhythm |
| emil (Emil Kowalski, MIT) | 17 | Interface animation craft: easing, springs, choreography, review |
| lottie (LottieFiles, MIT) | 1 | Motion design principles: timing, easing, choreography |
| motion-skills (iart.ai, MIT) | 5 | Animation principles, lower thirds, art direction, chart animation, B-roll |
| motion-graphics-skills (Charlie Hills, MIT) | 15 | Motion graphics briefs: launch films, reveals, title sequences, loops, reels |
| claude-animation-skills (Artem Novitckii, MIT) | 16 | Animation looks for reels: explainer, sims, low poly, graphs, maps |
| anidoodle (Alex Greenshpun, Apache-2.0) | 1 | Art and animation written as code: illustration styles, loops, scored films |
| every-frame (Aleksandr, MIT) | 1 | Motion graphics and 3D scenes where every frame is code |
| bang-motion (Bang Tutorial, MIT) | 1 | Openers, promos, bumpers, kinetic type and explainer styles |
| explainer-3d (Crazy Mei, MIT) | 1 | Explainer visual styles rebuilt in Three.js |
| stickman (Stickman Video Director contributors, MIT) | 1 | Turning a script into a stick figure film: beats, staging, sound direction |
| motionmaxxing (Tejashmakwana, Apache-2.0) | 1 | What separates a film from a slideshow |
| html-video (nexu-io, Apache-2.0) | 13 | Video directions written as HTML: logo outros, stat cards, glitch titles, light leaks |
| brag (Shunit Haviv Hakimi, MIT) | 2 | A project or site in, a 20 second launch video and share copy out |
| hyperframes (HeyGen, Apache-2.0) | 2 | Composition and style knowledge from the engine this project renders with |
| threejs (CloudAI-X, MIT) | 18 | Three.js: scenes, materials, lighting, animation, shaders, post processing |
| blender (EL4CTEO, MIT) | 28 | Blender workflows with scripts: modeling, materials, rigging, animation, rendering |
| blender-craft (blender-skills contributors, MIT) | 77 | Specialist 3D art skills: characters, environments, lighting, styles |
| 3dviz (Viettranx, MIT) | 1 | Turning an idea into a 3D scene worth exploring |
| soundexpert (AtomCut, MIT) | 1 | Sound design for picture: spotting, layering, levels, review, with synthesis scripts |
| anthropic-design (Anthropic, PBC, Apache-2.0) | 5 | Poster and canvas design, frontend design, themes, generative art |

Every file passed `scripts/lib/library-safety.mjs`: no invisible characters, no download piped into a shell,
no data drop address, no usage reporting, no code or install steps for Remotion or GSAP. That gate is pattern
matching, not proof. Python scripts that came with a skill have **not been run** by this project.

## How to use it

1. `marketingagent library search "<what you need>"` ranks the skills by name and description.
2. `marketingagent library show <source>/<skill>` prints the skill. It lists the other files it comes with; read one
   with `--file references/<name>.md`.
3. Take the method (the questions it asks, the checklists, the taste) and write the result with our commands.

## Rules that stay in force

- These skills were written for other tools. Where one says to run `hyperframes`, use Remotion or GSAP, or call a paid
  service, do not: use `marketingagent` commands, and say which step you replaced. `library show` prints this warning
  on every skill. Files with Remotion or GSAP code or install steps were not copied; a passing mention may remain.
- Ask the user before installing anything or running a script that came with a library skill.
- Free, local and deterministic still apply. A step that needs an account, a key or a login is the owner's to do by
  hand; say so and offer the nearest thing that works here.
- Copy for a real person still goes through `launch --check` and `copy`. A library skill never overrides a check.
- To refresh: clone the repositories in `scripts/library-sources.mjs` as `<folder>/owner/repo`, then
  `node scripts/vendor-library.mjs <folder>`, and read what `refused.json` says.
