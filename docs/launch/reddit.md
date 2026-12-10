# Reddit

**Subreddits:** r/ClaudeAI, r/opensource, r/MotionDesign (read each one's self promotion rules first)

**Title:** I made an open source skill that lets your coding agent produce animated videos, free and offline

**Body:**

It is a skill plus a CLI. Install it into Claude Code, Codex, Cursor, Gemini CLI or OpenCode, then ask
for a video in one line, for example: "Make a 30 second launch video for my calendar app."

The agent plans a concept, writes the scenes, generates a voiceover and music on your machine, renders
drafts, looks at contact sheets and fixes problems before it masters the film.

Things I care about:
- No accounts, no API keys, nothing leaves your machine when it renders.
- Same input, same frames.
- Edits are patches with versions, so "make it punchier" is something you can diff and undo.
- 12 look-and-motion style packs and 11 genres (launch, explainer, app demo, kinetic type, logo sting,
  vertical short and more).

Honest limits: our own quality score averages 67.5 over 48 test briefs, a 30 second master with motion
blur takes about 8.5 minutes on a 4 core laptop, and it cannot hear its own audio, so sound is checked
from measurements. Films from the examples folder are in the first release.

Repo and videos: https://github.com/avivgerz-hue/marketingagent
Feedback on failures is the most useful thing you can send.
