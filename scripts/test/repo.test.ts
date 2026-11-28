import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../..", import.meta.url));

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

describe("product config", () => {
  it("the product name and command live in one constant: no source file hardcodes them", () => {
    const offenders: string[] = [];
    for (const pkg of readdirSync(join(root, "packages"))) {
      for (const file of walk(join(root, "packages", pkg, "src"))) {
        if (file.endsWith("product.ts")) continue;
        const text = readFileSync(file, "utf8");
        if (/["'`](marketingagent|MarketingAgent)["'`]/.test(text)) offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("package versions match the product version", () => {
    const product = readFileSync(join(root, "packages/engine/src/product.ts"), "utf8");
    const version = /version: "([^"]+)"/.exec(product)?.[1];
    for (const pkg of readdirSync(join(root, "packages"))) {
      const manifest = JSON.parse(
        readFileSync(join(root, "packages", pkg, "package.json"), "utf8"),
      );
      expect(manifest.version, pkg).toBe(version);
    }
  });
});

describe("repository checks", () => {
  it("check-repo passes on the working tree", () => {
    const output = execFileSync(process.execPath, [join(root, "scripts/check-repo.mjs")], {
      encoding: "utf8",
    });
    expect(output).toContain("Repository check passed");
  });

  it("check-licenses passes", () => {
    const output = execFileSync(process.execPath, [join(root, "scripts/check-licenses.mjs")], {
      encoding: "utf8",
    });
    expect(output).toContain("License check passed");
  });
});
