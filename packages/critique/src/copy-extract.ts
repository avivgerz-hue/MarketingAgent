import type { VideoJson } from "@marketingagent/schema";
import { type CopyScene, plain, wordCount } from "./copy-lint.js";

const HEADLINE_KEYS = new Set([
  "title",
  "headline",
  "statement",
  "hook",
  "insight",
  "term",
  "text",
  "lead",
  "tail",
  "line",
  "claim",
  "answer",
  "old",
  "now",
]);
const SUPPORT_KEYS = new Set([
  "subtitle",
  "subhead",
  "eyebrow",
  "body",
  "points",
  "label",
  "caption",
  "detail",
  "definition",
  "context",
  "relation",
  "leftLabel",
  "rightLabel",
  "tag",
  "support",
  "note",
  "left",
  "right",
  "items",
  "words",
  "lines",
  "steps",
  // Story layers: what is said in a chat, a pile or a search is support, not the big line.
  "messages",
  "notifications",
  "query",
  "suggestions",
  "comment",
]);
const CTA_KEYS = new Set(["action", "url", "handle"]);
const SKIP_KEYS = new Set([
  "source",
  "tone",
  "variant",
  "icon",
  "device",
  "screen",
  "kind",
  "style",
  "from",
  "contact",
  "app",
  "time",
  "author",
  "character",
  "expression",
  "gesture",
]);

export interface Walked {
  headline: string[];
  support: string[];
  cta: string[];
}

function walk(node: unknown, key: string | undefined, role: keyof Walked | undefined, out: Walked) {
  if (typeof node === "string") {
    if (key && SKIP_KEYS.has(key)) return;
    if (!/[A-Za-z0-9]/.test(node)) return;
    if (key && CTA_KEYS.has(key)) {
      out.cta.push(node);
      return;
    }
    // file paths and ids are not copy
    if (/^[\w./-]+\.(png|jpe?g|svg|webp|json|mp4|ts|js)$/i.test(node)) return;
    const effective = role ?? (key && HEADLINE_KEYS.has(key) ? "headline" : "support");
    if (key && !HEADLINE_KEYS.has(key) && !SUPPORT_KEYS.has(key) && role === undefined) return;
    out[effective].push(node);
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node)
      walk(item, key, role ?? (key && SUPPORT_KEYS.has(key) ? "support" : undefined), out);
    return;
  }
  if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (SKIP_KEYS.has(k)) continue;
      walk(v, k, role, out);
    }
  }
}

/** The copy inside one scene's template params. */
export function copyOfParams(params: unknown): Walked {
  const out: Walked = { headline: [], support: [], cta: [] };
  walk(params ?? {}, undefined, undefined, out);
  return out;
}

export interface SceneTiming {
  id: string;
  start: number;
  duration: number;
}

/**
 * The copy of a film as the linter reads it: the big text and the small text of every scene, the
 * call to action, and what the voice says during the scene.
 */
export function copyScenes(video: VideoJson, timing: SceneTiming[]): CopyScene[] {
  const lines = video.audio?.voice?.lines ?? [];
  const byId = new Map(lines.map((l) => [l.id, plain(l.text.replace(/\[pause[^\]]*\]/gi, " "))]));
  const unmatched = lines.filter((l) => !video.scenes.some((s) => s.id === l.id));
  const sequential = unmatched.length > 0 && unmatched.length === video.scenes.length;
  return video.scenes.map((scene, index) => {
    const out: Walked = { headline: [], support: [], cta: [] };
    if (scene.template) {
      walk(scene.params ?? {}, undefined, undefined, out);
    } else {
      for (const layer of scene.layers ?? []) {
        if (layer.component === "background") continue;
        const props = (layer.props ?? {}) as Record<string, unknown>;
        walk(props, undefined, undefined, out);
        if (layer.component === "title" && typeof props.text === "string") {
          // a title layer's text was already walked as a headline
        }
      }
    }
    const t = timing[index] ?? { id: scene.id, start: 0, duration: 0 };
    const spoken =
      byId.get(scene.id) ?? (sequential ? plain(unmatched[index]?.text ?? "") : undefined);
    return {
      id: scene.id,
      index,
      start: t.start,
      duration: t.duration,
      headline: out.headline.filter((h) => wordCount(h) > 0),
      support: out.support.filter((h) => wordCount(h) > 0),
      cta: out.cta,
      ...(spoken ? { spoken } : {}),
    };
  });
}
