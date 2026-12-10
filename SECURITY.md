# Security

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting
(Security tab, "Report a vulnerability") on this repository. Include what you found, how to
reproduce it and which version. You will get an answer within seven days.

## What is in scope

- Reading or writing files outside a project folder (path traversal in `video.json`, assets, `styles add`, `install-skill`).
- Anything that makes a render reach the network, or send data anywhere.
- Code execution from a crafted `video.json`, style pack, SVG, screenshot, flow file or repository.
- The installers (`scripts/install.sh`, `scripts/install.ps1`).

## How the project limits risk

- Rendering needs no network. `pnpm check:offline` renders with the network removed.
- No accounts, no keys, no telemetry. The render engine is started with its own telemetry and update checks switched off.
- `capture` and `brand --from` start from a fresh browser profile, never your own logins, and blur what looks like an email, phone number or key.
- `styles add` only copies a folder after the license check and validation, into the project's own `styles/` folder.
- Dependencies are pinned and license-checked in CI.

## Supported versions

Until 1.0 only the latest release is supported.
