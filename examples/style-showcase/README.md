# One prompt, twelve styles

One ten second film, `video.json`, rendered in all twelve style packs and tiled into a labeled grid.
Nothing in the film names a font, a color, an easing or a transition: every entrance is
`"preset": "auto"` and every transition is `"type": "auto"`, so the pack decides everything.

```bash
marketingagent styles reference                  # renders the film in every pack to styles/<pack>/reference.mp4
marketingagent grid styles/*/reference.mp4 --title "One prompt. Twelve styles." --size 1920x1080 --out style-showcase.mp4
marketingagent render --style cinematic-dark --master    # or one pack on its own
```

`styles/reference/video.json` is the same file. The renders are git-ignored; the commands above make them.
