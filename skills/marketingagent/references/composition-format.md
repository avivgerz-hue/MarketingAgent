# Composition format and engine gotchas

A project is a folder. `marketingagent title-card` writes this:

```
index.html                    root: mounts scenes, registers the root timeline
compositions/title.html       the scene, wrapped in <template>
assets/ma-motion.js           the MA runtime
assets/fonts/*.woff2          bundled OFL fonts
```

## Rules (learned from the HyperFrames engine, version 0.9.104)

- Root: `data-composition-id`, `data-start="0"`, `data-duration`, `data-fps`, `data-width`,
  `data-height`. It must register its own timeline: `window.__timelines["main"] = new MA.Timeline(...)`.
- A scene is a file in `compositions/` with everything inside `<template>`: `<style>`, markup,
  `<script>`. Style the scene root as `#root`. Mount it from the root with
  `data-composition-src="compositions/title.html"`.
- The host element's `id`, `data-composition-id`, the scene root's `data-composition-id` and the
  timeline key are the same string. If they differ, the render waits 45 seconds per scene and
  shows static frames.
- Register with the literal line `window.__timelines["id"] = tl;`. Helpers are not seen by lint.
- Use `fromTo` in scenes, so every tween states its own start. The engine seeks a scene back and
  forth, and an explicit start never depends on what came before.
- Asset paths are relative with no leading slash: `assets/fonts/x.woff2`.
- Every font family needs `@font-face` pointing at a file in the project. A missing declaration
  makes the engine fetch from Google Fonts, which breaks the offline rule.
- Never load scripts from a URL. Vendor them into `assets/`.
- Do not use `display` or `visibility` animation on timed elements. Animate opacity or transforms
  on a child.

## Checking

```bash
marketingagent lint ./project            # our rules and the engine's
marketingagent snapshot ./project --at 0.5,2   # PNGs of the composition at those times
```
