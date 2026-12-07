import { fileURLToPath } from "node:url";
import type { CompiledFilm } from "@marketingagent/compiler";

const FONT = fileURLToPath(
  new URL("../../../styles/fonts/inter/inter-latin-600-normal.woff2", import.meta.url),
);

const esc = (text: string) => text.replace(/[\\':]/g, (c) => `\\${c}`);

/**
 * What an animatic adds to the picture so rhythm can be judged by eye: the scene's name, a square
 * that flashes on every beat (red on the downbeat), and an orange flash on every named hit point.
 * Burned in with FFmpeg, so a pass over a cached film costs almost nothing.
 */
export function animaticGraph(film: CompiledFilm, withText = true): string {
  const { width, height } = film.canvas;
  const box = Math.max(10, Math.round(Math.min(width, height) * 0.05));
  const margin = Math.round(box * 0.5);
  const size = Math.max(11, Math.round(height * 0.035));
  const filters: string[] = [];
  const tempo = film.video.markers?.tempo;
  if (tempo) {
    const beat = 60 / tempo.bpm;
    const bar = beat * (tempo.beatsPerBar ?? 4);
    const off = tempo.offset ?? 0;
    const x = width - box - margin;
    filters.push(
      `drawbox=x=${x}:y=${margin}:w=${box}:h=${box}:color=white@0.85:t=fill:enable='lt(mod(t-${off.toFixed(4)}+${beat.toFixed(5)},${beat.toFixed(5)}),0.07)'`,
      `drawbox=x=${x}:y=${margin}:w=${box}:h=${box}:color=red@0.9:t=fill:enable='lt(mod(t-${off.toFixed(4)}+${bar.toFixed(5)},${bar.toFixed(5)}),0.09)'`,
    );
  }
  for (const at of Object.values(film.video.markers?.hits ?? {})) {
    filters.push(
      `drawbox=x=${width - 2 * box - 2 * margin}:y=${margin}:w=${box}:h=${box}:color=orange@0.95:t=fill:enable='between(t,${at.toFixed(3)},${(at + 0.15).toFixed(3)})'`,
    );
  }
  if (withText) {
    for (const scene of film.scenes) {
      const a = scene.timing.start;
      const b = scene.timing.start + scene.timing.duration;
      filters.push(
        `drawtext=fontfile='${esc(FONT)}':text='${esc(scene.id)}':x=${margin}:y=${margin}:fontsize=${size}:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=6:enable='between(t,${a.toFixed(3)},${b.toFixed(3)})'`,
      );
    }
  }
  return `[0:v]${filters.length > 0 ? filters.join(",") : "null"}[out]`;
}
