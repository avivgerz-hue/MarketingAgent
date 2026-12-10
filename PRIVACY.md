# Privacy

MarketingAgent runs on your computer. This is what that means in practice.

- **No accounts and no tracking.** The tool collects nothing and has no analytics. Nothing you make is uploaded.
- **Rendering is offline.** Fonts, models and sounds are on disk. A render makes no network request.
  `pnpm check:offline` proves it by rendering inside an empty network namespace.
- **Network use is opt-in and happens only when you ask for it:** `capture` (opens a page you name),
  `brand --from <url>` and `repo <github url>` (fetch what you point them at), `styles add <git url>` (clones the repository you name),
  `doctor --install-models` (downloads the voice model once), and the installers (clone this repository).
- **Captures are cleaned.** A capture runs in a fresh profile, so none of your logins or cookies are used, and text that looks like an email address, phone number or key is blurred. The command reports how many were blurred.
- **Your agent is separate.** The coding agent you use (Claude Code, Codex, Cursor, Gemini CLI, OpenCode and others) has its own privacy policy. MarketingAgent does not send your files to it; the agent reads what it needs.
- **Files stay in your project folder** (`video.json`, `assets/`, `audio/`, `renders/`, `.marketingagent/`). Delete the folder and everything is gone.
