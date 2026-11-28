import {
  formatNumber,
  type PlanAnimation,
  type PlanLayer,
  readMotionBundle,
  type ScenePlan,
  type Unit,
} from "@marketingagent/motion";
import {
  type Built,
  buildLayer,
  COMPONENT_CSS,
  canvasFor,
  contains,
  type Diagnostic,
  type FontFile,
  fontFaceRule,
  fontKey,
  fontProjectPath,
  frameRect,
  intersection,
  type MarkupNeeds,
  minimumHoldSec,
  readFontBytes,
  resolveLayout,
  resolveStyle,
  uniqueFonts,
} from "@marketingagent/scenes";
import {
  hashOf,
  type Layer,
  type ResolvedScene,
  type Role,
  resolveLocalTime,
  resolveTiming,
  type Scene,
  shortHash,
  type VideoJson,
} from "@marketingagent/schema";
import { finishTime, type LayerKind, moveKeyFor, resolveAnimation, type Slot } from "./defaults.js";
import type { CompiledFilm, CompiledScene, CompileOptions, Mount } from "./types.js";

/** Bump when a change to the compiler changes the pixels a scene produces. */
export const COMPILER_VERSION = 3;

const TEXT_UNITS: ReadonlySet<Unit> = new Set(["lines", "words", "chars"]);

/** Presets whose motion is fast enough, and big enough, to want motion blur in a master. */
const MOVING_PRESETS: ReadonlySet<string> = new Set([
  "rise",
  "slide",
  "pop",
  "drop",
  "grow",
  "reveal",
  "punch",
  "swap",
  "bump",
  "tween",
]);

interface Assembled {
  /** Scene-local seconds when something visibly moves: where motion blur is worth its cost. */
  moving: [number, number][];
  background: string;
  world: string;
  hud: string;
  plan: ScenePlan;
  diagnostics: Diagnostic[];
  fonts: FontFile[];
  settled: number;
}

import { captionScene } from "./captions.js";

const isText = (layer: Layer) => layer.component === "text" || layer.component === "title";

function compileScene(
  film: {
    video: VideoJson;
    opts: CompileOptions;
    style: CompiledFilm["style"];
    canvas: CompiledFilm["canvas"];
    timing: CompiledFilm["timing"];
    assets: Map<string, Uint8Array>;
  },
  scene: Scene,
  index: number,
  overlay?: { timing: ResolvedScene },
): CompiledScene {
  const timing = overlay?.timing ?? (film.timing.scenes[index] as ResolvedScene);
  const { video, style, canvas } = film;
  const outgoing = film.timing.transitions.find((t) => t.fromId === scene.id);

  const assetPath = (src: string): string => {
    const bytes = film.opts.readAsset(src);
    const extension = /\.[a-z0-9]+$/i.exec(src)?.[0].toLowerCase() ?? "";
    const path = `assets/images/${shortHash(hashOf(bytes), 12)}${extension}`;
    film.assets.set(path, bytes);
    return path;
  };

  /** Builds every layer for one namespace. Pure: the same inputs give the same output. */
  const assemble = (ns: string, mount: { offsetSec: number; durationSec: number }): Assembled => {
    const diagnostics: Diagnostic[] = [];
    const fonts: FontFile[] = [];
    const planLayers: PlanLayer[] = [];
    const moving: [number, number][] = [];
    const placed: { id: string; ink: Built["ink"]; allow: boolean; from: number; to: number }[] =
      [];
    let background = "";
    const worlds = new Map<number, string>();
    let hud = "";
    let settled = 0;
    const action = frameRect(canvas, "action", style);

    scene.layers.forEach((layer, layerIndex) => {
      if (layer.hidden) return;
      const base: (string | number)[] = ["scenes", index, "layers", layerIndex];
      const fail = (code: string, message: string, fix?: string) =>
        diagnostics.push({
          severity: "error",
          code,
          scene: scene.id,
          layer: layer.id,
          message,
          ...(fix ? { fix } : {}),
        });

      const kind: LayerKind = {
        isText: isText(layer),
        isList: layer.component === "list",
        moveKey: moveKeyFor(
          layer.component,
          layer.component === "text" || layer.component === "title" || layer.component === "list"
            ? (layer.props as { role?: Role }).role
            : undefined,
        ),
        canvasUnit: canvas.unit,
      };
      const resolve = (
        slot: Slot,
        anim: NonNullable<Layer["in"]>,
        p: (string | number)[],
      ): PlanAnimation | undefined => {
        try {
          return resolveAnimation(anim, slot, kind, timing, style, video.markers, p);
        } catch (error) {
          fail("bad-time", error instanceof Error ? error.message : String(error));
          return undefined;
        }
      };
      const animIn = layer.in ? resolve("in", layer.in, [...base, "in"]) : undefined;
      const animOut = layer.out ? resolve("out", layer.out, [...base, "out"]) : undefined;
      const during = (layer.during ?? []).flatMap((a, k) => {
        const resolved = resolve("during", a, [...base, "during", k]);
        if (!resolved) return [];
        // A highlight lights up words one by one, so it keeps its unit. The rest move the block.
        return [
          resolved.preset === "highlight" ? resolved : { ...resolved, unit: "block" as Unit },
        ];
      });
      const slots = [animIn, animOut].filter((a): a is PlanAnimation => a !== undefined);

      // What each animation can move depends on the component.
      for (const anim of slots) {
        const textual = kind.isText || kind.isList;
        if (!textual && anim.unit !== "block") {
          fail(
            "bad-unit",
            `The ${anim.preset} animation moves "${anim.unit}", but a ${layer.component} has only one piece.`,
            'Remove "unit".',
          );
        }
        if (kind.isText && anim.unit === "items")
          fail("bad-unit", 'A text layer has no "items". Use lines, words or chars.');
        if (kind.isList && anim.unit === "block") anim.unit = "items";
        if (anim.preset === "draw" && layer.component !== "shape" && layer.component !== "icon") {
          fail("bad-preset", `The draw animation needs a shape or icon, not a ${layer.component}.`);
        }
        if (anim.preset === "count" && !kind.isText)
          fail("bad-preset", "The count animation needs a text layer with {n} in its text.");
      }

      const needs: MarkupNeeds = {
        words:
          slots.some((a) => a.unit === "words" || a.unit === "chars") ||
          during.some((a) => a.preset === "highlight"),
        chars: slots.some((a) => a.unit === "chars"),
        fixed: layer.camera === false || layer.component === "background",
      };
      const masked = slots.filter((a) => a.mask);
      const first = masked[0];
      if (first) {
        needs.maskUnit = first.unit === "block" ? "lines" : (first.unit as MarkupNeeds["maskUnit"]);
        if (masked.some((a) => a.unit !== first.unit)) {
          fail(
            "mixed-units",
            "The entrance and the exit clip different units, which cannot both be built.",
            'Give "in" and "out" the same "unit".',
          );
        }
      }

      const counterText =
        animIn?.preset === "count" && animIn.count
          ? formatNumber(animIn.count.to, animIn.count)
          : undefined;
      const layout = resolveLayout(layer.layout, canvas, style);
      const built = buildLayer(layer, {
        canvas,
        style,
        sceneId: scene.id,
        layerId: layer.id,
        ns,
        layout,
        needs,
        counterText,
        asset: (src) => {
          try {
            return assetPath(src);
          } catch (error) {
            fail(
              "missing-asset",
              `Cannot read "${src}": ${error instanceof Error ? error.message : String(error)}`,
              "Put the file in the project folder.",
            );
            return "";
          }
        },
      });
      diagnostics.push(...built.diagnostics);
      fonts.push(...built.fonts);

      const countOf = (unit: Unit) => (unit === "block" ? 1 : (built.counts?.[unit] ?? 1));
      for (const anim of [animIn, animOut, ...during]) {
        if (anim && MOVING_PRESETS.has(anim.preset)) {
          moving.push([anim.at, finishTime(anim, countOf(anim.unit))]);
        }
      }
      if (animIn && animOut && finishTime(animIn, countOf(animIn.unit)) > animOut.at + 0.001) {
        fail(
          "animation-overlap",
          `The exit starts at ${animOut.at.toFixed(2)} s, before the entrance finishes at ${finishTime(animIn, countOf(animIn.unit)).toFixed(2)} s.`,
          'Move "out.at" later, shorten the entrance, or lower "stagger".',
        );
      }
      for (const [slot, anim] of [
        ["in", animIn],
        ["out", animOut],
      ] as const) {
        if (anim && finishTime(anim, countOf(anim.unit)) > timing.duration + 0.02) {
          diagnostics.push({
            severity: "warning",
            code: "animation-past-end",
            scene: scene.id,
            layer: layer.id,
            message: `The ${slot} animation runs until ${finishTime(anim, countOf(anim.unit)).toFixed(2)} s but the scene is ${timing.duration.toFixed(2)} s long, so it is cut off.`,
            fix: "Shorten the animation or the stagger, or lengthen the scene.",
          });
        }
      }

      // Reading time: text has to sit still and readable long enough to read twice.
      if (built.readWords > 0) {
        const arrive = animIn ? finishTime(animIn, countOf(animIn.unit)) : 0;
        const leave = animOut ? animOut.at : timing.duration - (outgoing?.seconds ?? 0);
        const hold = leave - arrive;
        const need = minimumHoldSec(built.readWords);
        if (hold < need - 0.05) {
          diagnostics.push({
            severity: "warning",
            code: "hold-too-short",
            scene: scene.id,
            layer: layer.id,
            message: `"${layer.id}" holds still for ${Math.max(0, hold).toFixed(2)} s but ${built.readWords} word${built.readWords === 1 ? "" : "s"} need ${need.toFixed(2)} s to read twice.`,
            fix: "Lengthen the scene, shorten the entrance, or cut words.",
          });
        }
        settled = Math.max(settled, Math.min(arrive, timing.duration * 0.95));
      } else if (animIn) {
        settled = Math.max(
          settled,
          Math.min(finishTime(animIn, countOf(animIn.unit)), timing.duration * 0.95),
        );
      }

      if (layer.component !== "background") {
        const from = animIn ? animIn.at : 0;
        const to = animOut ? finishTime(animOut, countOf(animOut.unit)) : timing.duration;
        placed.push({ id: layer.id, ink: built.ink, allow: layout.overlap, from, to });
        if (layout.frame !== "full" && !contains(action, built.ink, 1.5)) {
          diagnostics.push({
            severity: "error",
            code: "outside-safe",
            scene: scene.id,
            layer: layer.id,
            message: `"${layer.id}" reaches outside the action safe area on ${canvas.aspect}.`,
            fix: 'Use fewer columns or rows for this aspect with "layout.at", or set "layout.frame" to "full" for an intentional bleed.',
          });
        }
      }

      const units: PlanLayer["units"] = {};
      for (const key of ["lines", "words", "chars", "items", "paths", "counter"] as const) {
        const selector = built.units[key];
        if (selector) units[key] = selector;
      }
      planLayers.push({
        id: layer.id,
        selector: `#${ns}-${layer.id}`,
        size: built.size,
        units,
        ...(animIn ? { in: animIn } : {}),
        ...(animOut ? { out: animOut } : {}),
        ...(during.length > 0 ? { during } : {}),
      });

      if (layer.component === "background") background += built.html;
      else if (needs.fixed) hud += built.html;
      else {
        const depth = layer.depth ?? 0;
        worlds.set(depth, (worlds.get(depth) ?? "") + built.html);
      }
    });

    // Two layers that are on screen together must not cover each other.
    for (let a = 0; a < placed.length; a += 1) {
      for (let b = a + 1; b < placed.length; b += 1) {
        const one = placed[a];
        const two = placed[b];
        if (!one || !two || one.allow || two.allow) continue;
        if (one.to <= two.from || two.to <= one.from) continue;
        const overlap = intersection(one.ink, two.ink);
        if (overlap && overlap.w * overlap.h > 4 * canvas.unit * canvas.unit) {
          diagnostics.push({
            severity: "error",
            code: "overlap",
            scene: scene.id,
            layer: one.id,
            message: `"${one.id}" and "${two.id}" overlap by ${Math.round(overlap.w)} x ${Math.round(overlap.h)} px on ${canvas.aspect} while both are on screen.`,
            fix: 'Give them separate grid cells (use "layout.at" for this aspect), or set "layout.overlap": true on one if it is meant.',
          });
        }
      }
    }

    const plan: ScenePlan = {
      duration: mount.durationSec,
      offset: mount.offsetSec,
      layers: planLayers,
    };
    // Depth groups: far layers first, the focus plane, then near layers. Each group is its own
    // world, so the camera can move them by different amounts (parallax) and master renders can
    // blur the ones away from the focus plane (depth of field).
    const parallax = style.motion.camera.parallax;
    const blurFor = (depth: number) =>
      film.opts.finish && depth !== 0
        ? Math.abs(depth) * style.finish.depthOfField * 7 * canvas.unit
        : 0;
    const depths = [...worlds.keys()].sort((x, y) => x - y);
    if (!worlds.has(0)) depths.push(0);
    depths.sort((x, y) => x - y);
    const groupId = (depth: number) =>
      depth === 0 ? `${ns}-world` : `${ns}-world-${depth.toString().replace(/[^0-9a-z]/gi, "_")}`;
    const world = depths
      .map((depth) => {
        const blur = blurFor(depth);
        const style_ = blur > 0 ? ` style="filter:blur(${blur.toFixed(2)}px)"` : "";
        return `<div class="world" id="${groupId(depth)}"${style_}>${worlds.get(depth) ?? ""}</div>`;
      })
      .join("");

    // The camera: the scene's own moves, or the pack's slow default push and drift.
    const cameraSpec =
      scene.camera ??
      (!overlay && (style.motion.camera.pushIn > 0 || style.motion.camera.drift > 0)
        ? {
            moves: [
              {
                at: 0,
                duration: timing.duration,
                to: {
                  zoom: 1 + style.motion.camera.pushIn,
                  x: style.motion.camera.drift,
                  y: -style.motion.camera.drift * 0.5,
                },
                ease: "drift" as const,
              },
            ],
          }
        : undefined);
    if (cameraSpec) {
      const moves = cameraSpec.moves.map((move, k) => ({
        at: resolveLocalTime(move.at, timing, video.markers, [
          "scenes",
          index,
          "camera",
          "moves",
          k,
          "at",
        ]),
        duration: move.duration,
        to: move.to,
        ease: move.ease ?? style.motion.ease.move,
        ...("focus" in move && move.focus ? { focus: move.focus } : {}),
      }));
      plan.camera = {
        world: `#${groupId(0)}`,
        layers: depths
          .filter((depth) => depth !== 0)
          .map((depth) => ({ world: `#${groupId(depth)}`, factor: 1 + depth * parallax })),
        size: { width: canvas.width, height: canvas.height },
        ...(cameraSpec.start ? { start: cameraSpec.start } : {}),
        moves,
      };
    }
    // An explicit camera move is motion the author asked for, so it is worth blurring too.
    for (const move of scene.camera?.moves ?? []) {
      const at = resolveLocalTime(move.at, timing, video.markers, ["scenes", index, "camera"]);
      moving.push([at, at + move.duration]);
    }
    return {
      moving,
      background,
      world,
      hud,
      plan,
      diagnostics,
      fonts: uniqueFonts(fonts),
      settled,
    };
  };

  // The canonical build: its diagnostics, fonts and hash describe the scene itself.
  const canonical = assemble("s", { offsetSec: 0, durationSec: timing.duration });
  if (overlay) {
    // Captions follow the voice, not a reading-time budget: the cue timing is already set.
    canonical.diagnostics = canonical.diagnostics.filter(
      (d) => d.code !== "hold-too-short" && d.code !== "text-shrunk",
    );
  }
  const fontHashes = canonical.fonts.map((f) => [fontKey(f), hashOf(readFontBytes(f))]);
  const hash = hashOf({
    compiler: COMPILER_VERSION,
    canvas: { w: canvas.width, h: canvas.height },
    fps: film.timing.fps,
    duration: timing.duration,
    markup: [canonical.background, canonical.world, canonical.hud],
    plan: canonical.plan,
    fonts: fontHashes,
    mode: style.mode,
    ground: style.colors.ground,
  });
  for (const font of canonical.fonts) film.assets.set(fontProjectPath(font), readFontBytes(font));

  const composition = (mount: Mount): string => {
    const built = assemble(mount.id, mount);
    const faces = built.fonts.map(fontFaceRule).join("\n    ");
    const json = JSON.stringify(built.plan).replace(/</g, "\\u003c");
    return `<template>
  <style>
    ${faces}
    ${COMPONENT_CSS}
    #root { position: absolute; inset: 0; overflow: hidden; ${overlay ? "" : `background: ${style.colors.ground};`} }
  </style>
  <div id="root" data-composition-id="${mount.id}" data-width="${canvas.width}" data-height="${canvas.height}">
    ${built.background}${built.world}<div class="hud">${built.hud}</div>
  </div>
  <script>
    (function () {
      var plan = ${json};
      var tl = MA.runScene(plan);
      window.__timelines = window.__timelines || {};
      window.__timelines[${JSON.stringify(mount.id)}] = tl;
      tl.time(0);
    })();
  </script>
</template>
`;
  };

  return {
    index,
    id: scene.id,
    timing,
    hash,
    fonts: canonical.fonts,
    composition,
    plan: (mount) => assemble(mount.id, mount).plan,
    moving: canonical.moving,
    diagnostics: canonical.diagnostics,
    highlights: { settled: canonical.settled > 0 ? canonical.settled : timing.duration * 0.6 },
  };
}

type FilmContext = Parameters<typeof compileScene>[0];

/** The caption overlay is one extra scene spanning the whole film, compiled like any other. */
function compileCaptions(
  context: FilmContext,
  cues: CompileOptions["captions"],
  index: number,
): CompiledScene | undefined {
  const settings = context.video.captions;
  if (!cues || cues.cues.length === 0 || settings?.enabled === false) return undefined;
  const duration = context.timing.duration;
  const scene = captionScene(cues, settings ?? {}, context.style, duration);
  const timing: ResolvedScene = {
    id: "captions",
    index,
    start: 0,
    end: duration,
    duration,
    startFrame: 0,
    endFrame: context.timing.totalFrames,
    frames: context.timing.totalFrames,
  } as ResolvedScene;
  return compileScene(context, scene, index, { timing });
}

/**
 * Replaces `auto` transitions with the pack's own, in order: the first boundary of the film gets
 * the first transition in the pack's list, the second the next one, and so on around the list.
 */
export function resolvePackTransitions(video: VideoJson, style: CompiledFilm["style"]): VideoJson {
  const list = style.motion.transitions;
  const concrete = (t: NonNullable<Scene["transitionIn"]>, boundary: number) =>
    t.type === "auto"
      ? {
          ...t,
          type: list[(boundary - 1) % list.length] as NonNullable<Scene["transitionIn"]>["type"],
          duration: t.duration ?? style.motion.transitionSec,
        }
      : t;
  if (
    !video.scenes.some((s) => s.transitionIn?.type === "auto" || s.transitionOut?.type === "auto")
  ) {
    return video;
  }
  return {
    ...video,
    scenes: video.scenes.map((scene, i) => ({
      ...scene,
      ...(scene.transitionIn ? { transitionIn: concrete(scene.transitionIn, i) } : {}),
      ...(scene.transitionOut ? { transitionOut: concrete(scene.transitionOut, i + 1) } : {}),
    })),
  };
}

export function compileFilm(opts: CompileOptions): CompiledFilm {
  const { aspect, shortSide, fps } = opts;
  const style = resolveStyle(
    opts.video.style.pack,
    opts.video.style.overrides,
    opts.video.style.mix,
  );
  const video = resolvePackTransitions(opts.video, style);
  const canvas = canvasFor(aspect, shortSide);
  const timing = resolveTiming(video, fps);
  const assets = new Map<string, Uint8Array>();
  const runtime = readMotionBundle();
  assets.set("assets/ma-motion.js", new TextEncoder().encode(runtime));

  const context = { video, opts, style, canvas, timing, assets };
  const scenes = video.scenes.map((scene, i) => compileScene(context, scene, i));
  const diagnostics = scenes.flatMap((scene) => scene.diagnostics);
  for (const t of timing.transitions) {
    if (!style.motion.transitions.includes(t.type)) {
      diagnostics.push({
        severity: "warning",
        code: "transition-off-style",
        scene: t.toId,
        message: `The ${t.type} transition into "${t.toId}" is not one of ${style.name}'s transitions (${style.motion.transitions.join(", ")}).`,
        fix: 'Use "auto" to take the pack\'s own, or pick one from the list.',
      });
    }
  }
  const captions = compileCaptions(context, opts.captions, scenes.length);
  if (captions) diagnostics.push(...captions.diagnostics);
  const fingerprint = hashOf({
    compiler: COMPILER_VERSION,
    runtime: hashOf(runtime),
    sceneHashes: scenes.map((s) => s.hash),
  });
  return {
    video,
    aspect,
    canvas,
    fps,
    style,
    timing,
    scenes,
    ...(captions ? { captions, captionCues: opts.captions?.cues ?? [] } : {}),
    diagnostics,
    assets,
    fingerprint,
  };
}

export function hasErrors(diagnostics: readonly Diagnostic[]): boolean {
  return diagnostics.some((d) => d.severity === "error");
}

export { TEXT_UNITS };
