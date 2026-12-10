import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, extname, isAbsolute, join, relative, resolve } from "node:path";
import {
  analyzeLogo,
  chooseReveal,
  imageSize,
  type LogoAnalysis,
  parseSvgLogo,
  type RevealStyle,
} from "@marketingagent/scenes";
import { parseVideo, resolveTiming, type VideoJson } from "@marketingagent/schema";
import { initProject, ProjectError, projectPaths, toPosix } from "./project.js";

const RASTER = /\.(png|jpe?g|webp)$/i;
const STYLES = [
  "stroke",
  "assemble",
  "mask",
  "glitch",
  "turn",
  "particles",
  "sweep",
  "morph",
] as const;
export type LogoStyle = (typeof STYLES)[number];

export interface LogoOptions {
  projectDir: string;
  /** An .svg, .png, .jpg or .webp file. Omit for a wordmark made from `text`. */
  file?: string | undefined;
  /** The wordmark. Needed when there is no file; drawn beside the mark when both are given. */
  text?: string | undefined;
  tagline?: string | undefined;
  url?: string | undefined;
  /** Force a reveal instead of choosing one. */
  style?: LogoStyle | undefined;
  /** Seconds of the opening sting. 0 leaves it out. Default 5. */
  sting?: number | undefined;
  /** Seconds of the closing outro. 0 leaves it out. Default 2. */
  outro?: number | undefined;
  /** Keep the colors of the file (default for a file with several colors) or draw in the pack's ink. */
  colors?: "ink" | "file" | undefined;
  /** Brand energy 0 to 1, tips close calls. Read from brand.json when present. */
  energy?: number | undefined;
  /** The scene id prefix. Default: logo. */
  id?: string | undefined;
}

export interface LogoResult {
  projectDir: string;
  created: boolean;
  file?: string | undefined;
  analysis: LogoAnalysis;
  style: LogoStyle;
  reason: string;
  scenes: string[];
  /** Film time of the downbeat the sonic logo lands on. */
  hit: number;
  warnings: string[];
}

/**
 * Logo animation: analyses the logo, picks the reveal that fits it, and adds a sting (the logo
 * landing on a downbeat, with the sonic logo on the hit) and a short outro to the project.
 * Vector logos can use any reveal; bitmaps only mask and light sweep (no tracing is done).
 */
export async function buildLogo(options: LogoOptions): Promise<LogoResult> {
  const root = resolve(options.projectDir);
  const paths = projectPaths(root);
  const warnings: string[] = [];
  let created = false;
  if (!existsSync(paths.videoJson)) {
    await initProject(
      options.text ?? basename(options.file ?? root, extname(options.file ?? "")),
      root,
    );
    created = true;
  }
  const parsed = parseVideo(JSON.parse(await readFile(paths.videoJson, "utf8")));
  if (!parsed.ok)
    throw new ProjectError("invalid-video", `video.json has ${parsed.issues.length} problems.`);
  const video: VideoJson = created ? { ...parsed.video, scenes: [] } : parsed.video;
  if (!options.file && !options.text)
    throw new ProjectError(
      "usage",
      "logo needs a logo file (.svg, .png, .jpg, .webp) or --text for a wordmark.",
    );

  // Bring the file into the project.
  let src: string | undefined;
  let analysis: LogoAnalysis;
  if (options.file) {
    const from = resolve(options.file);
    if (!existsSync(from)) throw new ProjectError("bad-asset", `${options.file} does not exist.`);
    const inside = relative(root, from);
    if (!inside.startsWith("..") && !isAbsolute(inside)) src = toPosix(inside);
    else {
      await mkdir(join(root, "assets", "brand"), { recursive: true });
      src = `assets/brand/${basename(from)
        .toLowerCase()
        .replace(/[^a-z0-9.]+/g, "-")}`;
      await copyFile(from, join(root, src));
    }
    const bytes = await readFile(join(root, src));
    if (RASTER.test(src)) {
      const size = imageSize(bytes);
      if (!size) throw new ProjectError("bad-asset", `Could not read the size of ${options.file}.`);
      analysis = analyzeLogo({ raster: size });
    } else if (extname(src).toLowerCase() === ".svg") {
      const svg = parseSvgLogo(Buffer.from(bytes).toString("utf8"));
      if (svg.parts.length === 0)
        throw new ProjectError(
          "bad-asset",
          `${options.file} has no shapes to draw. Convert text to outlines and try again.`,
        );
      warnings.push(...svg.warnings);
      analysis = analyzeLogo(svg);
    } else
      throw new ProjectError("bad-asset", `${options.file} is not an SVG, PNG, JPEG or WebP file.`);
  } else analysis = analyzeLogo({ wordmark: true });

  let energy = options.energy;
  if (energy === undefined && existsSync(join(root, "brand.json"))) {
    try {
      energy = (
        JSON.parse(await readFile(join(root, "brand.json"), "utf8")) as {
          tone?: { energy?: number };
        }
      ).tone?.energy;
    } catch {
      energy = undefined;
    }
  }
  const picked = chooseReveal(analysis, energy ?? 0.5);
  let style: LogoStyle = picked.style;
  let reason = picked.reason;
  if (options.style) {
    if (analysis.kind === "raster" && !["mask", "sweep"].includes(options.style))
      throw new ProjectError(
        "usage",
        `A bitmap logo can only use the mask or sweep reveal, not ${options.style}. Give an SVG for the others (tracing a bitmap is not done: the available tracers are GPL).`,
      );
    style = options.style;
    reason = `chosen with --style ${options.style}`;
  }
  const colors =
    options.colors ?? (analysis.colors >= 2 || analysis.kind === "raster" ? "file" : "ink");

  const prefix = options.id ?? "logo";
  const taken = new Set(video.scenes.map((s) => s.id));
  const unique = (id: string) => {
    let out = id;
    for (let n = 2; taken.has(out); n++) out = `${id}-${n}`;
    taken.add(out);
    return out;
  };
  const stingSec = options.sting ?? 5;
  const outroSec = options.outro ?? 2;
  const markParams = {
    style,
    ...(src ? { src } : {}),
    ...(options.text ? { text: options.text } : {}),
    ...(src ? { colors } : {}),
  };
  const scenes: string[] = [];
  // The sting is first when the project is new, else it is appended.
  const before = resolveTiming(video, video.meta.fps);
  const startAt = created || video.scenes.length === 0 ? 0 : before.duration;
  let hit = 0;
  if (stingSec > 0) {
    const at = Math.round(Math.min(2.4, Math.max(1.0, stingSec * 0.32)) * 20) / 20;
    const id = unique(`${prefix}-sting`);
    video.scenes.push({
      id,
      duration: stingSec,
      template: "logo-reveal",
      params: { ...markParams, ...(options.tagline ? { tagline: options.tagline } : {}), at },
    });
    scenes.push(id);
    hit = Math.round((startAt + at) * 1000) / 1000;
    video.markers = { ...video.markers, hits: { ...video.markers?.hits, logo: hit } };
  }
  if (outroSec > 0) {
    const id = unique(`${prefix}-outro`);
    video.scenes.push({
      id,
      duration: outroSec,
      template: "logo-outro",
      params: {
        ...markParams,
        ...(options.url ? { url: options.url } : {}),
        leave: Math.min(0.9, Math.max(0.4, outroSec * 0.3)),
      },
    });
    scenes.push(id);
  }
  await writeFile(paths.videoJson, `${JSON.stringify(video, null, 2)}\n`);
  return { projectDir: root, created, file: src, analysis, style, reason, scenes, hit, warnings };
}
