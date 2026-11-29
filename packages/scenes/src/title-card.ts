import { addRuntimeAssets, FONTS, fontFaceCss } from "./assets.js";
import { escapeHtml, type ProjectFiles } from "./project.js";

export interface TitleCardPalette {
  /** Page ground. */
  ground: string;
  /** Slightly lifted centre of the ground, for depth. */
  groundLift: string;
  ink: string;
  muted: string;
  accent: string;
}

export const DEFAULT_PALETTE: TitleCardPalette = {
  ground: "#0e0d0b",
  groundLift: "#1c1914",
  ink: "#f4efe6",
  muted: "#a89f90",
  accent: "#ff5a2c",
};

export interface TitleCardParams {
  title: string;
  tagline?: string | undefined;
  width?: number | undefined;
  height?: number | undefined;
  fps?: number | undefined;
  durationSec?: number | undefined;
  palette?: TitleCardPalette | undefined;
  compositionId?: string | undefined;
}

export interface TitleCardPlan {
  files: ProjectFiles;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  /** When the last piece of text finishes arriving, in seconds. */
  textSettledAtSec: number;
}

/** How long a block of text must sit still on screen: enough to read it twice. */
export function minimumHoldSec(wordCount: number): number {
  // One big word is read in a glance: kinetic type may flash it for under a second.
  if (wordCount <= 1) return 0.8;
  return Math.max(1.5, (2 * wordCount) / 3.3);
}

export const MIN_TITLE_CARD_SEC = 4;

/**
 * One wordmark, one tasteful reveal. Letters rise out of an invisible line, an accent rule
 * draws, a single line of supporting text arrives, and the lockup holds with a barely
 * perceptible push in.
 */
export function buildTitleCard(params: TitleCardParams): TitleCardPlan {
  const width = params.width ?? 1920;
  const height = params.height ?? 1080;
  const fps = params.fps ?? 30;
  const durationSec = params.durationSec ?? 5;
  const palette = params.palette ?? DEFAULT_PALETTE;
  const id = params.compositionId ?? "main";
  const title = params.title.trim();
  const tagline = params.tagline?.trim() ?? "";

  if (title.length === 0) throw new RangeError("A title card needs a title");
  if (durationSec < MIN_TITLE_CARD_SEC) {
    throw new RangeError(`A title card needs at least ${MIN_TITLE_CARD_SEC} seconds to read well`);
  }

  // Timing. Seconds from the start of the film.
  const lettersAt = 0.2;
  const letterStagger = 0.04;
  const letterDuration = 0.9;
  const ruleAt = lettersAt + 0.95;
  const taglineAt = ruleAt + 0.1;
  const taglineDuration = 0.7;
  const textSettledAtSec = tagline
    ? taglineAt + taglineDuration
    : lettersAt + letterStagger * (title.length - 1) + letterDuration;

  // Sizes scale with the canvas so every aspect ratio keeps the same proportions.
  const base = Math.min(width, height * 1.6);
  const titleSize = Math.round(base * 0.093);
  const taglineSize = Math.round(base * 0.0176);
  const ruleWidth = Math.round(base * 0.05);
  const ruleHeight = Math.max(3, Math.round(base * 0.0025));
  const gap = Math.round(base * 0.028);

  const sceneId = `${id}-title`;
  const scene = `<template>
  <style>
    ${fontFaceCss(FONTS.display)}
    ${fontFaceCss(FONTS.text)}
    #root {
      --ground: ${palette.ground};
      --ground-lift: ${palette.groundLift};
      --ink: ${palette.ink};
      --muted: ${palette.muted};
      --accent: ${palette.accent};
      position: absolute;
      inset: 0;
      overflow: hidden;
      background: var(--ground);
    }
    #ground {
      position: absolute;
      inset: 0;
      background: radial-gradient(ellipse 70% 62% at 50% 46%, var(--ground-lift) 0%, var(--ground) 100%);
    }
    #grain {
      position: absolute;
      inset: 0;
      opacity: 0.1;
      mix-blend-mode: overlay;
      background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' seed='7' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.9 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>");
      background-size: 240px 240px;
    }
    #stage { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
    #lockup { display: flex; flex-direction: column; align-items: center; }
    #wordmark {
      margin: 0;
      font-family: "${FONTS.display.family}", sans-serif;
      font-weight: ${FONTS.display.weight};
      font-size: ${titleSize}px;
      line-height: 1.04;
      letter-spacing: -0.038em;
      color: var(--ink);
      white-space: nowrap;
    }
    #rule {
      margin-top: ${gap}px;
      width: ${ruleWidth}px;
      height: ${ruleHeight}px;
      border-radius: ${ruleHeight}px;
      background: var(--accent);
    }
    #tagline {
      margin: ${gap}px 0 0;
      font-family: "${FONTS.text.family}", sans-serif;
      font-weight: ${FONTS.text.weight};
      font-size: ${taglineSize}px;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: var(--muted);
    }
  </style>
  <div id="root" data-composition-id="${escapeHtml(sceneId)}" data-width="${width}" data-height="${height}">
    <div id="ground"></div>
    <div id="grain"></div>
    <div id="stage">
      <div id="lockup">
        <h1 id="wordmark">${escapeHtml(title)}</h1>
        <div id="rule"></div>${
          tagline
            ? `
        <p id="tagline">${escapeHtml(tagline)}</p>`
            : ""
        }
      </div>
    </div>
  </div>
  <script>
    (function () {
      var DURATION = ${durationSec};
      var tl = new MA.Timeline({ duration: DURATION });

      // Hero motion: letters rise out of an invisible line.
      var letters = MA.splitText(document.getElementById("wordmark"), { mode: "chars", mask: true }).pieces;
      tl.fromTo(letters, { yPercent: 115 }, { yPercent: 0 },
        { at: ${lettersAt}, duration: ${letterDuration}, ease: "out", stagger: ${letterStagger} });

      // Support: an accent rule draws from the centre.
      tl.fromTo("#rule", { scaleX: 0 }, { scaleX: 1 },
        { at: ${ruleAt}, duration: 0.6, ease: "outExpo" });
${
  tagline
    ? `
      // Support: one line of text arrives.
      tl.fromTo("#tagline", { opacity: 0, y: ${Math.round(base * 0.012)} }, { opacity: 1, y: 0 },
        { at: ${taglineAt}, duration: ${taglineDuration}, ease: "out" });
`
    : ""
}
      // Ambient: a push in so the hold never feels frozen. Constant speed is the point here.
      tl.fromTo("#lockup", { scale: 1 }, { scale: 1.035 },
        { at: 0, duration: DURATION, ease: "drift" });

      window.__timelines = window.__timelines || {};
      window.__timelines[${JSON.stringify(sceneId)}] = tl;
      tl.time(0);
    })();
  </script>
</template>
`;

  const index = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${width}, height=${height}" />
    <title>${escapeHtml(title)}</title>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: ${palette.ground}; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="${escapeHtml(id)}" data-start="0" data-duration="${durationSec}" data-fps="${fps}" data-width="${width}" data-height="${height}">
      <div id="${escapeHtml(sceneId)}" data-composition-id="${escapeHtml(sceneId)}" data-composition-src="compositions/title.html" data-start="0" data-duration="${durationSec}" data-track-index="0" data-width="${width}" data-height="${height}"></div>
    </div>
    <script src="assets/ma-motion.js"></script>
    <script>
      (function () {
        window.__timelines = window.__timelines || {};
        window.__timelines[${JSON.stringify(id)}] = new MA.Timeline({ duration: ${durationSec} });
      })();
    </script>
  </body>
</html>
`;

  const files: ProjectFiles = new Map();
  files.set("index.html", index);
  files.set("compositions/title.html", scene);
  addRuntimeAssets(files, [FONTS.display, FONTS.text]);
  return { files, width, height, fps, durationSec, textSettledAtSec };
}
