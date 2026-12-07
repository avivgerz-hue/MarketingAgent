import { describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript module without types
import * as lib from "../lib/licenses.mjs";

describe("license policy", () => {
  it("allows the permitted licenses and rejects the rest", () => {
    for (const id of [
      "MIT",
      "Apache-2.0",
      "BSD-3-Clause",
      "BSD-2-Clause",
      "ISC",
      "OFL-1.1",
      "CC0-1.0",
    ]) {
      expect(lib.isAllowedExpression(id), id).toBe(true);
    }
    for (const id of [
      "GPL-3.0",
      "LGPL-3.0-or-later",
      "MPL-2.0",
      "AGPL-3.0",
      "CC-BY-NC-4.0",
      "UNLICENSED",
      "SEE LICENSE IN x",
    ]) {
      expect(lib.isAllowedExpression(id), id).toBe(false);
    }
  });

  it("understands OR, AND, parentheses and WITH", () => {
    expect(lib.isAllowedExpression("MIT OR Apache-2.0")).toBe(true);
    expect(lib.isAllowedExpression("(MIT OR GPL-3.0)")).toBe(true);
    expect(lib.isAllowedExpression("GPL-3.0 OR LGPL-2.1")).toBe(false);
    expect(lib.isAllowedExpression("MIT AND GPL-3.0")).toBe(false);
    expect(lib.isAllowedExpression("MIT AND (ISC OR GPL-2.0)")).toBe(true);
    expect(lib.isAllowedExpression("Apache-2.0 WITH LLVM-exception")).toBe(true);
  });

  it("accepts common spellings and rejects empty or malformed input", () => {
    expect(lib.isAllowedExpression("Apache 2.0")).toBe(true);
    expect(lib.isAllowedExpression("")).toBe(false);
    expect(lib.isAllowedExpression(undefined)).toBe(false);
    expect(lib.isAllowedExpression("(MIT")).toBe(false);
  });

  it("bans GSAP and Remotion by name", () => {
    for (const name of ["gsap", "GSAP", "remotion", "@remotion/cli", "@remotion/renderer"]) {
      expect(lib.isBannedPackage(name), name).toBe(true);
    }
    for (const name of ["gsap-like-but-not", "remotion-fan", "hyperframes"]) {
      expect(lib.isBannedPackage(name), name).toBe(false);
    }
  });

  it("requires exact versions", () => {
    expect(lib.isExactVersion("1.2.3")).toBe(true);
    expect(lib.isExactVersion("1.2.3-beta.1")).toBe(true);
    for (const v of ["^1.2.3", "~1.2.3", "1.x", "*", "latest", ">=1.0.0", "1.2"]) {
      expect(lib.isExactVersion(v), v).toBe(false);
    }
  });

  it("flattens pnpm output, keeps platform binaries out of the table and round trips", () => {
    const rows = lib.flattenLicenses({
      MIT: [
        { name: "b", versions: ["1.0.0"] },
        { name: "@esbuild/linux-x64", versions: ["0.28.2"] },
      ],
      "Apache-2.0": [{ name: "a", versions: ["2.0.0", "1.0.0"] }],
    });
    expect(rows.map((r: { name: string; version: string }) => `${r.name}@${r.version}`)).toEqual([
      "@esbuild/linux-x64@0.28.2",
      "a@1.0.0",
      "a@2.0.0",
      "b@1.0.0",
    ]);
    const table = lib.renderGeneratedTable(rows);
    expect(table).toContain("| a | 1.0.0 | Apache-2.0 |");
    expect(table).not.toContain("linux-x64");
    expect(lib.extractGenerated(`intro\n${table}\noutro`)).toBe(table);
    expect(lib.isPlatformPackage("fsevents")).toBe(true);
    expect(lib.isPlatformPackage("rollup-win32-x64-msvc")).toBe(true);
    expect(lib.isPlatformPackage("hyperframes")).toBe(false);
  });

  it("parses markdown table rows and python pins", () => {
    const rows = lib.parseTableRows(
      "| Package | Version | License |\n| --- | --- | --- |\n| acorn | 8.19.0 | MIT |\ntext",
    );
    expect(rows).toEqual([
      ["Package", "Version", "License"],
      ["acorn", "8.19.0", "MIT"],
    ]);
    const pins = lib.parsePythonPins(
      'dev = [\n  "pytest==9.2.0",\n  "ruff==0.17.6",\n]\nrequires-python = ">=3.11"',
    );
    expect(pins).toEqual([
      { name: "pytest", spec: "==9.2.0" },
      { name: "ruff", spec: "==0.17.6" },
    ]);
  });
});
