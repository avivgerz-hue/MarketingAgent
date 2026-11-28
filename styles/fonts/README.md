# Bundled fonts

Every font here is licensed under the SIL Open Font License 1.1 and is copied from the
Fontsource npm packages (pinned versions in `LICENSES.md`). Fonts live in the repository, not
on a CDN, because rendering must work with no network.

| Family | File | Weight | Used for |
| --- | --- | --- | --- |
| Bricolage Grotesque | `bricolage-grotesque/bricolage-grotesque-latin-700-normal.woff2` | 700 | Display and wordmarks |
| Inter | `inter/inter-latin-500-normal.woff2` | 500 | Supporting text |

Only the Latin subset is bundled. The design system milestone (M4) adds more families and
weights; each addition must be recorded in `LICENSES.md` with its source version and ship its
`OFL.txt` next to the font files.
