import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compileFilm, hasErrors } from "@marketingagent/compiler";
import { parseVideo } from "@marketingagent/schema";
import { afterEach, describe, expect, it } from "vitest";
import {
  brief,
  buildRepoFilm,
  classifyImage,
  cut,
  detectLicense,
  fitSnippet,
  ProjectError,
  parseGithubUrl,
  parseReadme,
  plain,
  readmeImages,
  scanRepo,
  spokenHook,
  stripName,
} from "../src/index.js";

const dirs: string[] = [];
function temp(): string {
  const d = mkdtempSync(join(tmpdir(), "ma-repo-"));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const MIT = `MIT License

Copyright (c) 2024 Someone

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction,
including without limitation the rights to use, copy, modify, merge, publish, distribute,
sublicense, and/or sell copies of the Software.`;

const README = `# Pocket

[![build](https://img.shields.io/badge/build-passing-green)](https://ci.example.com)

Pocket is a tiny key value store for scripts. It keeps everything in one file.

## Features

- **Fast**: reads take microseconds
- **One file**: no server, no setup
- **Safe writes**: every write is atomic

## Usage

\`\`\`js
import { open } from "pocket";
const db = open("notes.db");
db.set("name", "Ada");
console.log(db.get("name"));
\`\`\`

\`\`\`console
$ pocket get name
Ada
\`\`\`

## Install

\`\`\`bash
npm install pocket
\`\`\`

![The pocket shell](docs/screenshots/shell.png)
`;

function fixture(): string {
  const root = join(temp(), "pocket");
  mkdirSync(join(root, "docs", "screenshots"), { recursive: true });
  mkdirSync(join(root, "src"), { recursive: true });
  writeFileSync(join(root, "README.md"), README);
  writeFileSync(join(root, "LICENSE"), MIT);
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({
      name: "pocket",
      version: "1.2.0",
      description: "A tiny key value store for scripts.",
      license: "MIT",
      bin: { pocket: "bin/pocket.js" },
    }),
  );
  writeFileSync(
    join(root, "CHANGELOG.md"),
    "# Changes\n\n## 1.2.0 (2024-05-01)\n\n- Atomic writes\n- Faster open\n\n## 1.1.0\n\n- First\n",
  );
  writeFileSync(join(root, "src", "index.js"), "export const a = 1;\n");
  // A 4x4 PNG, drawn as a gradient of 1 pixel steps via the smallest valid file.
  writeFileSync(
    join(root, "docs", "screenshots", "shell.png"),
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAFklEQVR4nGP8z8Dwn4EIwESMolGFhBUBAFk4Af/Y3tC1AAAAAElFTkSuQmCC",
      "base64",
    ),
  );
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      ["-C", root, "-c", "user.name=A", "-c", "user.email=a@example.com", ...args],
      {
        stdio: "ignore",
      },
    );
  git("init", "-q");
  git("add", "-A");
  git("commit", "-qm", "feat: first");
  writeFileSync(join(root, "src", "more.js"), "export const b = 2;\n");
  git("add", "-A");
  git("commit", "-qm", "feat: more");
  git("tag", "-a", "v1.2.0", "-m", "Release 1.2.0");
  return root;
}

describe("reading a README", () => {
  it("finds the title, the first sentence, features, install and code", () => {
    const r = parseReadme(README, ".md");
    expect(r.title).toBe("Pocket");
    expect(r.tagline).toBe("Pocket is a tiny key value store for scripts");
    expect(r.features.map((f) => f.title)).toEqual(["Fast", "One file", "Safe writes"]);
    expect(r.features[0]?.body).toBe("reads take microseconds");
    expect(r.install).toBe("npm install pocket");
    expect(r.blocks.map((b) => b.lang)).toEqual(["js", "console", "bash"]);
  });

  it("skips badge rows and finds images in markdown and html", () => {
    const text = `![a](x.png) <img src="y.gif" alt="demo"> ![b](https://img.shields.io/b.svg)`;
    expect(readmeImages(text)).toEqual([
      { alt: "a", src: "x.png" },
      { alt: "b", src: "https://img.shields.io/b.svg" },
      { alt: "demo", src: "y.gif" },
    ]);
    expect(classifyImage("https://img.shields.io/b.svg", "")).toBe("badge");
    expect(classifyImage("media/demo.gif", "")).toBe("gif");
    expect(classifyImage("docs/screenshots/a.png", "")).toBe("screenshot");
    expect(classifyImage("assets/logo.svg", "")).toBe("logo");
  });

  it("turns markdown into plain words", () => {
    expect(plain("**Fast** [docs](https://x.y) with `code` <b>now</b>")).toBe(
      "Fast docs with code now",
    );
  });
});

describe("licenses", () => {
  it("names the common ones from the file text", () => {
    expect(detectLicense(MIT)).toBe("MIT");
    expect(detectLicense("Apache License\nVersion 2.0, January 2004")).toBe("Apache-2.0");
    expect(detectLicense("GNU GENERAL PUBLIC LICENSE Version 3")).toBe("GPL-3.0");
    expect(
      detectLicense("Redistribution and use in source and binary forms ... Neither the name"),
    ).toBe("BSD-3-Clause");
    expect(detectLicense("nothing here")).toBeUndefined();
  });
});

describe("words for the screen", () => {
  it("cuts at a word and never ends on a joining word", () => {
    expect(cut("Terminal string styling done right today", 24)).toBe("Terminal string styling");
    expect(cut("short", 24)).toBe("short");
    expect(brief("A simple, fast and user-friendly alternative to find", 4)).toBe("A simple fast");
    expect(brief("Fast: reads take microseconds", 3)).toBe("Fast");
    expect(brief("every model and library is permissive", 4, true)).toBe("");
    expect(brief("very fast tool", 4)).toBe("fast tool");
  });

  it("makes a hook that fits the first second and a half", () => {
    const words = (t: string) => t.split(/\s+/).length;
    for (const [title, tagline] of [
      ["Pocket", "A tiny key value store for scripts"],
      ["chalk", "Terminal string styling done right"],
      ["MarketingAgent", "An open-source Agent Skill that makes professional animated videos"],
    ] as const) {
      expect(words(spokenHook(title, tagline))).toBeLessThanOrEqual(7);
    }
  });

  it("drops the name from the front of a tagline", () => {
    expect(stripName("Pocket: a tiny store", ["Pocket"])).toBe("A tiny store");
    expect(stripName("Pocket is a tiny store", ["pocket"])).toBe("A tiny store");
    expect(stripName("A tiny store", ["Pocket"])).toBe("A tiny store");
  });

  it("fits a snippet to a code scene or says it does not", () => {
    expect(fitSnippet("a = 1\nb = 2")).toBe("a = 1\nb = 2");
    expect(fitSnippet(`${"x".repeat(80)}\n${"y".repeat(80)}`)).toBeUndefined();
    expect(fitSnippet("one line")).toBeUndefined();
    expect(
      fitSnippet(Array.from({ length: 30 }, (_, i) => `line ${i}`).join("\n")),
    ).toBeUndefined();
  });

  it("reads GitHub addresses", () => {
    expect(parseGithubUrl("https://github.com/sindresorhus/is")).toEqual({
      owner: "sindresorhus",
      repo: "is",
      url: "https://github.com/sindresorhus/is",
    });
    expect(parseGithubUrl("git@github.com:a/b.git")?.repo).toBe("b");
    expect(parseGithubUrl("./relative")).toBeUndefined();
  });
});

describe("scanRepo", () => {
  it("reads a repository into facts", async () => {
    const facts = await scanRepo(fixture());
    expect(facts.title).toBe("Pocket");
    expect(facts.tagline).toBe("A tiny key value store for scripts");
    expect(facts.license).toEqual({ spdx: "MIT", file: "LICENSE", permissive: true });
    expect(facts.manifest?.bin).toEqual(["pocket"]);
    expect(facts.install).toBe("npm install pocket");
    expect(facts.history).toMatchObject({ commits: 2, contributors: 1, shallow: false, tags: 1 });
    expect(facts.release).toMatchObject({ version: "1.2.0", date: "2024-05-01" });
    expect(facts.release?.notes).toEqual(["Atomic writes", "Faster open"]);
    expect(facts.snippets[0]).toMatchObject({ lang: "js", origin: "readme" });
    expect(facts.cli).toEqual({ command: "pocket get name", output: ["Ada"], origin: "readme" });
    expect(facts.images.map((i) => i.file)).toEqual(["docs/screenshots/shell.png"]);
    expect(facts.languages[0]?.name).toBe("JavaScript");
    expect(facts.warnings).toEqual([]);
  });

  it("warns when there is no license and keeps going without a git history", async () => {
    const root = join(temp(), "bare");
    mkdirSync(root);
    writeFileSync(join(root, "README.md"), "# Bare\n\nBare is a thing that does one job well.\n");
    const facts = await scanRepo(root);
    expect(facts.license).toBeUndefined();
    expect(facts.history).toBeUndefined();
    expect(facts.warnings.join(" ")).toMatch(/No license/);
  });

  it("only runs a help command when asked, and says when it fails", async () => {
    const root = fixture();
    const ran = await scanRepo(root, { helpCommand: "echo 'usage: pocket <key>'" });
    expect(ran.cli).toEqual({
      command: "echo 'usage: pocket <key>'",
      output: ["usage: pocket <key>"],
      origin: "run",
    });
    await expect(scanRepo(root, { helpCommand: "exit 3" })).rejects.toThrow(ProjectError);
    await expect(scanRepo(join(root, "nope"))).rejects.toThrow(/not a folder/);
  });
});

describe("buildRepoFilm", () => {
  it("writes a film and a short that compile and say what the repository says", async () => {
    const root = fixture();
    const out = join(temp(), "film");
    const result = await buildRepoFilm({ source: root, dir: out, noCapture: true });
    expect(result.scenes.film).toEqual(["hook", "does", "ui", "terminal", "cta", "made-with"]);
    expect(result.scenes.short).toEqual(["hook", "ui", "cta", "made-with"]);
    expect(result.plan.problems.filter((p) => p.severity === "error")).toEqual([]);
    for (const dir of [out, result.shortDir]) {
      const parsed = parseVideo(JSON.parse(readFileSync(join(dir, "video.json"), "utf8")));
      if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
      for (const aspect of parsed.video.meta.aspects) {
        const film = compileFilm({
          video: parsed.video,
          aspect,
          shortSide: 360,
          fps: 15,
          readAsset: (p) => readFileSync(join(dir, p)),
        });
        expect(hasErrors(film.diagnostics), `${dir} ${aspect}`).toBe(false);
      }
    }
    const film = JSON.parse(readFileSync(join(out, "video.json"), "utf8"));
    const short = JSON.parse(readFileSync(join(result.shortDir, "video.json"), "utf8"));
    expect(film.meta.aspects).toEqual(["16:9", "9:16"]);
    expect(short.meta.aspects).toEqual(["9:16"]);
    const total = (v: { scenes: { start: number; duration: number }[] }) =>
      Math.max(...v.scenes.map((s) => s.start + s.duration));
    expect(total(film)).toBeCloseTo(30, 0);
    expect(total(short)).toBeCloseTo(15, 0);
    // Real output and the real picture, copied from the repository.
    const terminal = film.scenes.find((s: { id: string }) => s.id === "terminal");
    expect(terminal.params.commands[0]).toEqual({ cmd: "pocket get name", output: ["Ada"] });
    expect(JSON.stringify(film)).toContain("MarketingAgent");
  });

  it("shows real code when the film is long enough for it", async () => {
    const out = join(temp(), "film");
    const result = await buildRepoFilm({
      source: fixture(),
      dir: out,
      noCapture: true,
      length: 45,
    });
    expect(result.scenes.film).toContain("code");
    const film = JSON.parse(readFileSync(join(out, "video.json"), "utf8"));
    const code = film.scenes.find((s: { id: string }) => s.id === "code");
    expect(code.params.code).toContain('open("notes.db")');
    expect(code.params.lang).toBe("js");
  });

  it("leaves the Made with card and the voice out when asked", async () => {
    const out = join(temp(), "film");
    const result = await buildRepoFilm({
      source: fixture(),
      dir: out,
      noCapture: true,
      madeWith: false,
      voice: false,
    });
    expect(result.scenes.film).not.toContain("made-with");
    const film = JSON.parse(readFileSync(join(out, "video.json"), "utf8"));
    expect(film.audio?.voice).toBeUndefined();
  });

  it("refuses to overwrite a project and a folder that is not there", async () => {
    const root = fixture();
    const out = join(temp(), "film");
    await buildRepoFilm({ source: root, dir: out, noCapture: true });
    await expect(buildRepoFilm({ source: root, dir: out, noCapture: true })).rejects.toThrow(
      /already has/,
    );
    await expect(buildRepoFilm({ source: join(root, "missing") })).rejects.toThrow(ProjectError);
  });
});
