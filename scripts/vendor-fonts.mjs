#!/usr/bin/env node
// Vendors the bundled font library from the Fontsource npm packages (all SIL OFL 1.1) into
// styles/fonts and writes styles/fonts/fonts.json, the manifest the type engine reads.
//   node scripts/vendor-fonts.mjs
// This is a development step (it downloads with `npm pack`), never part of rendering. Variable
// font axes are read from the font files themselves, so the manifest cannot drift from them.
// Variable fonts are converted from woff2 to TrueType (with fontTools, through uv) because the
// text measurement library cannot apply variation settings to a woff2 file.
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const fontsDir = join(root, "styles", "fonts");
const require = createRequire(join(root, "packages", "scenes", "package.json"));
const fontkit = require("fontkit");

const VERSION = "5.3.0";

/** category: display, text, serif, mono, hand. weights: static files. variable: file stem(s). */
const FAMILIES = [
  {
    id: "bricolage-grotesque",
    family: "Bricolage Grotesque",
    category: "display",
    weights: [700, 800],
  },
  { id: "inter", family: "Inter", category: "text", weights: [400, 500, 600] },
  { id: "space-grotesk", family: "Space Grotesk", category: "display", weights: [500, 700] },
  { id: "instrument-sans", family: "Instrument Sans", category: "text", weights: [400, 600] },
  { id: "plus-jakarta-sans", family: "Plus Jakarta Sans", category: "text", weights: [500, 800] },
  { id: "lexend", family: "Lexend", category: "text", weights: [400, 700] },
  { id: "nunito", family: "Nunito", category: "text", weights: [600, 800] },
  { id: "fredoka", family: "Fredoka", category: "display", weights: [500, 700] },
  { id: "lilita-one", family: "Lilita One", category: "display", weights: [400] },
  { id: "bebas-neue", family: "Bebas Neue", category: "display", weights: [400] },
  {
    id: "source-serif-4",
    family: "Source Serif 4",
    category: "serif",
    weights: [400, 600],
    version: "5.3.1",
  },
  {
    id: "cormorant-garamond",
    family: "Cormorant Garamond",
    category: "serif",
    weights: [500, 700],
  },
  { id: "dm-serif-display", family: "DM Serif Display", category: "serif", weights: [400] },
  { id: "playfair-display", family: "Playfair Display", category: "serif", weights: [700, 900] },
  { id: "jetbrains-mono", family: "JetBrains Mono", category: "mono", weights: [400, 700] },
  { id: "ibm-plex-mono", family: "IBM Plex Mono", category: "mono", weights: [400, 600] },
  { id: "space-mono", family: "Space Mono", category: "mono", weights: [400, 700] },
  { id: "caveat", family: "Caveat", category: "hand", weights: [500, 700] },
  { id: "patrick-hand", family: "Patrick Hand", category: "hand", weights: [400] },
  { id: "fraunces", family: "Fraunces", category: "serif", variable: "full" },
  { id: "archivo", family: "Archivo", category: "display", variable: "wdth" },
  { id: "unbounded", family: "Unbounded", category: "display", variable: "wght" },
];

function pack(pkg, version, into) {
  execFileSync("npm", ["pack", `${pkg}@${version}`, "--silent", "--pack-destination", into], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  const tgz = join(into, `${pkg.replace("@", "").replace("/", "-")}-${version}.tgz`);
  const out = join(into, pkg.replace(/[@/]/g, "_"));
  mkdirSync(out, { recursive: true });
  execFileSync("tar", ["xzf", tgz, "-C", out]);
  return join(out, "package");
}

const work = mkdtempSync(join(tmpdir(), "ma-fonts-"));
const manifest = [];
try {
  for (const fam of FAMILIES) {
    const version = fam.version ?? VERSION;
    const pkgName = fam.variable ? `@fontsource-variable/${fam.id}` : `@fontsource/${fam.id}`;
    const dir = pack(pkgName, version, work);
    const dest = join(fontsDir, fam.id);
    mkdirSync(dest, { recursive: true });
    const license = existsSync(join(dir, "LICENSE")) ? "LICENSE" : null;
    if (license) copyFileSync(join(dir, license), join(dest, "OFL.txt"));
    const files = [];
    const stems = fam.variable
      ? [`${fam.id}-latin-${fam.variable}-normal.woff2`]
      : fam.weights.map((w) => `${fam.id}-latin-${w}-normal.woff2`);
    for (const source of stems) {
      let stem = source;
      if (fam.variable) {
        stem = source.replace(/\.woff2$/, ".ttf");
        execFileSync(
          "uv",
          [
            "run",
            "--no-project",
            "--quiet",
            "--with",
            "fonttools",
            "--with",
            "brotli",
            "python",
            "-m",
            "fontTools.ttLib.woff2",
            "decompress",
            "-o",
            join(dest, stem),
            join(dir, "files", source),
          ],
          { stdio: ["ignore", "inherit", "inherit"] },
        );
      } else {
        copyFileSync(join(dir, "files", source), join(dest, stem));
      }
      const font = fontkit.openSync(join(dest, stem));
      const axes = {};
      for (const [tag, a] of Object.entries(font.variationAxes ?? {}))
        axes[tag] = [a.min, a.max, a.default];
      const wght = axes.wght;
      const weights = wght ? [wght[0], wght[1]] : [Number(stem.match(/latin-(\d+)-/)[1])];
      files.push({
        file: `${fam.id}/${stem}`,
        weights,
        axes: Object.keys(axes).length ? axes : undefined,
      });
    }
    manifest.push({
      id: fam.id,
      family: fam.family,
      category: fam.category,
      package: pkgName,
      version,
      license: "OFL-1.1",
      files,
    });
    console.log(`${fam.family}: ${files.length} file(s)`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
writeFileSync(join(fontsDir, "fonts.json"), `${JSON.stringify({ families: manifest }, null, 2)}\n`);
console.log(`wrote ${manifest.length} families`);
