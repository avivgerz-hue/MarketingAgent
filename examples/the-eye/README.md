# The Eye

A 30 second 16:9 film that explains what MarketingAgent now checks: it can see motion, timing and
sound. Made only with the skill and the command line, in this order: `voice`, `music`, `snap`,
`sfx`, `mix`, `check`, `render --draft`, `critique`, a vision pass over every image, fixes,
`render --master`.

```bash
marketingagent critique            # zero errors, zero warnings, MA Score 89
marketingagent critique --verify   # rubric average 8.55 (scored in critique/critique.json)
marketingagent render --master
```

Pack: Cinematic Dark. Genre: product launch (cuts on the beat, a call to action). The rubric scores
and the frames cited for every score under 9 are in the report that shipped with it
(`docs/PROGRESS.md`). `critique/` is generated and not committed; run `critique` to see it.
