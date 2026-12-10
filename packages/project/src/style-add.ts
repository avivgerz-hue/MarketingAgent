import { existsSync, readdirSync, readFileSync } from "node:fs";
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { type Runner, run } from "@marketingagent/engine";
import { addStylesRoot, listBuiltInPacks, PACK_FILES, validatePack } from "@marketingagent/scenes";
import { ProjectError } from "./project.js";

/** Licenses a pack may carry, the same list every dependency of this project is held to. */
export const ALLOWED_PACK_LICENSES = [
  "MIT",
  "MIT-0",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "0BSD",
  "ISC",
  "CC0-1.0",
  "OFL-1.1",
] as const;

const TEXT_PATTERNS: [string, RegExp][] = [
  ["MIT-0", /MIT No Attribution/i],
  ["MIT", /Permission is hereby granted, free of charge, to any person obtaining a copy/i],
  ["Apache-2.0", /Apache License[\s\S]{0,40}Version 2\.0/i],
  ["BSD-3-Clause", /Redistribution and use in source and binary forms[\s\S]*Neither the name/i],
  ["BSD-2-Clause", /Redistribution and use in source and binary forms/i],
  [
    "0BSD",
    /Permission to use, copy, modify, and\/or distribute this software for any purpose with or without fee is hereby granted\.(?![\s\S]{0,40}provided)/i,
  ],
  ["ISC", /Permission to use, copy, modify, and\/or distribute this software for any purpose/i],
  ["CC0-1.0", /CC0 1\.0 Universal|Creative Commons Zero/i],
  ["OFL-1.1", /SIL OPEN FONT LICENSE/i],
];

/** The SPDX id a license file or header names, or undefined when it is not one we know. */
export function detectPackLicense(text: string): string | undefined {
  const tagged = /SPDX-License-Identifier:\s*([A-Za-z0-9.+-]+)/.exec(text);
  if (tagged) return tagged[1];
  return TEXT_PATTERNS.find(([, pattern]) => pattern.test(text))?.[0];
}

export interface FoundPack {
  id: string;
  dir: string;
}

/** Every folder under `root` (or `root` itself) that is a style pack: it has a tokens.json. */
export function findPacks(root: string): FoundPack[] {
  if (existsSync(join(root, "tokens.json"))) {
    // a pack at the top of a repository is named by its own tokens, not by the folder it was cloned into
    let id = basename(resolve(root));
    try {
      const named = (
        JSON.parse(readFileSync(join(root, "tokens.json"), "utf8")) as { id?: unknown }
      ).id;
      if (typeof named === "string") id = named;
    } catch {
      // the validation below reports unreadable tokens
    }
    return [{ id, dir: root }];
  }
  const found: FoundPack[] = [];
  for (const candidate of [root, join(root, "styles")]) {
    if (!existsSync(candidate)) continue;
    for (const entry of readdirSync(candidate, { withFileTypes: true })) {
      if (entry.isDirectory() && existsSync(join(candidate, entry.name, "tokens.json")))
        found.push({ id: entry.name, dir: join(candidate, entry.name) });
    }
  }
  return found;
}

function licenseOf(packDir: string, repoRoot: string): { id?: string; file?: string } {
  const names = ["LICENSE", "LICENSE.md", "LICENSE.txt", "LICENCE", "COPYING", "UNLICENSE"];
  for (const dir of [packDir, repoRoot]) {
    for (const name of names) {
      const file = join(dir, name);
      if (existsSync(file)) {
        const id = detectPackLicense(readFileSync(file, "utf8"));
        return { ...(id ? { id } : {}), file };
      }
    }
  }
  const tokens = join(packDir, "README.md");
  if (existsSync(tokens)) {
    const id = detectPackLicense(readFileSync(tokens, "utf8"));
    if (id) return { id, file: tokens };
  }
  return {};
}

export interface AddStyleOptions {
  /** Replace a pack that is already in the project. */
  force?: boolean | undefined;
  /** Only check: copy nothing. */
  dryRun?: boolean | undefined;
  runner?: Runner | undefined;
}

export interface AddStyleResult {
  added: { id: string; license: string; to: string; warnings: string[] }[];
  dryRun: boolean;
}

/**
 * Adds community style packs to a project's own `styles/` folder, after `styles validate` and a
 * license check. The source is a folder or a git URL (cloned shallow into a temp folder: this is
 * authoring time, nothing reaches the network when a film renders). A pack needs a known license
 * from the allowlist and passes the same validation as a built-in one.
 */
export async function addStylePacks(
  source: string,
  projectDir: string,
  options: AddStyleOptions = {},
): Promise<AddStyleResult> {
  const runner = options.runner ?? run;
  let root = resolve(source);
  let temp: string | undefined;
  let stage: string | undefined;
  try {
    if (/^(https?:\/\/|git@|ssh:\/\/|git:\/\/)/.test(source) || /\.git$/.test(source)) {
      temp = await mkdtemp(join(tmpdir(), "ma-style-"));
      const cloned = await runner(
        "git",
        ["clone", "--depth", "1", "--quiet", source, join(temp, "src")],
        {
          timeoutMs: 120_000,
        },
      );
      if (cloned.spawnError || cloned.code !== 0)
        throw new ProjectError(
          "usage",
          `Could not clone ${source}: ${(cloned.stderr || cloned.spawnError || "").trim().split("\n").pop()}`,
        );
      root = join(temp, "src");
    } else if (!existsSync(root)) {
      throw new ProjectError("usage", `${source} is not a folder or a git URL.`);
    }
    const packs = findPacks(root);
    if (packs.length === 0)
      throw new ProjectError(
        "usage",
        `No style pack found in ${source}. A pack is a folder with ${PACK_FILES.join(", ")}.`,
      );
    const builtIn = new Set(listBuiltInPacks());
    const target = join(resolve(projectDir), "styles");
    const added: AddStyleResult["added"] = [];
    for (const pack of packs) {
      if (builtIn.has(pack.id))
        throw new ProjectError(
          "usage",
          `"${pack.id}" is the name of a built-in pack. Rename the folder.`,
        );
      if (existsSync(join(target, pack.id)) && !options.force)
        throw new ProjectError(
          "usage",
          `The project already has a pack "${pack.id}". Use --force to replace it.`,
        );
      const missing = PACK_FILES.filter((f) => !existsSync(join(pack.dir, f)));
      if (missing.length > 0)
        throw new ProjectError("usage", `Pack "${pack.id}" is missing ${missing.join(", ")}.`);
      const license = licenseOf(pack.dir, root);
      if (!license.id)
        throw new ProjectError(
          "usage",
          `Pack "${pack.id}" has no license this project can accept. Add a LICENSE file (${ALLOWED_PACK_LICENSES.join(", ")}).`,
        );
      if (!(ALLOWED_PACK_LICENSES as readonly string[]).includes(license.id))
        throw new ProjectError(
          "usage",
          `Pack "${pack.id}" is licensed ${license.id}. Only ${ALLOWED_PACK_LICENSES.join(", ")} are accepted.`,
        );
      // validate it as it will be used: staged in a folder named by its id, which is searched before the built-ins
      stage ??= await mkdtemp(join(tmpdir(), "ma-style-stage-"));
      const staged = join(stage, pack.id);
      await rm(staged, { recursive: true, force: true });
      await cp(pack.dir, staged, { recursive: true, filter: (p) => basename(p) !== ".git" });
      addStylesRoot(stage);
      const report = validatePack(pack.id);
      if (!report.ok)
        throw new ProjectError(
          "usage",
          `Pack "${pack.id}" fails validation:\n${report.errors.map((e) => `  ${e}`).join("\n")}`,
        );
      if (!options.dryRun) {
        await mkdir(target, { recursive: true });
        await rm(join(target, pack.id), { recursive: true, force: true });
        await cp(staged, join(target, pack.id), { recursive: true });
        if (license.file && !existsSync(join(target, pack.id, basename(license.file))))
          await cp(license.file, join(target, pack.id, `LICENSE-${pack.id}`));
      }
      added.push({
        id: pack.id,
        license: license.id,
        to: join(target, pack.id),
        warnings: report.warnings,
      });
    }
    return { added, dryRun: Boolean(options.dryRun) };
  } finally {
    if (temp) await rm(temp, { recursive: true, force: true });
    if (stage) await rm(stage, { recursive: true, force: true });
  }
}
