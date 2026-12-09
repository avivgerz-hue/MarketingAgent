import { MUSIC_MOODS, SFX_DENSITIES, type VideoJson } from "@marketingagent/schema";
import { nudgeAudio } from "./entries-pace.js";
import { clamp, clone, refuse, round, stepUp } from "./helpers.js";
import type { EditEntry, EditPlan, Stale } from "./types.js";

const plan = (
  video: VideoJson,
  scope: EditPlan["scope"],
  stale: Stale[] = [],
  notes: string[] = [],
): EditPlan => ({ video, scope, stale, notes });

const MOOD_WORDS: [RegExp, (typeof MUSIC_MOODS)[number]][] = [
  [/\b(corporate|uplifting|upbeat|positive|bright)\b/, "corporate-uplifting"],
  [/\b(warm|acoustic|guitar|organic|friendly)\b/, "warm-acoustic"],
  [/\b(tension|tense|suspense|suspenseful|ominous|dark|thriller)\b/, "cinematic-tension"],
  [/\b(lo-?fi|lofi|chill|study|mellow)\b/, "lo-fi"],
  [/\b(synthwave|retro|80s|eighties|outrun|neon)\b/, "synthwave"],
  [/\b(playful|fun|bouncy|quirky|whimsical)\b/, "playful"],
  [/\b(minimal tech|minimal-tech|techy|tech|clean|modern)\b/, "minimal-tech"],
  [/\b(emotional|piano|sad|heartfelt|moving|touching)\b/, "emotional-piano"],
  [/\b(epic|hybrid|trailer|big|orchestral|cinematic)\b/, "cinematic-hybrid"],
  [/\b(techno|club|driving|rave)\b/, "minimal-techno"],
  [/\b(chiptune|8-?bit|arcade|game)\b/, "chiptune"],
  [/\b(pizzicato|plucky|comedic|comedy)\b/, "playful-pizzicato"],
];

export function moodIn(text: string): (typeof MUSIC_MOODS)[number] | undefined {
  const exact = MUSIC_MOODS.find((m) => text.includes(m) || text.includes(m.replace(/-/g, " ")));
  if (exact) return exact;
  return MOOD_WORDS.find(([re]) => re.test(text))?.[1];
}

const OFF = /\b(no|remove|without|kill|drop|get rid of|turn off|mute|disable|delete|hide)\b/;

function duck(video: VideoJson): number {
  return video.audio?.master?.duckDb ?? 10;
}

export const SOUND_ENTRIES: EditEntry[] = [
  {
    id: "voice-louder",
    title: "Louder voice",
    category: "audio",
    does: "Lifts the voice over the music: the music ducks 3 dB more under speech and sits 2 dB lower.",
    examples: ["louder voice", "make the voiceover louder", "I can't hear the narration"],
    patterns: [
      /\b(louder|boost|raise|turn up|bring up|increase|can'?t hear|hard to hear|too quiet)\b.*\b(voice|narration|narrator|voiceover|speech|speaker|talking)\b/,
      /\b(voice|narration|voiceover)\b.*\b(too quiet|louder|clearer)\b/,
    ],
    plan(video, _a, _ctx) {
      const v = clone(video);
      if (!v.audio?.voice) return refuse("This film has no voice.", "Add voice lines first.");
      v.audio ??= {};
      const audio = v.audio;
      audio.master = { ...audio.master, duckDb: clamp(duck(v) + 3, 0, 24) };
      if (audio.music) audio.music.level = round(clamp((audio.music.level ?? 0) - 2, -30, 10), 1);
      return plan(v, "none", ["mix"], ["Only the mix changes: run mix."]);
    },
  },
  {
    id: "voice-quieter",
    title: "Quieter voice",
    category: "audio",
    does: "Lets the music through: ducking is 3 dB lighter and the music sits 2 dB higher.",
    examples: ["quieter voice", "turn the voice down", "the narration is too loud"],
    patterns: [
      /\bturn (the )?(voice|narration|narrator|voiceover) down\b/,
      /\b(quieter|softer|lower|turn down|bring down|reduce|decrease|too loud)\b.*\b(voice|narration|narrator|voiceover|speech|speaker)\b/,
      /\b(voice|narration|voiceover)\b.*\b(too loud|quieter|softer)\b/,
    ],
    plan(video, _a, _ctx) {
      const v = clone(video);
      if (!v.audio?.voice) return refuse("This film has no voice.", "Add voice lines first.");
      v.audio ??= {};
      const audio = v.audio;
      audio.master = { ...audio.master, duckDb: clamp(duck(v) - 3, 0, 24) };
      if (audio.music) audio.music.level = round(clamp((audio.music.level ?? 0) + 2, -30, 10), 1);
      return plan(v, "none", ["mix"], ["Only the mix changes: run mix."]);
    },
  },
  {
    id: "music-louder",
    title: "Louder music",
    category: "audio",
    does: "Raises the music level by 3 dB and eases the ducking by 2 dB.",
    examples: ["louder music", "turn the music up", "I want more music"],
    patterns: [
      /\bturn (the )?(music|soundtrack|score) up\b/,
      /\b(louder|boost|raise|turn up|bring up|increase|more)\b.*\b(music|soundtrack|score|backing track)\b/,
    ],
    plan(video, _a, _ctx) {
      const v = clone(video);
      v.audio ??= {};
      const audio = v.audio;
      if (!audio.music) return refuse("This film has no music yet.", "Say: add music.");
      audio.music.level = round(clamp((audio.music.level ?? 0) + 3, -30, 10), 1);
      audio.master = { ...audio.master, duckDb: clamp(duck(v) - 2, 0, 24) };
      return plan(v, "none", ["mix"], ["Only the mix changes: run mix."]);
    },
  },
  {
    id: "music-quieter",
    title: "Quieter music",
    category: "audio",
    does: "Lowers the music level by 3 dB.",
    examples: ["quieter music", "turn the music down", "less music"],
    patterns: [
      /\bturn (the )?(music|soundtrack|score) down\b/,
      /\b(quieter|softer|lower|turn down|bring down|reduce|decrease|less)\b.*\b(music|soundtrack|score|backing track)\b|\bmusic\b.*\b(too loud|quieter)\b/,
    ],
    plan(video) {
      const v = clone(video);
      v.audio ??= {};
      const audio = v.audio;
      if (!audio.music) return refuse("This film has no music.");
      audio.music.level = round(clamp((audio.music.level ?? 0) - 3, -30, 10), 1);
      return plan(v, "none", ["mix"], ["Only the mix changes: run mix."]);
    },
  },
  {
    id: "music-off",
    title: "No music",
    category: "audio",
    does: "Removes the music block, so the film is voice and effects only.",
    examples: ["remove the music", "no music", "take the music out"],
    patterns: [
      /\b(no|remove|without|kill|drop|get rid of|turn off|delete|take out|take the)\b.*\b(music|soundtrack|score|backing track)\b/,
    ],
    accepts: (a) => OFF.test(a.text) || /\btake the music out\b/.test(a.text),
    plan(video) {
      const v = clone(video);
      if (!v.audio?.music) return refuse("This film has no music already.");
      delete v.audio.music;
      return plan(
        v,
        "none",
        ["mix"],
        ["The generated music file stays in audio/ but the next mix leaves it out."],
      );
    },
  },
  {
    id: "music-on",
    title: "Add music",
    category: "audio",
    does: "Adds a music block with the pack's own mood, ready for the music command.",
    examples: ["add music", "put some music on it", "it needs a soundtrack"],
    patterns: [
      /\b(add|put|give it|needs?|include|want)\b.*\b(music|soundtrack|score|backing track)\b/,
    ],
    plan(video, _a, ctx) {
      const v = clone(video);
      if (v.audio?.music)
        return refuse("This film already has music.", "Ask for a mood: change the music to lo-fi.");
      v.audio = { ...v.audio, music: { mood: ctx.style.audio.mood } };
      return plan(
        v,
        "none",
        ["music", "sfx", "mix"],
        [`Music mood ${ctx.style.audio.mood}. Run music, snap, sfx and mix.`],
      );
    },
  },
  {
    id: "music-mood",
    title: "Change the music mood",
    category: "audio",
    does: "Sets the music mood: corporate-uplifting, warm-acoustic, cinematic-tension, lo-fi, synthwave, playful, minimal-tech, emotional-piano, cinematic-hybrid, minimal-techno, chiptune or playful-pizzicato. Plain words work: upbeat, tense, chill, retro, sad, epic, 8-bit.",
    examples: [
      "change the music mood to lo-fi",
      "make the music more upbeat",
      "music: something tense",
      "use epic music",
      "swap the soundtrack for chiptune",
    ],
    patterns: [/\b(music|soundtrack|score|backing track)\b/, /\b(mood|vibe)\b/],
    accepts: (a) =>
      moodIn(a.text.replace(/\b(music|soundtrack|score|backing track)\b/g, "")) !== undefined,
    plan(video, args, ctx) {
      const mood =
        moodIn(args.text.replace(/\b(music|soundtrack|score|backing track)\b/g, "")) ??
        refuse(`Pick a mood: ${MUSIC_MOODS.join(", ")}.`);
      const v = clone(video);
      const stale = nudgeAudio(v, ctx, { mood });
      return plan(v, "none", stale, [
        `Music mood is ${mood}. Run music, snap, sfx and mix: the score follows the film's length and cuts.`,
      ]);
    },
  },
  {
    id: "music-energy",
    title: "Shape the music's energy",
    category: "audio",
    does: "Sets the energy curve: build, steady, calm, arc or peak-early.",
    examples: [
      "make the music build",
      "keep the music steady",
      "music should peak early",
      "make the music build and drop",
    ],
    patterns: [
      /\b(music|soundtrack|score)\b.*\b(build|builds|steady|constant|calm|arc|peak early|peak-early|crescendo)\b/,
    ],
    plan(video, args, ctx) {
      const v = clone(video);
      const energy = /\b(build|crescendo)\b/.test(args.text)
        ? "build"
        : /\b(steady|constant)\b/.test(args.text)
          ? "steady"
          : /\bcalm\b/.test(args.text)
            ? "calm"
            : /\bpeak.early\b/.test(args.text)
              ? "peak-early"
              : "arc";
      const stale = nudgeAudio(v, ctx, { energy });
      return plan(v, "none", stale, [`Energy is ${energy}. Run music and mix.`]);
    },
  },
  {
    id: "music-tempo",
    title: "Music tempo",
    category: "audio",
    does: "Raises or lowers the music tempo by 12 percent.",
    examples: ["faster music", "slower music", "speed up the music"],
    patterns: [
      /\b(faster|quicker|speed up|speedier|more upbeat tempo|higher tempo)\b.*\b(music|soundtrack|score|tempo|bpm)\b|\b(music|soundtrack|score|tempo|bpm)\b.*\bfaster\b/,
      /\b(slower|slow down|lower tempo)\b.*\b(music|soundtrack|score|tempo|bpm)\b|\b(music|soundtrack|score|tempo|bpm)\b.*\bslower\b/,
    ],
    plan(video, args, ctx) {
      const v = clone(video);
      const slower = /\b(slower|slow|lower)\b/.test(args.text);
      const bpm = (v.audio?.music?.bpm ?? ctx.style.audio.bpm) * (slower ? 0.88 : 1.12);
      const stale = nudgeAudio(v, ctx, { bpm });
      return plan(v, "none", stale, [
        `Tempo is ${round(clamp(bpm, 40, 220), 0)} bpm. Run music and mix.`,
      ]);
    },
  },
  {
    id: "sfx-density",
    title: "More or fewer sound effects",
    category: "audio",
    does: "Moves the sound effect density one step (off, sparse, normal, rich), or off.",
    examples: ["more sound effects", "fewer sfx", "no sound effects", "add more whooshes"],
    patterns: [/\b(sound effects?|sfx|whooshes|whoosh|foley|sounds)\b/],
    plan(video, args, ctx) {
      const v = clone(video);
      v.audio ??= {};
      const audio = v.audio;
      audio.sfx ??= {};
      const sfx = audio.sfx;
      const now = sfx.density ?? ctx.style.audio.sfx.density;
      if (OFF.test(args.text) && !/\bmore\b/.test(args.text)) sfx.density = "off";
      else if (/\b(fewer|less|reduce|quieter|sparser|subtle)\b/.test(args.text))
        sfx.density = stepUp(SFX_DENSITIES, now, -1);
      else sfx.density = stepUp(SFX_DENSITIES, now, 1);
      if (sfx.density === now) return refuse(`Sound effects are already ${now}.`);
      return plan(
        v,
        "none",
        ["sfx", "mix"],
        [`Sound effects: ${now} to ${sfx.density}. Run sfx and mix.`],
      );
    },
  },
  {
    id: "voice-change",
    title: "A different voice",
    category: "audio",
    does: "Picks another voice: a voice id (af_heart, am_michael, bf_emma), or male or female.",
    examples: [
      "use a male voice",
      "change the voice to af_nova",
      "the narrator should be male",
      "different voice",
    ],
    patterns: [
      /\b(male|female|man|woman|masculine|feminine)\b.*\b(voice|narrator|narration|voiceover)\b|\b(voice|narrator|narration|voiceover)\b.*\b(male|female|man|woman)\b/,
      /\b(change|switch|use|swap)\b.*\b(voice|narrator)\b.*\b([abij][fm]_[a-z]+)\b/,
      /\b(different|another|new) (voice|narrator)\b/,
    ],
    plan(video, args, ctx) {
      const v = clone(video);
      const voice = v.audio?.voice;
      if (!voice) return refuse("This film has no voice.");
      const id = args.text.match(/\b([abij][fm]_[a-z]+)\b/)?.[1];
      const now = voice.voice ?? ctx.style.audio.voice;
      const next =
        id ??
        (/\b(male|man|masculine)\b/.test(args.text)
          ? "am_michael"
          : /\b(female|woman|feminine)\b/.test(args.text)
            ? "af_heart"
            : now === "af_nova"
              ? "af_heart"
              : "af_nova");
      if (next === now) return refuse(`The voice is already ${now}.`);
      voice.voice = next;
      return plan(
        v,
        "none",
        ["voice", "music", "sfx", "captions", "mix"],
        [`Voice ${now} to ${next}. Run voice and retime.`],
      );
    },
  },
  {
    id: "loudness",
    title: "Overall loudness",
    category: "audio",
    does: "Moves the master loudness target by 2 LU louder or quieter (limits -20 and -9 LUFS).",
    examples: ["make it louder overall", "overall quieter", "raise the master loudness"],
    patterns: [
      /\b(louder|quieter)\b.*\b(overall|master|everything|whole)\b|\b(overall|master)\b.*\b(louder|quieter|loudness)\b/,
    ],
    plan(video, args) {
      const v = clone(video);
      const quieter = /\bquieter\b/.test(args.text);
      v.audio ??= {};
      const audio = v.audio;
      const now = audio.master?.lufs ?? -14;
      audio.master = { ...audio.master, lufs: clamp(now + (quieter ? -2 : 2), -20, -9) };
      return plan(v, "none", ["mix"], [`Loudness target ${audio.master.lufs} LUFS. Run mix.`]);
    },
  },
  {
    id: "captions-toggle",
    title: "Captions on or off",
    category: "captions",
    does: "Turns burned in captions on or off.",
    examples: ["add captions", "turn off the captions", "remove subtitles"],
    patterns: [/\b(captions?|subtitles?)\b/],
    accepts: (a) =>
      !/\b(style|karaoke|highlight|position|top|bottom|center|centre|middle|lower|upper|static|bigger|larger|smaller)\b/.test(
        a.text,
      ),
    plan(video, args) {
      const v = clone(video);
      const off = OFF.test(args.text);
      v.captions = { ...v.captions, enabled: !off };
      return plan(
        v,
        "none",
        off ? [] : ["captions"],
        off ? [] : ["Run captions if you have not yet."],
      );
    },
  },
  {
    id: "captions-style",
    title: "Caption style",
    category: "captions",
    does: "Switches between word-by-word highlight (karaoke) and static captions.",
    examples: ["karaoke captions", "use static captions", "highlight each word"],
    patterns: [
      /\b(karaoke|word.?by.?word|highlight(ed)? (each |every )?words?|highlight each word|word highlight|static captions?|plain captions?|simple captions?)\b/,
      /\bcaptions?\b.*\b(style|karaoke|static|highlight)\b/,
    ],
    plan(video, args) {
      const v = clone(video);
      const style = /\b(static|plain|simple)\b/.test(args.text) ? "static" : "word-highlight";
      v.captions = { ...v.captions, enabled: true, style };
      return plan(v, "none", []);
    },
  },
  {
    id: "captions-position",
    title: "Caption position",
    category: "captions",
    does: "Moves the captions to the upper area, the center or the lower third.",
    examples: ["put captions at the top", "captions in the center", "captions at the bottom"],
    patterns: [
      /\bcaptions?\b.*\b(top|upper|center|centre|middle|bottom|lower|lower third)\b|\b(top|upper|center|centre|middle|bottom|lower)\b.*\bcaptions?\b/,
    ],
    plan(video, args) {
      const v = clone(video);
      const position = /\b(top|upper)\b/.test(args.text)
        ? "upper"
        : /\b(center|centre|middle)\b/.test(args.text)
          ? "center"
          : "lower-third";
      v.captions = { ...v.captions, enabled: true, position };
      return plan(v, "none", [], ["Run check: scenes keep the caption band free."]);
    },
  },
];
