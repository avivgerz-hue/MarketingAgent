# Changelog

All notable changes. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Release notes for a tag are this file's section for that version (`node scripts/release-notes.mjs v1.0.0`).

## [Unreleased]

### Added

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
