# Publishing the v1.0.0-rc1 pre-release

The README links to files under `releases/download/v1.0.0-rc1/`. The build sessions could not create a release
(GitHub refuses release writes to them), so the owner runs this once, with the files from the chat:

```bash
gh release create v1.0.0-rc1 --prerelease --title "v1.0.0-rc1" --notes "Release candidate. See CHANGELOG.md." \
  showreel.gif showreel.mp4 twelve-styles.gif twelve-styles.mp4 three-versions.gif three-versions.mp4 \
  teaser-15s-9x16.mp4 repo-to-video-demo.mp4
```

`--prerelease` keeps it from becoming the latest release. The GIFs stay under 8 MB (showreel 2.5 MB, twelve styles 0.9 MB).
Never commit the files themselves: `pnpm check:repo` rejects video and GIF files.

To make the two larger MP4s again, render `examples/marketingagent-launch` and `examples/marketingagent-repo-film`
with `marketingagent render --master`, and the teaser with `examples/launch-teaser-9x16`.
