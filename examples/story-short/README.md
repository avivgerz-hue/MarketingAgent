# Or type one line

A 26 second short built from the story templates: a chat (`chat-story`), four fast cuts of real
films, a strike and replace (`strike-swap`), a comment reply (`comment-reply`) and an end card. No
voice, so the 9:16 layout uses the larger stage. The chat and the comment are invented illustrations.

The footage is not committed. Cut four short clips of your own films into `assets/clips/launch`,
`demo`, `data` and `kin`, then set each clip layer's `count` to the number of frames:

```bash
marketingagent clip my-film.mp4 --out assets/clips/launch --from 0.5 --to 2.5
```

Then, from this folder:

```bash
marketingagent music
```

```bash
marketingagent snap
```

```bash
marketingagent sfx
```

```bash
marketingagent mix
```

```bash
marketingagent render --master --aspect all
```
