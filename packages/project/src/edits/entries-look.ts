import type { Scene, StyleOverrides, TransitionType, VideoJson } from "@marketingagent/schema";
import { nudgeAudio, scaleMotion, voiceSpeed } from "./entries-pace.js";
import {
  clamp,
  clone,
  colorFromWords,
  contrast,
  mixHex,
  overrides,
  refuse,
  round,
} from "./helpers.js";
import { plainTiming } from "./scenes.js";
import type { EditContext, EditEntry, EditPlan, Stale } from "./types.js";

const plan = (
  video: VideoJson,
  scope: EditPlan["scope"],
  stale: Stale[] = [],
  notes: string[] = [],
): EditPlan => ({ video, scope, stale, notes });

const ROLES = ["display", "headline", "subhead", "body", "label", "caption"] as const;

function scaleType(video: VideoJson, ctx: EditContext, factor: number): void {
  const o = overrides(video);
  o.type ??= {};
  for (const role of ROLES) {
    o.type[role] = { ...o.type[role], size: round(ctx.style.type[role].size * factor, 1) };
  }
}

/** Makes sure body text still reads against the ground after the ground moved. */
function keepReadable(colors: NonNullable<StyleOverrides["colors"]>, ctx: EditContext): string[] {
  const ground = colors.ground ?? ctx.style.colors.ground;
  const ink = colors.ink ?? ctx.style.colors.ink;
  const notes: string[] = [];
  if (contrast(ink, ground) < 7) {
    const dark =
      ctx.style.mode === "dark" || contrast("#ffffff", ground) > contrast("#0a0a0a", ground);
    colors.ink = dark ? "#ffffff" : "#0a0a0a";
    notes.push(
      `Ink moved to ${colors.ink} to keep the contrast at ${round(contrast(colors.ink, ground), 1)}:1.`,
    );
  }
  return notes;
}

export const LOOK_ENTRIES: EditEntry[] = [
  {
    id: "playful",
    title: "More playful",
    category: "tone",
    does: "Bouncier motion (overshoot 0.35, a back ease), looser staggers, rounder shapes, playful music, more sound effects, a slightly brighter voice.",
    examples: ["make it more playful", "more fun", "make it more whimsical"],
    patterns: [/\b(playful|more fun|funner|whimsical|cheeky|bouncier|bouncy|cutesy)\b/],
    plan(video, _a, ctx) {
      const v = clone(video);
      scaleMotion(v, ctx, { duration: 0.92, stagger: 1.25, overshoot: 0.35 });
      const o = overrides(v);
      o.motion ??= {};
      o.motion.ease = { ...ctx.style.motion.ease, enter: "backOut", exit: "in" };
      o.shape = { radius: round(clamp(ctx.style.shape.radius + 0.3, 0, 1), 2) };
      const stale = nudgeAudio(v, ctx, {
        mood: "playful",
        density: 1,
        ...(v.audio?.voice ? { voiceSpeed: voiceSpeed(v, ctx) * 1.04 } : {}),
      });
      return plan(v, "all", stale);
    },
  },
  {
    id: "premium",
    title: "More premium",
    category: "tone",
    does: "No overshoot, slower and smoother motion, tighter display type, squarer corners, a touch of grain and vignette, minimal music, fewer sound effects, a slower voice.",
    examples: ["make it feel more premium", "more luxurious", "more upscale and refined"],
    patterns: [
      /\b(premium|luxury|luxurious|upscale|high.?end|refined|elegant|classier|more expensive)\b/,
    ],
    plan(video, _a, ctx) {
      const v = clone(video);
      scaleMotion(v, ctx, { duration: 1.15, stagger: 1.2, overshoot: 0 });
      const o = overrides(v);
      o.motion ??= {};
      o.motion.ease = { ...ctx.style.motion.ease, enter: "outQuart", exit: "inOut" };
      o.shape = { radius: round(ctx.style.shape.radius * 0.6, 2) };
      o.type = {
        ...o.type,
        display: {
          ...o.type?.display,
          tracking: round(clamp(ctx.style.type.display.tracking - 0.02, -0.2, 0.5), 3),
        },
      };
      o.texture = {
        grain: Math.max(ctx.style.texture.grain, 0.05),
        vignette: Math.max(ctx.style.texture.vignette, 0.25),
      };
      const stale = nudgeAudio(v, ctx, {
        mood: "minimal-tech",
        density: -1,
        bpm: (v.audio?.music?.bpm ?? ctx.style.audio.bpm) * 0.92,
        ...(v.audio?.voice ? { voiceSpeed: voiceSpeed(v, ctx) * 0.96 } : {}),
      });
      return plan(v, "all", stale);
    },
  },
  {
    id: "serious",
    title: "More serious",
    category: "tone",
    does: "No bounce, calm easing, slightly slower motion, emotional piano music, fewer sound effects.",
    examples: ["make it more serious", "less jokey, more professional", "more sober"],
    patterns: [/\b(serious|sober|more professional|less jokey|more formal|grown.?up|corporate)\b/],
    plan(video, _a, ctx) {
      const v = clone(video);
      scaleMotion(v, ctx, { duration: 1.1, stagger: 1.1, overshoot: 0 });
      const o = overrides(v);
      o.motion ??= {};
      o.motion.ease = { ...ctx.style.motion.ease, enter: "outQuart", exit: "inOut" };
      o.shape = { radius: round(ctx.style.shape.radius * 0.5, 2) };
      const stale = nudgeAudio(v, ctx, { mood: "emotional-piano", density: -1 });
      return plan(v, "all", stale);
    },
  },
  {
    id: "dramatic",
    title: "More dramatic",
    category: "tone",
    does: "A 2.39 letterbox, grain, a deeper vignette, bloom, a faint handheld camera, a harder ease, tense building music.",
    examples: ["make it more dramatic", "more cinematic", "add some drama"],
    patterns: [/\b(dramatic|drama|cinematic|moody|epic|more intense|intense)\b/],
    plan(video, _a, ctx) {
      const v = clone(video);
      scaleMotion(v, ctx, { duration: 1.15, overshoot: 0 });
      const o = overrides(v);
      o.motion ??= {};
      o.motion.ease = { ...ctx.style.motion.ease, enter: "outExpo", exit: "inExpo" };
      o.finish = {
        letterbox: 2.39,
        grain: Math.min(0.2, ctx.style.finish.grainMax),
        vignette: Math.max(ctx.style.finish.vignette, 0.45),
        bloom: Math.max(ctx.style.finish.bloom, 0.25),
      };
      for (const scene of v.scenes)
        scene.camera = { ...(scene.camera ?? { moves: [] }), handheld: 0.003 };
      const stale = nudgeAudio(v, ctx, { mood: "cinematic-tension", energy: "build" });
      return plan(v, "all", stale, ["The letterbox needs a re-check of text fit: run check."]);
    },
  },
  {
    id: "minimal",
    title: "More minimal",
    category: "tone",
    does: "Removes texture, ground patterns, grain, glow, flare, aberration, light leaks and weave; flat surfaces; fewer sound effects.",
    examples: ["make it more minimal", "strip it back", "cleaner and simpler"],
    patterns: [
      /\b(minimal|minimalist|stripped back|strip it back|strip (it )?down|simpler|cleaner|clean it up)\b/,
    ],
    plan(video, _a, ctx) {
      const v = clone(video);
      const o = overrides(v);
      o.texture = { grain: 0, vignette: 0 };
      o.ground = { pattern: "none" };
      o.shape = { depth: "flat" };
      o.finish = { grain: 0, vignette: 0, aberration: 0, leaks: 0, bloom: 0, flare: 0, weave: 0 };
      const stale = nudgeAudio(v, ctx, { density: -1 });
      return plan(v, "all", stale);
    },
  },
  {
    id: "bolder-type",
    title: "Bolder or lighter type",
    category: "type",
    does: "Moves the weight of the display and text fonts by 200 and 100 (heavier for bolder, lighter for lighter), within what the font supports.",
    examples: ["bolder type", "make the text bolder", "use a lighter font weight"],
    patterns: [
      /\b(bolder|heavier|thicker)\b.*\b(type|text|font|letters|headline|titles?)\b|\b(type|text|font)\b.*\b(bolder|heavier)\b|\bbold(er)? type\b/,
      /\b(lighter|thinner|finer)\b.*\b(type|text|font|weight|letters)\b/,
    ],
    plan(video, args, ctx) {
      const v = clone(video);
      const lighter = /\b(lighter|thinner|finer)\b/.test(args.text);
      const o = overrides(v);
      const move = (family: string, now: number, by: number): number => {
        const have = ctx.fontWeights(family);
        const target = clamp(now + (lighter ? -by : by), 100, 900);
        const pool = have.filter((w) => (lighter ? w < now : w > now));
        if (pool.length === 0) return now;
        return pool.reduce((best, w) =>
          Math.abs(w - target) < Math.abs(best - target) ? w : best,
        );
      };
      const display = ctx.style.fonts.display;
      const text = ctx.style.fonts.text;
      const next = {
        display: { weight: move(display.family, display.weight, 200) },
        text: { weight: move(text.family, text.weight, 100) },
      };
      if (next.display.weight === display.weight && next.text.weight === text.weight)
        return refuse(
          `${display.family} has no ${lighter ? "lighter" : "heavier"} weight bundled.`,
        );
      o.fonts = next;
      return plan(v, "all", [], ["Check the sheet: a heavier weight is wider, so lines may wrap."]);
    },
  },
  {
    id: "text-bigger",
    title: "Bigger text",
    category: "type",
    does: "Multiplies every type role by 1.15.",
    examples: ["bigger text", "make the text larger", "increase the font size"],
    patterns: [
      /\b(bigger|larger|increase|enlarge|upsize)\b.*\b(text|type|font|titles?|headlines?|words|copy|lettering)\b|\b(text|type|font|titles?|headlines?)\b.*\b(bigger|larger)\b|\bbig(ger)? text\b/,
    ],
    plan(video, _a, ctx) {
      const v = clone(video);
      scaleType(v, ctx, 1.15);
      return plan(v, "all", [], ["Larger type can wrap or collide: run check."]);
    },
  },
  {
    id: "text-smaller",
    title: "Smaller text",
    category: "type",
    does: "Multiplies every type role by 0.88.",
    examples: ["smaller text", "make the text smaller", "decrease the font size"],
    patterns: [
      /\b(smaller|decrease|reduce|shrink|downsize)\b.*\b(text|type|font|titles?|headlines?|words|copy|lettering)\b|\b(text|type|font|titles?|headlines?)\b.*\bsmaller\b/,
    ],
    plan(video, _a, ctx) {
      const v = clone(video);
      scaleType(v, ctx, 0.88);
      return plan(v, "all", [], ["Smaller type can fall under the readable size: run check."]);
    },
  },
  {
    id: "contrast-more",
    title: "More contrast",
    category: "color",
    does: "Pushes the ink to white (dark packs) or near black (light packs), deepens the ground and lifts the muted color toward the ink.",
    examples: ["more contrast", "increase the contrast", "make the text pop more"],
    patterns: [
      /\b(more contrast|increase (the )?contrast|higher contrast|stronger contrast|pop more|punchier colou?rs|crisper)\b/,
    ],
    plan(video, _a, ctx) {
      const v = clone(video);
      const c = ctx.style.colors;
      const dark = ctx.style.mode === "dark";
      const ink = dark ? "#ffffff" : "#0a0a0a";
      const ground = dark ? mixHex(c.ground, "#000000", 0.35) : mixHex(c.ground, "#ffffff", 0.5);
      const next = {
        ink,
        ground,
        muted: mixHex(c.muted, ink, 0.45),
      };
      overrides(v).colors = next;
      return plan(
        v,
        "all",
        [],
        [
          `Ink on ground is now ${round(contrast(next.ink, next.ground), 1)}:1 (was ${round(contrast(c.ink, c.ground), 1)}:1).`,
        ],
      );
    },
  },
  {
    id: "contrast-less",
    title: "Softer contrast",
    category: "color",
    does: "Eases the ink and muted colors 12 and 10 percent toward the ground.",
    examples: ["less contrast", "soften the contrast", "make it softer"],
    patterns: [
      /\b(less contrast|lower (the )?contrast|soften (the )?contrast|softer contrast|softer look|make it softer|gentler contrast)\b/,
    ],
    plan(video, _a, ctx) {
      const v = clone(video);
      const c = ctx.style.colors;
      const next = {
        ink: mixHex(c.ink, c.ground, 0.12),
        muted: mixHex(c.muted, c.ground, 0.1),
      };
      overrides(v).colors = next;
      const ratio = contrast(next.ink, c.ground);
      return plan(
        v,
        "all",
        [],
        [
          `Ink on ground is now ${round(ratio, 1)}:1.${ratio < 4.5 ? " That is under 4.5:1: run check and expect contrast warnings." : ""}`,
        ],
      );
    },
  },
  {
    id: "darker",
    title: "Darker or brighter ground",
    category: "color",
    does: "Moves the ground, lift and surface colors 40 percent toward black (darker) or white (brighter), then fixes the ink if the contrast fell under 7:1.",
    examples: [
      "make the background darker",
      "darker",
      "a brighter background",
      "lighter background",
    ],
    patterns: [
      /\b(darker|darken|dim(mer)?|brighter|lighter|lighten|brighten)\b(?!.*\b(type|font|weight|voice|music|captions?|text)\b)/,
      /\b(dark|bright|light)(er)? (background|ground|backdrop)\b/,
    ],
    plan(video, args, ctx) {
      const v = clone(video);
      const c = ctx.style.colors;
      const toward = /\b(darker|darken|dim|dimmer)\b/.test(args.text) ? "#000000" : "#ffffff";
      const next: NonNullable<StyleOverrides["colors"]> = {
        ground: mixHex(c.ground, toward, 0.4),
        groundLift: mixHex(c.groundLift, toward, 0.4),
        surface: mixHex(c.surface, toward, 0.4),
      };
      const notes = keepReadable(next, ctx);
      overrides(v).colors = next;
      return plan(v, "all", [], notes);
    },
  },
  {
    id: "saturation",
    title: "More or less color",
    category: "color",
    does: "Moves the grade's saturation by 25 percent up or down, in the master finishing pass.",
    examples: ["more colorful", "more saturated", "less colorful", "desaturate it a bit"],
    patterns: [
      /\b(more colou?rful|more saturated|saturate|richer colou?rs|vibrant|vivid)\b/,
      /\b(less colou?rful|desaturate|desaturated|less saturated|muted colou?rs|washed out|drained)\b/,
    ],
    plan(video, args, ctx) {
      const v = clone(video);
      const down = /\b(less|desaturate|muted|washed|drained)\b/.test(args.text);
      const look = ctx.style.finish.look;
      overrides(v).finish = {
        ...overrides(v).finish,
        look: {
          ...look,
          saturation: round(clamp(look.saturation * (down ? 0.75 : 1.25), 0.4, 1.6), 2),
        },
      };
      return plan(v, "none", [], ["The grade is a master pass: draft renders look the same."]);
    },
  },
  {
    id: "temperature",
    title: "Warmer or cooler",
    category: "color",
    does: "Moves the grade's warmth by 0.3 toward warm or cool, in the master finishing pass.",
    examples: ["make it warmer", "cooler look", "a warmer grade"],
    patterns: [
      /\b(warmer|warm up|more warm|golden)\b/,
      /\b(cooler|cool down|more cool|colder|icy|bluer)\b/,
    ],
    plan(video, args, ctx) {
      const v = clone(video);
      const cool = /\b(cooler|cool down|more cool|colder|icy|bluer)\b/.test(args.text);
      const look = ctx.style.finish.look;
      overrides(v).finish = {
        ...overrides(v).finish,
        look: { ...look, warmth: round(clamp(look.warmth + (cool ? -0.3 : 0.3), -1, 1), 2) },
      };
      return plan(v, "none", [], ["The grade is a master pass: draft renders look the same."]);
    },
  },
  {
    id: "accent-color",
    title: "Accent color",
    category: "color",
    does: "Sets the accent color to a named color or a hex value. Everything that uses the accent follows.",
    examples: [
      "make the accent blue",
      "use #ff5500 as the accent color",
      "change the accent colour to coral",
    ],
    patterns: [/\baccent\b/],
    plan(video, args, ctx) {
      const hex =
        colorFromWords(args.text) ??
        refuse("Name a color or give a hex value, for example: make the accent coral.");
      const v = clone(video);
      overrides(v).colors = { accent: hex };
      const ratio = contrast(hex, ctx.style.colors.ground);
      return plan(
        v,
        "all",
        [],
        [
          `The accent is ${hex}, ${round(ratio, 1)}:1 against the ground.${ratio < 3 ? " That is low for large text: pick a lighter or darker color." : ""}`,
        ],
      );
    },
  },
  {
    id: "grain",
    title: "Film grain",
    category: "finish",
    does: "More grain (0.18, within the pack's limit), or less (halved), or none.",
    examples: ["add film grain", "more grain", "less grain", "remove the grain"],
    patterns: [/\b(grain|grainy)\b/],
    plan(video, args, ctx) {
      const v = clone(video);
      const off = /\b(no|remove|without|kill|drop|get rid of|turn off)\b/.test(args.text);
      const less = /\b(less|reduce|lower|subtle)\b/.test(args.text);
      const now = ctx.style.finish.grain;
      const next = off
        ? 0
        : less
          ? round(now / 2, 3)
          : Math.min(ctx.style.finish.grainMax, Math.max(0.18, now * 1.5));
      overrides(v).finish = { ...overrides(v).finish, grain: round(next, 3) };
      return plan(
        v,
        "none",
        [],
        [`Grain is ${round(next, 2)} (limit ${ctx.style.finish.grainMax}). It is a master pass.`],
      );
    },
  },
  {
    id: "vignette",
    title: "Vignette",
    category: "finish",
    does: "A deeper vignette (+0.2), a lighter one (halved) or none.",
    examples: ["add a vignette", "stronger vignette", "remove the vignette"],
    patterns: [/\bvignette\b/],
    plan(video, args, ctx) {
      const v = clone(video);
      const off = /\b(no|remove|without|kill|drop|get rid of|turn off)\b/.test(args.text);
      const less = /\b(less|reduce|lower|lighter|subtle)\b/.test(args.text);
      const now = ctx.style.finish.vignette;
      const next = off ? 0 : less ? now / 2 : clamp(now + 0.2, 0.2, 1);
      overrides(v).finish = { ...overrides(v).finish, vignette: round(next, 2) };
      return plan(v, "none", [], ["The vignette is a master pass."]);
    },
  },
  {
    id: "glow",
    title: "Glow and flare",
    category: "finish",
    does: "Adds bloom (a soft glow around bright areas) and an anamorphic flare, or takes them away.",
    examples: ["add a glow", "add some bloom", "lens flare please", "remove the glow"],
    patterns: [/\b(glow|glowing|bloom|flare|lens flare)\b/],
    plan(video, args) {
      const v = clone(video);
      const off = /\b(no|remove|without|kill|drop|get rid of|turn off)\b/.test(args.text);
      const flare = /\bflare\b/.test(args.text);
      overrides(v).finish = {
        ...overrides(v).finish,
        ...(flare ? { flare: off ? 0 : 0.35 } : { bloom: off ? 0 : 0.3 }),
      };
      return plan(v, "none", [], ["Glow and flare are master passes."]);
    },
  },
  {
    id: "letterbox",
    title: "Letterbox",
    category: "finish",
    does: "Puts the picture in a 2.39 widescreen window with bars, or removes the bars. The layout stays inside the window.",
    examples: ["add letterbox bars", "make it widescreen cinematic bars", "remove the letterbox"],
    patterns: [
      /\b(letterbox|letterboxed|cinemascope|black bars|cinematic bars|movie bars|widescreen bars)\b/,
    ],
    plan(video, args) {
      const v = clone(video);
      const off = /\b(no|remove|without|kill|drop|get rid of|turn off)\b/.test(args.text);
      overrides(v).finish = { ...overrides(v).finish, letterbox: off ? 0 : 2.39 };
      return plan(
        v,
        "all",
        [],
        ["The picture window changed, so text fit changes with it: run check."],
      );
    },
  },
  {
    id: "camera-more",
    title: "More camera movement",
    category: "camera",
    does: "Adds a faint handheld shake and a slow 4 percent push in over each scene that has no camera moves yet.",
    examples: ["more camera movement", "add camera motion", "make the camera move more"],
    patterns: [
      /\b(more|add|some|extra)\b.*\bcamera\b|\bcamera\b.*\b(move|moves|movement|motion|shake)\b/,
    ],
    plan(video, _a, ctx) {
      const v = clone(video);
      const line = ctx.timeline(v);
      v.scenes.forEach((scene, i) => {
        const camera = scene.camera ?? { moves: [] };
        const duration = line[i]?.duration ?? 3;
        scene.camera = {
          ...camera,
          handheld: 0.003,
          moves:
            camera.moves.length > 0
              ? camera.moves
              : [{ at: 0, duration: round(duration, 2), to: { zoom: 1.04 }, ease: "inOut" }],
        };
      });
      return plan(v, "all", [], ["Moving text can shimmer in a draft: judge the master."]);
    },
  },
  {
    id: "camera-steady",
    title: "Steady camera",
    category: "camera",
    does: "Locks the camera: removes every camera move and the handheld shake.",
    examples: ["lock the camera", "steady camera", "less camera movement", "no camera shake"],
    patterns: [
      /\b(lock (off )?the camera|steady camera|no camera (shake|movement|motion)|less camera|stop the camera|camera still|no shake|stop shaking)\b/,
    ],
    plan(video) {
      const v = clone(video);
      for (const scene of v.scenes) scene.camera = { moves: [], handheld: false };
      return plan(v, "all", []);
    },
  },
  {
    id: "transitions",
    title: "Transitions",
    category: "camera",
    does: "Changes the type of every transition that exists: cuts, soft (dissolve), dynamic (whip pan) or the pack's own. Transitions that are not there are not added, so the timing does not move.",
    examples: ["use hard cuts", "softer transitions", "more dynamic transitions", "use dissolves"],
    patterns: [
      /\b(cuts only|hard cuts?|use cuts|just cuts|no transitions|straight cuts)\b/,
      /\b(softer|soft|gentle|smooth|dissolves?|fades?)\b.*\btransitions?\b|\btransitions?\b.*\b(softer|gentler|smoother)\b|\buse dissolves?\b/,
      /\b(dynamic|energetic|snappier|bolder|whip)\b.*\btransitions?\b|\btransitions?\b.*\b(more dynamic|snappier|bolder)\b/,
      /\b(pack|default|original) transitions?\b/,
    ],
    plan(video, args, ctx) {
      const v = clone(video);
      const type: TransitionType = /\b(cuts?|no transitions|straight)\b/.test(args.text)
        ? "cut"
        : /\b(dynamic|energetic|snappier|bolder|whip)\b/.test(args.text)
          ? "whip-pan"
          : /\b(pack|default|original)\b/.test(args.text)
            ? "auto"
            : "dissolve";
      const line = ctx.timeline(v);
      const touched = new Set<string>();
      let count = 0;
      // the transition between scene i and i+1 is the next scene's transitionIn, else this one's transitionOut
      for (let i = 0; i < v.scenes.length - 1; i++) {
        const scene = v.scenes[i] as Scene;
        const next = v.scenes[i + 1] as Scene;
        const holder = next.transitionIn ? next : scene.transitionOut ? scene : undefined;
        const key = holder === next ? "transitionIn" : "transitionOut";
        const old = holder?.[key];
        if (!holder || !old) continue;
        const a = line[i];
        const b = line[i + 1];
        const overlap = a && b ? Math.max(0, a.start + a.duration - b.start) : 0;
        const nextHasStart = typeof next.start === "number";
        if (type === "cut") {
          delete holder[key];
          // keep the next scene where it starts: the scene before it ends there instead of overlapping
          if (overlap > 0.001 && nextHasStart) {
            if (!plainTiming(scene))
              return refuse(
                `Scene ${scene.id} has timing that refers to words, so a hard cut cannot be made after it.`,
              );
            // end exactly where the next scene starts, so frame rounding cannot make them overlap
            delete scene.duration;
            scene.end = next.start as number;
          }
        } else {
          holder[key] = {
            type,
            ...(overlap > 0.001 && nextHasStart
              ? { duration: round(overlap, 3) }
              : old.duration
                ? { duration: old.duration }
                : {}),
          };
        }
        touched.add(scene.id);
        touched.add(next.id);
        count++;
      }
      if (count === 0)
        return refuse(
          "This film has no transitions to change: its scenes cut.",
          "Add a transitionOut to a scene first, or choose a pack with its own transitions.",
        );
      return plan(v, [...touched], [], [`${count} transitions are now ${type}.`]);
    },
  },
];
