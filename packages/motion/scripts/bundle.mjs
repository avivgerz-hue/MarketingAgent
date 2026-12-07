import { build } from "esbuild";

// One self contained file, loaded by compositions with a plain <script src>.
await build({
  entryPoints: ["src/browser.ts"],
  outfile: "dist/ma-motion.iife.js",
  bundle: true,
  format: "iife",
  target: "chrome120",
  minify: false,
  legalComments: "none",
  banner: {
    js: "/* MarketingAgent motion runtime. MIT. Deterministic: pure functions of time. */",
  },
});
