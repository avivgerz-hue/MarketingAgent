# Copy editing: five passes before a render

Run on the words in `concepts.json` or `video.json` (`marketingagent copy` finds the mechanical ones).
Change only what is better, not what is different. If you cannot say why a change helps, revert it.

1. **Clear.** One idea per scene. Remove the word the viewer would not say. Use the viewer's words.
2. **So what.** Each line answers "why should I care?" Feature to benefit: "Dark mode" becomes "Easy on tired eyes".
3. **Prove it.** Each claim has a number, a name or a screen. If not, soften it or cut it.
4. **Specific.** "Faster" becomes "11 minutes to 40 seconds". "Many users" becomes "40,000 weekly users".
5. **Sound.** Read it aloud: does a person say this? Cut filler openers and stacked adjectives.

## Words to cut

revolutionary, game changing, cutting edge, seamless, world class, unlock, supercharge, leverage,
"in today's fast paced world", "we are excited to". Put the ones your product never uses in `avoid`
in `marketing-context.json`; `concepts --check` then refuses them.

## Film specific

- A line never ends on a, the, of, to, your (the engine breaks lines for you; do not fight it).
- Limits the linter enforces: hook 7 words, headline 9, sentence 15, two sentences per scene. Cut before you lengthen a scene.
- One punchy line per film. If every line tries to land, none do.

Sources: informed by the "sweeps" idea in coreyhaines31/marketingskills (MIT). The text here is our own.
