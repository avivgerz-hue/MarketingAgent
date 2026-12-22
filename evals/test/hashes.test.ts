import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../..", import.meta.url));

// Chrome and FFmpeg draw slightly differently on every operating system, so the hashes are a
// Linux baseline (the CI that renders). Set MARKETINGAGENT_SKIP_HASHES=1 to skip them anywhere.
// Footage that git ignores is replaced by a stand-in picture, so a fresh checkout can run this.
const skip = process.platform !== "linux" || process.env.MARKETINGAGENT_SKIP_HASHES === "1";

describe("perceptual hashes of the example films", () => {
  it("has a committed baseline", () => {
    expect(existsSync(`${root}evals/hashes.json`)).toBe(true);
  });

  it.skipIf(skip)(
    "every example still looks the way it did (unintended pixel changes fail here)",
    () => {
      const out = spawnSync("node", ["scripts/hash-examples.mjs", "--check"], {
        cwd: root,
        encoding: "utf8",
      });
      expect(out.status, out.stdout + out.stderr).toBe(0);
    },
    900_000,
  );
});
