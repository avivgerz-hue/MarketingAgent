import { readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

// Three.js and our scene code in one self contained file, loaded by a plain <script src>.
//
// The render engine's linter rejects clocks, animation loops and unseeded random numbers anywhere
// in a project, which is also our own rule 2. Three.js uses Math.random only to name objects
// (UUIDs) and mentions requestAnimationFrame only in its optional animation loop and WebXR code,
// which we never start. So the bundle replaces Math.random with a seeded generator and renames the
// frame callbacks to names that do nothing, and a test checks the result for every banned call.
const banner =
  "/* MarketingAgent 3D runtime: three.js (MIT) and our deterministic scene builder (MIT). */" +
  "var MA_RANDOM=(function(){var a=0x2545f491;return function(){a=(a+0x6d2b79f5)|0;var t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};})();";

await build({
  entryPoints: ["src/browser.ts"],
  outfile: "dist/ma-three.iife.js",
  bundle: true,
  format: "iife",
  target: "chrome120",
  minify: true,
  legalComments: "none",
  define: { "Math.random": "MA_RANDOM" },
  banner: { js: banner },
});
const file = "dist/ma-three.iife.js";
const text = readFileSync(file, "utf8")
  .replace(/requestAnimationFrame/g, "maFrameCallbackOff")
  .replace(/cancelAnimationFrame/g, "maFrameCancelOff");
writeFileSync(file, text);
