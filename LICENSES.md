# Licenses

MarketingAgent is free forever, and that includes everything it depends on. Rule 1 in
[AGENTS.md](AGENTS.md) says every dependency and model must be licensed under MIT, Apache 2.0,
BSD, ISC, OFL or CC0. This file lists every one of them with its pinned version.

`pnpm check:licenses` enforces this in CI. It fails when:

- any installed package has a license outside the allowlist below,
- a banned package is installed (GSAP, Remotion),
- a direct dependency is not pinned to an exact version,
- a direct dependency is missing from the tables below, or its version or license differs,
- the generated tree at the bottom is out of date (fix with `pnpm check:licenses --write`).

Before adding any dependency: check its license, pin the exact version, add a row to the right
table, run `pnpm check:licenses --write`.

## Allowed licenses

MIT, MIT-0, Apache-2.0, BSD-2-Clause, BSD-3-Clause, 0BSD, ISC, OFL-1.1 (fonts), CC0-1.0.
An SPDX expression such as `MIT OR Apache-2.0` is allowed when at least one alternative is
allowed. `AND` requires every part to be allowed.

## Never allowed

| Name                                                          | Why                                                                              |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| GSAP                                                          | Its license terms conflict with this project's goals (project owner's decision). |
| Remotion                                                      | Its license terms conflict with this project's goals (project owner's decision). |
| Anything LGPL, GPL, AGPL, MPL, CC-BY-NC or "source available" | Conflicts with free forever.                                                     |

Two such packages were pulled in transitively while building the foundation and were removed
rather than waived: `sharp` (bundles LGPL libvips, an optional dependency of HyperFrames, excluded
with `ignoredOptionalDependencies` in `pnpm-workspace.yaml`) and `lightningcss` (MPL-2.0, a hard
dependency of Vite 8, avoided by pinning Vite 7). See [docs/DECISIONS.md](docs/DECISIONS.md).

## Direct npm dependencies

| Package        | Version | License           | Used for                                                                                           |
| -------------- | ------- | ----------------- | -------------------------------------------------------------------------------------------------- |
| hyperframes    | 0.9.104 | Apache-2.0        | Render engine: seeks an HTML composition frame by frame in headless Chrome and encodes with FFmpeg |
| acorn          | 8.19.0  | MIT               | JavaScript parser for the video linter                                                             |
| acorn-walk     | 8.3.5   | MIT               | AST traversal for the video linter                                                                 |
| parse5         | 8.1.1   | MIT               | HTML parser for the video linter                                                                   |
| postcss        | 8.5.34  | MIT               | CSS parser for the video linter                                                                    |
| zod | 4.6.7 | MIT | Schema for video.json and style packs, and the JSON Schema export |
| fontkit | 2.0.4 | MIT | Reads the bundled font files to measure text exactly at compile time |
| @types/fontkit | 2.0.8 | MIT | Type definitions for fontkit (dev only) |
| esbuild        | 0.28.2  | MIT               | Bundles the browser motion runtime into one file                                                   |
| typescript     | 7.0.2   | Apache-2.0        | Type checking and build (dev only)                                                                 |
| @types/node    | 22.20.7 | MIT               | Node type definitions (dev only)                                                                   |
| @biomejs/biome | 2.6.9   | MIT OR Apache-2.0 | Lint and format (dev only)                                                                         |
| vitest         | 4.1.12  | MIT               | Test runner (dev only)                                                                             |
| vite           | 7.3.8   | MIT               | Used by Vitest. Pinned to 7 because Vite 8 requires MPL-2.0 lightningcss (dev only)                |

## Fonts

Bundled in `styles/fonts/` so rendering never needs the network. Each family ships its OFL text
next to the font files. Source: the Fontsource npm packages at the versions below, copied as is.

| Font                | Source package version                | License | Files            |
| ------------------- | ------------------------------------- | ------- | ---------------- |
| Bricolage Grotesque | @fontsource/bricolage-grotesque 5.3.0 | OFL-1.1 | latin 700 and 800 normal |
| Inter               | @fontsource/inter 5.3.0               | OFL-1.1 | latin 500 and 600 normal |

## Vendored data

Copied into the repository instead of installed, to keep the install small. Each entry ships its
license text.

| Data | Source | License | Where | How to update |
| --- | --- | --- | --- | --- |
| 75 Lucide icons (SVG path data) | lucide-static 1.83.0 | ISC | `packages/scenes/src/icons-data.ts`, license in `styles/icons/LUCIDE-LICENSE.txt` | `node scripts/vendor-icons.mjs` |

## Python audio tools (optional install)

Pinned in `audio/pyproject.toml`. Only development tools are present in this milestone.

| Package   | Version             | License                    | Used for                                            |
| --------- | ------------------- | -------------------------- | --------------------------------------------------- |
| ruff      | 0.17.6              | MIT                        | Python lint and format (dev only)                   |
| pytest    | 9.2.0               | MIT                        | Python tests (dev only)                             |
| pluggy    | see `audio/uv.lock` | MIT                        | pytest dependency (dev only, transitive)            |
| iniconfig | see `audio/uv.lock` | MIT                        | pytest dependency (dev only, transitive)            |
| packaging | see `audio/uv.lock` | Apache-2.0 OR BSD-2-Clause | pytest dependency (dev only, transitive)            |
| pygments  | 2.21.0              | BSD-2-Clause               | pytest dependency (dev only, transitive)            |
| colorama  | see `audio/uv.lock` | BSD-3-Clause               | pytest dependency on Windows (dev only, transitive) |

## Models

None are bundled yet. These are the planned models for the audio milestone (M3). The licenses
below are what we expect from memory of each project, not a verified result. Each one must be read
from the model's own repository and recorded here before the model is added.

| Model                                        | License                                  | Used for                             | Status                              |
| -------------------------------------------- | ---------------------------------------- | ------------------------------------ | ----------------------------------- |
| Kokoro-82M                                   | Apache-2.0                               | Default local voice                  | planned, M3                         |
| Chatterbox                                   | MIT                                      | Optional higher quality voice on GPU | planned, M3                         |
| faster-whisper (CTranslate2 Whisper weights) | MIT                                      | Word timestamps for the timing grid  | planned, M3                         |
| ACE-Step 1.5                                 | unverified (ACE-Step 1.0 was Apache-2.0) | Music on GPU                         | planned, M3, blocked until verified |

## External programs

These are installed by the user and run as separate processes. They are not bundled,
redistributed or linked into MarketingAgent, so they do not enter its license tree. They are
listed because `marketingagent doctor` requires them.

| Program             | Typical license                            | Notes                                                          |
| ------------------- | ------------------------------------------ | -------------------------------------------------------------- |
| FFmpeg and FFprobe  | LGPL-2.1+ or GPL-2+ depending on the build | Encoding, mixing, loudness. Called as a command, never linked. |
| Chrome or Chromium  | BSD-3-Clause and others                    | Headless renderer used by HyperFrames.                         |
| Python 3.11+ and uv | PSF-2.0 and Apache-2.0 or MIT              | Optional, for local voice and music.                           |

## Full npm dependency tree

<!-- BEGIN GENERATED: npm tree -->

Generated by `pnpm check:licenses --write`. 109 packages, excluding per-platform binaries (each machine's own binaries are license checked when it runs the check).

| Package | Version | License |
| --- | --- | --- |
| @biomejs/biome | 2.6.9 | MIT OR Apache-2.0 |
| @hono/node-server | 2.1.11 | MIT |
| @jridgewell/sourcemap-codec | 1.6.0 | MIT |
| @puppeteer/browsers | 3.3.0 | Apache-2.0 |
| @standard-schema/spec | 1.1.0 | MIT |
| @swc/helpers | 0.5.24 | Apache-2.0 |
| @types/chai | 5.2.3 | MIT |
| @types/deep-eql | 4.0.2 | MIT |
| @types/estree | 1.0.11 | MIT |
| @types/fontkit | 2.0.8 | MIT |
| @types/node | 22.20.7 | MIT |
| @vitest/expect | 4.1.12 | MIT |
| @vitest/mocker | 4.1.12 | MIT |
| @vitest/pretty-format | 4.1.12 | MIT |
| @vitest/runner | 4.1.12 | MIT |
| @vitest/snapshot | 4.1.12 | MIT |
| @vitest/spy | 4.1.12 | MIT |
| @vitest/utils | 4.1.12 | MIT |
| acorn | 8.19.0 | MIT |
| acorn-walk | 8.3.5 | MIT |
| adm-zip | 0.6.1 | MIT |
| ansi-regex | 6.6.0 | MIT |
| ansi-styles | 6.2.3 | MIT |
| assertion-error | 2.0.1 | MIT |
| base64-js | 1.5.1 | MIT |
| brotli | 1.3.3 | MIT |
| bundle-name | 4.1.1 | MIT |
| chai | 6.3.0 | MIT |
| chromium-bidi | 157.0.8090-0 | Apache-2.0 |
| citty | 0.2.2 | MIT |
| cliui | 9.0.1 | ISC |
| clone | 2.1.2 | MIT |
| compare-versions | 6.1.1 | MIT |
| convert-source-map | 2.0.0 | MIT |
| css-tree | 3.2.1 | MIT |
| debug | 4.4.3 | MIT |
| default-browser | 5.5.1 | MIT |
| default-browser-id | 5.0.1 | MIT |
| define-lazy-prop | 3.0.0 | MIT |
| devtools-protocol | 0.0.1724436 | BSD-3-Clause |
| dfa | 1.2.0 | MIT |
| emoji-regex | 10.6.0 | MIT |
| entities | 9.0.0 | BSD-2-Clause |
| es-module-lexer | 2.3.2 | MIT |
| esbuild | 0.28.2 | MIT |
| escalade | 3.2.0 | MIT |
| estree-walker | 3.0.3 | MIT |
| expect-type | 1.4.0 | Apache-2.0 |
| fast-deep-equal | 3.1.3 | MIT |
| fdir | 6.5.0 | MIT |
| fontkit | 2.0.4 | MIT |
| get-caller-file | 2.0.5 | ISC |
| get-east-asian-width | 1.7.0 | MIT |
| giget | 3.3.1 | MIT |
| hono | 4.13.23 | MIT |
| hyperframes | 0.9.104 | Apache-2.0 |
| ignore | 5.3.2 | MIT |
| is-docker | 3.0.0 | MIT |
| is-inside-container | 1.0.0 | MIT |
| is-wsl | 3.1.1 | MIT |
| magic-string | 0.30.21 | MIT |
| mdn-data | 2.27.1 | CC0-1.0 |
| mitt | 3.0.1 | MIT |
| modern-tar | 0.8.7 | MIT |
| ms | 2.1.3 | MIT |
| nanoid | 3.3.20 | MIT |
| obug | 2.2.1 | MIT |
| open | 10.2.0 | MIT |
| pako | 0.2.9 | MIT |
| parse5 | 8.1.1 | MIT |
| pathe | 2.0.3 | MIT |
| pend | 1.2.0 | MIT |
| picocolors | 1.1.1 | ISC |
| picomatch | 4.0.7 | MIT |
| postcss | 8.5.34 | MIT |
| puppeteer-core | 25.19.0 | Apache-2.0 |
| restructure | 3.0.2 | MIT |
| rollup | 4.68.9 | MIT |
| run-applescript | 7.1.0 | MIT |
| siginfo | 2.0.0 | ISC |
| source-map-js | 1.2.4 | BSD-3-Clause |
| stackback | 0.0.2 | MIT |
| std-env | 4.3.0 | MIT |
| string-width | 7.2.0 | MIT |
| string-width | 8.3.0 | MIT |
| strip-ansi | 7.2.0 | MIT |
| tiny-inflate | 1.0.3 | MIT |
| tinybench | 2.9.0 | MIT |
| tinyexec | 1.4.0 | MIT |
| tinyglobby | 0.2.17 | MIT |
| tinyrainbow | 3.2.0 | MIT |
| typed-query-selector | 2.12.4 | MIT |
| typescript | 7.0.2 | Apache-2.0 |
| undici | 7.30.1 | MIT |
| undici-types | 6.21.0 | MIT |
| unicode-properties | 1.4.1 | MIT |
| unicode-trie | 2.0.0 | MIT |
| vite | 7.3.8 | MIT |
| vitest | 4.1.12 | MIT |
| webdriver-bidi-protocol | 1.0.2 | Apache-2.0 |
| why-is-node-running | 2.3.0 | MIT |
| wrap-ansi | 9.0.2 | MIT |
| ws | 8.23.1 | MIT |
| wsl-utils | 0.1.0 | MIT |
| y18n | 5.0.8 | ISC |
| yargs | 18.2.0 | MIT |
| yargs-parser | 22.0.0 | ISC |
| yauzl | 3.4.0 | MIT |
| zod | 4.6.7 | MIT |

<!-- END GENERATED: npm tree -->
