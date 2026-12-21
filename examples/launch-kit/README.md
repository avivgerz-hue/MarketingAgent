# Launch kit example

A real kit for this project, made with `marketingagent context init` and `marketingagent launch`:

- `marketing-context.json`: who it is for, the promise, the proof, the words never to say.
- `launch.json`: hooks and the words for X, Hacker News, Reddit, email and one place the tool has no shape
  for ("Claude Code Discord", which gets a generic place). `launch --check` passes with no problems.
- `launch.md`: the copy-ready export.

Make your own: `marketingagent context init "<product>"`, then `marketingagent launch "<product>" --for x,<any place> --link <url>`,
write the slots, `launch --check`, `launch --export`.
