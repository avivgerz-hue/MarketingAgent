import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { findBrowser } from "@marketingagent/engine";
import { parse as parseYaml } from "yaml";
import { z } from "zod";

/**
 * Real product capture, the `capture <url> --flow flow.yaml` command.
 *
 * This is authoring time and opt-in: it only ever visits the address the user gives (a URL, a
 * localhost dev server, or a folder that is served on a local port). Rendering never touches a
 * network. A fresh browser profile is used every time, so no cookie, login or storage survives,
 * and everything that looks private is blurred in the pixels before they are saved.
 */

// ---- the flow file ----------------------------------------------------------------------------

const Selector = z.string().min(1);

/** What a step can be. Every step may carry `label` (shown as a callout) and `name`. */
const StepSchema = z.union([
  z.object({ goto: z.string() }).passthrough(),
  z.object({ click: Selector }).passthrough(),
  z.object({ hover: Selector }).passthrough(),
  z
    .object({
      type: z.union([Selector, z.object({ selector: Selector, text: z.string() }).strict()]),
      text: z.string().optional(),
    })
    .passthrough(),
  z
    .object({
      select: z.union([Selector, z.object({ selector: Selector, value: z.string() }).strict()]),
      value: z.string().optional(),
    })
    .passthrough(),
  z.object({ press: z.string() }).passthrough(),
  z
    .object({
      scroll: z.union([
        z.number(),
        Selector,
        z
          .object({
            to: z.number().optional(),
            by: z.number().optional(),
            selector: Selector.optional(),
          })
          .strict(),
      ]),
    })
    .passthrough(),
  z.object({ wait: z.union([z.number().min(0).max(15000), Selector]) }).passthrough(),
]);

const Meta = z.object({
  label: z.string().max(80).optional(),
  name: z
    .string()
    .regex(/^[a-z][a-z0-9-]*$/)
    .optional(),
  callout: z.enum(["box", "underline", "spotlight", "pointer"]).optional(),
  zoom: z.union([z.number().min(1).max(4), z.literal("none")]).optional(),
  hold: z.number().min(0).max(8).optional(),
});

export const FlowSchema = z
  .object({
    name: z
      .string()
      .regex(/^[a-z][a-z0-9-]*$/, "Use lowercase letters, digits and dashes.")
      .optional(),
    viewport: z
      .object({
        width: z.number().int().min(320).max(3840),
        height: z.number().int().min(320).max(2400),
      })
      .strict()
      .optional(),
    scale: z.number().min(1).max(3).optional(),
    colorScheme: z.enum(["light", "dark"]).optional(),
    settle: z.number().min(0).max(5000).optional().describe("Milliseconds after each action."),
    redact: z
      .array(Selector)
      .optional()
      .describe("CSS selectors of elements that are blurred in every screenshot."),
    blur: z
      .object({
        auto: z.boolean().optional(),
        allow: z.array(z.string()).optional(),
      })
      .strict()
      .optional()
      .describe(
        "`auto: false` turns off the automatic blur of emails, phone numbers and keys. `allow` lists exact strings to leave alone, such as a demo address.",
      ),
    allowOrigins: z
      .array(z.string())
      .optional()
      .describe("Extra origins the page may navigate to. By default only the start origin."),
    steps: z.array(z.intersection(StepSchema, Meta)).min(1),
  })
  .strict();
export type Flow = z.infer<typeof FlowSchema>;

export type Action = "goto" | "click" | "hover" | "type" | "select" | "press" | "scroll" | "wait";

/** A step in one shape, whichever way the file wrote it. */
export interface NormalStep {
  action: Action;
  selector?: string;
  text?: string;
  value?: string;
  key?: string;
  url?: string;
  ms?: number;
  scroll?: { to?: number; by?: number; selector?: string };
  label?: string;
  name?: string;
  callout?: "box" | "underline" | "spotlight" | "pointer";
  zoom?: number | "none";
  hold?: number;
}

export class CaptureFlowError extends Error {
  override name = "CaptureFlowError";
}

/** Parses the text of a flow file (YAML, which includes JSON) and returns the validated flow. */
export function parseFlow(text: string): Flow {
  let raw: unknown;
  try {
    raw = parseYaml(text);
  } catch (error) {
    throw new CaptureFlowError(`The flow file is not valid YAML: ${(error as Error).message}`);
  }
  const parsed = FlowSchema.safeParse(raw);
  if (!parsed.success) {
    throw new CaptureFlowError(
      `The flow is not valid:\n${parsed.error.issues.map((i) => `  ${i.path.join(".") || "flow"}: ${i.message}`).join("\n")}`,
    );
  }
  return parsed.data;
}

export function normalizeStep(step: Flow["steps"][number]): NormalStep {
  const s = step as Record<string, unknown>;
  const meta = {
    ...(typeof s.label === "string" ? { label: s.label } : {}),
    ...(typeof s.name === "string" ? { name: s.name } : {}),
    ...(typeof s.callout === "string" ? { callout: s.callout as NormalStep["callout"] } : {}),
    ...(s.zoom !== undefined ? { zoom: s.zoom as number | "none" } : {}),
    ...(typeof s.hold === "number" ? { hold: s.hold } : {}),
  } as Pick<NormalStep, "label" | "name" | "callout" | "zoom" | "hold">;
  if ("goto" in s) return { action: "goto", url: String(s.goto), ...meta };
  if ("click" in s) return { action: "click", selector: String(s.click), ...meta };
  if ("hover" in s) return { action: "hover", selector: String(s.hover), ...meta };
  if ("press" in s) return { action: "press", key: String(s.press), ...meta };
  if ("type" in s) {
    const t = s.type;
    if (typeof t === "string") {
      if (typeof s.text !== "string")
        throw new CaptureFlowError(`The type step for "${t}" needs a \`text\`.`);
      return { action: "type", selector: t, text: s.text, ...meta };
    }
    const o = t as { selector: string; text: string };
    return { action: "type", selector: o.selector, text: o.text, ...meta };
  }
  if ("select" in s) {
    const t = s.select;
    if (typeof t === "string") {
      if (typeof s.value !== "string")
        throw new CaptureFlowError(`The select step for "${t}" needs a \`value\`.`);
      return { action: "select", selector: t, value: s.value, ...meta };
    }
    const o = t as { selector: string; value: string };
    return { action: "select", selector: o.selector, value: o.value, ...meta };
  }
  if ("scroll" in s) {
    const v = s.scroll;
    if (typeof v === "number") return { action: "scroll", scroll: { to: v }, ...meta };
    if (typeof v === "string") return { action: "scroll", scroll: { selector: v }, ...meta };
    return { action: "scroll", scroll: v as NormalStep["scroll"] as object, ...meta };
  }
  const w = s.wait;
  if (typeof w === "number") return { action: "wait", ms: w, ...meta };
  return { action: "wait", selector: String(w), ...meta };
}

// ---- what looks private -----------------------------------------------------------------------

/** The kinds of text that are blurred without being asked. Sources are used inside the page too. */
export const SENSITIVE_PATTERNS: { kind: "email" | "phone" | "key"; source: string }[] = [
  { kind: "email", source: "[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)*\\.[A-Za-z]{2,}" },
  {
    kind: "key",
    source:
      "(?:sk|pk|rk)[-_](?:live|test|proj)?[-_]?[A-Za-z0-9]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|xox[abprs]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}|AIza[0-9A-Za-z_-]{30,}|(?=[A-Za-z0-9_-]*\\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{32,}",
  },
  {
    kind: "phone",
    source: "(?<![\\w.@/-])\\+?\\(?\\d{2,4}\\)?[\\s.-]?\\d{3,4}[\\s.-]?\\d{3,4}(?![\\w@/-])",
  },
];

export interface SensitiveMatch {
  kind: "email" | "phone" | "key";
  text: string;
  index: number;
}

/** Finds the text that would be blurred. Pure, so the same rules can be tested without a browser. */
export function findSensitive(text: string, allow: string[] = []): SensitiveMatch[] {
  const found: SensitiveMatch[] = [];
  for (const { kind, source } of SENSITIVE_PATTERNS) {
    const re = new RegExp(source, "g");
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const value = m[0];
      if (allow.includes(value)) continue;
      if (kind === "phone" && value.replace(/\D/g, "").length < 9) continue;
      if (
        found.some(
          (f) => m && m.index < f.index + f.text.length && f.index < m.index + value.length,
        )
      )
        continue;
      found.push({ kind, text: value, index: m.index });
    }
  }
  return found.sort((a, b) => a.index - b.index);
}

/** The page script that blurs private text and listed selectors. It returns what it blurred. */
const REDACT_SCRIPT = `(args) => {
  const patterns = args.patterns.map((p) => ({ kind: p.kind, re: new RegExp(p.source, "g") }));
  const allow = new Set(args.allow);
  const counts = { email: 0, phone: 0, key: 0, selector: 0 };
  document.querySelectorAll("[data-ma-blur]").forEach((el) => {
    if (el.tagName === "SPAN" && el.hasAttribute("data-ma-wrap")) {
      el.replaceWith(document.createTextNode(el.textContent));
    } else {
      el.style.removeProperty("filter");
      el.removeAttribute("data-ma-blur");
    }
  });
  document.body.normalize();
  const blur = (el) => {
    el.setAttribute("data-ma-blur", "1");
    el.style.setProperty("filter", "blur(7px)", "important");
  };
  for (const selector of args.selectors) {
    let nodes = [];
    try { nodes = Array.from(document.querySelectorAll(selector)); } catch (e) { nodes = []; }
    for (const el of nodes) { blur(el); counts.selector += 1; }
  }
  if (args.auto) {
    const skip = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA"]);
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      if (!node.parentElement || skip.has(node.parentElement.tagName)) continue;
      const text = node.nodeValue || "";
      const hits = [];
      for (const { kind, re } of patterns) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(text))) {
          if (allow.has(m[0])) continue;
          if (kind === "phone" && m[0].replace(/\\D/g, "").length < 9) continue;
          if (hits.some((h) => m.index < h.index + h.len && h.index < m.index + m[0].length)) continue;
          hits.push({ kind, index: m.index, len: m[0].length });
        }
      }
      if (hits.length === 0) continue;
      hits.sort((a, b) => a.index - b.index);
      const frag = document.createDocumentFragment();
      let at = 0;
      for (const h of hits) {
        if (h.index > at) frag.append(text.slice(at, h.index));
        const span = document.createElement("span");
        span.setAttribute("data-ma-wrap", "1");
        span.textContent = text.slice(h.index, h.index + h.len);
        blur(span);
        counts[h.kind] += 1;
        frag.append(span);
        at = h.index + h.len;
      }
      if (at < text.length) frag.append(text.slice(at));
      node.replaceWith(frag);
    }
    document.querySelectorAll("input, textarea").forEach((el) => {
      const value = el.value || "";
      if (!value || allow.has(value) || el.type === "checkbox" || el.type === "radio") return;
      if (el.type === "password") { blur(el); counts.key += 1; return; }
      for (const { kind, re } of patterns) {
        re.lastIndex = 0;
        const m = re.exec(value);
        if (m && !allow.has(m[0]) && !(kind === "phone" && m[0].replace(/\\D/g, "").length < 9)) {
          blur(el); counts[kind] += 1; break;
        }
      }
    });
  }
  return counts;
}`;

/**
 * These two run inside the page with the element. They are real functions (Playwright sends their
 * source), so they may use only globals of the page and nothing from this module.
 */
// biome-ignore lint/suspicious/noExplicitAny: page globals have no types here.
const ELEMENT_INFO = (el: any) => {
  // biome-ignore lint/suspicious/noExplicitAny: page globals have no types here.
  const cs = (globalThis as any).getComputedStyle(el);
  const fontPx = Number.parseFloat(cs.fontSize) || 16;
  return {
    tag: String(el.tagName).toLowerCase(),
    text: String(el.textContent || el.value || "").slice(0, 80),
    fontPx,
    lineHeightPx: Number.parseFloat(cs.lineHeight) || fontPx * 1.25,
  };
};

/**
 * The panel an element sits in (a form, a card, a dialog): the nearest ancestor that looks like a
 * surface (a background, border or shadow) and is bigger than the element but not most of the
 * window. The camera frames this so the viewer sees where the element lives.
 */
// biome-ignore lint/suspicious/noExplicitAny: page globals have no types here.
const CONTEXT_BOX = (el: any) => {
  // biome-ignore lint/suspicious/noExplicitAny: page globals have no types here.
  const g = globalThis as any;
  const vw = g.innerWidth;
  const vh = g.innerHeight;
  const own = el.getBoundingClientRect();
  const ownArea = own.width * own.height;
  for (let node = el.parentElement; node && node !== g.document.body; node = node.parentElement) {
    const r = node.getBoundingClientRect();
    const area = r.width * r.height;
    if (area < Math.max(4 * ownArea, 0.05 * vw * vh)) continue;
    if (area > 0.62 * vw * vh) return null;
    const cs = g.getComputedStyle(node);
    const filled = cs.backgroundColor && !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor);
    const edged = Number.parseFloat(cs.borderTopWidth) > 0 || cs.boxShadow !== "none";
    if (!filled && !edged) continue;
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  }
  return null;
};

// biome-ignore lint/suspicious/noExplicitAny: page globals have no types here.
const CARET_X = (el: any, count: number): number | null => {
  if (el.tagName !== "INPUT") return null;
  // biome-ignore lint/suspicious/noExplicitAny: page globals have no types here.
  const g = globalThis as any;
  const cs = g.getComputedStyle(el);
  const canvas = g.document.createElement("canvas").getContext("2d");
  if (!canvas) return null;
  canvas.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const width = canvas.measureText(String(el.value).slice(0, count)).width;
  const rect = el.getBoundingClientRect();
  return (
    rect.left +
    Number.parseFloat(cs.paddingLeft) +
    Number.parseFloat(cs.borderLeftWidth) +
    width -
    el.scrollLeft
  );
};

// ---- the manifest -----------------------------------------------------------------------------

export interface Share {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TypingFrame {
  /** Characters typed so far. */
  chars: number;
  file: string;
  /** Where the caret sits, as a share of the viewport width, or null (no caret is drawn). */
  caretX: number | null;
}

export interface FlowStepRecord {
  index: number;
  action: Action;
  selector?: string;
  label?: string;
  name?: string;
  callout?: NormalStep["callout"];
  zoom?: number | "none";
  hold?: number;
  /** Where the target was before the action, as shares of the viewport. */
  target?: Share;
  /** Image index in `screens` shown before and after the step. */
  before: number;
  after: number;
  text?: string;
  value?: string;
  key?: string;
  /** The element's own look, to judge how readable typed text is. */
  element?: { tag: string; text: string; fontPx: number; lineHeightPx: number };
  /** The panel the target sits in, as shares of the viewport. */
  context?: Share;
  typing?: { rect: Share; frames: TypingFrame[] };
  scroll?: {
    fromY: number;
    toY: number;
    pageHeight: number;
    /** The whole page as one image, when it was captured. */
    page?: string;
  };
  /** True for a scroll the capture added so the next target was on screen. */
  auto?: boolean;
}

export interface FlowManifest {
  version: 1;
  name: string;
  url: string;
  viewport: { width: number; height: number };
  scale: number;
  screens: string[];
  steps: FlowStepRecord[];
  privacy: {
    freshProfile: true;
    autoBlur: boolean;
    redactSelectors: string[];
    blurred: { screen: string; email: number; phone: number; key: number; selector: number }[];
    totals: { email: number; phone: number; key: number; selector: number };
  };
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

/** A static file server that only ever serves inside one folder. Closed when the capture ends. */
export function serveFolder(folder: string): Promise<{ server: Server; url: string }> {
  const root = resolve(folder);
  const server = createServer((req, res) => {
    try {
      const path = normalize(decodeURIComponent((req.url ?? "/").split("?")[0] ?? "/"));
      let file = resolve(join(root, path));
      if (file !== root && !file.startsWith(root + sep)) throw new Error("outside");
      if (statSync(file).isDirectory()) file = join(file, "index.html");
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
      res.end(readFileSync(file));
    } catch {
      res.writeHead(404);
      res.end("not found");
    }
  });
  return new Promise((done, fail) => {
    server.once("error", fail);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      done({
        server,
        url: `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`,
      });
    });
  });
}

const round4 = (n: number) => Math.round(n * 10000) / 10000;
const pad = (n: number) => String(n).padStart(2, "0");

export interface CaptureFlowOptions {
  /** The start address, or a folder in the project to serve. */
  target: string;
  /** The flow file's text. */
  flow: string;
  projectDir: string;
  /** Output folder, inside the project. Default: assets/capture/<name>. */
  outDir?: string;
  /** Overrides the flow's name. */
  name?: string;
  /** Pages the capture may not use even when they are inside the project. */
  log?: (line: string) => void;
}

export interface CaptureFlowResult {
  manifest: FlowManifest;
  manifestPath: string;
  files: string[];
  dir: string;
}

/** Splits `n` typed characters into at most `max` frames, always including the last. */
export function typingMarks(n: number, max = 36): number[] {
  if (n <= max) return Array.from({ length: n }, (_, i) => i + 1);
  const marks = new Set<number>([n]);
  for (let i = 1; i < max; i += 1) marks.add(Math.max(1, Math.round((i * n) / max)));
  return [...marks].sort((a, b) => a - b);
}

const isUrl = (s: string) => /^https?:\/\//i.test(s);

export async function captureFlow(options: CaptureFlowOptions): Promise<CaptureFlowResult> {
  const flow = parseFlow(options.flow);
  const name = options.name ?? flow.name ?? "capture";
  if (!/^[a-z][a-z0-9-]*$/.test(name))
    throw new CaptureFlowError(`"${name}" is not a valid capture name. Use lowercase and dashes.`);
  const browser = findBrowser();
  if (!browser)
    throw new CaptureFlowError(
      "No Chrome or Chromium found. Run `marketingagent doctor` for how to install one.",
    );
  const { chromium } = await import("playwright-core");
  const dirRel = options.outDir ?? `assets/capture/${name}`;
  const dir = resolve(options.projectDir, dirRel);
  mkdirSync(dir, { recursive: true });
  const viewport = flow.viewport ?? { width: 1440, height: 900 };
  const scale = flow.scale ?? 2;
  const settle = flow.settle ?? 350;
  const log = options.log ?? (() => {});

  let served: Awaited<ReturnType<typeof serveFolder>> | undefined;
  let base: string;
  if (isUrl(options.target)) base = options.target;
  else {
    const folder = resolve(options.projectDir, options.target);
    try {
      if (!statSync(folder).isDirectory()) throw new Error("not a folder");
    } catch {
      throw new CaptureFlowError(
        `"${options.target}" is not a URL (http:// or https://) and not a folder.`,
      );
    }
    served = await serveFolder(folder);
    base = served.url;
  }
  const baseUrl = base.endsWith("/") ? base : `${base}/`;
  const origins = new Set([new URL(baseUrl).origin, ...(flow.allowOrigins ?? [])]);

  const instance = await chromium.launch({ executablePath: browser.path, args: ["--no-sandbox"] });
  try {
    // A new context is a fresh profile: no cookies, storage, cache or logins. Nothing is saved.
    const context = await instance.newContext({
      viewport,
      deviceScaleFactor: scale,
      colorScheme: flow.colorScheme ?? "light",
      reducedMotion: "reduce",
      serviceWorkers: "block",
      acceptDownloads: false,
    });
    const page = await context.newPage();
    let leftTo: string | undefined;
    await page.route("**/*", (route) => {
      const request = route.request();
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
        const origin = new URL(request.url()).origin;
        if (!origins.has(origin) && !request.url().startsWith("about:")) {
          leftTo = request.url();
          return route.abort();
        }
      }
      return route.continue();
    });
    const resolveUrl = (target: string) => new URL(target, baseUrl).toString();
    const allow = flow.blur?.allow ?? [];
    const auto = flow.blur?.auto !== false;
    const selectors = flow.redact ?? [];
    const redactArgs = {
      patterns: SENSITIVE_PATTERNS,
      allow,
      auto,
      selectors,
    };

    const screens: string[] = [];
    const files: string[] = [];
    const blurred: FlowManifest["privacy"]["blurred"] = [];
    const totals = { email: 0, phone: 0, key: 0, selector: 0 };
    const redact = async () => {
      const counts = (await page.evaluate(`(${REDACT_SCRIPT})(${JSON.stringify(redactArgs)})`)) as {
        email: number;
        phone: number;
        key: number;
        selector: number;
      };
      return counts;
    };
    const shoot = async (file: string, options: { fullPage?: boolean } = {}) => {
      const counts = await redact();
      await page.screenshot({
        path: join(dir, file),
        type: "png",
        fullPage: options.fullPage ?? false,
        animations: "disabled",
      });
      files.push(join(dir, file));
      if (counts.email + counts.phone + counts.key + counts.selector > 0) {
        blurred.push({ screen: file, ...counts });
        for (const k of Object.keys(totals) as (keyof typeof totals)[]) totals[k] += counts[k];
      }
    };
    const snapshot = async (): Promise<number> => {
      const file = `screen-${pad(screens.length)}.png`;
      await shoot(file);
      screens.push(file);
      return screens.length - 1;
    };
    const share = (box: { x: number; y: number; width: number; height: number }): Share => ({
      x: round4(box.x / viewport.width),
      y: round4(box.y / viewport.height),
      w: round4(box.width / viewport.width),
      h: round4(box.height / viewport.height),
    });
    const locate = (selector: string) => page.locator(selector).first();
    const measure = async (selector: string): Promise<Share> => {
      const box = await locate(selector)
        .boundingBox({ timeout: 6000 })
        .catch(() => null);
      if (!box) throw new CaptureFlowError(`No visible element matches "${selector}".`);
      return share(box);
    };
    const scrollState = async () =>
      (await page.evaluate(
        "({ y: Math.round(window.scrollY), height: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) })",
      )) as { y: number; height: number };

    const steps: FlowStepRecord[] = [];
    const normal = flow.steps.map(normalizeStep);
    const first = normal[0] as NormalStep;
    if (first.action !== "goto")
      throw new CaptureFlowError(
        "The first step must be `goto` (for example `- goto: /`) so the capture knows where to start.",
      );

    const record = (
      step: NormalStep,
      extra: Partial<FlowStepRecord> & { before: number; after: number },
    ): FlowStepRecord => {
      const r: FlowStepRecord = {
        index: steps.length,
        action: step.action,
        ...(step.selector ? { selector: step.selector } : {}),
        ...(step.label ? { label: step.label } : {}),
        ...(step.name ? { name: step.name } : {}),
        ...(step.callout ? { callout: step.callout } : {}),
        ...(step.zoom !== undefined ? { zoom: step.zoom } : {}),
        ...(step.hold !== undefined ? { hold: step.hold } : {}),
        ...extra,
      };
      steps.push(r);
      return r;
    };

    const doScroll = async (
      step: NormalStep,
      to: (state: { y: number; height: number }) => Promise<void>,
      auto: boolean,
      mark?: string,
    ) => {
      const before = screens.length - 1;
      const from = await scrollState();
      let pageFile: string | undefined;
      // The whole page, once, so the scroll can be replayed smoothly from one tall image.
      if (from.height <= viewport.height * 9 && from.height > viewport.height * 1.05) {
        pageFile = `page-${pad(steps.length)}.png`;
        await page.evaluate("window.scrollTo(0, 0)");
        await shoot(pageFile, { fullPage: true });
        await page.evaluate(`window.scrollTo(0, ${from.y})`);
        await page.waitForTimeout(60);
      }
      await to(from);
      await page.waitForTimeout(settle);
      const now = await scrollState();
      // A scroll to an element marks where the element ended up, for a callout.
      const marked = mark ? await measure(mark).catch(() => undefined) : undefined;
      const after = await snapshot();
      record(step, {
        before,
        after,
        ...(marked ? { target: marked } : {}),
        scroll: {
          fromY: from.y,
          toY: now.y,
          pageHeight: now.height,
          ...(pageFile ? { page: pageFile } : {}),
        },
        ...(auto ? { auto: true } : {}),
      });
    };

    /** Scrolls so a target's top sits near the top of the viewport, as a recorded step. */
    const scrollTo = async (step: NormalStep, selector: string, auto: boolean) => {
      const box = await locate(selector)
        .boundingBox({ timeout: 6000 })
        .catch(() => null);
      if (!box) throw new CaptureFlowError(`No visible element matches "${selector}".`);
      await doScroll(
        step,
        async (from) => {
          const room = Math.max(0, from.height - viewport.height);
          const want =
            from.y +
            box.y -
            viewport.height * (auto ? 0.4 - box.height / viewport.height / 2 : 0.1);
          await page.evaluate(
            `window.scrollTo(0, ${Math.round(Math.min(room, Math.max(0, want)))})`,
          );
        },
        auto,
        selector,
      );
    };

    /** Scrolls the page when a target is not fully inside the viewport. */
    const ensureVisible = async (selector: string) => {
      const box = await locate(selector)
        .boundingBox({ timeout: 6000 })
        .catch(() => null);
      if (!box) throw new CaptureFlowError(`No visible element matches "${selector}".`);
      if (box.y >= 0 && box.y + box.height <= viewport.height) return;
      await scrollTo({ action: "scroll", scroll: { selector } }, selector, true);
    };

    for (const [i, step] of normal.entries()) {
      log(
        `  step ${i + 1}/${normal.length}: ${step.action}${step.selector ? ` ${step.selector}` : ""}`,
      );
      if (step.action === "goto") {
        const url = resolveUrl(step.url ?? "/");
        if (!origins.has(new URL(url).origin))
          throw new CaptureFlowError(
            `The flow goes to ${url}, which is outside ${[...origins].join(", ")}. Add its origin to \`allowOrigins\` if that is intended.`,
          );
        await page.goto(url, { waitUntil: "load" });
        await page.waitForTimeout(settle);
        const index = await snapshot();
        if (i === 0 || steps.length === 0) {
          // The first screenshot is the starting state, not a step.
          continue;
        }
        record(step, { before: index - 1, after: index });
        continue;
      }
      if (step.action === "wait") {
        const before = screens.length - 1;
        if (step.ms !== undefined) await page.waitForTimeout(step.ms);
        else
          await locate(step.selector as string)
            .waitFor({ state: "visible", timeout: 10000 })
            .catch(() => {
              throw new CaptureFlowError(
                `Waited 10 s for "${step.selector}" and it never appeared.`,
              );
            });
        await page.waitForTimeout(settle);
        const after = await snapshot();
        record(step, { before, after });
        continue;
      }
      if (step.action === "press") {
        const before = screens.length - 1;
        await page.keyboard.press(step.key as string);
        await page.waitForTimeout(settle);
        const after = await snapshot();
        record(step, { before, after, key: step.key as string });
        continue;
      }
      if (step.action === "scroll") {
        const sc = step.scroll ?? {};
        if (sc.selector) await scrollTo(step, sc.selector, false);
        else
          await doScroll(
            step,
            async (from) => {
              const y = sc.to !== undefined ? sc.to : from.y + (sc.by ?? 0);
              await page.evaluate(`window.scrollTo(0, ${Math.max(0, Math.round(y))})`);
            },
            false,
          );
        continue;
      }
      // Actions with a target element.
      const selector = step.selector as string;
      await ensureVisible(selector);
      const before = screens.length - 1;
      const target = await measure(selector);
      const info = (await locate(selector).evaluate(ELEMENT_INFO)) as NonNullable<
        FlowStepRecord["element"]
      >;
      const ctxBox = (await locate(selector).evaluate(CONTEXT_BOX)) as {
        x: number;
        y: number;
        width: number;
        height: number;
      } | null;
      const context = ctxBox ? share(ctxBox) : undefined;
      const ctxProp = context ? { context } : {};
      if (step.action === "click") {
        await locate(selector).click({ timeout: 6000 });
        await page.waitForTimeout(settle);
        if (leftTo)
          throw new CaptureFlowError(
            `Clicking "${selector}" tried to leave for ${leftTo}. Captures stay on ${[...origins].join(", ")}; add the origin to \`allowOrigins\` if that is intended.`,
          );
        const after = await snapshot();
        record(step, { before, after, target, element: info, ...ctxProp });
      } else if (step.action === "hover") {
        await locate(selector).hover({ timeout: 6000 });
        await page.waitForTimeout(settle);
        const after = await snapshot();
        record(step, { before, after, target, element: info, ...ctxProp });
      } else if (step.action === "select") {
        await locate(selector).selectOption(step.value as string, { timeout: 6000 });
        await page.waitForTimeout(settle);
        const after = await snapshot();
        record(step, {
          before,
          after,
          target,
          value: step.value as string,
          element: info,
          ...ctxProp,
        });
      } else {
        // type: photograph the field after every few characters so the film shows the app's own
        // text rendering, and a caret drawn by the film.
        const text = step.text as string;
        const stamp = steps.length;
        await locate(selector).click({ timeout: 6000 });
        await locate(selector).fill("");
        await page.addStyleTag({
          content: "input, textarea, [contenteditable] { caret-color: transparent !important; }",
        });
        const pad4 = 6;
        const clip = {
          x: Math.max(0, target.x * viewport.width - pad4),
          y: Math.max(0, target.y * viewport.height - pad4),
          width: Math.min(viewport.width, target.w * viewport.width + 2 * pad4),
          height: Math.min(viewport.height, target.h * viewport.height + 2 * pad4),
        };
        const frames: TypingFrame[] = [];
        const emptyFile = `type-${pad(stamp)}-00.png`;
        await redact();
        await page.screenshot({ path: join(dir, emptyFile), type: "png", clip });
        files.push(join(dir, emptyFile));
        frames.push({ chars: 0, file: emptyFile, caretX: null });
        const caretAt = async (n: number): Promise<number | null> => {
          const x = (await locate(selector).evaluate(CARET_X, n)) as number | null;
          return x === null ? null : round4(x / viewport.width);
        };
        for (const n of typingMarks([...text].length)) {
          const prefix = [...text].slice(0, n).join("");
          await locate(selector).fill(prefix);
          await redact();
          const file = `type-${pad(stamp)}-${pad(n)}.png`;
          await page.screenshot({ path: join(dir, file), type: "png", clip });
          files.push(join(dir, file));
          frames.push({ chars: n, file, caretX: await caretAt(n) });
        }
        await page.evaluate(
          "document.querySelectorAll('style').forEach((s) => { if (s.textContent && s.textContent.includes('caret-color: transparent')) s.remove(); })",
        );
        await page.waitForTimeout(settle);
        const after = await snapshot();
        record(step, {
          before,
          after,
          target,
          text,
          element: info,
          ...ctxProp,
          typing: {
            rect: {
              x: round4(clip.x / viewport.width),
              y: round4(clip.y / viewport.height),
              w: round4(clip.width / viewport.width),
              h: round4(clip.height / viewport.height),
            },
            frames,
          },
        });
      }
    }

    const manifest: FlowManifest = {
      version: 1,
      name,
      url: baseUrl,
      viewport,
      scale,
      screens,
      steps,
      privacy: {
        freshProfile: true,
        autoBlur: auto,
        redactSelectors: selectors,
        blurred,
        totals,
      },
    };
    const manifestPath = join(dir, "manifest.json");
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    files.push(manifestPath);
    return { manifest, manifestPath, files, dir };
  } finally {
    await instance.close();
    served?.server.close();
  }
}
