import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, extname, join, relative, resolve } from "node:path";
import { type DeviceGuess, guessDevice, imageSize } from "@marketingagent/scenes";
import { parseVideo, type VideoJson } from "@marketingagent/schema";
import { initProject, ProjectError, projectPaths, toPosix } from "./project.js";

const KINDS = new Set([".png", ".jpg", ".jpeg", ".webp"]);

export interface ScreensOptions {
  /** The project folder. A video.json is made here when there is none. */
  projectDir: string;
  /** Screenshot files, in the order they are shown. */
  files: string[];
  /** Force the device frame instead of guessing it. */
  device?: DeviceGuess | "bleed";
  /** The scene id. Default: screens, then screens-2 and so on. */
  scene?: string;
  /** A name for a new project. Default: the folder name. */
  name?: string;
}

export interface ScreensResult {
  projectDir: string;
  created: boolean;
  scene: string;
  device: DeviceGuess | "bleed";
  reason: string;
  screens: { src: string; width: number; height: number; from: string }[];
  /** Screens whose shape differs from the first, so they are letterboxed in the device. */
  mismatched: string[];
}

function uniqueName(taken: Set<string>, base: string): string {
  const ext = extname(base);
  const stem = basename(base, ext)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  let name = `${stem || "screen"}${ext.toLowerCase()}`;
  for (let n = 2; taken.has(name); n++) name = `${stem || "screen"}-${n}${ext.toLowerCase()}`;
  taken.add(name);
  return name;
}

/**
 * Screens mode: copies screenshots into the project, guesses the device from the shape of the
 * first one, and adds a `screens-demo` scene with no hotspots yet. The agent then opens every
 * screenshot and writes the hotspots (see the skill). Nothing here touches the network.
 */
export async function buildScreens(options: ScreensOptions): Promise<ScreensResult> {
  if (options.files.length === 0)
    throw new ProjectError("usage", "screens needs at least one screenshot (PNG, JPEG or WebP).");
  if (options.files.length > 12)
    throw new ProjectError(
      "usage",
      `A screens scene holds up to 12 screenshots and ${options.files.length} were given. Make two scenes.`,
    );
  const root = resolve(options.projectDir);
  const paths = projectPaths(root);
  let created = false;
  if (!existsSync(paths.videoJson)) {
    await initProject(options.name ?? basename(root), root);
    created = true;
  }
  const raw = JSON.parse(await readFile(paths.videoJson, "utf8")) as unknown;
  const parsed = parseVideo(raw);
  if (!parsed.ok)
    throw new ProjectError("invalid-video", `video.json has problems: ${parsed.issues.length}.`);
  const video: VideoJson = created ? { ...parsed.video, scenes: [] } : parsed.video;

  const dest = join(root, "assets", "screens");
  await mkdir(dest, { recursive: true });
  const taken = new Set<string>();
  const screens: ScreensResult["screens"] = [];
  for (const file of options.files) {
    const from = resolve(file);
    if (!KINDS.has(extname(from).toLowerCase()))
      throw new ProjectError("bad-asset", `${file} is not a PNG, JPEG or WebP screenshot.`);
    if (!existsSync(from)) throw new ProjectError("bad-asset", `${file} does not exist.`);
    const bytes = await readFile(from);
    const size = imageSize(bytes);
    if (!size) throw new ProjectError("bad-asset", `Could not read the size of ${file}.`);
    const name = uniqueName(taken, basename(from));
    await copyFile(from, join(dest, name));
    screens.push({ src: `assets/screens/${name}`, width: size.width, height: size.height, from });
  }
  const first = screens[0] as ScreensResult["screens"][number];
  const guess = guessDevice(first.width, first.height);
  const device = options.device ?? guess.kind;
  const reason = options.device ? `chosen with --device ${options.device}` : guess.reason;
  const ratio = first.width / first.height;
  const mismatched = screens
    .filter((s) => Math.abs(s.width / s.height - ratio) / ratio > 0.08)
    .map((s) => s.src);

  const ids = new Set(video.scenes.map((s) => s.id));
  let scene = options.scene ?? "screens";
  if (options.scene && ids.has(scene))
    throw new ProjectError("usage", `A scene named "${scene}" already exists.`);
  for (let n = 2; ids.has(scene); n++) scene = `screens-${n}`;
  video.scenes.push({
    id: scene,
    template: "screens-demo",
    params: {
      device,
      screens: screens.map((s) => ({ src: s.src })),
    },
  });
  await writeFile(paths.videoJson, `${JSON.stringify(video, null, 2)}\n`);
  return {
    projectDir: root,
    created,
    scene,
    device,
    reason,
    screens: screens.map((s) => ({ ...s, src: toPosix(relative(root, join(root, s.src))) })),
    mismatched,
  };
}
