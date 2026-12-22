# Changelog

All notable changes. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Release notes for a tag are this file's section for that version (`node scripts/release-notes.mjs v1.0.0`).

## [Unreleased]

### Added

- A studio library of 516 skills from 33 MIT and Apache 2.0 repositories, with a safety gate, a route for every
  kind of job (`references/studio.md`) and better `library search` (`--dept`).
- `tighten`: cut the pauses out of a talking recording, level the voice, crop to 9:16.
- `transcribe`: a local English transcript with word times (Whisper base.en on onnxruntime, `doctor --install-models --speech`).
- `cut`: edit a recording by its transcript: drop or reorder lines, remove fillers and pauses, crop to 9:16, burn captions in a style pack's type, add a name plate and ducked music.
- `library search` marks skills that name paid services often and ranks them a little lower.

### Fixed

- The forced aligner crashed when it could not match audio to words; those words now get estimated times.

- Master renders could fail with a clip one frame short, or blend the wrong sub-frames into motion blur.
- Code on screen could lose its colors part way through a line on a slow machine.
- Story templates built on formats people stop for: `chat-story`, `notification-pile`, `search-hook`, `comment-reply`, `strike-swap` and `reaction-shot`, and the `social` component behind them. Films with no captions use a larger 9:16 stage.
- Faster masters: motion blur renders only the sub-frames the shutter is open for (a 15 s 1080p test film went from 312 s to 192 s).
- `goal week`: ranks the formats and channels of finished bets by signups or clicks per 1000 views, proposes repeating the best and trying one new pairing, and writes a day by day `week.md`. `goal bet results` records what a post got; `goal bet add` takes `--channel` and `--format`. It plans and drafts; the owner posts.
- A "scroll stopper" concept angle for `vertical-short` and `product-launch`, offered second by `concepts`.
- Critic rules `nothing-new` (a stretch with nothing new on screen, per genre) and `opens-on-words` (information only).
- `clip` component and `clip` command: real footage in a film, cut into frames and played by time (deterministic, silent). The motion critic counts a playing clip as movement.
- Screen recordings: `clip --trim-idle` cuts the stretches where nothing happens, `clip --auto-zoom` plans camera moves to where the picture changes, and the `clip` component takes `aspect`, `window` (a plain app window) and `zooms`. On 9:16 a zoomed wide recording gets a square window and a camera that follows the action.

### Fixed

- The 9:16 closing card's button touched a two line headline. The shimmer rule measured an accent word's color and pop as a slow drift.
- The emphasis beat skipped a marked word with punctuation against it (`**week**,`). A line that stands longer than 3 s now takes its accent in the middle of the wait (compiler version 25).
- Masters in the styles with bloom, flare or light leaks (cinematic dark, editorial serif, playful cartoon, retro synthwave, soft gradient, Y2K chrome) had a color cast: cream turned pink and dark grays purple, because light was screened onto YUV color planes. It is now screened in RGB, and masters match their drafts.
- `clip` footage was a frozen still (only the last frame showed) because nothing played its keyframes. The compiler now drives every clip for the whole scene (compiler version 24).

## [1.0.0] - 2026-12-21

### Added

- Marketing for any product: `context` (one `marketing-context.json` that intake and concepts read), `launch` (a post for any place, with checks, for 14 known places and any other you name), `goal` (any measurable goal, with bets, lessons and a next step command) and `research` (what is working, from Hacker News, GitHub and Reddit, plus posts you paste from X, LinkedIn or Instagram). Nothing posts for you and nothing logs in to a platform.
- `library`: 100 skills by other authors (copywriting, CRO, SEO, ads, pricing, email, launch, PR, short video, motion direction, brag launch films) copied unchanged under their own MIT or Apache 2.0 licenses, with `library search`, `show` and `sources`. Sources: marketingskills, motion-skills, motion-graphics-skills, claude-animation-skills, video-agent-skills, brag, html-video, motionmaxxing.
- Six marketing playbooks (positioning, hooks, launch, social, ad creative, copy editing), a motion direction guide and `THIRD_PARTY_NOTICES.md`.
- `marketingagent edit "<request>"`: plain requests ("make it punchier", "switch to retro synthwave and make it vertical", "shorter by 5 seconds", "new CTA") that change only what was asked, with a change guard that proves unchanged scenes keep their pictures.
- Versions of `video.json`: `versions`, `diff` (fields, scenes and a side by side sheet), `restore`.
- `install-skill` for Claude Code, Codex, Cursor, Gemini CLI and OpenCode, one-line installers for macOS, Linux and Windows, and `doctor --fix`.
- `styles add <git url or folder>` with a license check and `styles validate` before a community pack is accepted.
- A clip cache size limit with least recently used trimming, and `cache` to look at or empty it.
- A `recorded` voice provider: use your own recording of each line (`audio/recorded/<line id>.mp3`), force aligned so captions, retime and sound effects work as with a synthesized voice.
- Contributor guides, issue and pull request templates, code of conduct, security policy and privacy statement.

### Changed

- Ratchet rounds R1 and R2: the mean MA Score over the 48 briefs rose from 67.5 to 84.7. Per pack techniques (lead and follow, an emphasis beat, text protection, breath, tidy exits, an eased camera), hold beats in long scenes, a contrast floor for text, a calmer retro synthwave light sweep and better vertical short and logo sting templates. A scene can turn the breath off with `choreography.breath: false`.

### Fixed

- `diff` sheets no longer draw the newer version on both sides.

## [0.0.1]

First tagged state: the render core, 12 style packs, sound, the eye (critique and evals), real material (capture, brand, repository), the director and 11 genre playbooks.
