# genres

One folder per genre, each with a `playbook.json`: the beat structure, durations, pacing, shot
types, hook patterns, voiceover and music defaults, recommended style packs, required assets, the
script formula and the common mistakes. Genres never define colors or fonts; a style pack does.

```bash
marketingagent genres list
marketingagent genres show product-launch
marketingagent genres validate
```

The prose that teaches an agent how to use each playbook is in
`skills/marketingagent/references/genres/<genre>.md`. The schema is
`schemas/genre-playbook.schema.json`.
