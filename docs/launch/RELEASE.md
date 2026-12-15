# Publishing the v1.0.0-rc1 pre-release

The README links to files under `releases/download/v1.0.0-rc1/`. The build sessions could not create a release
(GitHub refuses release writes to them), so the owner runs this once, with the files from the chat (`hero.mp4` and `hero.gif` are the README hero, rendered from `examples/hero-film`):

```bash
gh release create v1.0.0-rc1 --prerelease --title "v1.0.0-rc1" --notes "Release candidate. See CHANGELOG.md." \
  hero.gif hero.mp4 showreel.gif showreel.mp4 twelve-styles.gif twelve-styles.mp4 three-versions.gif three-versions.mp4 \
  teaser-15s-9x16.mp4 repo-to-video-demo.mp4
```

`--prerelease` keeps it from becoming the latest release. The GIFs stay under 8 MB (showreel 2.5 MB, twelve styles 0.9 MB).
Never commit the files themselves: `pnpm check:repo` rejects video and GIF files.

To make the two larger MP4s again, render `examples/marketingagent-launch` and `examples/marketingagent-repo-film`
with `marketingagent render --master`, and the teaser with `examples/launch-teaser-9x16`.

## Launch checklist (owner)

1. Fix the GitHub billing problem so CI can run, then check that the Linux, macOS and Windows jobs pass.
2. Run the `gh release create` command above, so the README's videos load (the hero filmstrip itself is committed and always shows).
3. Turn on GitHub Pages for the `site/` build, so the documentation and evals links in the README work.
4. Open the README on GitHub and check every image and link.
5. Tag `v1.0.0` when CI is green: add a `## [1.0.0]` section to `CHANGELOG.md` first (`scripts/release-notes.mjs` reads it).
6. Post from `docs/launch/hn.md`, `reddit.md` and `x.md`. They already carry the current numbers and the honest limits.

To make the hero again: `cd examples/hero-film`, then `marketingagent voice`, `retime`, `music`, `snap --tolerance 0.45`, `sfx`, `mix`, and `render --master --aspect 16:9`. The GIF is 560 px wide at 10 fps with a 48 color palette (7 MB). The film uses `voice.provider: recorded`, so put your own `audio/recorded/<line id>.mp3` files in first (they are not committed).
