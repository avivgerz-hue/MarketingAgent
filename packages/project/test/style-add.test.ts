import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { addStylePacks, detectPackLicense, findPacks } from "../src/index.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const dirs: string[] = [];
const temp = () => {
  const d = mkdtempSync(join(tmpdir(), "ma-style-add-"));
  dirs.push(d);
  return d;
};
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const MIT =
  "MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software.\n";

/** A pack that is a renamed copy of a built-in one, so it is as valid as that one is. */
function makePack(where: string, id: string, license?: string): string {
  const dir = join(where, id);
  cpSync(join(root, "styles", "swiss-minimal"), dir, { recursive: true });
  rmSync(join(dir, "reference.mp4"), { force: true });
  const tokens = JSON.parse(readFileSync(join(dir, "tokens.json"), "utf8"));
  tokens.id = id;
  tokens.name = `Community ${id}`;
  writeFileSync(join(dir, "tokens.json"), JSON.stringify(tokens, null, 2));
  if (license !== undefined) writeFileSync(join(dir, "LICENSE"), license);
  return dir;
}

describe("detectPackLicense", () => {
  it("knows the allowed licenses and refuses to guess", () => {
    expect(detectPackLicense(MIT)).toBe("MIT");
    expect(detectPackLicense("SPDX-License-Identifier: Apache-2.0")).toBe("Apache-2.0");
    expect(detectPackLicense("Apache License\nVersion 2.0, January 2004")).toBe("Apache-2.0");
    expect(detectPackLicense("CC0 1.0 Universal")).toBe("CC0-1.0");
    expect(detectPackLicense("All rights reserved.")).toBeUndefined();
  });
});

describe("styles add", () => {
  it("finds a pack at the root, in a folder of packs, or under styles/", () => {
    const base = temp();
    const one = makePack(base, "solo-pack", MIT);
    expect(findPacks(one).map((p) => p.id)).toEqual(["solo-pack"]);
    makePack(join(base, "many"), "alpha", MIT);
    makePack(join(base, "many"), "beta", MIT);
    expect(
      findPacks(join(base, "many"))
        .map((p) => p.id)
        .sort(),
    ).toEqual(["alpha", "beta"]);
    makePack(join(base, "repo", "styles"), "gamma", MIT);
    expect(findPacks(join(base, "repo")).map((p) => p.id)).toEqual(["gamma"]);
  });

  it("validates, then copies a licensed pack into the project", async () => {
    const source = makePack(temp(), "community-mono", MIT);
    const project = temp();
    const dry = await addStylePacks(source, project, { dryRun: true });
    expect(dry.added[0]).toMatchObject({ id: "community-mono", license: "MIT" });
    expect(existsSync(join(project, "styles"))).toBe(false);
    const done = await addStylePacks(source, project);
    expect(existsSync(join(project, "styles", "community-mono", "tokens.json"))).toBe(true);
    expect(done.added[0]?.to).toBe(join(project, "styles", "community-mono"));
    await expect(addStylePacks(source, project)).rejects.toThrow("already has a pack");
    await addStylePacks(source, project, { force: true });
  });

  it("refuses a missing or disallowed license, a built-in name, a broken pack and a missing folder", async () => {
    const project = temp();
    await expect(addStylePacks(makePack(temp(), "no-license"), project)).rejects.toThrow(
      "no license",
    );
    await expect(
      addStylePacks(makePack(temp(), "gpl-pack", "SPDX-License-Identifier: GPL-3.0-only"), project),
    ).rejects.toThrow("GPL-3.0-only");
    await expect(addStylePacks(makePack(temp(), "cinematic-dark", MIT), project)).rejects.toThrow(
      "built-in",
    );
    const broken = makePack(temp(), "broken-pack", MIT);
    mkdirSync(broken, { recursive: true });
    const tokens = JSON.parse(readFileSync(join(broken, "tokens.json"), "utf8"));
    tokens.colors.ink = tokens.colors.ground; // unreadable: fails the contrast floor
    writeFileSync(join(broken, "tokens.json"), JSON.stringify(tokens));
    await expect(addStylePacks(broken, project)).rejects.toThrow("fails validation");
    await expect(addStylePacks(join(temp(), "nothing-here"), project)).rejects.toThrow(
      "not a folder",
    );
  });

  it("clones a git repository with the injected runner", async () => {
    const source = makePack(temp(), "from-git", MIT);
    const calls: string[][] = [];
    const runner = async (command: string, args: string[]) => {
      calls.push([command, ...args]);
      cpSync(source, args[args.length - 1] as string, { recursive: true });
      return {
        command,
        args,
        code: 0,
        signal: null,
        stdout: "",
        stderr: "",
        durationMs: 0,
        timedOut: false,
      };
    };
    const project = temp();
    const out = await addStylePacks("https://example.com/someone/pack.git", project, { runner });
    expect(calls[0]?.slice(0, 4)).toEqual(["git", "clone", "--depth", "1"]);
    expect(out.added[0]?.id).toBe("from-git");
  });
});
