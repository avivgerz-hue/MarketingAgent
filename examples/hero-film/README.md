# hero-film

The film at the top of the main README: 19.8 seconds, made with this skill from one spec.

What is in it: a nine-shot montage of real frames from our other example films with the hook
"MADE BY AN AGENT.", a slam, a terminal that takes the one-line prompt, a wall of twelve films,
the numbers (12 styles, 11 genres, free), three phones, and a call to action. Voiced, scored,
with spotted sound effects, cuts snapped to the beat.

The stills in `assets/f` (16:9) and `assets/v` (9:16) are frames taken from the masters of the
other examples. The film is a real use of the `image` and `device` components.

Pack: `cinematic-dark`, genre `kinetic-type`. Light leaks are off in this film
(`style.overrides.finish.leaks = 0`): with them on, the master finishing pass washed the dark
ground purple. See `docs/PROGRESS.md`.

Make it yourself:

```bash
marketingagent voice && marketingagent retime && marketingagent music
marketingagent snap --tolerance 0.45 && marketingagent sfx && marketingagent mix
marketingagent render --master
```

Renders and generated audio are ignored by git. The GIF and MP4 are release assets.
