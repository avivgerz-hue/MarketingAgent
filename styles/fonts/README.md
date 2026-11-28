# Bundled fonts

Twenty two families, all under the SIL Open Font License 1.1, copied from the Fontsource npm
packages (pinned versions in `LICENSES.md`). Fonts live in the repository, not on a CDN, because
rendering must work with no network. `fonts.json` is the manifest the type engine reads: family,
category, source, license and every file with the weights and variable axes it really contains
(read from the font files by `scripts/vendor-fonts.mjs`, so the manifest cannot drift).

| Role | Families |
| --- | --- |
| Display | Bricolage Grotesque, Space Grotesk, Fredoka, Lilita One, Bebas Neue, Archivo (variable: weight, width), Unbounded (variable: weight) |
| Text | Inter, Instrument Sans, Plus Jakarta Sans, Lexend, Nunito |
| Serif | Source Serif 4, Cormorant Garamond, DM Serif Display, Playfair Display, Fraunces (variable: optical size, weight, softness, wonk) |
| Mono | JetBrains Mono, IBM Plex Mono, Space Mono |
| Handwritten | Caveat, Patrick Hand |

Only the Latin subset is bundled. Static families ship the weights listed in `fonts.json`;
the variable families ship one TrueType file that covers every weight and axis, which the type
engine measures at the exact setting a style pack asks for. Adding a font means running
`node scripts/vendor-fonts.mjs` after listing it, and adding its row to `LICENSES.md`
(`pnpm check:licenses` and a test fail when they disagree). Each family keeps its `OFL.txt`
next to the font files.
