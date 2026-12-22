# Every command

The short list is in `SKILL.md`. This is all of them, with the options that matter. `marketingagent <command> --help` lists every option.

```bash
marketingagent context init ["<product>"] [--force]   # marketing-context.json
marketingagent context show | check | learn "<note>"
marketingagent intake "<brief>"
marketingagent research "<topic>" [--sources hackernews,github,reddit] [--limit 20] [--paste file.txt] [--out research.json]
marketingagent research --list
marketingagent goal init "<what it counts>" --target <n> --by <date>   # one number, a date, and the bets
marketingagent goal show | next | check | set <count>
marketingagent goal week [--channels a,b] [--add]           # rank what worked, plan seven days, write week.md
marketingagent goal bet add|start|results|end ...          # results takes --views --clicks --signups and add takes --channel --format
marketingagent launch "<product>" [--for x,hackernews,"any place"] [--link <url>] [--fact "<true fact>"] [--out launch.json]
marketingagent launch --check [launch.json]
marketingagent launch --export [launch.json] [--out launch.md]
marketingagent launch --list
marketingagent library [sources|list]
marketingagent library search "<words>" [--limit 8] [--dept marketing|strategy|social|story|motion|3d|design|edit|sound]
marketingagent library show <source>/<skill> [--file <path>]
marketingagent concepts "<brief>" [--n 3] [--out concepts.json]
marketingagent concepts --check [concepts.json]
marketingagent concepts --pick <id> [concepts.json] --dir my-film [--force]
marketingagent storyboard [concepts.json] [--concept id,id] [--aspect 16:9|9:16|1:1] [--out storyboard.png]
marketingagent variants [scene] [--n 4] [--seed 1] [--out variants.png] [--apply v3]
marketingagent retime [--lead 0.3] [--hold 2.6] [--to 30] [--dry-run]
marketingagent edit "make it punchier" [--dry-run] [--render] [--aspect 16:9|9:16|1:1]
marketingagent edit --list
marketingagent versions
marketingagent diff 2 3 [--no-sheet] [--out diff.png] [--aspect 16:9|9:16|1:1]
marketingagent restore 2
marketingagent cache [--limit 2048] [--clear]
marketingagent install-skill [--agent claude|codex|cursor|gemini|opencode|all] [--scope user|project] [--dir .] [--dry-run]
marketingagent copy [--aspect 16:9]
marketingagent icons [word]
marketingagent lexicon [--add Streakly --say "streak lee"] [--remove word] [--check]
marketingagent sfx [--auto|--classic] [--density sparse|normal|rich|off]
marketingagent init "My Film" --dir my-film
marketingagent animators list
marketingagent animators show scramble
marketingagent components
marketingagent components --sheet [--pack soft-gradient-saas] [--aspect 16:9|9:16|1:1] [--master] [--out sheet.png]
marketingagent genres list
marketingagent genres show product-launch
marketingagent genres plan vertical-short --duration 30
marketingagent genres validate
marketingagent templates list [--genre explainer]
marketingagent templates show chart
marketingagent templates example hero-title
marketingagent capture <url|folder> --flow flow.yaml [--name n] [--out dir]
marketingagent capture capture.json [--out captures]      # the older shot list, for app-shot
marketingagent screens <image...> [--device phone|tablet|browser|laptop|bleed] [--scene id] [--name title]
marketingagent demo plan [scene]
marketingagent brand --from <url|folder> [--name n] [--id pack] [--base pack]
marketingagent logo <logo.svg|png|jpg|webp> [--text n] [--tagline t] [--url u] [--style auto|stroke|assemble|mask|morph|sweep] [--sting 5] [--outro 2] [--colors file|ink]
marketingagent clip <video> --out assets/clips/<name> [--from s] [--to s] [--fps 30] [--width px] [--trim-idle] [--auto-zoom]   # real footage into frames for the clip component
marketingagent transcribe <video|audio> --out <t.json> [--lexicon file]   # the words of an English recording, with times
marketingagent cut <video|audio> --transcript <t.json> --out <file> [--keep L3,L7-L9] [--drop w12,L4,s1] [--fillers] [--max-pause 0.5] [--pad 0.12] [--aspect 9:16|1:1|16:9] [--focus 0.5,L3=0.2] [--punch 1.12] [--captions pack] [--title "Name|Role"] [--music file|--music-mood mood] [--loudness -14] [--dry-run]   # edit a recording by its words (references/editing.md)
marketingagent tighten <video|audio> --out <file> [--threshold -35] [--min-silence 0.6] [--pad 0.12] [--vertical] [--loudness -14] [--dry-run]   # cut the pauses from someone talking
marketingagent repo <folder|github-url> [--dir p] [--length 30] [--short-length 15] [--no-made-with] [--no-voice] [--pack id] [--help-cmd "cmd"] [--no-capture]
marketingagent init-action [--dir repo] [--ref tag] [--length 30] [--no-made-with] [--force]
marketingagent badge [--out file.svg] | badge --end-card | badge --remove-end-card
marketingagent safezones list
marketingagent safezones overlay frame.png --platform tiktok [--out frame.safe.png]
marketingagent voice [--list] [--voice af_heart] [--speed 1]
marketingagent music [--list] [--mood lo-fi] [--bpm 100] [--seed 3] [--provider auto|procedural|acestep]
marketingagent snap [--tolerance 0.15] [--dry-run]
marketingagent captions [--aspect 16:9|9:16|all]
marketingagent mix [--target social|streaming|broadcast|podcast] [--no-verify]
marketingagent inspect audio/mix.wav --out review/mix.png
marketingagent doctor --audio [--install-models [--speech]]
marketingagent styles list [--fonts]
marketingagent styles add <git-url|folder> [--force] [--dry-run]
marketingagent styles validate [pack]
marketingagent preview --styles swiss-minimal,cinematic-dark [--scene hook] [--at 2.5] [--master] [--motion 3] [--out sheet.png]
marketingagent brand logo.svg [--colors "#ff5a2c,#1f6feb"] [--pack swiss-minimal] [--apply]
marketingagent grid a.mp4 b.mp4 --labels A,B [--columns 2] [--title "One prompt"] [--size 1920x1080] [--out grid.mp4]
marketingagent check [--style cinematic-dark] [--aspect 9:16|all] [--browser] [--platform tiktok|reels|shorts|all]
marketingagent render [--style cinematic-dark] [--animatic|--draft|--master|--4k] [--no-finish] [--no-blur] [--aspect 16:9|9:16|1:1|all] [--fps 30] [--workers 3|auto] [--force] [--no-audio] [--output out.mp4]
marketingagent critique [--scene hook] [--aspect 16:9|9:16|1:1|all] [--no-render] [--no-images] [--animatic] [--platform tiktok|reels|shorts|all] [--verify]
marketingagent sheet [--aspect all] [--at 1.5,4,7] [--out sheet.png]
marketingagent still --at 3.2 [--aspect 9:16] [--master] [--out frame.png]
marketingagent export --format gif --aspect 16:9 [--max-mb 8] [--gif-width 640] [--gif-fps 15]
marketingagent frames out.mp4 --at 1,2,3 --sheet frames.png
marketingagent lint ./some-html-project
marketingagent render-html ./some-html-project -o out.mp4
marketingagent title-card --title "Acme" --tagline "Invoices without the chase" --render card.mp4
marketingagent snapshot ./some-html-project --at 0.5,2
```

- Run project commands inside the project folder, or pass the folder as the first argument.
- `render` defaults to `--draft`. Use `--master` for delivery and `--workers 1` on weak machines.
- Render output is `renders/<aspect>/<id>-<mode>.mp4`. Exports go to `exports/`. If `audio/mix.wav`
  exists, every render has it as AAC sound and the burned in captions; `--no-audio` leaves it out.
- Draft renders are for iterating; judge grain and blur at `--master`. `--animatic` (480p, 12 fps, beats and hit points burned in) is
  the fastest look, for timing and structure.
  `--style <pack>` on `render`, `check`, `sheet`, `still` and `export` tries a pack without editing the file.
- `render-html`, `lint`, `snapshot` and `title-card` work on raw HTML compositions. Prefer
  `video.json` for anything with more than one scene.
