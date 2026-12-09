import { type CompileOptions, compileFilm } from "@marketingagent/compiler";
import {
  expandVideo,
  fontFamilies,
  getTemplate,
  listStylePacks,
  loadStylePack,
  resolveStyle,
} from "@marketingagent/scenes";
import { type Aspect, resolveTiming, type VideoJson } from "@marketingagent/schema";
import type { EditContext } from "./types.js";

export interface ContextOptions {
  readAsset?: (path: string) => Uint8Array;
}

const noAssets = (path: string): never => {
  throw new Error(`The edit needs the asset ${path}, but no project folder was given.`);
};

export function makeEditContext(video: VideoJson, options: ContextOptions = {}): EditContext {
  const read = options.readAsset ?? noAssets;
  const styleOf = (v: VideoJson) => resolveStyle(v.style.pack, v.style.overrides, v.style.mix);
  return {
    style: styleOf(video),
    packs: listStylePacks().map((id) => ({ id, name: loadStylePack(id).name })),
    styleOf,
    fontWeights(family) {
      const entry = fontFamilies().find((f) => f.family === family);
      if (!entry) return [];
      const weights = new Set<number>();
      for (const file of entry.files) {
        if (file.axes && file.weights.length === 2) {
          const [lo, hi] = file.weights as [number, number];
          for (let w = Math.ceil(lo / 100) * 100; w <= hi; w += 100) weights.add(w);
        } else for (const w of file.weights) weights.add(w);
      }
      return [...weights].sort((a, b) => a - b);
    },
    timeline(v) {
      const expanded = expandVideo(v, read).video;
      return resolveTiming(expanded, 600).scenes.map((s) => ({
        id: s.id,
        start: s.start,
        duration: s.duration,
      }));
    },
    templateAccepts(templateId, params) {
      const template = getTemplate(templateId);
      return template ? template.params.safeParse(params).success : false;
    },
  };
}

/** Content hash of every scene as it would render (draft size, one aspect), by scene id. */
export function sceneHashes(
  video: VideoJson,
  aspect: Aspect,
  readAsset: (path: string) => Uint8Array = noAssets,
): Map<string, string> {
  const options: CompileOptions = { video, aspect, shortSide: 540, fps: 15, readAsset };
  const film = compileFilm(options);
  return new Map(film.scenes.map((s) => [s.id, s.hash]));
}
