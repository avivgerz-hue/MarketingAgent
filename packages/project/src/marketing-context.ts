/**
 * The product marketing context: one small file that says who the product is for, what it promises,
 * what proves it, how it sounds and what the viewer should do next. Every film for the product reads
 * it first, so the user is asked once, not once per film. The shape follows the idea of a shared
 * context file that comes before any marketing work; the fields and checks here are our own.
 */

import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { ProjectError } from "./project.js";

export const CONTEXT_FILE = "marketing-context.json";
export const CONTEXT_TONES = ["playful", "premium", "serious", "bold", "calm"] as const;
export type ContextTone = (typeof CONTEXT_TONES)[number];

export interface MarketingContext {
  schema: 1;
  product: { name: string; category: string; oneLiner: string };
  audience: { who: string; pain: string; desire: string };
  /** The one thing the film promises, in a sentence the viewer could repeat. */
  promise: string;
  /** Facts that back the promise: numbers, names, results. Only things that are true. */
  proof: string[];
  tone: ContextTone | "";
  /** Where the films play: tiktok, reels, shorts, youtube, linkedin, twitter, landing page. */
  platforms: string[];
  /** The one action after watching: "Star it on GitHub", "Start free". */
  cta: string;
  /** Words and claims the product never uses. */
  avoid: string[];
  /** What worked and what did not, newest last. Appended by `context learn`. */
  learnings: { date: string; note: string }[];
}

export interface ContextIssue {
  severity: "error" | "warning";
  field: string;
  message: string;
  fix: string;
}

export function emptyContext(name = ""): MarketingContext {
  return {
    schema: 1,
    product: { name, category: "", oneLiner: "" },
    audience: { who: "", pain: "", desire: "" },
    promise: "",
    proof: [],
    tone: "",
    platforms: [],
    cta: "",
    avoid: [],
    learnings: [],
  };
}

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const VAGUE =
  /\b(revolutionary|game[- ]?changing|cutting[- ]edge|seamless|next[- ]gen|world[- ]class|best[- ]in[- ]class|synergy|unlock|supercharge|leverage)\b/i;

/** What is missing or weak. Errors block nothing by themselves; `check` reports them so the agent fills them in. */
export function checkContext(ctx: MarketingContext): ContextIssue[] {
  const out: ContextIssue[] = [];
  const need = (field: string, ok: boolean, message: string, fix: string) => {
    if (!ok) out.push({ severity: "error", field, message, fix });
  };
  need(
    "product.name",
    ctx.product.name.trim().length > 0,
    "The product has no name.",
    "Set product.name.",
  );
  need(
    "product.oneLiner",
    words(ctx.product.oneLiner) >= 4 && words(ctx.product.oneLiner) <= 25,
    "The one line description is missing or not 4 to 25 words.",
    "Write what it is and does in one plain sentence.",
  );
  need(
    "audience.who",
    ctx.audience.who.trim().length > 0,
    "No audience.",
    "Name the person: 'solo developers who ship side projects'.",
  );
  need(
    "audience.pain",
    ctx.audience.pain.trim().length > 0,
    "No pain named.",
    "Say what is hard or annoying for them today.",
  );
  need(
    "promise",
    words(ctx.promise) >= 3 && words(ctx.promise) <= 20,
    "The promise is missing or not 3 to 20 words.",
    "One sentence the viewer could repeat to a friend.",
  );
  need(
    "cta",
    words(ctx.cta) >= 1 && words(ctx.cta) <= 6,
    "The call to action is missing or longer than 6 words.",
    "A verb and an object: 'Star it on GitHub'.",
  );
  if (ctx.proof.length === 0)
    out.push({
      severity: "warning",
      field: "proof",
      message: "No proof.",
      fix: "Add one true fact: a number, a customer, a result. Without it the film only claims.",
    });
  if (ctx.tone === "")
    out.push({
      severity: "warning",
      field: "tone",
      message: "No tone.",
      fix: `Pick one of: ${CONTEXT_TONES.join(", ")}.`,
    });
  if (ctx.platforms.length === 0)
    out.push({
      severity: "warning",
      field: "platforms",
      message: "No platforms.",
      fix: "Say where the films play, for example tiktok or landing page.",
    });
  for (const f of ["oneLiner"] as const)
    if (VAGUE.test(ctx.product[f]))
      out.push({
        severity: "warning",
        field: `product.${f}`,
        message: "Vague marketing words.",
        fix: "Say what it does in plain words.",
      });
  if (VAGUE.test(ctx.promise))
    out.push({
      severity: "warning",
      field: "promise",
      message: "The promise uses vague marketing words.",
      fix: "Say the result the viewer gets.",
    });
  return out;
}

/** The nearest context file at or above `from`, or null. */
export function findContextFile(from: string): string | null {
  let dir = resolve(from);
  for (;;) {
    const file = join(dir, CONTEXT_FILE);
    if (existsSync(file)) return file;
    const up = dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

export async function readContext(file: string): Promise<MarketingContext> {
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    throw new ProjectError(
      "usage",
      `Could not read ${file}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return normalizeContext(raw);
}

/** Fills missing fields with empty values so an older or hand written file still loads. */
export function normalizeContext(raw: unknown): MarketingContext {
  const r = (raw ?? {}) as Partial<MarketingContext>;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    throw new ProjectError("usage", `${CONTEXT_FILE} must hold one JSON object.`);
  const base = emptyContext();
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const list = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);
  const tone = str(r.tone);
  return {
    schema: 1,
    product: {
      name: str(r.product?.name),
      category: str(r.product?.category),
      oneLiner: str(r.product?.oneLiner),
    },
    audience: {
      who: str(r.audience?.who),
      pain: str(r.audience?.pain),
      desire: str(r.audience?.desire),
    },
    promise: str(r.promise),
    proof: list(r.proof),
    tone: (CONTEXT_TONES as readonly string[]).includes(tone) ? (tone as ContextTone) : base.tone,
    platforms: list(r.platforms).map((p) => p.toLowerCase()),
    cta: str(r.cta),
    avoid: list(r.avoid).map((w) => w.toLowerCase()),
    learnings: Array.isArray(r.learnings)
      ? r.learnings
          .map((l) => ({ date: str(l?.date), note: str(l?.note) }))
          .filter((l) => l.note.length > 0)
      : [],
  };
}

export async function writeContext(file: string, ctx: MarketingContext): Promise<void> {
  await writeFile(file, `${JSON.stringify(ctx, null, 2)}\n`);
}

/** Adds one dated learning. The date is passed in so the function stays pure. */
export function addLearning(ctx: MarketingContext, note: string, date: string): MarketingContext {
  const n = note.trim();
  if (n.length === 0) throw new ProjectError("usage", "The learning is empty.");
  return { ...ctx, learnings: [...ctx.learnings, { date, note: n }] };
}

/** Banned words found in some text: the context's `avoid` list, whole words, any case. */
export function avoidedWords(ctx: Pick<MarketingContext, "avoid">, text: string): string[] {
  const hit: string[] = [];
  for (const w of ctx.avoid) {
    const re = new RegExp(
      `(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`,
      "iu",
    );
    if (re.test(text)) hit.push(w);
  }
  return hit;
}

/** The context as short markdown, for an agent to read before it writes. */
export function contextMarkdown(ctx: MarketingContext): string {
  const l = (title: string, body: string) => (body ? [`**${title}:** ${body}`] : []);
  return [
    `# ${ctx.product.name || "Product"} marketing context`,
    ...l("What it is", [ctx.product.category, ctx.product.oneLiner].filter(Boolean).join(": ")),
    ...l("For", ctx.audience.who),
    ...l("Their pain", ctx.audience.pain),
    ...l("What they want", ctx.audience.desire),
    ...l("Promise", ctx.promise),
    ...(ctx.proof.length ? ["**Proof:**", ...ctx.proof.map((p) => `- ${p}`)] : []),
    ...l("Tone", ctx.tone),
    ...l("Platforms", ctx.platforms.join(", ")),
    ...l("Call to action", ctx.cta),
    ...l("Never say", ctx.avoid.join(", ")),
    ...(ctx.learnings.length
      ? ["**Learnings:**", ...ctx.learnings.map((x) => `- ${x.date}: ${x.note}`)]
      : []),
  ].join("\n");
}
