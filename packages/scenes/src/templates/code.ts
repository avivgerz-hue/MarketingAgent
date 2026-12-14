import type { Animation } from "@marketingagent/schema";
import { z } from "zod";
import {
  anim,
  background,
  box,
  clean,
  enter,
  holdBeats,
  L,
  layer,
  localTime,
  text,
  title,
  Words,
} from "./kit.js";
import { defineTemplate } from "./types.js";

const LANGS = [
  "ts",
  "js",
  "tsx",
  "jsx",
  "python",
  "bash",
  "json",
  "css",
  "html",
  "rust",
  "go",
  "yaml",
  "sql",
  "markdown",
  "toml",
  "diff",
];

/** The same text transform the code component applies: tabs become two spaces, trailing newlines go. */
function codeLines(code: string): string[] {
  return code.replace(/\t/g, "  ").replace(/\n+$/, "").split("\n");
}

function readCode(
  source: { code?: string | undefined; src?: string | undefined },
  read: (p: string) => Uint8Array,
): string {
  if (source.code !== undefined) return source.code;
  if (source.src) return Buffer.from(read(source.src)).toString("utf8");
  return "";
}

/** A seeded, human rhythm: steady runs, a hitch after punctuation, a beat at each new line. */
function typingTimes(lines: string[], start: number, cps: number, seed: number): number[] {
  let state = seed >>> 0 || 1;
  const rand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const base = 1 / cps;
  const times: number[] = [];
  let t = start;
  lines.forEach((line, _li) => {
    const indent = /^\s*/.exec(line)?.[0].length ?? 0;
    [...line].forEach((ch, ci) => {
      if (ci >= indent) t += base * (0.55 + rand() * 0.9);
      // Leading whitespace is typed in one go.
      times.push(Math.round(t * 1000) / 1000);
      if (ch === "(" || ch === "{" || ch === "," || ch === ".") t += base * (0.8 + rand() * 1.2);
      if (ch === " ") t += base * rand() * 0.6;
    });
    t += base * (3.5 + rand() * 3);
  });
  return times;
}

const lineSet = z.union([
  z.number().int().min(1),
  z.tuple([z.number().int().min(1), z.number().int().min(1)]),
]);

function expandSet(set: z.infer<typeof lineSet>[]): number[] {
  const out: number[] = [];
  for (const entry of set) {
    if (typeof entry === "number") out.push(entry);
    else for (let n = entry[0]; n <= entry[1]; n += 1) out.push(n);
  }
  return [...new Set(out)];
}

/** Code block: typed in, or shown whole, with focus moving from line to line. */
const codeBlock = defineTemplate({
  id: "code-block",
  genre: "code-walkthrough",
  title: "Code block",
  description:
    "Highlighted code in an editor window, typed in with a human rhythm or shown whole, with focus stepping through the lines.",
  use: "One idea per block, at most 14 lines of 50 characters. Focus steps tell the story in order: each step lights some lines and dims the rest, timed to what the narration says about them. Use `typing` for short snippets (under 8 lines).",
  params: z
    .object({
      code: z.string().optional(),
      src: z.string().optional().describe("A source file in the project."),
      lang: z.enum(LANGS as [string, ...string[]]).optional(),
      file: Words("The file name in the title bar.", 40).optional(),
      headline: Words("A short line above the code.", 70).optional(),
      typing: z
        .object({ at: z.number().min(0).optional(), cps: z.number().min(6).max(120).optional() })
        .strict()
        .optional()
        .describe("Type the code in instead of showing it whole."),
      focus: z
        .array(
          z
            .object({
              lines: z.array(lineSet).min(1),
              at: localTime,
              note: Words("What to notice, as a caption under the code.", 90).optional(),
            })
            .strict(),
        )
        .max(6)
        .optional(),
      size: z.number().min(0.5).max(1.6).optional(),
    })
    .strict()
    .refine((v) => v.code !== undefined || v.src, "Give `code` or a `src` file."),
  example: {
    file: "greet.ts",
    lang: "ts",
    headline: "A **function** in four lines",
    // biome-ignore lint/suspicious/noTemplateCurlyInString: the example is TypeScript source, shown as text.
    code: "export function greet(name: string) {\n  const hello = `Hello, ${name}!`;\n  console.log(hello);\n  return hello;\n}",
    focus: [
      { lines: [[2, 2]], at: 1.5, note: "Build the message" },
      { lines: [[3, 4]], at: 3, note: "Print it, then hand it back" },
    ],
  },
  expand(p, scene) {
    const lines = codeLines(readCode(p, scene.read));
    const total = lines.length;
    // Focus steps are authored for a short scene. A longer one spreads them over its length so each
    // note stays up long enough to be read twice (never faster than authored).
    const authored = p.focus ?? [];
    const focus = (() => {
      const num = (t: unknown) => (typeof t === "number" ? t : undefined);
      const first = num(authored[0]?.at);
      const last = num(authored.at(-1)?.at);
      if (authored.length < 2 || scene.seconds === undefined) return authored;
      if (first === undefined || last === undefined) return authored;
      const slot = (scene.seconds - 1.2 - first) / authored.length;
      const mean = (last - first) / (authored.length - 1);
      if (slot <= mean) return authored;
      return authored.map((s, i) => ({ ...s, at: Math.round((first + i * slot) * 10) / 10 }));
    })();
    const layers = [background("ground")];
    const withHeadline = Boolean(p.headline);
    if (p.headline) {
      layers.push(
        title("headline", p.headline, {
          role: "headline",
          scale: 0.85,
          color: "ink",
          emphasis: "accent",
          fit: "fill",
          maxLines: 2,
          layout: L(box(1, 12, 1, 2), box(1, 12, 1, 2), undefined, { valign: "center" }),
          in: enter(0),
        }),
      );
    }
    const during: Animation[] = [];
    let intro: Animation | undefined;
    if (p.typing) {
      const start = p.typing.at ?? 0.6;
      const times = typingTimes(lines, start, p.typing.cps ?? 16, scene.id.length * 977);
      intro = anim("type", start, { unit: "chars", times, duration: 0.01 });
    } else {
      intro = anim("fade", 0.3, { unit: "block", duration: 0.5 });
    }
    focus.forEach((step) => {
      const lit = new Set(expandSet(step.lines));
      const dimmed: number[] = [];
      const lightened: number[] = [];
      for (let n = 1; n <= total; n += 1) (lit.has(n) ? lightened : dimmed).push(n - 1);
      if (dimmed.length > 0)
        during.push({
          preset: "tween",
          unit: "items",
          only: dimmed,
          to: { opacity: 0.28 },
          at: step.at,
          duration: 0.4,
          ease: "out",
        });
      if (lightened.length > 0)
        during.push({
          preset: "tween",
          unit: "items",
          only: lightened,
          to: { opacity: 1 },
          at: step.at,
          duration: 0.4,
          ease: "out",
        });
    });
    // After the last step the code keeps breathing, so a long scene never goes still.
    const lastStep = focus.reduce(
      (m, s) => (typeof s.at === "number" ? Math.max(m, s.at) : m),
      1.5,
    );
    for (const beat of holdBeats(scene.seconds, lastStep + 1.6, 2))
      during.push(anim("bump", beat, { duration: 0.6, scale: 1.015 }));
    const notes = focus.filter((f) => f.note);
    layers.push(
      layer(
        "code",
        "code",
        clean({ code: p.code, src: p.src, lang: p.lang, title: p.file, size: p.size }),
        {
          layout: L(
            box(1, 12, withHeadline ? 3 : 1, withHeadline ? 9 : 11),
            box(1, 12, withHeadline ? 4 : 2, notes.length ? 6 : 8),
            undefined,
            { align: "center", valign: "center" },
          ),
          in: intro,
          during,
        },
      ),
    );
    notes.forEach((step, i) => {
      const n = focus.indexOf(step);
      const next = focus[n + 1];
      layers.push(
        text(`note-${i + 1}`, step.note as string, {
          role: "subhead",
          scale: 0.8,
          color: "accent",
          align: "center",
          fit: "fill",
          maxLines: 2,
          layout: L(box(2, 10, 12, 1), box(1, 12, 11, 2), undefined, {
            valign: "center",
            overlap: true,
          }),
          in: enter(step.at, { duration: 0.35 }),
          ...(next ? { out: anim("fade", next.at, { duration: 0.2, unit: "lines" }) } : {}),
        }),
      );
    });
    return { layers };
  },
});

/** Code diff: what goes, what comes. */
const codeDiff = defineTemplate({
  id: "code-diff",
  genre: "code-walkthrough",
  title: "Code diff",
  description: "A change shown as a diff: removed lines in red, added lines sliding in in green.",
  use: "Show a fix or a refactor. Write the change as a unified diff body (lines starting with +, - or a space). Keep it under 12 lines. The new lines arrive at `at`; the old ones fade back.",
  params: z
    .object({
      diff: z
        .string()
        .min(1)
        .describe("Lines starting with + (added), - (removed) or a space (unchanged)."),
      lang: z.enum(LANGS as [string, ...string[]]).optional(),
      file: Words("File name for the title bar.", 40).optional(),
      headline: Words("A short line above.", 70).optional(),
      at: localTime.optional().describe("When the change lands. Default 1.6 seconds."),
    })
    .strict(),
  example: {
    file: "total.ts",
    lang: "ts",
    headline: "One line to **fix the bug**",
    diff: " function total(items: number[]) {\n-  return items.reduce((a, b) => a + b);\n+  return items.reduce((a, b) => a + b, 0);\n }",
    at: 1.8,
  },
  expand(p, scene) {
    const raw = p.diff.replace(/\n+$/, "").split("\n");
    const code: string[] = [];
    const add: number[] = [];
    const remove: number[] = [];
    raw.forEach((line, i) => {
      const mark = line[0];
      code.push(line.slice(1));
      if (mark === "+") add.push(i + 1);
      else if (mark === "-") remove.push(i + 1);
    });
    const at = p.at ?? 1.6;
    const layers = [background("ground")];
    const hasHead = Boolean(p.headline);
    if (p.headline) {
      layers.push(
        title("headline", p.headline, {
          role: "headline",
          scale: 0.85,
          color: "ink",
          emphasis: "accent",
          fit: "fill",
          maxLines: 2,
          layout: L(box(1, 12, 1, 2), box(1, 12, 1, 2), undefined, { valign: "center" }),
          in: enter(0),
        }),
      );
    }
    const during: Animation[] = [];
    if (add.length > 0)
      during.push({
        preset: "slide",
        unit: "items",
        only: add.map((n) => n - 1),
        enter: true,
        direction: "left",
        distance: 0.04,
        at,
        duration: 0.45,
        stagger: 0.12,
      });
    if (remove.length > 0)
      during.push({
        preset: "tween",
        unit: "items",
        only: remove.map((n) => n - 1),
        to: { opacity: 0.35 },
        at,
        duration: 0.5,
      });
    // Once the change has landed, the block keeps breathing so a long scene never goes still.
    for (const beat of holdBeats(scene.seconds, (typeof at === "number" ? at : 1.6) + 2.4))
      during.push(anim("bump", beat, { duration: 0.6, scale: 1.02 }));
    layers.push(
      layer(
        "code",
        "code",
        clean({ code: code.join("\n"), lang: p.lang, title: p.file, add, remove }),
        {
          layout: L(
            box(1, 12, hasHead ? 4 : 2, hasHead ? 8 : 10),
            box(1, 12, hasHead ? 4 : 2, hasHead ? 7 : 9),
            undefined,
            { align: "center", valign: "center" },
          ),
          in: anim("fade", 0.2, { unit: "block", duration: 0.5 }),
          during,
        },
      ),
    );
    return { layers };
  },
});

/** Terminal: commands typed, output arriving. */
const terminalRun = defineTemplate({
  id: "terminal-run",
  genre: "code-walkthrough",
  title: "Terminal run",
  description:
    "A terminal where commands are typed with a human rhythm and their output arrives line by line.",
  use: "Install steps, a build, a test run. Up to three commands. Output lines should be short; keep the one that matters (the result) last.",
  params: z
    .object({
      title: Words("The window title, for example zsh.", 30).optional(),
      headline: Words("A short line above.", 70).optional(),
      commands: z
        .array(
          z
            .object({
              cmd: Words("The command, without the prompt.", 90),
              output: z.array(Words("An output line.", 90)).max(8).optional(),
              at: z.number().min(0).optional(),
            })
            .strict(),
        )
        .min(1)
        .max(3),
      cps: z.number().min(6).max(120).optional(),
      size: z.number().min(0.5).max(1.8).optional(),
    })
    .strict(),
  example: {
    title: "zsh",
    headline: "Three commands, one **film**",
    commands: [
      { cmd: "npx marketingagent init launch", output: ["Created launch/video.json"] },
      {
        cmd: "npx marketingagent render",
        output: ["Rendering 16:9", "Done: launch/out/launch.mp4"],
      },
    ],
  },
  expand(p, scene) {
    const lines: string[] = [];
    const lineAt: number[] = [];
    const cps = p.cps ?? 18;
    let t = 0.6;
    const charTimes: number[] = [];
    p.commands.forEach((c, ci) => {
      if (c.at !== undefined) t = Math.max(t, c.at);
      const line = `$ ${c.cmd}`;
      const typed = typingTimes([line], t, cps, scene.id.length * 389 + ci);
      // The prompt appears at once, the command is typed.
      const promptChars = 2;
      for (let k = 0; k < line.length; k += 1)
        charTimes.push(k < promptChars ? t : (typed[k] as number));
      lines.push(line);
      lineAt.push(t);
      t = (typed.at(-1) as number) + 0.45;
      (c.output ?? []).forEach((out) => {
        lines.push(out);
        lineAt.push(t);
        for (let k = 0; k < out.length; k += 1) charTimes.push(Math.round(t * 1000) / 1000);
        t += 0.28;
      });
      t += 0.5;
    });
    const layers = [background("ground")];
    const hasHead = Boolean(p.headline);
    if (p.headline) {
      layers.push(
        title("headline", p.headline, {
          role: "headline",
          scale: 0.85,
          color: "ink",
          emphasis: "accent",
          align: "center",
          fit: "fill",
          maxLines: 2,
          layout: L(box(1, 12, 1, 2), box(1, 12, 1, 2), undefined, { valign: "center" }),
          in: enter(0),
        }),
      );
    }
    layers.push(
      layer(
        "terminal",
        "code",
        clean({
          code: lines.join("\n"),
          kind: "terminal",
          title: p.title ?? "terminal",
          lang: "bash",
          size: p.size,
        }),
        {
          layout: L(
            box(1, 12, hasHead ? 4 : 2, hasHead ? 8 : 10),
            box(1, 12, hasHead ? 4 : 2, hasHead ? 7 : 9),
            undefined,
            { align: "center", valign: "center" },
          ),
          in: anim("type", 0.6, { unit: "chars", times: charTimes, duration: 0.01 }),
          // Once everything is typed the window keeps breathing until the scene ends.
          during: holdBeats(scene.seconds, t + 0.8, 2, 1.2).map((at) =>
            anim("bump", at, { duration: 0.6, scale: 1.015 }),
          ),
        },
      ),
    );
    return { layers };
  },
});

/** File tree: a project's shape, with the interesting files marked. */
const fileTree = defineTemplate({
  id: "file-tree",
  genre: "code-walkthrough",
  title: "File tree",
  description:
    "A folder tree drawn from a list of paths, building row by row, with chosen files highlighted.",
  use: "Orient the viewer before diving into code: where things live. Up to 14 paths. Highlight the files you are about to open.",
  params: z
    .object({
      paths: z
        .array(z.string().min(1))
        .min(2)
        .max(16)
        .describe("File paths such as src/index.ts. Folders are inferred."),
      highlight: z.array(z.string()).optional().describe("Paths to mark as new or important."),
      root: Words("The root folder name.", 30).optional(),
      headline: Words("A short line above.", 70).optional(),
    })
    .strict(),
  example: {
    root: "my-film",
    headline: "What is **in the folder**",
    paths: ["video.json", "assets/logo.svg", "audio/voice.wav", "out/launch.mp4"],
    highlight: ["video.json"],
  },
  expand(p) {
    // Build the tree text with box drawing characters.
    interface Node {
      name: string;
      children: Map<string, Node>;
      full: string;
    }
    const root: Node = { name: p.root ?? ".", children: new Map(), full: "" };
    for (const path of p.paths) {
      let at = root;
      path.split("/").forEach((part, i, all) => {
        const full = all.slice(0, i + 1).join("/");
        if (!at.children.has(part))
          at.children.set(part, { name: part, children: new Map(), full });
        at = at.children.get(part) as Node;
      });
    }
    const out: string[] = [`${root.name}/`];
    const marked: number[] = [];
    const walk = (node: Node, prefix: string) => {
      const kids = [...node.children.values()].sort(
        (a, b) =>
          Number(b.children.size > 0) - Number(a.children.size > 0) || a.name.localeCompare(b.name),
      );
      kids.forEach((kid, i) => {
        const last = i === kids.length - 1;
        out.push(
          `${prefix}${last ? "└── " : "├── "}${kid.name}${kid.children.size > 0 ? "/" : ""}`,
        );
        if ((p.highlight ?? []).includes(kid.full)) marked.push(out.length);
        walk(kid, `${prefix}${last ? "    " : "│   "}`);
      });
    };
    walk(root, "");
    const layers = [background("ground")];
    const hasHead = Boolean(p.headline);
    if (p.headline) {
      layers.push(
        title("headline", p.headline, {
          role: "headline",
          scale: 0.85,
          color: "ink",
          emphasis: "accent",
          fit: "fill",
          maxLines: 2,
          layout: L(box(1, 12, 1, 2), box(1, 12, 1, 2), undefined, { valign: "center" }),
          in: enter(0),
        }),
      );
    }
    const during: Animation[] = [];
    layers.push(
      layer(
        "tree",
        "code",
        clean({ code: out.join("\n"), lang: "text", title: "files", numbers: false, add: marked }),
        {
          layout: L(
            box(3, 8, hasHead ? 4 : 2, hasHead ? 8 : 10),
            box(1, 12, hasHead ? 4 : 2, hasHead ? 7 : 9),
            undefined,
            { align: "center", valign: "center" },
          ),
          in: anim("slide", 0.3, {
            unit: "items",
            direction: "left",
            distance: 0.03,
            stagger: 0.09,
            duration: 0.4,
          }),
          during,
        },
      ),
    );
    return { layers };
  },
});

/** Side by side: two pieces of code, before and after. */
const codeCompare = defineTemplate({
  id: "code-compare",
  genre: "code-walkthrough",
  title: "Code compare",
  description:
    "Two code blocks side by side (stacked in 9:16), for before and after or this approach and that one.",
  use: "Under 8 short lines each. Give both the same `lang`. The right block arrives after the left so the eye reads in order.",
  params: z
    .object({
      headline: Words("A short line above.", 70).optional(),
      lang: z.enum(LANGS as [string, ...string[]]).optional(),
      left: z.object({ code: z.string(), file: Words("Label.", 30).optional() }).strict(),
      right: z.object({ code: z.string(), file: Words("Label.", 30).optional() }).strict(),
    })
    .strict(),
  example: {
    headline: "Callbacks vs **async/await**",
    lang: "js",
    left: {
      file: "before.js",
      code: "fetch(url, (err, res) => {\n  if (err) return fail(err);\n  done(res);\n});",
    },
    right: { file: "after.js", code: "const res = await fetch(url);\ndone(res);" },
  },
  expand(p) {
    const layers = [background("ground")];
    const hasHead = Boolean(p.headline);
    const top = hasHead ? 4 : 2;
    if (p.headline) {
      layers.push(
        title("headline", p.headline, {
          role: "headline",
          scale: 0.85,
          color: "ink",
          emphasis: "accent",
          fit: "fill",
          maxLines: 2,
          layout: L(box(1, 12, 1, 2), box(1, 12, 1, 2), undefined, { valign: "center" }),
          in: enter(0),
        }),
      );
    }
    layers.push(
      layer("left", "code", clean({ code: p.left.code, lang: p.lang, title: p.left.file }), {
        layout: L(
          box(1, 6, top, 12 - top),
          box(1, 12, top, Math.floor((12 - top) / 2)),
          undefined,
          { align: "center", valign: "center" },
        ),
        in: anim("fade", 0.3, { unit: "block", duration: 0.5 }),
      }),
      layer("right", "code", clean({ code: p.right.code, lang: p.lang, title: p.right.file }), {
        layout: L(
          box(7, 6, top, 12 - top),
          box(1, 12, top + Math.floor((12 - top) / 2), Math.ceil((12 - top) / 2)),
          undefined,
          { align: "center", valign: "center" },
        ),
        in: anim("fade", 1.1, { unit: "block", duration: 0.5 }),
      }),
    );
    return { layers };
  },
});

/** Formula: one equation, typeset. */
const mathFormula = defineTemplate({
  id: "math-formula",
  genre: "code-walkthrough",
  title: "Formula",
  description: "An equation typeset with KaTeX, large, with a one line explanation.",
  use: "Math inside a technical film: a loss, a complexity bound, a formula. One equation per scene. Escape backslashes in JSON (write \\\\frac).",
  params: z
    .object({
      tex: z.string().min(1),
      headline: Words("A short line above.", 70).optional(),
      caption: Words("What it says, in words.", 120).optional(),
    })
    .strict(),
  example: {
    headline: "The **cost** of a loop",
    tex: "T(n) = \\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}",
    caption: "Quadratic: double the input, quadruple the time.",
  },
  expand(p) {
    const layers = [background("ground")];
    if (p.headline) {
      layers.push(
        title("headline", p.headline, {
          role: "headline",
          scale: 0.85,
          color: "ink",
          emphasis: "accent",
          fit: "fill",
          maxLines: 2,
          layout: L(box(1, 12, 1, 2), box(1, 12, 1, 2), undefined, { valign: "center" }),
          in: enter(0),
        }),
      );
    }
    layers.push(
      layer(
        "formula",
        "math",
        { tex: p.tex, display: true, scale: 1.1 },
        {
          layout: L(box(1, 12, 5, 5), box(1, 12, 5, 5), undefined, { valign: "center" }),
          in: anim("fade", 0.4, { unit: "block", duration: 0.7 }),
        },
      ),
    );
    if (p.caption) {
      layers.push(
        text("caption", p.caption, {
          role: "subhead",
          scale: 0.85,
          color: "muted",
          align: "center",
          fit: "fill",
          maxLines: 2,
          layout: L(box(2, 10, 10, 2), box(1, 12, 10, 2), undefined, { valign: "center" }),
          in: enter(1.2),
        }),
      );
    }
    return { layers };
  },
});

export const CODE_TEMPLATES = [
  codeBlock,
  codeDiff,
  terminalRun,
  fileTree,
  codeCompare,
  mathFormula,
];
