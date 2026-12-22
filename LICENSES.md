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
| d3-array | 3.2.5 | ISC | Chart data summaries |
| d3-format | 3.1.3 | ISC | Numbers formatted for humans in charts |
| d3-geo | 3.1.2 | ISC | Map projections for choropleth charts |
| d3-scale | 4.0.3 | ISC | Chart scales and ticks |
| d3-shape | 3.2.1 | ISC | Line, area and arc paths for charts |
| topojson-client | 3.1.0 | ISC | Reads the world map data |
| world-atlas | 2.0.2 | ISC | Public domain world map geometry (Natural Earth) for choropleths |
| shiki | 4.6.0 | MIT | Syntax highlighting for code scenes, at compile time |
| katex | 0.19.1 | MIT | Math typesetting for code and explainer scenes |
| playwright-core | 1.63.0 | Apache-2.0 | Captures real UI from a URL for app demos (development and capture time, never at render time) |
| yaml | 2.8.3 | ISC | Reads the capture flow file (`flow.yaml`) at authoring time |
| three | 0.170.0 | MIT | 3D scenes: extruded text and logos, lights, shadows, generated reflection maps. Bundled into one browser file with our scene builder; draws on the CPU through Chrome's software renderer, no network |
| @types/three | 0.170.0 | MIT | Type definitions (dev only) |
| @types/d3-array | 3.2.2 | MIT | Type definitions (dev only) |
| @types/d3-format | 3.0.4 | MIT | Type definitions (dev only) |
| @types/d3-geo | 3.1.1 | MIT | Type definitions (dev only) |
| @types/d3-scale | 4.0.9 | MIT | Type definitions (dev only) |
| @types/d3-shape | 3.2.0 | MIT | Type definitions (dev only) |
| @types/katex | 0.16.8 | MIT | Type definitions (dev only) |
| @types/topojson-client | 3.1.5 | MIT | Type definitions (dev only) |
| esbuild        | 0.28.2  | MIT               | Bundles the browser motion runtime into one file                                                   |
| typescript     | 7.0.2   | Apache-2.0        | Type checking and build (dev only)                                                                 |
| @types/node    | 22.20.7 | MIT               | Node type definitions (dev only)                                                                   |
| @biomejs/biome | 2.6.9   | MIT OR Apache-2.0 | Lint and format (dev only)                                                                         |
| vitest         | 4.1.12  | MIT               | Test runner (dev only)                                                                             |
| vite           | 7.3.8   | MIT               | Used by Vitest. Pinned to 7 because Vite 8 requires MPL-2.0 lightningcss (dev only)                |

## Fonts

Bundled in `styles/fonts/` so rendering never needs the network. Each family ships its OFL text
next to the font files, and `styles/fonts/fonts.json` lists every file with its real axes. Source:
the Fontsource npm packages at the versions below, copied by `node scripts/vendor-fonts.mjs`.
The three variable families are converted from woff2 to TrueType with fontTools (MIT, a
development step only, never installed by the project) because the text measurement library
cannot vary a woff2 font.

| Font                | Source package version                | License | Role    | Files                                                                          |
| ------------------- | ------------------------------------- | ------- | ------- | ------------------------------------------------------------------------------ |
| Bricolage Grotesque | @fontsource/bricolage-grotesque 5.3.0 | OFL-1.1 | display | latin 700 and 800 normal                                                       |
| Inter               | @fontsource/inter 5.3.0               | OFL-1.1 | text    | latin 400, 500 and 600 normal                                               |
| Space Grotesk       | @fontsource/space-grotesk 5.3.0       | OFL-1.1 | display | latin 500 and 700 normal                                                       |
| Instrument Sans     | @fontsource/instrument-sans 5.3.0     | OFL-1.1 | text    | latin 400 and 600 normal                                                       |
| Plus Jakarta Sans   | @fontsource/plus-jakarta-sans 5.3.0   | OFL-1.1 | text    | latin 500 and 800 normal                                                       |
| Lexend              | @fontsource/lexend 5.3.0              | OFL-1.1 | text    | latin 400 and 700 normal                                                       |
| Nunito              | @fontsource/nunito 5.3.0              | OFL-1.1 | text    | latin 600 and 800 normal                                                       |
| Fredoka             | @fontsource/fredoka 5.3.0             | OFL-1.1 | display | latin 500 and 700 normal                                                       |
| Lilita One          | @fontsource/lilita-one 5.3.0          | OFL-1.1 | display | latin 400 normal                                                               |
| Bebas Neue          | @fontsource/bebas-neue 5.3.0          | OFL-1.1 | display | latin 400 normal                                                               |
| Source Serif 4      | @fontsource/source-serif-4 5.3.1      | OFL-1.1 | serif   | latin 400 and 600 normal                                                       |
| Cormorant Garamond  | @fontsource/cormorant-garamond 5.3.0  | OFL-1.1 | serif   | latin 500 and 700 normal                                                       |
| DM Serif Display    | @fontsource/dm-serif-display 5.3.0    | OFL-1.1 | serif   | latin 400 normal                                                               |
| Playfair Display    | @fontsource/playfair-display 5.3.0    | OFL-1.1 | serif   | latin 700 and 900 normal                                                       |
| JetBrains Mono      | @fontsource/jetbrains-mono 5.3.0      | OFL-1.1 | mono    | latin 400 and 700 normal                                                       |
| IBM Plex Mono       | @fontsource/ibm-plex-mono 5.3.0       | OFL-1.1 | mono    | latin 400 and 600 normal                                                       |
| Space Mono          | @fontsource/space-mono 5.3.0          | OFL-1.1 | mono    | latin 400 and 700 normal                                                       |
| Caveat              | @fontsource/caveat 5.3.0              | OFL-1.1 | hand    | latin 500 and 700 normal                                                       |
| Patrick Hand        | @fontsource/patrick-hand 5.3.0        | OFL-1.1 | hand    | latin 400 normal                                                               |
| Fraunces            | @fontsource-variable/fraunces 5.3.0   | OFL-1.1 | serif   | variable TrueType (opsz 9 to 144, wght 100 to 900, SOFT 0 to 100, WONK 0 to 1) |
| Archivo             | @fontsource-variable/archivo 5.3.0    | OFL-1.1 | display | variable TrueType (wght 100 to 900, wdth 62 to 125)                            |
| Unbounded           | @fontsource-variable/unbounded 5.3.0  | OFL-1.1 | display | variable TrueType (wght 200 to 900)                                            |

## Vendored data

Copied into the repository instead of installed, to keep the install small. Each entry ships its
license text.

| Data | Source | License | Where | How to update |
| --- | --- | --- | --- | --- |
| 75 Lucide icons (SVG path data) | lucide-static 1.83.0 | ISC | `packages/scenes/src/icons-data.ts`, license in `styles/icons/LUCIDE-LICENSE.txt` | `node scripts/vendor-icons.mjs` |

## Python audio tools (optional install)

Pinned in `audio/pyproject.toml`, locked in `audio/uv.lock`. Installed on the user's machine by
`uv` from PyPI; this repository does not redistribute them.

| Package      | Version             | License                    | Used for                                              |
| ------------ | ------------------- | -------------------------- | ----------------------------------------------------- |
| numpy        | 2.5.5               | BSD-3-Clause (see note)    | Audio arrays, FFT                                     |
| scipy        | 1.18.1              | BSD-3-Clause (see note)    | Filters, resampling, convolution reverb               |
| onnxruntime  | 1.32.0              | MIT                        | Runs the Kokoro voice model on CPU                    |
| pocketsphinx | 5.1.1               | BSD-2-Clause style (CMU)   | Forced alignment: when each known word is said       |
| ruff         | 0.17.6              | MIT                        | Python lint and format (dev only)                     |
| pytest       | 9.2.0               | MIT                        | Python tests (dev only)                               |
| protobuf     | see `audio/uv.lock` | BSD-3-Clause               | onnxruntime dependency (transitive)                   |
| flatbuffers  | see `audio/uv.lock` | Apache-2.0                 | onnxruntime dependency (transitive)                   |
| packaging    | see `audio/uv.lock` | Apache-2.0 OR BSD-2-Clause | onnxruntime and pytest dependency (transitive)        |
| sounddevice  | see `audio/uv.lock` | MIT                        | pocketsphinx dependency, never used (transitive)      |
| cffi         | see `audio/uv.lock` | MIT-0                      | sounddevice dependency (transitive)                   |
| pycparser    | see `audio/uv.lock` | BSD-3-Clause              | cffi dependency (transitive)                          |
| pluggy       | see `audio/uv.lock` | MIT                        | pytest dependency (dev only, transitive)              |
| iniconfig    | see `audio/uv.lock` | MIT                        | pytest dependency (dev only, transitive)              |
| pygments     | 2.21.0              | BSD-2-Clause               | pytest dependency (dev only, transitive)              |

**Note on numpy and scipy.** Both are BSD-3-Clause. Their PyPI wheels also contain shared
libraries built from the GCC runtime (libgfortran under the GCC Runtime Library Exception, and
libquadmath, LGPL-2.1+) and a little zlib-licensed code. They are separate files loaded
dynamically, unmodified, and installed by the user's package manager. We do not bundle or
redistribute them and there is no permissively licensed replacement for FFT and filtering in
Python, so this is recorded as an accepted exception in
[docs/DECISIONS.md](docs/DECISIONS.md) (D36) and flagged for the project owner.

Two packages were avoided on purpose: `kokoro-onnx` and `misaki[en]` need `espeakng-loader` and
`phonemizer` (GPL-3.0 espeak-ng), and `num2words` (LGPL). We use the voice model directly and
write our own text to phoneme front end, with misaki's dictionaries vendored (below).

## Models

Downloaded once, by `marketingagent doctor --install-models`, never at render time. Each file is
pinned by SHA-256 in `audio/marketingagent_audio/models.py`.

| Model | License | Used for | Status |
| --- | --- | --- | --- |
| Kokoro-82M v1.0 (ONNX export by thewh1teagle, voice packs) | Apache-2.0 | Default local voice, runs on CPU | in use, downloaded from the kokoro-onnx GitHub release |
| Whisper base.en by OpenAI (ONNX int8 export by k2-fsa/sherpa-onnx) | MIT (export tooling Apache-2.0) | Speech recognition for `transcribe`, CPU | in use, installed with `doctor --install-models --speech` from the sherpa-onnx GitHub release |
| Chatterbox | MIT | Optional expressive voice with an intensity control, GPU only | provider written, imported lazily, not installed by default |
| ACE-Step 1.5 | Apache-2.0 (verify the release you install) | Optional music on a GPU | provider written, imported lazily, not installed by default |
| PocketSphinx en-us acoustic model | BSD-style (CMU) | Forced alignment | ships inside the pocketsphinx wheel |

For films we write, the script is the ground truth and nothing is transcribed. Whisper is used only
for recordings the user brings. faster-whisper was not used because its `av` wheels bundle FFmpeg
builds with GPL parts, and the sherpa-onnx package because its wheels link espeak-ng (GPL); the
model files run on the onnxruntime already pinned here.

## Audio assets we ship

| Asset | Source | License | Where |
| --- | --- | --- | --- |
| 206 instrument recordings (Steinway B piano, concert harp, kalimba, marimba, glockenspiel, vibraphone, tubular bells, cello, viola and violin sections, contrabass and cello and violin pizzicato, claps, shaker, cajon, tambourine, suspended cymbal), trimmed to mono FLAC | VCSL, the Versilian Community Sample Library (sgossner/VCSL, commit in the manifest) and VSCO 2 Community Edition (sgossner/VSCO-2-CE) | CC0-1.0 (public domain dedication, verified in each repository's LICENSE) | `audio/marketingagent_audio/samples/`, with `manifest.json` naming every source file and its SHA-256 | `uv run python tools/build_samples.py --vcsl <clone> --vsco <clone>` |
| US English pronunciation dictionaries (about 90 thousand and 93 thousand words) | misaki 0.9.4 `us_gold.json` and `us_silver.json` | Apache-2.0 (the package license, copied to `data/MISAKI-LICENSE.txt`) | `audio/marketingagent_audio/data/*.json.gz` | copy from the misaki wheel |
| Kokoro phoneme vocabulary (114 symbols) | kokoro-onnx 0.6.1 `config.json`, which is Kokoro's own vocabulary | MIT (kokoro-onnx) and Apache-2.0 (Kokoro) | `audio/marketingagent_audio/data/kokoro-vocab.json` | copy from the wheel |
| Sound effects and drum sounds, reverb impulse responses | Generated by our own synthesizer from a seed | CC0 by construction | made at run time, nothing stored | |

## External programs

These are installed by the user and run as separate processes. They are not bundled,
redistributed or linked into MarketingAgent, so they do not enter its license tree. They are
listed because `marketingagent doctor` requires them.

| Program             | Typical license                            | Notes                                                          |
| ------------------- | ------------------------------------------ | -------------------------------------------------------------- |
| FFmpeg and FFprobe  | LGPL-2.1+ or GPL-2+ depending on the build | Encoding, mixing, loudness. Called as a command, never linked. |
| Chrome or Chromium  | BSD-3-Clause and others                    | Headless renderer used by HyperFrames.                         |
| Python 3.12 and uv  | PSF-2.0 and Apache-2.0 or MIT              | Optional, for local voice and music.                           |

## Full npm dependency tree

<!-- BEGIN GENERATED: npm tree -->

Generated by `pnpm check:licenses --write`. 191 packages, excluding per-platform binaries (each machine's own binaries are license checked when it runs the check).

| Package | Version | License |
| --- | --- | --- |
| @biomejs/biome | 2.6.9 | MIT OR Apache-2.0 |
| @hono/node-server | 2.1.11 | MIT |
| @jridgewell/sourcemap-codec | 1.6.0 | MIT |
| @puppeteer/browsers | 3.3.0 | Apache-2.0 |
| @shikijs/core | 4.6.0 | MIT |
| @shikijs/engine-javascript | 4.6.0 | MIT |
| @shikijs/engine-oniguruma | 4.6.0 | MIT |
| @shikijs/langs | 4.6.0 | MIT |
| @shikijs/primitive | 4.6.0 | MIT |
| @shikijs/themes | 4.6.0 | MIT |
| @shikijs/types | 4.6.0 | MIT |
| @shikijs/vscode-textmate | 10.1.0 | MIT |
| @standard-schema/spec | 1.1.0 | MIT |
| @swc/helpers | 0.5.24 | Apache-2.0 |
| @tweenjs/tween.js | 23.1.3 | MIT |
| @types/chai | 5.2.3 | MIT |
| @types/d3-array | 3.2.2 | MIT |
| @types/d3-format | 3.0.4 | MIT |
| @types/d3-geo | 3.1.1 | MIT |
| @types/d3-path | 3.1.1 | MIT |
| @types/d3-scale | 4.0.9 | MIT |
| @types/d3-shape | 3.2.0 | MIT |
| @types/d3-time | 3.0.4 | MIT |
| @types/deep-eql | 4.0.2 | MIT |
| @types/estree | 1.0.11 | MIT |
| @types/fontkit | 2.0.8 | MIT |
| @types/geojson | 7946.0.16 | MIT |
| @types/hast | 3.0.5 | MIT |
| @types/katex | 0.16.8 | MIT |
| @types/mdast | 4.0.4 | MIT |
| @types/node | 22.20.7 | MIT |
| @types/stats.js | 0.17.4 | MIT |
| @types/three | 0.170.0 | MIT |
| @types/topojson-client | 3.1.5 | MIT |
| @types/topojson-specification | 1.0.5 | MIT |
| @types/unist | 3.0.3 | MIT |
| @types/webxr | 0.5.24 | MIT |
| @ungap/structured-clone | 1.4.0 | ISC |
| @vitest/expect | 4.1.12 | MIT |
| @vitest/mocker | 4.1.12 | MIT |
| @vitest/pretty-format | 4.1.12 | MIT |
| @vitest/runner | 4.1.12 | MIT |
| @vitest/snapshot | 4.1.12 | MIT |
| @vitest/spy | 4.1.12 | MIT |
| @vitest/utils | 4.1.12 | MIT |
| @webgpu/types | 0.1.74 | BSD-3-Clause |
| acorn | 8.19.0 | MIT |
| acorn-walk | 8.3.5 | MIT |
| adm-zip | 0.6.1 | MIT |
| ansi-regex | 6.6.0 | MIT |
| ansi-styles | 6.2.3 | MIT |
| assertion-error | 2.0.1 | MIT |
| base64-js | 1.5.1 | MIT |
| brotli | 1.3.3 | MIT |
| bundle-name | 4.1.1 | MIT |
| ccount | 2.0.1 | MIT |
| chai | 6.3.0 | MIT |
| character-entities-html4 | 2.1.0 | MIT |
| character-entities-legacy | 3.0.0 | MIT |
| chromium-bidi | 157.0.8090-0 | Apache-2.0 |
| citty | 0.2.2 | MIT |
| cliui | 9.0.1 | ISC |
| clone | 2.1.2 | MIT |
| comma-separated-tokens | 2.0.3 | MIT |
| commander | 15.1.0 | MIT |
| commander | 2.20.3 | MIT |
| compare-versions | 6.1.1 | MIT |
| convert-source-map | 2.0.0 | MIT |
| css-tree | 3.2.1 | MIT |
| d3-array | 3.2.5 | ISC |
| d3-color | 3.1.1 | ISC |
| d3-format | 3.1.3 | ISC |
| d3-geo | 3.1.2 | ISC |
| d3-interpolate | 3.0.2 | ISC |
| d3-path | 3.1.1 | ISC |
| d3-scale | 4.0.3 | ISC |
| d3-shape | 3.2.1 | ISC |
| d3-time | 3.1.1 | ISC |
| d3-time-format | 4.1.1 | ISC |
| debug | 4.4.3 | MIT |
| default-browser | 5.5.1 | MIT |
| default-browser-id | 5.0.1 | MIT |
| define-lazy-prop | 3.0.0 | MIT |
| dequal | 2.0.3 | MIT |
| devlop | 1.1.0 | MIT |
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
| fflate | 0.8.4 | MIT |
| fontkit | 2.0.4 | MIT |
| get-caller-file | 2.0.5 | ISC |
| get-east-asian-width | 1.7.0 | MIT |
| giget | 3.3.1 | MIT |
| hast-util-to-html | 9.0.7 | MIT |
| hast-util-whitespace | 3.0.0 | MIT |
| hono | 4.13.23 | MIT |
| html-void-elements | 3.0.0 | MIT |
| hyperframes | 0.9.104 | Apache-2.0 |
| ignore | 5.3.2 | MIT |
| internmap | 2.0.3 | ISC |
| is-docker | 3.0.0 | MIT |
| is-inside-container | 1.0.0 | MIT |
| is-wsl | 3.1.1 | MIT |
| katex | 0.19.1 | MIT |
| magic-string | 0.30.21 | MIT |
| mdast-util-to-hast | 13.2.2 | MIT |
| mdn-data | 2.27.1 | CC0-1.0 |
| meshoptimizer | 0.18.1 | MIT |
| micromark-util-character | 2.1.1 | MIT |
| micromark-util-encode | 2.0.1 | MIT |
| micromark-util-sanitize-uri | 2.0.1 | MIT |
| micromark-util-symbol | 2.0.1 | MIT |
| micromark-util-types | 2.0.3 | MIT |
| mitt | 3.0.1 | MIT |
| modern-tar | 0.8.7 | MIT |
| ms | 2.1.3 | MIT |
| nanoid | 3.3.20 | MIT |
| obug | 2.2.1 | MIT |
| oniguruma-parser | 0.12.2 | MIT |
| oniguruma-to-es | 4.3.6 | MIT |
| open | 10.2.0 | MIT |
| pako | 0.2.9 | MIT |
| parse5 | 8.1.1 | MIT |
| pathe | 2.0.3 | MIT |
| pend | 1.2.0 | MIT |
| picocolors | 1.1.1 | ISC |
| picomatch | 4.0.7 | MIT |
| playwright-core | 1.63.0 | Apache-2.0 |
| postcss | 8.5.34 | MIT |
| property-information | 7.2.0 | MIT |
| puppeteer-core | 25.19.0 | Apache-2.0 |
| regex | 6.1.0 | MIT |
| regex-recursion | 6.0.2 | MIT |
| regex-utilities | 2.3.0 | MIT |
| restructure | 3.0.2 | MIT |
| rollup | 4.68.9 | MIT |
| run-applescript | 7.1.0 | MIT |
| shiki | 4.6.0 | MIT |
| siginfo | 2.0.0 | ISC |
| source-map-js | 1.2.4 | BSD-3-Clause |
| space-separated-tokens | 2.0.2 | MIT |
| stackback | 0.0.2 | MIT |
| std-env | 4.3.0 | MIT |
| string-width | 7.2.0 | MIT |
| string-width | 8.3.0 | MIT |
| stringify-entities | 4.0.5 | MIT |
| strip-ansi | 7.2.0 | MIT |
| three | 0.170.0 | MIT |
| tiny-inflate | 1.0.3 | MIT |
| tinybench | 2.9.0 | MIT |
| tinyexec | 1.4.0 | MIT |
| tinyglobby | 0.2.17 | MIT |
| tinyrainbow | 3.2.0 | MIT |
| topojson-client | 3.1.0 | ISC |
| trim-lines | 3.0.1 | MIT |
| typed-query-selector | 2.12.4 | MIT |
| typescript | 7.0.2 | Apache-2.0 |
| undici | 7.30.1 | MIT |
| undici-types | 6.21.0 | MIT |
| unicode-properties | 1.4.1 | MIT |
| unicode-trie | 2.0.0 | MIT |
| unist-util-is | 6.0.1 | MIT |
| unist-util-position | 5.0.0 | MIT |
| unist-util-stringify-position | 4.0.0 | MIT |
| unist-util-visit | 5.2.0 | MIT |
| unist-util-visit-parents | 6.1.0 | MIT |
| vfile | 6.0.3 | MIT |
| vfile-message | 4.0.4 | MIT |
| vite | 7.3.8 | MIT |
| vitest | 4.1.12 | MIT |
| webdriver-bidi-protocol | 1.0.2 | Apache-2.0 |
| why-is-node-running | 2.3.0 | MIT |
| world-atlas | 2.0.2 | ISC |
| wrap-ansi | 9.0.2 | MIT |
| ws | 8.23.1 | MIT |
| wsl-utils | 0.1.0 | MIT |
| y18n | 5.0.8 | ISC |
| yaml | 2.8.3 | ISC |
| yargs | 18.2.0 | MIT |
| yargs-parser | 22.0.0 | ISC |
| yauzl | 3.4.0 | MIT |
| zod | 4.6.7 | MIT |
| zwitch | 2.0.4 | MIT |

<!-- END GENERATED: npm tree -->
