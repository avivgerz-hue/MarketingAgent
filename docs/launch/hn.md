# Hacker News

**Title:** Show HN: MarketingAgent, an agent skill that makes animated marketing videos locally

**URL:** https://github.com/avivgerz-hue/marketingagent

**First comment:**

I built this because every video tool I tried wanted an account, credits or an API key, and the agent
tools that did produce video gave me slides with fades.

MarketingAgent is a skill (a SKILL.md plus a CLI) that you install into Claude Code, Codex, Cursor,
Gemini CLI or OpenCode. You say "make a 20 second launch video for my app" and the agent writes a
video.json, checks it, renders drafts, looks at contact sheets, fixes what is wrong and masters it.

What it is:
- Free and local. No API keys, no network at render time. Voice (Kokoro), music, sound effects and
  captions are generated on your machine. Every dependency is MIT, Apache 2.0, BSD, ISC, OFL or CC0.
- Deterministic. The same video.json and seed give the same frames. Animations are pure functions of
  time, and a linter enforces that.
- 12 style packs, 11 genres, edits as patches ("make it punchier", "switch to Retro Synthwave and make
  it vertical") with versions you can restore and diff.
- A critique command that draws strips, graphs and attention maps, because an agent cannot watch a video.

What it is not, yet:
- Our own eval (48 briefs, a score from our critique tool) averages 84.7 out of 100. The best brief
  scores 95.3 and the worst 74.4. That is a regression guard for us, not proof that the films are good.
- A 30 second master with motion blur takes about 8.5 minutes on 4 CPU cores. Without blur, about 3.
  Numbers are in docs/PERFORMANCE.md.
- Everything is tested on Linux. The Windows and macOS CI jobs are written but have not run yet, and I have
  not tested each agent's skill folder on a live install of every agent.
- It cannot listen. Sound is judged from spectrograms and loudness numbers.

Licensed MIT. I would like to hear which briefs it handles badly.
