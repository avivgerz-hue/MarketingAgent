# examples

Project specs for example videos (inputs only). Rendered videos are never committed to git: each
project's `.gitignore` excludes `renders/`, `exports/` and `.marketingagent/`.

| Example | What it is |
| --- | --- |
| `hello` | A 10 second silent kinetic typography film: "Say it. Show it. Ship it." in three beats and a closing card, in 16:9 and 9:16 |
| `launch-30s` | A 30 second launch teaser for a fictional app with a local voice over, music, sound effects and burned in captions, in 16:9 and 9:16. See its README for the command order |

```bash
cd examples/hello
marketingagent check --browser
marketingagent render --master --aspect all
```
