import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { PRODUCT } from "@marketingagent/engine";
import { parseVideo, type VideoJson } from "@marketingagent/schema";
import { ProjectError, projectPaths } from "./project.js";

const WIDTH = 6.4;

/** A flat two part badge as a static SVG: nothing is fetched when a README shows it. */
export function badgeSvg(): string {
  const left = "made with";
  const right = PRODUCT.name;
  const lw = Math.round(left.length * WIDTH + 14);
  const rw = Math.round(right.length * WIDTH + 14);
  const total = lw + rw;
  const label = `${left} ${right}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${total}" height="20" role="img" aria-label="${label}">
  <title>${label}</title>
  <linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-opacity=".12"/></linearGradient>
  <clipPath id="r"><rect width="${total}" height="20" rx="3" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${lw}" height="20" fill="#3a3a3c"/>
    <rect x="${lw}" width="${rw}" height="20" fill="#d9472b"/>
    <rect width="${total}" height="20" fill="url(#s)"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">
    <text x="${lw / 2}" y="14">${left}</text>
    <text x="${lw + rw / 2}" y="14" font-weight="bold">${right}</text>
  </g>
</svg>
`;
}

export interface BadgeResult {
  svg: string;
  /** The Markdown to paste into a README. */
  markdown: string;
  html: string;
}

export async function writeBadge(
  out: string,
  readmeDir: string = dirname(out),
): Promise<BadgeResult> {
  const file = resolve(out);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, badgeSvg());
  const rel = relative(resolve(readmeDir), file).replace(/\\/g, "/");
  const alt = `Made with ${PRODUCT.name}`;
  return {
    svg: file,
    markdown: `[![${alt}](${rel})](https://${PRODUCT.home})`,
    html: `<a href="https://${PRODUCT.home}"><img src="${rel}" alt="${alt}"></a>`,
  };
}

export const MADE_WITH_ID = "made-with";

export interface EndCardResult {
  changed: boolean;
  scene?: string | undefined;
}

/** Adds (or removes) the closing "Made with" card in a project. Off unless asked for. */
export async function setEndCard(projectDir: string, on: boolean): Promise<EndCardResult> {
  const paths = projectPaths(projectDir);
  if (!existsSync(paths.videoJson))
    throw new ProjectError("no-project", `There is no video.json in ${paths.root}.`);
  const parsed = parseVideo(JSON.parse(await readFile(paths.videoJson, "utf8")));
  if (!parsed.ok)
    throw new ProjectError("invalid-video", `video.json has ${parsed.issues.length} problems.`);
  const video: VideoJson = parsed.video;
  const has = video.scenes.some((s) => s.id === MADE_WITH_ID);
  if (on === has) return { changed: false };
  if (!on) {
    video.scenes = video.scenes.filter((s) => s.id !== MADE_WITH_ID);
    const last = video.scenes.at(-1);
    if (last) delete (last as { transitionOut?: unknown }).transitionOut;
  } else {
    const last = video.scenes.at(-1);
    const card = {
      id: MADE_WITH_ID,
      template: "made-with",
      params: { name: PRODUCT.name, url: PRODUCT.home, tone: "ground" },
      duration: 2.5,
    };
    if (last) {
      // It follows the last scene, a half second under it, through the pack's own transition.
      (last as { transitionOut?: unknown }).transitionOut = { type: "auto", duration: 0.5 };
      video.scenes.push({
        ...card,
        start: { scene: last.id, edge: "end", offset: -0.5 },
      } as (typeof video.scenes)[number]);
    } else video.scenes.push(card as (typeof video.scenes)[number]);
  }
  await writeFile(paths.videoJson, `${JSON.stringify(video, null, 2)}\n`);
  return { changed: true, scene: MADE_WITH_ID };
}
