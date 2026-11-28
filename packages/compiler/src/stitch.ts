import type { TransitionPlan } from "@marketingagent/motion";
import { incomingOnTop } from "@marketingagent/motion";
import { captionsInWindow, type SegmentSpec, transitionRefs } from "./segments.js";
import type { CompiledFilm } from "./types.js";

export interface StitchedProject {
  files: Map<string, string | Uint8Array>;
  totalFrames: number;
  /** Where each requested segment starts on the stitched clock, in frames. */
  starts: number[];
}

const seconds = (frames: number, fps: number) => Number((frames / fps).toFixed(6));

/**
 * Builds one render project that plays the given segments back to back. Rendering it once
 * renders all of them in a single browser session, which avoids paying start up costs per scene.
 * Each segment becomes a mount of a compiled scene (or two, for a transition) at its own place
 * on the clock, with the scene's own time shifted so every animation is exactly where it would
 * be in the full film.
 */
export function buildStitchedProject(
  film: CompiledFilm,
  specs: readonly SegmentSpec[],
): StitchedProject {
  const { fps, canvas } = film;
  const files = new Map<string, string | Uint8Array>();
  for (const [path, bytes] of film.assets) files.set(path, bytes);

  const refs = transitionRefs(film);
  const hosts: string[] = [];
  const plans: TransitionPlan[] = [];
  const starts: number[] = [];
  let cursor = 0;

  const host = (id: string, start: number, frames: number) =>
    `<div id="${id}" class="host" data-composition-id="${id}" data-composition-src="compositions/${id}.html" ` +
    `data-start="${seconds(start, fps)}" data-duration="${seconds(frames, fps)}" data-track-index="0" ` +
    `data-width="${canvas.width}" data-height="${canvas.height}"></div>`;

  specs.forEach((spec, n) => {
    starts.push(cursor);
    if (spec.kind === "body") {
      const scene = film.scenes[spec.scene];
      if (!scene) throw new Error(`There is no scene ${spec.scene}.`);
      const id = `b${n}`;
      files.set(
        `compositions/${id}.html`,
        scene.composition({ id, offsetSec: spec.fromFrame / fps, durationSec: spec.frames / fps }),
      );
      hosts.push(host(id, cursor, spec.frames));
    } else {
      const ref = refs[spec.index];
      if (!ref) throw new Error(`There is no transition ${spec.index}.`);
      const fromId = `a${n}`;
      const toId = `c${n}`;
      const slice = { offsetSec: 0, durationSec: spec.frames / fps };
      files.set(
        `compositions/${fromId}.html`,
        ref.from.composition({
          id: fromId,
          ...slice,
          offsetSec: (ref.fromLocalStart + spec.fromFrame) / fps,
        }),
      );
      files.set(
        `compositions/${toId}.html`,
        ref.to.composition({ id: toId, ...slice, offsetSec: spec.fromFrame / fps }),
      );
      const pair = incomingOnTop(ref.type)
        ? [host(fromId, cursor, spec.frames), host(toId, cursor, spec.frames)]
        : [host(toId, cursor, spec.frames), host(fromId, cursor, spec.frames)];
      hosts.push(...pair);
      plans.push({
        type: ref.type,
        direction: ref.direction,
        ease: ref.ease,
        // The tween spans the whole transition, so a slice of it starts part way through.
        at: (cursor - spec.fromFrame) / fps,
        duration: ref.frames / fps,
        from: `#${fromId}`,
        to: `#${toId}`,
        size: { width: canvas.width, height: canvas.height },
      });
    }
    if (film.captions && captionsInWindow(film, spec.filmStart, spec.frames).length > 0) {
      const id = `k${n}`;
      files.set(
        `compositions/${id}.html`,
        film.captions.composition({
          id,
          offsetSec: spec.filmStart / fps,
          durationSec: spec.frames / fps,
        }),
      );
      // Captions sit on top of everything, including both scenes of a transition.
      hosts.push(
        host(id, cursor, spec.frames).replace('data-track-index="0"', 'data-track-index="1"'),
      );
    }
    cursor += spec.frames;
  });

  const total = Math.max(1, cursor);
  const duration = seconds(total, fps);
  const json = JSON.stringify(plans).replace(/</g, "\\u003c");
  files.set(
    "index.html",
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${canvas.width}, height=${canvas.height}" />
    <title>${film.video.meta.id}</title>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${canvas.width}px; height: ${canvas.height}px; overflow: hidden; background: ${film.style.colors.ground}; }
      #stage { position: relative; width: ${canvas.width}px; height: ${canvas.height}px; overflow: hidden; }
      .host { position: absolute; left: 0; top: 0; width: 100%; height: 100%; }
    </style>
  </head>
  <body>
    <div id="stage" data-composition-id="main" data-start="0" data-duration="${duration}" data-fps="${fps}" data-width="${canvas.width}" data-height="${canvas.height}">
      ${hosts.join("\n      ")}
    </div>
    <script src="assets/ma-motion.js"></script>
    <script>
      (function () {
        var tl = new MA.Timeline({ duration: ${duration} });
        ${json === "[]" ? "" : `var plans = ${json};\n        for (var i = 0; i < plans.length; i += 1) MA.applyTransition(tl, plans[i]);`}
        window.__timelines = window.__timelines || {};
        window.__timelines["main"] = tl;
        tl.time(0);
      })();
    </script>
  </body>
</html>
`,
  );
  return { files, totalFrames: total, starts };
}
