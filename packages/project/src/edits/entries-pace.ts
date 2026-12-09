import { type MUSIC_MOODS, SFX_DENSITIES, type VideoJson } from "@marketingagent/schema";
import { amountIn, clamp, clone, numberIn, overrides, refuse, round, stepUp } from "./helpers.js";
import {
  findScene,
  isVoiced,
  movedAfter,
  plainTiming,
  retimeScenes,
  setSceneSeconds,
  shiftAfter,
} from "./scenes.js";
import type { EditContext, EditEntry, EditPlan, Stale } from "./types.js";

/** Scales the pack's motion numbers through video.json overrides. */
export function scaleMotion(
  video: VideoJson,
  ctx: EditContext,
  f: { duration?: number; stagger?: number; overshoot?: number | ((n: number) => number) },
): void {
  const motion = ctx.style.motion;
  const o = overrides(video);
  o.motion ??= {};
  if (f.duration !== undefined) {
    o.motion.duration = {
      fast: round(clamp(motion.duration.fast * f.duration, 0.08, 2)),
      base: round(clamp(motion.duration.base * f.duration, 0.12, 3)),
      slow: round(clamp(motion.duration.slow * f.duration, 0.2, 4)),
    };
  }
  if (f.stagger !== undefined) {
    const s = motion.stagger;
    o.motion.stagger = {
      chars: round(s.chars * f.stagger, 4),
      words: round(s.words * f.stagger, 4),
      lines: round(s.lines * f.stagger, 4),
      items: round(s.items * f.stagger, 4),
    };
  }
  if (f.overshoot !== undefined) {
    const n = typeof f.overshoot === "function" ? f.overshoot(motion.overshoot) : f.overshoot;
    o.motion.overshoot = round(clamp(n, 0, 0.6));
  }
}

export interface AudioNudge {
  bpm?: number;
  energy?: "arc" | "steady" | "build" | "peak-early" | "calm";
  density?: -1 | 1;
  voiceSpeed?: number;
  mood?: (typeof MUSIC_MOODS)[number];
}

/** Moves the sound settings and says which generated files are now out of date. */
export function nudgeAudio(video: VideoJson, ctx: EditContext, n: AudioNudge): Stale[] {
  const stale: Stale[] = [];
  video.audio ??= {};
  const audio = video.audio;
  if (n.bpm !== undefined || n.energy || n.mood) {
    audio.music ??= {};
    const music = audio.music;
    if (n.bpm !== undefined) music.bpm = round(clamp(n.bpm, 40, 220), 1);
    if (n.energy) music.energy = n.energy;
    if (n.mood) music.mood = n.mood;
    stale.push("music", "mix");
  }
  if (n.density) {
    audio.sfx ??= {};
    const sfx = audio.sfx;
    sfx.density = stepUp(SFX_DENSITIES, sfx.density ?? ctx.style.audio.sfx.density, n.density);
    stale.push("sfx", "mix");
  }
  if (n.voiceSpeed !== undefined && audio.voice) {
    audio.voice.speed = round(clamp(n.voiceSpeed, 0.7, 1.3), 2);
    stale.push("voice", "music", "sfx", "captions", "mix");
  }
  return [...new Set(stale)];
}

const plan = (
  video: VideoJson,
  scope: EditPlan["scope"],
  stale: Stale[],
  notes: string[] = [],
): EditPlan => ({ video, scope, stale, notes });

export function voiceSpeed(video: VideoJson, ctx: EditContext): number {
  return video.audio?.voice?.speed ?? ctx.style.audio.voiceSpeed;
}

export function musicBpm(video: VideoJson, ctx: EditContext): number {
  return video.audio?.music?.bpm ?? ctx.style.audio.bpm;
}

function tempoNotes(changed: string[], skipped: string[], voiced: boolean): string[] {
  const notes: string[] = [];
  if (voiced)
    notes.push(
      "The film is voiced, so scene lengths follow the words. Run voice and retime to apply the new pace.",
    );
  if (changed.length > 0) notes.push(`Scene lengths changed: ${changed.join(", ")}.`);
  if (skipped.length > 0)
    notes.push(
      `Left alone because their timing refers to words or other scenes: ${skipped.join(", ")}.`,
    );
  return notes;
}

const SECONDS =
  "(\\d+(?:\\.\\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty)\\s*(?:more\\s+|extra\\s+)?(?:s|sec|secs|second|seconds)\\b";

export const PACE_ENTRIES: EditEntry[] = [
  {
    id: "punchier",
    title: "Punchier",
    category: "pace",
    does: "Shorter and sharper motion, tighter staggers, a harder ease, 10 percent shorter scenes (unvoiced films), faster and busier music, one step more sound effects, a slightly faster voice.",
    examples: ["make it punchier", "punch it up", "snappier"],
    patterns: [/\b(punchier|punchy|punch (it|this) up|snappier|snappy|tighter motion)\b/],
    plan(video, _a, ctx) {
      const v = clone(video);
      scaleMotion(v, ctx, { duration: 0.8, stagger: 0.7 });
      const o = overrides(v);
      o.motion ??= {};
      o.motion.ease = { ...ctx.style.motion.ease, enter: "outExpo", exit: "in" };
      const voiced = isVoiced(v);
      const retimed = voiced ? undefined : retimeScenes(v, ctx, (s) => s * 0.9);
      const stale = nudgeAudio(v, ctx, {
        bpm: musicBpm(v, ctx) * 1.08,
        energy: "peak-early",
        density: 1,
        ...(voiced ? { voiceSpeed: voiceSpeed(v, ctx) * 1.06 } : {}),
      });
      return plan(
        v,
        "all",
        stale,
        tempoNotes(retimed?.changed ?? [], retimed?.skipped ?? [], voiced),
      );
    },
  },
  {
    id: "calmer",
    title: "Calmer",
    category: "pace",
    does: "Longer, softer motion, wider staggers, less overshoot, 20 percent longer scenes (unvoiced films), calmer and slower music, one step fewer sound effects, a slightly slower voice, a steady camera.",
    examples: ["make it calmer", "more relaxed", "chill it out"],
    patterns: [
      /\b(calmer|calm it|more calm|more relaxed|relaxed|chill (it )?out|mellower|gentler)\b/,
    ],
    plan(video, _a, ctx) {
      const v = clone(video);
      scaleMotion(v, ctx, { duration: 1.25, stagger: 1.3, overshoot: (n) => n * 0.5 });
      const o = overrides(v);
      o.motion ??= {};
      o.motion.ease = { ...ctx.style.motion.ease, enter: "outSoft", exit: "inOut" };
      const voiced = isVoiced(v);
      const retimed = voiced ? undefined : retimeScenes(v, ctx, (s) => s * 1.2);
      for (const scene of v.scenes)
        scene.camera = { ...(scene.camera ?? { moves: [] }), handheld: false };
      const stale = nudgeAudio(v, ctx, {
        bpm: musicBpm(v, ctx) * 0.9,
        energy: "calm",
        density: -1,
        ...(voiced ? { voiceSpeed: voiceSpeed(v, ctx) * 0.95 } : {}),
      });
      return plan(
        v,
        "all",
        stale,
        tempoNotes(retimed?.changed ?? [], retimed?.skipped ?? [], voiced),
      );
    },
  },
  {
    id: "slower",
    title: "Slower",
    category: "pace",
    does: "Everything takes 20 percent longer: motion, scenes (unvoiced films) and the voice. Nothing else about the look or sound changes.",
    examples: ["make it slower", "slow it down", "slow down the pace"],
    patterns: [
      /\b(slower|slow (it|this) down|slow down|slow the pace)\b(?! (voice|music|narration))/,
    ],
    plan(video, _a, ctx) {
      const v = clone(video);
      scaleMotion(v, ctx, { duration: 1.2, stagger: 1.2 });
      const voiced = isVoiced(v);
      const retimed = voiced ? undefined : retimeScenes(v, ctx, (s) => s * 1.2);
      const stale = nudgeAudio(v, ctx, voiced ? { voiceSpeed: voiceSpeed(v, ctx) * 0.92 } : {});
      return plan(
        v,
        "all",
        stale,
        tempoNotes(retimed?.changed ?? [], retimed?.skipped ?? [], voiced),
      );
    },
  },
  {
    id: "faster",
    title: "Faster",
    category: "pace",
    does: "Everything takes about 15 percent less time: motion, scenes (unvoiced films) and the voice. Nothing else changes.",
    examples: ["make it faster", "speed it up", "quicker"],
    patterns: [
      /\b(faster|speed (it|this) up|speed up|quicker|more quickly)\b(?! (voice|music|narration))/,
    ],
    plan(video, _a, ctx) {
      const v = clone(video);
      scaleMotion(v, ctx, { duration: 0.85, stagger: 0.85 });
      const voiced = isVoiced(v);
      const retimed = voiced ? undefined : retimeScenes(v, ctx, (s) => s * 0.87);
      const stale = nudgeAudio(v, ctx, voiced ? { voiceSpeed: voiceSpeed(v, ctx) * 1.08 } : {});
      return plan(
        v,
        "all",
        stale,
        tempoNotes(retimed?.changed ?? [], retimed?.skipped ?? [], voiced),
      );
    },
  },
  {
    id: "shorter-by",
    title: "Shorter by N seconds",
    category: "pace",
    does: "Takes N seconds off the film. Unvoiced: trims scenes in proportion, never below 1.4 s. Voiced: speeds the voice and shortens the gaps, then asks you to rerun voice and retime.",
    examples: [
      "make it 5 seconds shorter",
      "shorter by 4 seconds",
      "cut 3 seconds",
      "trim 6 seconds",
    ],
    patterns: [
      new RegExp(`\\b(?:shorter|shorten|trim|cut|take off|take out)\\b.*?\\b${SECONDS}`),
      new RegExp(`\\b${SECONDS}\\s+(?:shorter|less)\\b`),
    ],
    plan(video, args, ctx) {
      const seconds = amountIn(args.text) ?? refuse("Say how many seconds: shorter by 5 seconds.");
      const v = clone(video);
      const timeline = ctx.timeline(v);
      const total = timeline.reduce((a, s) => Math.max(a, s.start + s.duration), 0);
      if (seconds >= total - 3)
        refuse(`The film is ${round(total, 1)} s; taking off ${seconds} s leaves too little.`);
      if (isVoiced(v)) {
        const speed = voiceSpeed(v, ctx) * clamp(total / (total - seconds), 1, 1.2);
        const voice = v.audio?.voice;
        if (voice) voice.gap = round(Math.max(0.1, (voice.gap ?? 0.3) * 0.6), 2);
        const stale = nudgeAudio(v, ctx, { voiceSpeed: speed });
        return plan(v, "none", stale, [
          `The film is voiced, so its length follows the words. The voice goes to ${round(speed, 2)}x and the gaps shrink. Run voice and retime, then check the length.`,
        ]);
      }
      const room = timeline.map((s) => Math.max(0, s.duration - 1.4));
      const spare = room.reduce((a, b) => a + b, 0);
      if (spare < seconds - 0.05)
        refuse(
          `Only ${round(spare, 1)} s can come off without cutting a scene below 1.4 s.`,
          "Ask for less, or remove a scene.",
        );
      const share = seconds / spare;
      const retimed = retimeScenes(v, ctx, (d, _s, i) => d - (room[i] ?? 0) * share);
      return plan(
        v,
        [...new Set([...retimed.changed, ...retimed.moved])],
        [],
        tempoNotes(retimed.changed, retimed.skipped, false),
      );
    },
  },
  {
    id: "longer-by",
    title: "Longer by N seconds",
    category: "pace",
    does: "Adds N seconds to the last scene, the end card hold. The voice and every other scene stay as they are.",
    examples: ["make it 3 seconds longer", "longer by two seconds", "add 4 seconds"],
    patterns: [
      new RegExp(`\\b(?:longer|lengthen|extend|add|give)\\b.*?\\b${SECONDS}`),
      new RegExp(`\\b${SECONDS}\\s+longer\\b`),
    ],
    plan(video, args, ctx) {
      const seconds = amountIn(args.text) ?? refuse("Say how many seconds: longer by 3 seconds.");
      const v = clone(video);
      const last = v.scenes[v.scenes.length - 1];
      const at = ctx.timeline(v)[v.scenes.length - 1];
      if (!last || !at || !plainTiming(last))
        return refuse(
          "The last scene's timing refers to words, so it cannot be stretched here.",
          "Give the last scene a number of seconds, then ask again.",
        );
      setSceneSeconds(last, at.duration + seconds, at.start);
      return plan(
        v,
        [last.id],
        [],
        [`The last scene, ${last.id}, now holds ${round(at.duration + seconds, 1)} s.`],
      );
    },
  },
  {
    id: "voice-faster",
    title: "Faster voice",
    category: "pace",
    does: "Raises the voice speed by 10 percent (to a limit of 1.3).",
    examples: ["faster voice", "speed up the voice", "make the narration faster"],
    patterns: [
      /\b(faster|quicker|speed up)\b.*\b(voice|narration|narrator|voiceover|speaker)\b|\b(voice|narration|narrator|voiceover)\b.*\b(faster|quicker)\b/,
    ],
    plan(video, _a, ctx) {
      const v = clone(video);
      if (!v.audio?.voice) refuse("This film has no voice.", "Add voice lines first.");
      const stale = nudgeAudio(v, ctx, { voiceSpeed: voiceSpeed(v, ctx) * 1.1 });
      return plan(v, "none", stale, ["Run voice and retime so scenes follow the new word times."]);
    },
  },
  {
    id: "voice-slower",
    title: "Slower voice",
    category: "pace",
    does: "Lowers the voice speed by 10 percent (to a limit of 0.7).",
    examples: ["slower voice", "slow down the narration", "make the voiceover slower"],
    patterns: [
      /\b(slower|slow down|slow)\b.*\b(voice|narration|narrator|voiceover|speaker)\b|\b(voice|narration|narrator|voiceover)\b.*\bslower\b/,
    ],
    plan(video, _a, ctx) {
      const v = clone(video);
      if (!v.audio?.voice) refuse("This film has no voice.", "Add voice lines first.");
      const stale = nudgeAudio(v, ctx, { voiceSpeed: voiceSpeed(v, ctx) * 0.9 });
      return plan(v, "none", stale, ["Run voice and retime so scenes follow the new word times."]);
    },
  },
  {
    id: "pauses",
    title: "Breathing room",
    category: "pace",
    does: "Adds 0.2 s of silence between voice lines, or takes 0.15 s out for a tighter read.",
    examples: ["add more pauses", "give it more breathing room", "tighter pauses between lines"],
    patterns: [
      /\b(more pauses|add pauses|add (a )?pause|breathing room|room to breathe|longer pauses|space (it|the lines) out)\b/,
      /\b(fewer|shorter|tighter|less) pauses\b|\btighten the pauses\b/,
    ],
    plan(video, args) {
      const v = clone(video);
      const voice = v.audio?.voice;
      if (!voice) return refuse("This film has no voice, so there are no pauses to change.");
      const tighter = /\b(fewer|shorter|tighter|less|tighten)\b/.test(args.text);
      voice.gap = round(clamp((voice.gap ?? 0.3) + (tighter ? -0.15 : 0.2), 0.05, 1.5), 2);
      return plan(
        v,
        "none",
        ["voice", "music", "sfx", "captions", "mix"],
        [`The gap between lines is now ${voice.gap} s. Run voice and retime.`],
      );
    },
  },
  {
    id: "scene-length",
    title: "One scene's length",
    category: "pace",
    does: "Gives one named scene N more seconds, or takes N off. Only that scene changes.",
    examples: [
      "give the intro 2 more seconds",
      "trim the last scene by 1 second",
      "add 1.5 seconds to scene 2",
    ],
    patterns: [
      new RegExp(`\\b(?:give|add)\\b.*?\\b${SECONDS}`),
      new RegExp(`\\b(?:trim|shorten|cut|shave|extend|lengthen)\\b.*?\\b${SECONDS}`),
    ],
    // only when the words point at one scene; otherwise it is about the whole film
    accepts: (args, _ctx, video) => {
      try {
        findScene(video, args.text);
        return true;
      } catch {
        return false;
      }
    },
    plan(video, args, ctx) {
      const seconds =
        amountIn(args.text.replace(/scene\s+\d+/, "")) ?? refuse("Say how many seconds.");
      const v = clone(video);
      const scene = findScene(v, args.text);
      const index = v.scenes.findIndex((s) => s.id === scene.id);
      const at = ctx.timeline(v)[index];
      if (!at) return refuse("That scene could not be timed.");
      const sign = /\b(trim|shorten|cut|shave)\b/.test(args.text) ? -1 : 1;
      if (!setSceneSeconds(scene, at.duration + sign * seconds, at.start))
        return refuse(
          `Scene ${scene.id} has timing that refers to words or other scenes.`,
          "Give it a plain duration in video.json, then ask again.",
        );
      shiftAfter(v, index, Math.max(1, at.duration + sign * seconds) - at.duration);
      return plan(
        v,
        [scene.id, ...movedAfter(v, index)],
        [],
        [`${scene.id} is now ${round(Math.max(1, at.duration + sign * seconds), 2)} s.`],
      );
    },
  },
  {
    id: "fps",
    title: "Frame rate",
    category: "pace",
    does: "Sets the master frame rate: 24 for a filmic look, 30 standard, 60 for smooth motion.",
    examples: ["use 60 fps", "make it 24 fps", "smoother motion at 60fps"],
    patterns: [
      /\b(24|25|30|50|60)\s*(?:fps|frames per second|frames a second|frame rate)\b/,
      /\b(?:fps|frame rate)\b.*\b(24|25|30|50|60)\b/,
      /\b(cinematic|filmic) frame rate\b/,
    ],
    plan(video, args) {
      const v = clone(video);
      const n = numberIn(args.text);
      v.meta.fps = n !== undefined && [24, 25, 30, 50, 60].includes(n) ? n : 24;
      return plan(v, "all", [], [`The master frame rate is ${v.meta.fps}.`]);
    },
  },
  {
    id: "seed",
    title: "Another take",
    category: "pace",
    does: "Changes the seed, so everything random (particles, jitter, shake, blinks, music variation) takes a different but still deterministic path.",
    examples: ["try another take", "give me a different variation", "reroll the randomness"],
    patterns: [
      /\b(another take|different take|another variation|different variation|reroll|re-roll|new seed|shuffle it)\b/,
    ],
    plan(video) {
      const v = clone(video);
      v.meta.seed = (v.meta.seed + 1) % 1_000_000;
      return plan(v, "all", ["music", "sfx", "mix"], [`The seed is now ${v.meta.seed}.`]);
    },
  },
];
