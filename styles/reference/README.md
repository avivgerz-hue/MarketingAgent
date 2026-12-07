# The reference film

`video.json` is the film every style pack is judged on: ten seconds, four scenes, one title,
a headline with a subhead, a counter, a list and a call to action, with the shapes and icons a real
film uses. It uses only `"preset": "auto"` entrances and `"type": "auto"` transitions, so what
differs from pack to pack is exactly what the pack decides.

`marketingagent styles reference [pack]` renders it in a pack to `styles/<pack>/reference.mp4`.
Those files are git-ignored (video is never committed); the command regenerates them. The same
film, rendered in all twelve packs and assembled into a grid, is `examples/style-showcase`.
