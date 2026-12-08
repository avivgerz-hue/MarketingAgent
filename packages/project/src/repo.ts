import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, join, resolve } from "node:path";
import { findBrowser, PRODUCT, run } from "@marketingagent/engine";
import { imageSize } from "@marketingagent/scenes";
import { type CaptureFlowResult, captureFlow } from "./capture-flow.js";
import { initProject, ProjectError } from "./project.js";
import { pickImage, planRepoFilm, type RepoAsset, type RepoPlan } from "./repo-film.js";
import { cloneRepo, parseGithubUrl, type RepoFacts, scanRepo } from "./repo-scan.js";

export interface RepoOptions {
  /** A folder, or a public GitHub address. */
  source: string;
  /** Where the film project goes. Default: ./<name>-film. */
  dir?: string | undefined;
  length?: number | undefined;
  shortLength?: number | undefined;
  madeWith?: boolean | undefined;
  voice?: boolean | undefined;
  pack?: string | undefined;
  /** A command whose output is shown in the film (opt in: it runs the repository's code). */
  helpCommand?: string | undefined;
  /** Skip the browser capture of the repository's own page. */
  noCapture?: boolean | undefined;
  log?: ((line: string) => void) | undefined;
}

export interface RepoResult {
  projectDir: string;
  shortDir: string;
  facts: RepoFacts;
  plan: Pick<RepoPlan, "brief" | "picked" | "problems" | "left">;
  concept: string;
  pack: string;
  scenes: { film: string[]; short: string[] };
  capture?: { name: string; shots: number; blurred: number } | undefined;
  image?: string | undefined;
  warnings: string[];
  files: string[];
}

const slug = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "repo";

/** A frame of a GIF, or the image itself, copied into the project as a PNG or JPEG. */
async function copyImage(
  from: string,
  intoDir: string,
  name: string,
  warnings: string[],
): Promise<RepoAsset | undefined> {
  const ext = extname(from).toLowerCase();
  await mkdir(intoDir, { recursive: true });
  if (ext === ".gif") {
    const out = join(intoDir, `${name}.png`);
    const r = await run("ffmpeg", [
      "-v",
      "error",
      "-ss",
      "1",
      "-i",
      from,
      "-frames:v",
      "1",
      "-y",
      out,
    ]);
    if (r.code !== 0 || !existsSync(out)) {
      const first = await run("ffmpeg", ["-v", "error", "-i", from, "-frames:v", "1", "-y", out]);
      if (first.code !== 0 || !existsSync(out)) {
        warnings.push(`Could not read a frame from ${basename(from)}, so it is not used.`);
        return undefined;
      }
    }
    return { from, to: `assets/repo/${name}.png` };
  }
  await cp(from, join(intoDir, `${name}${ext}`));
  return { from, to: `assets/repo/${name}${ext}` };
}

/** The flow that opens the repository's own page: look at it, then scroll down and back. */
export function repoFlow(name: string, entry: string): string {
  const path = entry.replace(/^\.\//, "");
  return [
    `name: ${name}`,
    "viewport: { width: 1600, height: 900 }",
    "scale: 2",
    "steps:",
    `  - goto: /${path === "index.html" ? "" : path}`,
    "    name: first-look",
    "  - scroll: { by: 600 }",
    "    name: further-down",
    "",
  ].join("\n");
}

/**
 * The whole path from a repository to two film projects: read it, plan from what it says, copy the
 * pictures in, look at its page with the browser when it has one, and write the 30 second film and
 * the 15 second vertical short. Then the usual commands take over (voice, music, sfx, check, render).
 */
export async function buildRepoFilm(options: RepoOptions): Promise<RepoResult> {
  const log = options.log ?? (() => {});
  const warnings: string[] = [];
  const github = parseGithubUrl(options.source);
  let work: string | undefined;
  let root: string;
  let source: RepoFacts["source"];
  if (github) {
    work = await mkdtemp(join(tmpdir(), "ma-repo-"));
    root = join(work, github.repo);
    log(`Cloning ${github.url} (public, read only) ...`);
    await cloneRepo(github.url, root);
    source = { kind: "git", path: root, url: github.url };
  } else {
    root = resolve(options.source);
    if (!existsSync(root))
      throw new ProjectError("bad-asset", `${options.source} is not a folder or a GitHub address.`);
    source = { kind: "local", path: root };
  }
  try {
    log("Reading the repository ...");
    const facts = await scanRepo(root, { helpCommand: options.helpCommand, source });
    warnings.push(...facts.warnings);
    const name = slug(facts.title);
    const dir = resolve(options.dir ?? `${name}-film`);
    const shortDir = join(dir, "short");
    if (existsSync(join(dir, "video.json")))
      throw new ProjectError("exists", `${dir} already has a video.json. Choose another --dir.`);
    await initProject(facts.title, dir);
    await mkdir(shortDir, { recursive: true });
    await initProject(`${facts.title} short`, shortDir);

    // Pictures the film can use.
    let image: RepoAsset | undefined;
    const picked = pickImage(facts.images);
    if (picked?.file) {
      image = await copyImage(
        join(root, picked.file),
        join(dir, "assets", "repo"),
        "screenshot",
        warnings,
      );
      const size = image ? imageSize(await readFile(join(dir, image.to))) : undefined;
      if (image && size) {
        const ratio = size.width / size.height;
        if (ratio > 2.2 || ratio < 0.4) {
          // A banner or a strip in a device frame would be cropped to nothing useful.
          warnings.push(
            `${picked.file} is ${size.width} by ${size.height}, too ${ratio > 1 ? "wide" : "narrow"} for a device frame, so it is not shown.`,
          );
          await rm(join(dir, image.to), { force: true });
          image = undefined;
        } else image = { ...image, width: size.width, height: size.height };
      }
    }
    let captureInfo: RepoResult["capture"];
    let manifest: string | undefined;
    if (facts.ui && !options.noCapture) {
      if (!findBrowser())
        warnings.push("No Chrome was found, so the repository's page was not captured.");
      else {
        log(`Capturing ${facts.ui.entry} in a browser ...`);
        try {
          const captureName = slug(`${name}-page`);
          const result: CaptureFlowResult = await captureFlow({
            target: join(root, facts.ui.folder === "." ? "" : facts.ui.folder),
            flow: repoFlow(
              captureName,
              facts.ui.entry.slice(facts.ui.folder === "." ? 0 : facts.ui.folder.length + 1),
            ),
            projectDir: dir,
          });
          manifest = `assets/capture/${captureName}/manifest.json`;
          const blurred =
            (result.manifest as unknown as { privacy?: { total?: number } }).privacy?.total ?? 0;
          captureInfo = { name: captureName, shots: result.files.length, blurred };
        } catch (error) {
          warnings.push(
            `The page could not be captured: ${(error as Error).message.split("\n")[0]}`,
          );
        }
      }
    }

    const plan = planRepoFilm(facts, image, manifest ? { manifest } : undefined, {
      length: options.length,
      shortLength: options.shortLength,
      madeWith: options.madeWith,
      madeWithName: PRODUCT.name,
      madeWithUrl: PRODUCT.home,
      voice: options.voice,
      pack: options.pack,
    });
    const write = async (to: string, video: unknown) =>
      writeFile(join(to, "video.json"), `${JSON.stringify(video, null, 2)}\n`);
    await write(dir, plan.film);
    await write(shortDir, plan.short);
    if (image || manifest) {
      // The short has its own copy of the pictures, so it renders on its own.
      for (const sub of ["assets/repo", manifest ? dirOf(manifest) : ""]) {
        if (sub && existsSync(join(dir, sub))) {
          await mkdir(join(shortDir, sub), { recursive: true });
          await cp(join(dir, sub), join(shortDir, sub), { recursive: true });
        }
      }
    }
    await writeFile(join(dir, "brief.md"), `${plan.brief}\n\nChosen: ${plan.picked}\n`);
    await writeFile(join(dir, "concepts.json"), `${JSON.stringify(plan.doc, null, 2)}\n`);
    await writeFile(join(dir, "repo.json"), `${JSON.stringify(slimFacts(facts), null, 2)}\n`);
    const files = ["video.json", "short/video.json", "brief.md", "concepts.json", "repo.json"];
    return {
      projectDir: dir,
      shortDir,
      facts,
      plan: { brief: plan.brief, picked: plan.picked, problems: plan.problems, left: plan.left },
      concept: plan.concept.id,
      pack: plan.concept.pack,
      scenes: {
        film: (plan.film as unknown as { scenes: { id: string }[] }).scenes.map((s) => s.id),
        short: (plan.short as unknown as { scenes: { id: string }[] }).scenes.map((s) => s.id),
      },
      capture: captureInfo,
      image: image?.to,
      warnings,
      files,
    };
  } finally {
    if (work) await rm(work, { recursive: true, force: true });
  }
}

const dirOf = (file: string): string => file.split("/").slice(0, -1).join("/");

/** The facts without the bulky parts, for repo.json. */
function slimFacts(f: RepoFacts): unknown {
  return {
    ...f,
    readme: f.readme
      ? {
          ...f.readme,
          blocks: f.readme.blocks.length,
          sections: f.readme.sections.map((s) => s.heading),
        }
      : undefined,
    source: { kind: f.source.kind, ...(f.source.url ? { url: f.source.url } : {}) },
  };
}

export async function readRepoFacts(dir: string): Promise<unknown> {
  return JSON.parse(await readFile(join(resolve(dir), "repo.json"), "utf8"));
}
