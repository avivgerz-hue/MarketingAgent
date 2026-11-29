// Makes this film's audio files with FFmpeg: synthetic tones, nothing downloaded.

import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
const mode = process.argv[3];
const ff = (...args) => {
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr);
};
const out = (name) => join(dir, "audio", name);
if (mode !== "ramp") mkdirSync(join(dir, "audio"), { recursive: true });
if (mode === "ramp") {
  mkdirSync(join(dir, "assets"), { recursive: true });
  // sixteen flat steps from near black to dark grey, written without dithering
  ff(
    "-f",
    "lavfi",
    "-i",
    "gradients=s=1920x1080:c0=0b0c0f:c1=1b1e26:x0=0:y0=0:x1=1920:y1=0:nb_colors=2,format=rgb24",
    "-frames:v",
    "1",
    join(dir, "assets", "ramp.png"),
  );
  process.exit(0);
}

const words = [
  { text: "Plan", start: 0.5, end: 0.9 },
  { text: "your", start: 1.1, end: 1.5 },
  { text: "week", start: 1.7, end: 2.1 },
  { text: "in", start: 2.3, end: 2.6999999999999997 },
  { text: "one", start: 2.9, end: 3.3 },
  { text: "calm", start: 3.5, end: 3.9 },
  { text: "tap", start: 4.1, end: 4.5 },
  { text: "today", start: 4.7, end: 5.1000000000000005 },
];
writeFileSync(out("voice.words.json"), JSON.stringify({ words }));
// voice: a 220 Hz tone that speaks on each word and rests between
const gate = words.map((w) => `between(t,${w.start},${w.end})`).join("+");
ff(
  "-f",
  "lavfi",
  "-i",
  `sine=f=220:d=10:r=44100`,
  "-af",
  `volume='if(gt(${gate},0),1,0)':eval=frame`,
  "-ar",
  "44100",
  out("voice.wav"),
);
ff("-f", "lavfi", "-i", "anoisesrc=d=10:c=pink:r=44100:a=0.5", "-ar", "44100", out("music.wav"));
if (mode === "drowns") {
  // voice at -30 dB, music at -12 dB: the voice sits 18 dB under the music
  ff(
    "-i",
    out("voice.wav"),
    "-i",
    out("music.wav"),
    "-filter_complex",
    "[0]volume=-30dB[v];[1]volume=-12dB[m];[v][m]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.5",
    "-ar",
    "44100",
    out("mix.wav"),
  );
} else {
  // a tone with four seconds of silence in the middle
  ff(
    "-f",
    "lavfi",
    "-i",
    "sine=f=330:d=10:r=44100",
    "-af",
    "volume=-18dB,volume='if(between(t,3,7),0,1)':eval=frame,loudnorm=I=-14:TP=-1.5",
    "-ar",
    "44100",
    out("mix.wav"),
  );
}
