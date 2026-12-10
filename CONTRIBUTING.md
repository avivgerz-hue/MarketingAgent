# Contributing to MarketingAgent

Thank you. This project is an open-source Agent Skill that makes animated videos on your own
machine, for free. Read [AGENTS.md](AGENTS.md) first: its rules apply to people as much as to agents.

## The rules that decide whether a change is accepted

1. **Free and local.** No paid APIs, no keys, no network at render time. Every dependency and model is
   MIT, Apache-2.0, BSD, ISC, OFL or CC0, pinned to an exact version and listed in [LICENSES.md](LICENSES.md).
   Remotion and GSAP are never accepted.
2. **Deterministic.** The same `video.json` and seed give the same frames and audio. No `Math.random`,
   `Date.now` or wall-clock animation. `marketingagent lint` enforces it.
3. **Agent-agnostic.** Every capability is a non-interactive CLI command with `--json` output.
4. **Works on a CPU.** A GPU may make something faster or better. It never becomes required.
5. **Look at your work.** For anything visual, render it, extract frames and open them. A passing test is not proof.
6. **The skill matches the tool.** `skills/marketingagent/` describes exactly what works now.

Commits are small and conventional (`feat(styles): ...`, `fix(lint): ...`). Write for users: clear, specific, no em dashes.
Never commit video files.

## Set up

Node 22 or newer, pnpm 10, Chrome or Chromium and FFmpeg. Python 3.12 through `uv` is only for sound.

```bash
pnpm install
pnpm build
node packages/cli/bin/marketingagent.mjs doctor --fix
```

## The gates

Run all of these before you open a pull request. CI runs them on Linux, macOS and Windows.

```bash
pnpm build && pnpm lint && pnpm typecheck
pnpm test
pnpm check:licenses
pnpm check:determinism
pnpm eval                 # the quick eval against the committed baseline; it must not regress
```

`pnpm eval:accept` raises the baseline only after an improvement, never to hide a regression.

## Add a style pack

A pack is data: `styles/<id>/` holds `tokens.json`, `motion.json`, `audio.json`, `caption.json`, a `grade.cube`
and a `README.md` that explains the design study behind it.

- [ ] The id is lower case with hyphens, and the folder name equals the `id` in `tokens.json`.
- [ ] `README.md` says what it is based on and why each choice was made (palette, type, grid, motion, finish).
- [ ] Fonts are OFL and vendored with `node scripts/vendor-fonts.mjs`, with a row in `LICENSES.md`.
- [ ] `marketingagent styles validate <id>` passes: contrast floors, font coverage, type floor, motion vocabulary.
- [ ] `marketingagent styles luts` writes `grade.cube`.
- [ ] `marketingagent styles reference <id> --draft` renders and you opened the frames.
- [ ] `marketingagent preview --styles <id>,swiss-minimal` looks right next to a neighbour on the same scene.
- [ ] The tests that count packs are updated (`packages/scenes/test/packs.test.ts`, `packages/cli/test/design.test.ts`).
- [ ] `node scripts/hash-examples.mjs --update` only if existing examples changed on purpose.

Not ready for the main repository? Keep it in your own repo and let people run
`marketingagent styles add <git url>`. It checks the license and runs `styles validate` first.

## Add a genre playbook

`genres/<id>/playbook.json` sets structure and pacing; it never sets colors or fonts.

- [ ] `marketingagent genres validate` passes (beats, durations, pacing with beats on cuts and a dead air allowance).
- [ ] `skills/marketingagent/references/genres/<id>.md` teaches the agent when and how to use it, with a good and a bad example.
- [ ] `marketingagent genres plan <id> --duration 30` produces scenes that `check` accepts in every style pack you try.
- [ ] Two briefs in `evals/briefs/` for the genre, and `pnpm eval --only <ids>` scores them. Accept the baseline only if they hold.
- [ ] The genre is listed in `skills/marketingagent/SKILL.md`.

## Add a component

Components live in `packages/scenes/src/components/` and are named in `packages/schema/src/vocab.ts`.

- [ ] It is a pure function of time and props: seeded randomness only, no timers, no network.
- [ ] Text goes through our layout (fontkit), never through browser line breaking.
- [ ] It works in all three aspects and in all twelve packs (`marketingagent components --sheet`).
- [ ] Props are in the zod schema with clear error messages; bad props fail `check`, not the render.
- [ ] A unit test, and a compile test across packs (`packages/compiler/test/`).
- [ ] A section in `skills/marketingagent/references/components.md`; `scripts/test/skill.test.ts` fails without it.
- [ ] If it can break a rule, add the lint rule, a bad film in `evals/bad/make.mjs` and a row in `references/critique.md`.
- [ ] A change to what a scene renders bumps `COMPILER_VERSION` in `packages/compiler/src/compile.ts`.

## Add an edit request

`marketingagent edit` understands plain requests. Add an entry to `packages/project/src/edits/entries-*.ts` with a
pattern, examples, and the scenes it is allowed to change. The tests prove the change guard for every entry.
Then run `node scripts/sync-edits-doc.mjs` to regenerate `references/edits.md`.

## Pull requests

Describe what changed and show the pictures: a contact sheet or frames for anything visual. Link the issue.
A maintainer will not merge a change that lowers the eval baseline, adds a network call at render time or adds a dependency without its license.
