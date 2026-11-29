/**
 * The rubric for the agent's vision pass. Ten dimensions, each scored 0 to 10, with written
 * anchors for 4, 7 and 10. The same text is in docs/QUALITY_BAR.md; a test keeps them in step.
 */

export interface RubricDimension {
  id: string;
  name: string;
  question: string;
  /** Which critique images to open to judge it. */
  evidence: string[];
  anchors: { 4: string; 7: string; 10: string };
}

export const RUBRIC: readonly RubricDimension[] = [
  {
    id: "hook",
    name: "Hook",
    question: "Does the first second stop a viewer and promise something?",
    evidence: ["sheet.png", "strips/<first scene>.png", "timeline.png"],
    anchors: {
      4: "Opens on a logo, a blank frame or a slow fade. The idea is not clear until several seconds in.",
      7: "Motion starts at once and the first line is clear, but it is generic (a greeting or the product name) and the payoff comes late.",
      10: "Within one second something moves and a specific promise or problem is on screen in six words or fewer. You could not skip it without losing the thread.",
    },
  },
  {
    id: "hierarchy",
    name: "Hierarchy and readability",
    question: "In every frame, is there one thing to look at first, and can every word be read?",
    evidence: ["sheet.png", "attention.png", "timeline.png"],
    anchors: {
      4: "Several things compete, some text is small or faint, a reader would have to pause the video.",
      7: "A clear lead in most scenes. A few supporting lines are small or arrive too late to read once.",
      10: "One focal element in every scene, sizes step down clearly, every block holds long enough to read twice, and the attention map agrees with what you meant.",
    },
  },
  {
    id: "composition",
    name: "Composition",
    question: "Is the frame arranged on purpose, with space, alignment and scale contrast?",
    evidence: ["sheet.png", "strips/<scene>.png"],
    anchors: {
      4: "Everything is centered or stacked by default, edges are crowded, nothing is aligned with anything.",
      7: "Sound grid and spacing. Some scenes fall back on a centered default or leave an awkward empty area.",
      10: "Asymmetry and scale contrast are chosen, at least a third of every frame is empty, edges and baselines line up across scenes, and 9:16 is recomposed, not shrunk.",
    },
  },
  {
    id: "typography",
    name: "Typography",
    question: "Are type choices, sizes, spacing and line breaks professional?",
    evidence: ["sheet.png", "strips/<scene>.png"],
    anchors: {
      4: "Mixed faces, uneven sizes, widows and orphans, awkward breaks, tracking left at default.",
      7: "Two faces, a sensible scale. A few ragged lines, a stray orphan or a size that is close to its neighbour.",
      10: "One display and one text face, a clear scale, tracking tuned for size, balanced breaks with no orphans, numbers and punctuation set with care.",
    },
  },
  {
    id: "color",
    name: "Color and contrast",
    question:
      "Does the palette have a job for every color, and is everything readable against what is behind it?",
    evidence: ["sheet.png", "critique.json metrics.pixel"],
    anchors: {
      4: "Too many colors, or accents everywhere. Some text sits on busy or similar colors.",
      7: "A coherent palette with one accent. One or two moments of weak contrast or a color that changes meaning.",
      10: "Ground, ink, muted, one accent that covers under ten percent of the frame, measured contrast of 7:1 or better for body text, color meaning kept the same across scenes.",
    },
  },
  {
    id: "motion",
    name: "Motion craft",
    question: "Do things move with weight, easing and purpose, and does one move lead at a time?",
    evidence: ["strips/<scene>.png", "graphs/<scene>.png", "attention.png"],
    anchors: {
      4: "Linear or unison movement, several things start at once, motion with no reason.",
      7: "Eased and staggered, one family of easing. A few moves are mechanical or overlap their neighbours.",
      10: "Every curve in the graphs is eased with a visible arrive and settle, staggers read as a sequence, exits are quicker than entrances, and only one hero move runs at a time.",
    },
  },
  {
    id: "rhythm",
    name: "Rhythm and sync",
    question: "Do cuts, words and sounds land together, and does the pace breathe?",
    evidence: ["timeline.png", "audio.png"],
    anchors: {
      4: "Cuts fall between beats or mid word, the pace is flat or frantic, picture and sound feel independent.",
      7: "Most cuts land on beats and words. Some stretches rush or sag, and a few sounds are late.",
      10: "Cuts on the beat within a frame, key words land with their visuals, energy follows the target curve, with busy moments followed by still ones.",
    },
  },
  {
    id: "continuity",
    name: "Continuity and transitions",
    question: "Do scenes connect, and do transitions look chosen?",
    evidence: ["sheet.png", "timeline.png"],
    anchors: {
      4: "Transitions of different speeds and kinds with no logic, jarring jumps in color or scale between scenes.",
      7: "One family of transitions. Some boundaries do not carry an element or a color from one scene to the next.",
      10: "One transition language at one speed, motion direction continues across cuts, a shared element or color links each pair of scenes.",
    },
  },
  {
    id: "sound",
    name: "Sound",
    question: "Is the voice clear, the music supportive and the mix finished?",
    evidence: ["audio.png", "critique.json metrics.audio"],
    anchors: {
      4: "Voice masked or music loud, clipped peaks or long silences, sounds with no picture.",
      7: "Voice clear, music ducked, loudness near target. Some effects are generic or a section of the music does not suit the picture.",
      10: "Loudness within half a LU of target, true peak under -1 dBTP, the voice 10 dB or more over the music while speaking, effects placed on the picture's hits, music structure matches the story.",
    },
  },
  {
    id: "message",
    name: "Message and CTA",
    question: "Is the point obvious, and does it end with one clear thing to do?",
    evidence: ["sheet.png", "timeline.png"],
    anchors: {
      4: "The viewer could not say what it is for. No ending action, or several competing ones.",
      7: "The message is clear but generic. The ending says what to do but not where, or the last frame is crowded.",
      10: "One idea per scene, in the viewer's words, building to one specific action with where to do it, held long enough on a finished final frame.",
    },
  },
] as const;

export interface RubricEntry {
  score: number | null;
  /** Film frame numbers that justify the score. Required for any score below 9. */
  frames: number[];
  notes: string;
}

export interface RubricTemplate {
  version: 1;
  instructions: string;
  /** Fill in after opening every image listed in `images`. */
  viewed: string[];
  scores: Record<string, RubricEntry>;
}

export function rubricTemplate(): RubricTemplate {
  return {
    version: 1,
    instructions:
      "Open every image in `images`, then score each dimension from 0 to 10 using the anchors for 4, 7 and 10 in docs/QUALITY_BAR.md. Cite film frame numbers in `frames` for every score below 9 and say in `notes` what you saw there. List every image you opened in `viewed`. Be honest: a 10 means you looked for faults and found none.",
    viewed: [],
    scores: Object.fromEntries(
      RUBRIC.map((d) => [d.id, { score: null, frames: [], notes: "" } satisfies RubricEntry]),
    ),
  };
}

export interface RubricCheck {
  ok: boolean;
  average: number | null;
  problems: string[];
}

/** A filled rubric is complete when every dimension has a score, low scores cite frames, and every image was opened. */
export function checkRubric(filled: RubricTemplate, images: string[]): RubricCheck {
  const problems: string[] = [];
  const scores: number[] = [];
  for (const d of RUBRIC) {
    const entry = filled.scores[d.id];
    if (!entry || typeof entry.score !== "number" || entry.score < 0 || entry.score > 10) {
      problems.push(`${d.id}: needs a score from 0 to 10.`);
      continue;
    }
    scores.push(entry.score);
    if (
      entry.score < 9 &&
      (!entry.frames || entry.frames.length === 0 || !entry.frames.every(Number.isInteger))
    ) {
      problems.push(
        `${d.id}: scored ${entry.score}, so it must cite the frame numbers that justify it.`,
      );
    }
    if (entry.score < 9 && entry.notes.trim() === "") {
      problems.push(
        `${d.id}: scored ${entry.score}, so say in "notes" what you saw at those frames.`,
      );
    }
  }
  const viewed = new Set(filled.viewed);
  for (const image of images) {
    if (!viewed.has(image))
      problems.push(`Image not opened: ${image}. List it in "viewed" after you look at it.`);
  }
  const average =
    scores.length === RUBRIC.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  return { ok: problems.length === 0, average, problems };
}
