# Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `doctor` says `[fail] Chrome or Chromium` | Install one (see the `fix:` line) or set `CHROME_PATH` to the executable |
| `doctor` says `[fail] FFmpeg` or too old | Install FFmpeg 5 or newer. On Windows open a new terminal after installing so PATH updates |
| `doctor` says Node too old | Install Node 22 or newer. HyperFrames requires it |
| `render` says "Not rendering until lint passes" | Run `marketingagent lint <dir>`, fix every error, use the `fix:` lines |
| Render takes 45 seconds longer than expected, frames static | A scene's ids differ (host, scene root, timeline key), or a timeline was not registered with the literal line. See `composition-format.md` |
| Render is very slow or the machine freezes | Use `--workers 1` and `--quality draft`. Close other apps. `doctor` shows the recommended worker count |
| Text looks like a different font | The `@font-face` file path is wrong. Paths are relative: `assets/fonts/name.woff2` |
| Blocky banding in dark gradients | Normal at `--quality draft`. Render `--quality high` and look again |
| `lint` says `no-network` for a font or script | Vendor the file into `assets/` and reference it by relative path |
| `Two tweens animate "x" on the same element at the same time` | Split the tweens so their time ranges do not overlap |
| Frame at the very end looks wrong | The last frame is at `duration - 1/fps`. Ask for `--at` just before the end, for example 4.9 |
