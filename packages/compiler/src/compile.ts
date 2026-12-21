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
  type Canvas,
  COMPONENT_CSS,
  canvasFor,
  contains,
  type Diagnostic,
  expandVideo,
  type FontFile,
  fontFaceRule,
  fontKey,
  fontProjectPath,
  frameRect,
  intersection,
  letterboxWindow,
  type MarkupNeeds,
  minimumHoldSec,
  readFontBytes,
  resolveLayout,
  resolveStyle,
  uniqueFonts,
  zonesHit,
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
import { type ChoreoHint, type ChoreoSummary, choreograph } from "./choreography.js";
import {
  finishTime,
  type LayerKind,
  moveKeyFor,
  principlesOf,
  readyTime,
  resolveAnimation,
  type Slot,
  seedOf,
} from "./defaults.js";
import { DEFAULT_DIRECTION, flowOfTransition } from "./flow.js";
import { planMagic } from "./magic.js";
import { applyTechniques, type TechniqueHint } from "./techniques.js";
import type {
  CompiledFilm,
  CompiledMagic,
  CompiledScene,
  CompileOptions,
  LayerInfo,
  Mount,
} from "./types.js";

/** Bump when a change to the compiler changes the pixels a scene produces. */
export const COMPILER_VERSION = 24;

/** Components built of many pieces: their animations may move the pieces one by one. */
const COMPOSITES: ReadonlySet<string> = new Set([
  "device",
  "demo",
  "chart",
  "code",
  "math",
  "diagram",
  "logo",
  "callout",
  "illustration",
  "card",
  "scene3d",
  "character",
  "hand",
  "party",
  "social",
]);

/** Ambient presets that move their units one by one, so they keep the unit they were given. */
const KEEPS_UNIT: ReadonlySet<string> = new Set(["highlight", "track", "race", "animate"]);

/** Components that expose strokes to draw. */
const DRAWABLE: ReadonlySet<string> = new Set([
  "shape",
  "icon",
  "chart",
  "diagram",
  "logo",
  "callout",
  "illustration",
  "card",
]);

/** Transitions built around an object in the scenes, not around the style: any pack may use them. */
export const MOTIVATED: ReadonlySet<string> = new Set(["magic-move", "zoom-into", "carry"]);

/** Held objects that drift when the pack allows secondary motion. Text never does: it must stay sharp. */
const IDLES: ReadonlySet<string> = new Set(["shape", "icon", "image", "clip", "device", "logo"]);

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
  "assemble",
  "turn",
  "track",
  "animate",
]);

interface Assembled {
  /** Scene-local seconds when something visibly moves: where motion blur is worth its cost. */
  moving: [number, number][];
  background: string;
  world: string;
  hud: string;
  plan: ScenePlan;
  layers: LayerInfo[];
  diagnostics: Diagnostic[];
  fonts: FontFile[];
  /** Stylesheets that composite components bring (the math typesetter's), without repeats. */
  css: string[];
  /** Files they refer to, by project path. */
  files: Map<string, Uint8Array>;
  settled: number;
}

import { captionScene, progressLayers } from "./captions.js";
import { isNarrated, narratedHoldSec, TRANSITION_READABLE_SHARE } from "./narration.js";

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
  magic?: {
    hideFrom?: Map<string, number> | undefined;
    hideUntil?: Map<string, number> | undefined;
  },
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
  const assemble = (
    ns: string,
    mount: { offsetSec: number; durationSec: number },
    hints?: ReadonlyMap<string, ChoreoHint>,
  ): Assembled => {
    const diagnostics: Diagnostic[] = [];
    const fonts: FontFile[] = [];
    const css: string[] = [];
    const files = new Map<string, Uint8Array>();
    const planLayers: PlanLayer[] = [];
    const layerInfos: LayerInfo[] = [];
    const moving: [number, number][] = [];
    const penPlan: { id: string; sel: string; at: number; duration: number }[] = [];
    const placed: { id: string; ink: Built["ink"]; allow: boolean; from: number; to: number }[] =
      [];
    let background = "";
    const worlds = new Map<number, string>();
    let hud = "";
    let settled = 0;
    const action = frameRect(canvas, "action", style);

    (scene.layers ?? []).forEach((layer, layerIndex) => {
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
      const hint = hints?.get(layer.id);
      const authoredIn = layer.in
        ? {
            ...layer.in,
            ...(layer.in.at === undefined && hint?.inAt !== undefined ? { at: hint.inAt } : {}),
            ...(layer.in.direction === undefined && hint?.inDirection
              ? { direction: hint.inDirection }
              : {}),
          }
        : undefined;
      const authoredOut = layer.out
        ? {
            ...layer.out,
            ...(layer.out.at === undefined && hint?.outAt !== undefined ? { at: hint.outAt } : {}),
            ...(layer.out.duration === undefined && hint?.outDuration !== undefined
              ? { duration: hint.outDuration }
              : {}),
            ...(layer.out.direction === undefined && hint?.outDirection
              ? { direction: hint.outDirection }
              : {}),
          }
        : undefined;
      let animIn = authoredIn ? resolve("in", authoredIn, [...base, "in"]) : undefined;
      // Lead and follow moves an entrance, authored or not, behind the hero it would fight.
      const follow = hint?.technique?.follow;
      if (animIn && follow) animIn = { ...animIn, at: follow.at };
      let animOut = authoredOut ? resolve("out", authoredOut, [...base, "out"]) : undefined;
      const during = (layer.during ?? []).flatMap((a, k) => {
        const resolved = resolve("during", a, [...base, "during", k]);
        if (!resolved) return [];
        // A highlight lights up words one by one, so it keeps its unit. The rest move the block.
        return [
          KEEPS_UNIT.has(resolved.preset) || resolved.only || resolved.enter
            ? resolved
            : { ...resolved, unit: "block" as Unit },
        ];
      });
      // Emphasis beat: the accent words swell once the line has landed.
      const accent = hint?.technique?.accent;
      if (accent) {
        during.push({
          preset: "highlight",
          at: accent.at,
          duration: accent.duration,
          ease: style.motion.ease.move,
          unit: "words",
          only: accent.only,
          scale: accent.scale,
        });
      }
      // Breath: the lead element swells a little while the whole scene would otherwise hold still.
      const breath = hint?.technique?.breath;
      if (breath) {
        for (const at of breath.at) {
          during.push({
            preset: "bump",
            at,
            duration: breath.duration,
            ease: style.motion.ease.move,
            unit: "block",
            scale: breath.scale,
            breath: true,
          });
        }
      }
      // A magic move: the object travels on a layer of its own while this one is out of the way.
      const hideFrom = magic?.hideFrom?.get(layer.id);
      const hideUntil = magic?.hideUntil?.get(layer.id);
      if (hideFrom !== undefined) {
        animOut = undefined;
        during.push({
          preset: "fade",
          at: hideFrom,
          duration: 0.001,
          ease: "drift",
          unit: "block",
          to: { opacity: 0 },
        });
      }
      if (hideUntil !== undefined) {
        animIn = undefined;
        during.push({
          preset: "fade",
          at: hideUntil,
          duration: 0.001,
          ease: "drift",
          unit: "block",
          enter: true,
        });
      }
      // A shader background is redrawn from the clock for the whole scene.
      if (layer.component === "background" && layer.props.shader) {
        during.push({
          preset: "shader",
          at: 0,
          duration: timing.duration,
          ease: "drift",
          unit: "block",
        });
      }
      // Footage plays from the clock: without this the frames stack and only the last one shows.
      if (layer.component === "clip") {
        during.push({
          preset: "track",
          at: 0,
          duration: timing.duration,
          ease: "drift",
          unit: "items",
        });
      }
      // A search bar types itself from the clock: its letters and caret are keyframed.
      if (layer.component === "social" && layer.props.kind === "search") {
        during.push({
          preset: "track",
          at: 0,
          duration: timing.duration,
          ease: "drift",
          unit: "notes",
        });
      }
      // Party particles are placed from the clock for the whole scene.
      if (layer.component === "party") {
        during.push({
          preset: "party",
          at: 0,
          duration: timing.duration,
          ease: "drift",
          unit: "block",
        });
      }
      // A hand follows the pen tip of the layers it draws, for the whole scene.
      if (layer.component === "hand") {
        during.push({
          preset: "hand",
          at: 0,
          duration: timing.duration,
          ease: "drift",
          unit: "block",
        });
      }
      // A character is posed from the clock for the whole scene.
      if (layer.component === "character") {
        during.push({
          preset: "rig",
          at: 0,
          duration: timing.duration,
          ease: "drift",
          unit: "block",
        });
      }
      // A 3D scene is redrawn from the clock for the whole scene.
      if (layer.component === "scene3d") {
        during.push({
          preset: "scene3d",
          at: 0,
          duration: timing.duration,
          ease: "drift",
          unit: "block",
        });
      }
      // Secondary motion: a held object drifts a little, in the packs whose vector wants it.
      const secondary = principlesOf(style).secondary;
      if (
        secondary > 0 &&
        !overlay &&
        IDLES.has(layer.component) &&
        layer.camera !== false &&
        // A layer that sits under or over another (a badge behind its number) or travels in a magic
        // move must not drift: its neighbours would no longer line up with it.
        !layer.layout?.overlap &&
        !layer.key &&
        !during.some((a) => a.preset === "idle")
      ) {
        const from = animIn ? finishTime(animIn, 1) : 0;
        const to = animOut ? animOut.at : timing.duration;
        if (to - from >= 1) {
          during.push({
            preset: "idle",
            at: from,
            duration: to - from,
            ease: "drift",
            unit: "block",
            amplitude: secondary * canvas.unit,
            seed: seedOf([...base, "idle"]),
          });
        }
      }
      const slots = [animIn, animOut].filter((a): a is PlanAnimation => a !== undefined);

      // What each animation can move depends on the component.
      for (const anim of slots) {
        const textual = kind.isText || kind.isList;
        if (!textual && anim.unit !== "block" && !COMPOSITES.has(layer.component)) {
          fail(
            "bad-unit",
            `The ${anim.preset} animation moves "${anim.unit}", but a ${layer.component} has only one piece.`,
            'Remove "unit".',
          );
        }
        if (kind.isText && anim.unit === "items")
          fail("bad-unit", 'A text layer has no "items". Use lines, words or chars.');
        if (kind.isList && anim.unit === "block") anim.unit = "items";
        if (anim.preset === "draw" && !DRAWABLE.has(layer.component)) {
          fail(
            "bad-preset",
            `The draw animation needs a shape, icon, chart, diagram or logo, not a ${layer.component}.`,
          );
        }
        if (anim.preset === "count" && !kind.isText)
          fail("bad-preset", "The count animation needs a text layer with {n} in its text.");
      }

      const needs: MarkupNeeds = {
        words:
          slots.some((a) => a.unit === "words" || a.unit === "chars") ||
          during.some((a) => a.preset === "highlight" || a.unit === "words" || a.unit === "chars"),
        chars: slots.some((a) => a.unit === "chars") || during.some((a) => a.unit === "chars"),
        fixed:
          layer.camera === false ||
          layer.component === "background" ||
          layer.component === "scene3d" ||
          layer.component === "party",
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
        pen: penPlan,
        filmStart: timing.start,
        fps: film.timing.fps,
        speech: video.markers?.speech,
        read: (src) => film.opts.readAsset(src),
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
      if (animIn?.preset === "pen") {
        const sel = built.units.paths ?? built.units.lines;
        if (sel) penPlan.push({ id: layer.id, sel, at: animIn.at, duration: animIn.duration });
        else
          fail(
            "bad-preset",
            `The pen animation needs text or strokes to draw, and a ${layer.component} has neither.`,
          );
      }
      diagnostics.push(...built.diagnostics);
      fonts.push(...built.fonts);
      if (built.css && !css.includes(built.css)) css.push(built.css);
      for (const [path, bytes] of Object.entries(built.files ?? {})) files.set(path, bytes);

      const countOf = (unit: Unit) => (unit === "block" ? 1 : (built.counts?.[unit] ?? 1));
      if (COMPOSITES.has(layer.component)) {
        for (const anim of [animIn, animOut, ...during]) {
          if (!anim || anim.unit === "block" || anim.preset === "track" || anim.preset === "race")
            continue;
          const known = built.counts?.[anim.unit];
          if (
            !built.units[anim.unit] ||
            known === 0 ||
            (anim.only && known !== undefined && anim.only.every((i) => i >= known))
          ) {
            fail(
              "no-units",
              `The ${anim.preset} animation moves "${anim.unit}", but this ${layer.component} has none${known ? ` at those positions (it has ${known})` : ""}.`,
              'Animate the whole layer (unit "block") or use a unit the component has.',
            );
          }
        }
      }
      for (const anim of [animIn, animOut, ...during]) {
        if (anim && MOVING_PRESETS.has(anim.preset)) {
          moving.push([anim.at, finishTime(anim, countOf(anim.unit))]);
        }
      }
      // Tidy exits: a pack that asks for it never starts an exit before the entrance has finished.
      if (style.motion.craft.tidyExits && animIn && animOut) {
        const done = Math.round(finishTime(animIn, countOf(animIn.unit)) * 1000) / 1000;
        if (done > animOut.at + 0.001 && done + animOut.duration <= timing.duration + 0.02) {
          animOut = { ...animOut, at: done };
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

      // Parts that arrive on their own cues (a diagram's steps) count toward when the scene settles.
      for (const anim of during) {
        if (anim.enter) {
          settled = Math.max(
            settled,
            Math.min(finishTime(anim, countOf(anim.unit)), timing.duration * 0.95),
          );
        }
      }

      // Reading time: text has to sit still and readable long enough to read twice.
      if (built.readWords > 0) {
        // Text that travels at a constant, slow pace (a credit crawl) is read while it moves.
        const crawling = (a: PlanAnimation | undefined) =>
          a !== undefined && a.ease === "drift" && a.duration >= 2;
        const arrive = animIn
          ? crawling(animIn)
            ? animIn.at
            : readyTime(animIn, countOf(animIn.unit))
          : 0;
        // A transition still shows the leaving scene for the first part of it.
        const leave = animOut
          ? crawling(animOut)
            ? animOut.at + animOut.duration * 0.6
            : animOut.at
          : timing.duration - (outgoing?.seconds ?? 0) * (1 - TRANSITION_READABLE_SHARE);
        const hold = leave - arrive;
        const narrated =
          !overlay &&
          isNarrated(
            built.text?.value ?? "",
            video.markers?.words,
            // from when it first appears: the voice often says the words while they arrive
            timing.start + (animIn ? animIn.at : 0),
            timing.start + leave,
          );
        const plain = minimumHoldSec(built.readWords);
        const need = narrated ? Math.min(plain, narratedHoldSec(built.readWords)) : plain;
        if (hold < need - 0.1) {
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

      if (
        layer.component !== "background" &&
        layer.component !== "scene3d" &&
        layer.component !== "party" &&
        layer.component !== "hand"
      ) {
        const from = animIn ? animIn.at : 0;
        const to = animOut ? finishTime(animOut, countOf(animOut.unit)) : timing.duration;
        placed.push({ id: layer.id, ink: built.ink, allow: layout.overlap, from, to });
        if (canvas.aspect === "9:16" && !overlay) {
          for (const platform of film.opts.platforms ?? []) {
            for (const zone of zonesHit(built.ink, canvas.width, canvas.height, platform)) {
              diagnostics.push({
                severity: "warning",
                code: "platform-ui",
                scene: scene.id,
                layer: layer.id,
                message: `"${layer.id}" sits under ${platform}'s ${zone.label}.`,
                fix: 'Keep it inside the social frame ("layout.at" for 9:16 with "frame": "social"), or move it away from that edge.',
              });
            }
          }
        }
        const window = canvas.letterbox ? letterboxWindow(canvas) : undefined;
        const isText = layer.component === "text" || layer.component === "title";
        if (window && isText && !overlay) {
          // text behind a letterbox bar is cut off, whatever frame it asked for
          if (!contains(window, built.ink, 1.5)) {
            diagnostics.push({
              severity: "error",
              code: "outside-safe",
              scene: scene.id,
              layer: layer.id,
              message: `"${layer.id}" reaches into the letterbox bar: the picture is only ${window.h} px tall here.`,
              fix: "Move it into the window (rows 2 to 11) or turn the letterbox off.",
            });
          }
        }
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
      for (const key of [
        "lines",
        "words",
        "chars",
        "items",
        "labels",
        "notes",
        "paths",
        "counter",
      ] as const) {
        const selector = built.units[key];
        if (selector) units[key] = selector;
      }
      layerInfos.push({
        id: layer.id,
        component: layer.component,
        role:
          layer.component === "text" || layer.component === "title" || layer.component === "list"
            ? ((layer.props as { role?: Role }).role ??
              (layer.component === "title" ? "display" : "body"))
            : undefined,
        ink: built.ink,
        background:
          layer.component === "background" ||
          layer.component === "scene3d" ||
          layer.component === "party",
        focus: layer.focus === true,
        overlap: layout.overlap === true,
        readWords: built.readWords,
        text: built.text,
        counts: { ...(built.counts ?? {}), block: 1 },
        from: animIn ? animIn.at : 0,
        to: animOut ? finishTime(animOut, countOf(animOut.unit)) : timing.duration,
        fixed: needs.fixed,
        box: built.box,
        ...(layer.key ? { key: layer.key } : {}),
        paint: {
          kind: typeof built.meta?.kind === "string" ? built.meta.kind : undefined,
          fill: typeof built.meta?.fill === "string" ? built.meta.fill : undefined,
          color: built.text?.color,
          radius: typeof built.meta?.radius === "number" ? built.meta.radius : undefined,
        },
      });
      planLayers.push({
        id: layer.id,
        selector: `#${ns}-${layer.id}`,
        size: built.size,
        units,
        ...(animIn ? { in: animIn } : {}),
        ...(animOut ? { out: animOut } : {}),
        ...(during.length > 0 ? { during } : {}),
      });

      if (
        layer.component === "background" ||
        layer.component === "scene3d" ||
        layer.component === "party"
      )
        background += built.html;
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
        // Ink boxes that touch within a few design pixels are not overlapping: only a real intrusion counts.
        if (
          overlap &&
          overlap.w * overlap.h > 4 * canvas.unit * canvas.unit &&
          Math.min(overlap.w, overlap.h) >= 10 * canvas.unit
        ) {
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
      film.opts.finish && depth !== 0 && !scene.camera?.focus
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
      // Handheld shake, a focus pull and a whip blur ride on the same camera.
      const principles = principlesOf(style);
      const setting = scene.camera?.handheld;
      const handheld =
        setting === false || overlay
          ? 0
          : typeof setting === "number"
            ? setting
            : setting === true
              ? principles.handheld || 0.004
              : principles.handheld;
      const whip = scene.camera?.whip ? scene.camera.whip * canvas.unit : 0;
      const cameraExtras: Partial<NonNullable<ScenePlan["camera"]>> = {
        ...(handheld > 0
          ? { handheld: { amount: handheld, seed: seedOf(["scenes", index, "handheld"]) } }
          : {}),
        ...(whip > 0 ? { whip } : {}),
        ...(scene.camera?.focus
          ? {
              focus: {
                maxBlur: (scene.camera.focus.maxBlur ?? 14) * canvas.unit,
                start: scene.camera.focus.start ?? 0,
                moves: scene.camera.focus.pulls.map((pull, k) => ({
                  at: resolveLocalTime(pull.at, timing, video.markers, [
                    "scenes",
                    index,
                    "camera",
                    "focus",
                    "pulls",
                    k,
                    "at",
                  ]),
                  duration: pull.duration,
                  depth: pull.depth,
                  ...(pull.ease ? { ease: pull.ease } : {}),
                })),
              },
            }
          : {}),
      };
      const moves = (cameraSpec.moves ?? []).map((move, k) => ({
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
        ease:
          style.motion.craft.easeCamera &&
          scene.camera &&
          move.ease === "drift" &&
          (Math.abs((move.to?.zoom ?? 1) - 1) > 0.12 ||
            (move.duration < 2 && Math.abs((move.to?.zoom ?? 1) - 1) > 0.04))
            ? "inOut"
            : (move.ease ?? style.motion.ease.move),
        ...("focus" in move && move.focus ? { focus: move.focus } : {}),
      }));
      plan.camera = {
        world: `#${groupId(0)}`,
        layers: depths
          .filter((depth) => depth !== 0)
          .map((depth) => ({
            world: `#${groupId(depth)}`,
            factor: 1 + depth * parallax,
            depth,
          })),
        size: { width: canvas.width, height: canvas.height },
        ...(cameraSpec.start ? { start: cameraSpec.start } : {}),
        moves,
        ...cameraExtras,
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
      layers: layerInfos,
      diagnostics,
      fonts: uniqueFonts(fonts),
      css,
      files,
      settled,
    };
  };

  // The first build reads what the layers would do on their own. The choreographer then fills in
  // what the author left open, and the scene is built again with those decisions.
  const draft = assemble("s", { offsetSec: 0, durationSec: timing.duration });
  const incoming = film.timing.transitions.find((t) => t.toId === scene.id);
  const choreo = overlay
    ? { hints: new Map<string, ChoreoHint>() }
    : choreograph({
        scene,
        authored: (scene.layers ?? []) as Layer[],
        infos: draft.layers,
        plans: draft.plan.layers,
        duration: timing.duration,
        start: timing.start,
        style,
        genre: video.meta.genre,
        sceneIndex: index,
        sceneCount: video.scenes.length,
        markers: video.markers,
        flowIn: scene.choreography?.flow ?? flowOfTransition(incoming),
        flowOut: scene.choreography?.flow ?? flowOfTransition(outgoing),
        transitionIn: incoming?.seconds ?? 0,
        transitionOut: outgoing?.seconds ?? 0,
        boxes: new Map(
          (scene.layers ?? []).map((l) => [l.id, resolveLayout(l.layout, canvas, style).box]),
        ),
        countOf: (layerId, anim) =>
          anim.unit === "block"
            ? 1
            : (draft.layers.find((l) => l.id === layerId)?.counts[anim.unit] ?? 1),
      });
  // R1 techniques: lead and follow, and the emphasis beat, from the pack's `techniques`.
  const tech = overlay
    ? new Map<string, TechniqueHint>()
    : applyTechniques({
        scene,
        authored: (scene.layers ?? []) as Layer[],
        infos: draft.layers,
        plans: draft.plan.layers,
        duration: timing.duration,
        style,
        canvas: { width: canvas.width, height: canvas.height },
      });
  const hints = new Map(choreo.hints);
  for (const [id, h] of tech) hints.set(id, { ...(hints.get(id) ?? {}), technique: h });
  const choreography: ChoreoSummary | undefined = choreo.summary
    ? {
        ...choreo.summary,
        ...(tech.size > 0 ? { techniques: Object.fromEntries(tech) } : {}),
      }
    : tech.size > 0
      ? {
          order: "hero-first",
          gap: 0,
          decisions: [],
          techniques: Object.fromEntries(tech),
        }
      : undefined;
  // The canonical build: its diagnostics, fonts and hash describe the scene itself.
  const canonical =
    hints.size > 0 ? assemble("s", { offsetSec: 0, durationSec: timing.duration }, hints) : draft;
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
    markup: [canonical.background, canonical.world, canonical.hud, canonical.css],
    plan: canonical.plan,
    fonts: fontHashes,
    mode: style.mode,
    ground: style.colors.ground,
  });
  for (const font of canonical.fonts) film.assets.set(fontProjectPath(font), readFontBytes(font));
  for (const [path, bytes] of canonical.files) film.assets.set(path, bytes);

  const composition = (mount: Mount): string => {
    const built = assemble(mount.id, mount, hints);
    const faces = built.fonts.map(fontFaceRule).join("\n    ");
    const json = JSON.stringify(built.plan).replace(/</g, "\\u003c");
    return `<template>
  <style>
    ${faces}
    ${COMPONENT_CSS}
    ${built.css.join("\n    ")}
    #root { position: absolute; inset: 0; overflow: hidden; ${overlay ? "" : `background: ${style.colors.ground};`} }
  </style>
  <div id="root" data-composition-id="${mount.id}" data-width="${canvas.width}" data-height="${canvas.height}">
    ${built.background}${built.world}<div class="hud">${built.hud}${overlay ? "" : letterboxBars(canvas)}</div>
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
    plan: (mount) => assemble(mount.id, mount, hints).plan,
    moving: canonical.moving,
    layers: canonical.layers,
    diagnostics: canonical.diagnostics,
    highlights: { settled: canonical.settled > 0 ? canonical.settled : timing.duration * 0.6 },
    ...(choreography ? { choreography } : {}),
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
  const progress = context.video.progress;
  const withCaptions = Boolean(cues && cues.cues.length > 0 && settings?.enabled !== false);
  const withProgress = Boolean(progress && progress.enabled !== false);
  if (!withCaptions && !withProgress) return undefined;
  const duration = context.timing.duration;
  const base = withCaptions
    ? captionScene(cues as NonNullable<typeof cues>, settings ?? {}, context.style, duration)
    : ({ id: "captions", duration, layers: [] } as Scene);
  const scene = withProgress
    ? ({
        ...base,
        layers: [
          ...(base.layers ?? []),
          ...progressLayers(progress as NonNullable<typeof progress>, duration),
        ],
      } as Scene)
    : base;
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

/** The two black bars of a letterbox, above the scene and below the captions. */
function letterboxBars(canvas: Canvas): string {
  const window = letterboxWindow(canvas);
  if (!window) return "";
  const bar = `position:absolute;left:0;width:${canvas.width}px;background:#000;`;
  return (
    `<div class="lb" style="${bar}top:0;height:${window.y}px"></div>` +
    `<div class="lb" style="${bar}top:${window.y + window.h}px;height:${canvas.height - window.y - window.h}px"></div>`
  );
}

export function compileFilm(opts: CompileOptions): CompiledFilm {
  const { aspect, shortSide, fps } = opts;
  const style = resolveStyle(
    opts.video.style.pack,
    opts.video.style.overrides,
    opts.video.style.mix,
  );
  const expanded = expandVideo(opts.video, opts.readAsset);
  const video = resolvePackTransitions(expanded.video, style);
  const letterbox = style.finish.letterbox > 0 ? style.finish.letterbox : undefined;
  const canvas = { ...canvasFor(aspect, shortSide), ...(letterbox ? { letterbox } : {}) };
  const timing = resolveTiming(video, fps);
  const assets = new Map<string, Uint8Array>();
  const runtime = readMotionBundle();
  assets.set("assets/ma-motion.js", new TextEncoder().encode(runtime));

  const context = { video, opts, style, canvas, timing, assets };
  let scenes = video.scenes.map((scene, i) => compileScene(context, scene, i));
  // Continuity across cuts: motivated transitions hide the objects they carry and compile the carrier.
  const magicPlan = planMagic({
    scenes: video.scenes,
    compiled: scenes,
    transitions: timing.transitions,
    canvas,
    style,
    fps,
    directionOf: (i) =>
      timing.transitions[i]?.direction ??
      DEFAULT_DIRECTION[(timing.transitions[i]?.type ?? "push") as keyof typeof DEFAULT_DIRECTION],
  });
  if (magicPlan.hideFrom.size > 0 || magicPlan.hideUntil.size > 0) {
    scenes = scenes.map((compiled, i) => {
      const id = (video.scenes[i] as Scene).id;
      const hideFrom = magicPlan.hideFrom.get(id);
      const hideUntil = magicPlan.hideUntil.get(id);
      return hideFrom || hideUntil
        ? compileScene(context, video.scenes[i] as Scene, i, undefined, { hideFrom, hideUntil })
        : compiled;
    });
  }
  const magic: CompiledMagic[] = magicPlan.plans.map((plan) => {
    const t = timing.transitions[plan.transition] as NonNullable<
      (typeof timing.transitions)[number]
    >;
    const carrier = plan.carrier
      ? compileScene(context, plan.carrier, scenes.length + 1 + plan.transition, {
          timing: {
            id: plan.carrier.id,
            index: scenes.length + 1 + plan.transition,
            start: t.startFrame / fps,
            end: t.endFrame / fps,
            duration: t.seconds,
            startFrame: t.startFrame,
            endFrame: t.endFrame,
            frames: t.frames,
          } as ResolvedScene,
        })
      : undefined;
    const { carrier: _synthetic, ...rest } = plan;
    return { ...rest, scene: carrier } as CompiledMagic;
  });
  const diagnostics = [
    ...expanded.diagnostics,
    ...magicPlan.diagnostics,
    ...scenes.flatMap((scene) => scene.diagnostics),
  ];
  for (const t of timing.transitions) {
    if (!style.motion.transitions.includes(t.type) && !MOTIVATED.has(t.type)) {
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
  // Grain is the one finishing effect with a hard ceiling: a pack says how much it can take.
  if (style.finish.grain > style.finish.grainMax + 1e-9) {
    diagnostics.push({
      severity: "error",
      code: "grain-over-limit",
      message: `Film grain is ${style.finish.grain}, and ${style.name} allows at most ${style.finish.grainMax}.`,
      fix: `Set style.overrides.finish.grain to ${style.finish.grainMax} or less, or take a pack that allows more grain.`,
    });
  }
  const fingerprint = hashOf({
    compiler: COMPILER_VERSION,
    runtime: hashOf(runtime),
    sceneHashes: scenes.map((s) => s.hash),
    magic: magic.map((m) => [m.transition, m.scene?.hash, m.focus, m.edge]),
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
    ...(magic.length > 0 ? { magic } : {}),
    diagnostics,
    assets,
    fingerprint,
  };
}

export function hasErrors(diagnostics: readonly Diagnostic[]): boolean {
  return diagnostics.some((d) => d.severity === "error");
}

export { TEXT_UNITS };
