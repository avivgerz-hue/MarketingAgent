import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { PRODUCT } from "@marketingagent/engine";
import { addStylesRoot } from "@marketingagent/scenes";
import {
  formatIssues,
  type Issue,
  parseVideo,
  type StyleMix,
  type VideoJson,
} from "@marketingagent/schema";
import { syncVersions } from "./edits/versions.js";

export class ProjectError extends Error {
  override name = "ProjectError";
  constructor(
    readonly code:
      | "no-project"
      | "invalid-video"
      | "exists"
      | "compile-failed"
      | "lint-failed"
      | "bad-asset"
      | "gif-too-large"
      | "no-concepts"
      | "no-launch"
      | "invalid-launch"
      | "no-goal"
      | "invalid-goal"
      | "research-failed"
      | "invalid-concepts"
      | "bad-repo"
      | "clone-failed"
      | "help-failed"
      | "usage",
    message: string,
    readonly issues?: Issue[],
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export interface ProjectPaths {
  root: string;
  videoJson: string;
  work: string;
  cache: string;
  renders: string;
  exports: string;
}

export function projectPaths(root: string): ProjectPaths {
  const dir = resolve(root);
  return {
    root: dir,
    videoJson: join(dir, "video.json"),
    work: join(dir, ".marketingagent", "work"),
    cache: join(dir, ".marketingagent", "cache", "clips"),
    renders: join(dir, "renders"),
    exports: join(dir, "exports"),
  };
}

export interface Project {
  paths: ProjectPaths;
  video: VideoJson;
  /** Reads a file inside the project. Refuses paths that leave it. */
  readAsset(path: string): Uint8Array;
}

/** A path with forward slashes, which is how every path inside video.json and the project is written, on every system. */
export function toPosix(path: string): string {
  return path.split(sep).join("/");
}

export function safeReadAsset(root: string, path: string): Uint8Array {
  if (isAbsolute(path))
    throw new ProjectError(
      "bad-asset",
      `"${path}" is an absolute path. Use a path inside the project folder.`,
    );
  const full = resolve(root, path);
  const rel = relative(root, full);
  if (rel.startsWith("..") || isAbsolute(rel)) {
    throw new ProjectError("bad-asset", `"${path}" is outside the project folder.`);
  }
  return readFileSync(full);
}

export interface LoadOptions {
  /** Use this style pack instead of the one in video.json, for this run only. Nothing is written. */
  pack?: string | undefined;
  /** Take parts of the look from other packs, for this run only. */
  mix?: StyleMix | undefined;
  /** Record video.json as a version when it changed since the last one. Default true. */
  record?: boolean | undefined;
}

export async function loadProject(dir: string, options: LoadOptions = {}): Promise<Project> {
  const paths = projectPaths(dir);
  if (!existsSync(paths.videoJson)) {
    throw new ProjectError(
      "no-project",
      `There is no video.json in ${paths.root}. Run \`${PRODUCT.cli} init <name>\` to make a project, or run this command inside one.`,
    );
  }
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(paths.videoJson, "utf8"));
  } catch (error) {
    throw new ProjectError(
      "invalid-video",
      `video.json is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  // A brand's own pack lives in the project (styles/<id>/), made by `brand --from`.
  if (existsSync(join(paths.root, "styles"))) addStylesRoot(join(paths.root, "styles"));
  const parsed = parseVideo(raw);
  if (!parsed.ok) {
    throw new ProjectError(
      "invalid-video",
      `video.json has ${parsed.issues.length} problem${parsed.issues.length === 1 ? "" : "s"}:\n${formatIssues(parsed.issues)}`,
      parsed.issues,
    );
  }
  if (options.record !== false) {
    // history is a convenience: a read only folder or a full disk must not stop a render
    try {
      syncVersions(paths.root);
    } catch {
      // nothing to record into
    }
  }
  const video =
    options.pack || options.mix
      ? {
          ...parsed.video,
          style: {
            ...parsed.video.style,
            ...(options.pack ? { pack: options.pack } : {}),
            ...(options.mix ? { mix: options.mix } : {}),
          },
        }
      : parsed.video;
  return { paths, video, readAsset: (path) => safeReadAsset(paths.root, path) };
}

/** The same project with another style pack, or a mix of packs, for this run only. */
export function withStyle(
  project: Project,
  style: { pack?: string | undefined; mix?: StyleMix | undefined },
): Project {
  return {
    ...project,
    video: {
      ...project.video,
      style: {
        ...project.video.style,
        ...(style.pack ? { pack: style.pack } : {}),
        // A new pack replaces the old mix: a mix describes parts of the previous pack.
        ...(style.mix ? { mix: style.mix } : { mix: undefined }),
      },
    },
  };
}

function slug(text: string): string {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return /^[a-z]/.test(cleaned) ? cleaned : `v-${cleaned}`.replace(/-$/, "") || "video";
}

/** A first film: three beats of one statement and a closing card. It renders cleanly in every aspect. */
export function starterVideo(name: string): VideoJson {
  const id = slug(name);
  const background = { id: "bg", component: "background" as const, props: {} };
  const label = (text: string) => ({
    id: "step",
    component: "text" as const,
    props: { text, role: "label" as const, color: "muted" as const },
    layout: { box: { col: 1, span: 6, row: 1, rows: 1 } },
    in: { preset: "rise" as const, unit: "words" as const, at: 0.1 },
  });
  const headline = (text: string) => ({
    id: "headline",
    component: "title" as const,
    props: { text, fit: "shrink" as const },
    layout: {
      box: { col: 1, span: 12, row: 3, rows: 8 },
      valign: "center" as const,
      at: { "9:16": { box: { row: 4, rows: 6 } }, "1:1": { box: { row: 3, rows: 7 } } },
    },
    in: { preset: "rise" as const, unit: "words" as const, at: 0.25 },
  });
  const rule = {
    id: "rule",
    component: "shape" as const,
    props: { kind: "line" as const, stroke: "ink" as const, strokeWidth: 8 },
    layout: { box: { col: 1, span: 3, row: 11, rows: 1 }, valign: "center" as const },
    in: { preset: "grow" as const, direction: "right" as const, at: 0.7, duration: 0.6 },
  };
  const beat = (sceneId: string, step: string, text: string, transitionOut?: "push" | "wipe") => ({
    id: sceneId,
    duration: 3.4,
    layers: [background, label(step), headline(text), rule],
    ...(transitionOut
      ? {
          transitionOut: {
            type: transitionOut,
            direction: transitionOut === "push" ? ("left" as const) : ("right" as const),
            duration: 0.5,
          },
        }
      : {}),
  });
  return {
    schema: 1,
    meta: { id, title: name, fps: 30, aspects: ["16:9", "9:16", "1:1"], seed: 1 },
    style: { pack: "swiss-minimal" },
    scenes: [
      beat("beat-one", "01 / 03", "One idea.", "push"),
      beat("beat-two", "02 / 03", "Then **another**.", "wipe"),
      beat("beat-three", "03 / 03", "Then the **point**."),
      {
        id: "outro",
        duration: 3.2,
        layers: [
          background,
          {
            id: "name",
            component: "title",
            props: { text: name, scale: 0.8, fit: "shrink" },
            layout: {
              box: { col: 1, span: 12, row: 4, rows: 5 },
              valign: "center",
              at: { "9:16": { box: { row: 5, rows: 3 } } },
            },
            in: { preset: "rise", unit: "words", at: 0.1 },
          },
          {
            id: "credit",
            component: "text",
            props: { text: `Made with ${PRODUCT.name}`, role: "label", color: "muted" },
            layout: { box: { col: 1, span: 12, row: 10, rows: 1 }, valign: "center" },
            in: { preset: "rise", unit: "lines", at: 0.35 },
          },
        ],
      },
    ],
  };
}

export interface InitResult {
  dir: string;
  files: string[];
}

export async function initProject(name: string, dir?: string): Promise<InitResult> {
  const trimmed = name.trim();
  if (!trimmed) throw new ProjectError("usage", "init needs a name for the video.");
  const root = resolve(dir ?? slug(trimmed));
  if (existsSync(join(root, "video.json"))) {
    throw new ProjectError(
      "exists",
      `${root} already has a video.json. Choose another name or folder.`,
    );
  }
  await mkdir(join(root, "assets"), { recursive: true });
  const files = ["video.json", "assets/.gitkeep", ".gitignore", "README.md"];
  await writeFile(join(root, "video.json"), `${JSON.stringify(starterVideo(trimmed), null, 2)}\n`);
  await writeFile(join(root, "assets", ".gitkeep"), "");
  await writeFile(
    join(root, ".gitignore"),
    "renders/\nexports/\n.marketingagent/\naudio/*.wav\naudio/.cache/\n",
  );
  await writeFile(
    join(root, "README.md"),
    `# ${trimmed}\n\nA ${PRODUCT.name} project. Edit \`video.json\`, then:\n\n\`\`\`bash\n${PRODUCT.cli} render --draft\n${PRODUCT.cli} sheet\n${PRODUCT.cli} render --master --aspect all\n\`\`\`\n`,
  );
  return { dir: root, files };
}

export { basename };
