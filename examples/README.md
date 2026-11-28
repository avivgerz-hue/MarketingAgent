# examples

Project specs for example videos (inputs only). Rendered videos are never committed to git: each
project's `.gitignore` excludes `renders/`, `exports/` and `.marketingagent/`.

| Example | What it is |
| --- | --- |
| `hello` | A 10 second silent kinetic typography film: "Say it. Show it. Ship it." in three beats and a closing card, in 16:9 and 9:16 |

```bash
cd examples/hello
marketingagent check --browser
marketingagent render --master --aspect all
```
