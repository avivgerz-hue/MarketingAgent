import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";
import { findBrowser, run } from "@marketingagent/engine";
import {
  addStylesRoot,
  brandPackId,
  buildColorSet,
  clusterPixels,
  type FontMatch,
  fontFamilies,
  hexToOklch,
  listBuiltInPacks,
  loadStylePack,
  mapFont,
  nearestPack,
  normalizeColor,
  type PackReport,
  type PickedColors,
  pickBrandColors,
  toneFrom,
  validatePack,
  writeBrandPack,
} from "@marketingagent/scenes";
import { BRAND_SCAN_SCRIPT, type BrandScan } from "./brand-scan.js";
import { serveFolder } from "./capture-flow.js";

/**
 * `brand --from <url|folder>`. Authoring time and opt-in: a URL is fetched once, with a fresh
 * browser profile, and a folder is served on a local port with every outside request blocked.
 * Nothing here runs at render time.
 */
export class BrandError extends Error {
  override name = "BrandError";
}

export interface BrandProfile {
  schema: 1;
  name: string;
  source: { kind: "url" | "folder"; value: string };
  tagline: string;
  description: string;
  tone: { words: string[]; energy: number; weight: number };
  colors: {
    ground: string;
    groundLift: string;
    surface: string;
    line: string;
    ink: string;
    muted: string;
    accent: string;
    accent2: string;
  };
  mode: "light" | "dark";
  palette: { hex: string; share: number }[];
  fonts: {
    display: {
      asked: string | null;
      family: string;
      weight: number;
      exact: boolean;
      reason: string;
    };
    text: { asked: string | null; family: string; weight: number; exact: boolean; reason: string };
  };
  logo: { file: string; kind: "svg" | "png" | "jpg" | "webp"; from: string } | null;
  pack: { id: string; basedOn: string; dir: string; why: string[] };
  notes: string[];
}

export interface BrandResult {
  profile: BrandProfile;
  brandJson: string;
  validation: PackReport;
}

export interface BrandOptions {
  /** A URL, or a folder (or an .html file) in or beside the project. */
  source: string;
  projectDir: string;
  /** Brand name. Default: read from the page. */
  name?: string | undefined;
  /** Pack id. Default: made from the name. */
  id?: string | undefined;
  /** Force the built-in pack to start from. */
  basePack?: string | undefined;
  /** Brand colors to use instead of the ones found, strongest first. */
  colors?: string[] | undefined;
  log?: ((line: string) => void) | undefined;
}

const isUrl = (s: string) => /^https?:\/\//i.test(s);

/** A logo address for the notes, without the random local port. */
function shortSrc(src: string): string {
  if (src.startsWith("data:")) return "a data URI";
  try {
    const u = new URL(src);
    return u.hostname === "127.0.0.1" ? u.pathname : `${u.hostname}${u.pathname}`.slice(0, 80);
  } catch {
    return src.slice(0, 80);
  }
}

function sanitizeSvg(
  markup: string,
  fallbackColor: string,
  box?: { w: number; h: number },
): string {
  let svg = markup
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, "")
    .replace(/currentColor/gi, fallbackColor);
  const open = /<svg\b[^>]*>/i.exec(svg)?.[0] ?? "<svg>";
  let fixed = open;
  if (!/\sxmlns\s*=/.test(fixed))
    fixed = fixed.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  if (!/\sviewBox\s*=/i.test(fixed)) {
    const w = Number(/\swidth\s*=\s*["']?([\d.]+)/i.exec(fixed)?.[1] ?? box?.w ?? 100);
    const h = Number(/\sheight\s*=\s*["']?([\d.]+)/i.exec(fixed)?.[1] ?? box?.h ?? 100);
    fixed = fixed.replace("<svg", `<svg viewBox="0 0 ${w} ${h}"`);
  }
  svg = svg.replace(open, fixed);
  return svg;
}

async function fetchBytes(
  url: string,
  maxBytes = 3_000_000,
): Promise<{ bytes: Uint8Array; type: string }> {
  if (url.startsWith("data:")) {
    const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(url);
    if (!m) throw new BrandError("The logo is an unreadable data URI.");
    const bytes = m[2]
      ? Buffer.from(m[3] ?? "", "base64")
      : Buffer.from(decodeURIComponent(m[3] ?? ""));
    return { bytes, type: m[1] ?? "" };
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000), redirect: "follow" });
  if (!response.ok) throw new BrandError(`Could not fetch ${url} (${response.status}).`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > maxBytes) throw new BrandError(`${url} is larger than ${maxBytes} bytes.`);
  return { bytes, type: response.headers.get("content-type") ?? "" };
}

const kindOf = (type: string, url: string): "svg" | "png" | "jpg" | "webp" | undefined => {
  const t = type.toLowerCase();
  const ext = extname(new URL(url, "http://x/").pathname).toLowerCase();
  if (t.includes("svg") || ext === ".svg") return "svg";
  if (t.includes("png") || ext === ".png") return "png";
  if (t.includes("jpeg") || t.includes("jpg") || ext === ".jpg" || ext === ".jpeg") return "jpg";
  if (t.includes("webp") || ext === ".webp") return "webp";
  return undefined;
};

function firstSentence(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = /^(.{20,}?[.!?])\s/.exec(clean)?.[1];
  return cut && cut.length <= max ? cut : `${clean.slice(0, max - 1).trimEnd()}.`;
}

/** The sans families all count as one type category when judging how close two packs are. */
const categoryOf = (family: string): string => {
  const c = fontFamilies().find((f) => f.family === family)?.category ?? "text";
  return c === "display" || c === "text" ? "sans" : c;
};

export async function extractBrand(options: BrandOptions): Promise<BrandResult> {
  const log = options.log ?? (() => {});
  const browser = findBrowser();
  if (!browser)
    throw new BrandError(
      "No Chrome or Chromium found. Run `marketingagent doctor` for how to install one.",
    );
  const projectDir = resolve(options.projectDir);
  const url = isUrl(options.source);
  let served: Awaited<ReturnType<typeof serveFolder>> | undefined;
  let start: string;
  let folderName = "brand";
  if (url) {
    start = options.source;
    folderName = new URL(options.source).hostname.replace(/^www\./, "").split(".")[0] ?? "brand";
  } else {
    const path = resolve(projectDir, options.source);
    if (!existsSync(path))
      throw new BrandError(`"${options.source}" is not a URL and does not exist.`);
    const isFile = statSync(path).isFile();
    const dir = isFile ? dirname(path) : path;
    folderName = basename(dir);
    const page = isFile ? basename(path) : existsSync(join(dir, "index.html")) ? "index.html" : "";
    if (!page)
      throw new BrandError(
        `${dir} has no index.html to read. Point --from at the page, or at a folder that has one.`,
      );
    served = await serveFolder(dir);
    start = `${served.url}/${page}`;
  }

  const { chromium } = await import("playwright-core");
  const instance = await chromium.launch({ executablePath: browser.path, args: ["--no-sandbox"] });
  const tmp = await mkdtemp(join(tmpdir(), "ma-brand-"));
  let scan: BrandScan;
  let pixels: Uint8Array;
  let logoData:
    | { bytes: Uint8Array; kind: "svg" | "png" | "jpg" | "webp"; from: string }
    | undefined;
  try {
    const context = await instance.newContext({
      viewport: { width: 1280, height: 800 },
      colorScheme: "light",
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    if (!url) {
      // A folder is read offline: nothing may leave this machine.
      await context.route("**/*", (route) => {
        const target = route.request().url();
        if (/^(http:\/\/127\.0\.0\.1|data:|blob:)/.test(target)) return route.continue();
        return route.abort();
      });
    }
    const page = await context.newPage();
    log(`reading ${url ? start : `${options.source} (served locally, offline)`}`);
    try {
      await page.goto(start, { waitUntil: url ? "networkidle" : "load", timeout: 30_000 });
    } catch (error) {
      throw new BrandError(`Could not open ${start}: ${(error as Error).message}`);
    }
    await page.evaluate("document.fonts && document.fonts.ready").catch(() => undefined);
    await page.waitForTimeout(400);
    scan = (await page.evaluate(BRAND_SCAN_SCRIPT)) as BrandScan;
    const shot = join(tmp, "page.png");
    await page.screenshot({ path: shot, type: "png" });
    const raw = join(tmp, "page.rgba");
    const converted = await run(
      "ffmpeg",
      [
        "-hide_banner",
        "-v",
        "error",
        "-y",
        "-i",
        shot,
        "-vf",
        "scale=192:120:flags=area,format=rgba",
        "-frames:v",
        "1",
        "-f",
        "rawvideo",
        raw,
      ],
      { timeoutMs: 60_000 },
    );
    if (converted.code !== 0)
      throw new BrandError(
        `FFmpeg could not read the page screenshot: ${converted.stderr.slice(-200)}`,
      );
    pixels = new Uint8Array(await readFile(raw));

    // The logo: the best scored mark near the top, else the page's own icon.
    const best = scan.logos.find((l) => l.score >= 3);
    const baseUrl = page.url();
    if (best?.kind === "svg") {
      const svg = sanitizeSvg(best.markup, best.color ?? "#111111", {
        w: best.rect.w,
        h: best.rect.h,
      });
      logoData = {
        bytes: Buffer.from(svg),
        kind: "svg",
        from: "inline <svg> near the top of the page",
      };
    } else if (best?.kind === "img" && best.src) {
      const got = await fetchBytes(new URL(best.src, baseUrl).href);
      const kind = kindOf(got.type, best.src);
      if (kind === "svg")
        logoData = {
          bytes: Buffer.from(sanitizeSvg(Buffer.from(got.bytes).toString("utf8"), "#111111")),
          kind,
          from: `<img> ${shortSrc(best.src)}`,
        };
      else if (kind) logoData = { bytes: got.bytes, kind, from: `<img> ${shortSrc(best.src)}` };
    }
    if (!logoData) {
      const icon =
        scan.icons.find((i) => /svg/.test(i.type) || /\.svg(\?|$)/i.test(i.href)) ??
        scan.icons.find((i) => /png/.test(i.type) || /\.png(\?|$)/i.test(i.href));
      if (icon) {
        const got = await fetchBytes(new URL(icon.href, baseUrl).href).catch(() => undefined);
        const kind = got && kindOf(got.type, icon.href);
        if (got && kind === "svg")
          logoData = {
            bytes: Buffer.from(sanitizeSvg(Buffer.from(got.bytes).toString("utf8"), "#111111")),
            kind,
            from: "the page's icon",
          };
        else if (got && kind) logoData = { bytes: got.bytes, kind, from: "the page's icon" };
      }
    }
    await context.close();
  } finally {
    await instance.close();
    served?.server.close();
    await rm(tmp, { recursive: true, force: true });
  }

  // ---- decisions --------------------------------------------------------------------------------
  const notes: string[] = [];
  const swatches = clusterPixels(pixels);
  let picked: PickedColors = pickBrandColors(swatches, {
    background: scan.background ?? undefined,
    text: scan.text,
    buttons: scan.buttons,
    links: scan.links,
    headings: scan.headings,
  });
  if (options.colors?.length) {
    const given = options.colors.map((c) => {
      const hex = normalizeColor(c);
      if (!hex) throw new BrandError(`"${c}" is not a color. Use a 6 digit hex such as #ff5a2c.`);
      return hex;
    });
    picked = { ...picked, accent: given[0] as string, accent2: given[1] ?? picked.accent2 };
    notes.push(`Accent colors were set by hand: ${given.join(", ")}.`);
  }
  notes.push(...picked.notes);
  const { colors, fixes } = buildColorSet(picked);
  notes.push(...fixes);

  const display = mapFont(
    scan.headingFont?.family ?? scan.bodyFont?.family,
    scan.headingFont?.weight ?? 700,
    "display",
  );
  const text = mapFont(scan.bodyFont?.family, scan.bodyFont?.weight ?? 400, "text");
  notes.push(`Display type: ${display.reason}.`, `Text type: ${text.reason}.`);

  const description = firstSentence(scan.description || scan.lead, 200);
  const tagline =
    scan.h1 && scan.h1.length <= 90 ? scan.h1 : firstSentence(scan.description || scan.h1, 90);
  const tone = toneFrom(
    [scan.h1, scan.lead, scan.description, scan.title].join(" "),
    hexToOklch(colors.accent).c,
  );

  const titleName = scan.title
    .split(/\s[|\u2013\u2014-]\s|:\s/)
    .map((s) => s.trim())
    .filter(Boolean)
    .sort((a, b) => a.length - b.length)[0];
  const logoAlt = scan.logos
    .find((l) => l.alt && !/^logo$/i.test(l.alt.trim()))
    ?.alt.replace(/\s*logo$/i, "")
    .trim();
  const name =
    options.name ??
    (scan.siteName || logoAlt || scan.wordmarkText || titleName || folderName).slice(0, 40);

  const builtIn = listBuiltInPacks().map((id) => {
    const p = loadStylePack(id);
    return {
      id,
      mode: p.mode,
      displayCategory: categoryOf(p.fonts.display.family),
      vector: p.motion.vector,
    };
  });
  const near = options.basePack
    ? { id: options.basePack, score: 0, reasons: ["chosen with --base"] }
    : nearestPack(
        {
          mode: picked.mode,
          displayCategory: categoryOf(display.family),
          energy: tone.energy,
          weight: tone.weight,
        },
        builtIn,
      );
  if (!builtIn.some((b) => b.id === near.id))
    throw new BrandError(`There is no built-in pack "${near.id}".`);
  notes.push(
    `Nearest built-in pack: ${near.id} (${near.reasons.join(", ") || "closest overall"}).`,
  );

  const id = options.id ?? brandPackId(name);
  const stylesDir = join(projectDir, "styles");
  const fontLine = (f: FontMatch) =>
    `${f.family} ${f.weight}${f.asked ? ` (the page asked for ${f.asked})` : ""}`;
  writeBrandPack(stylesDir, {
    id,
    name,
    basePack: near.id,
    mode: picked.mode,
    colors,
    fonts: { display, text },
    study: [
      `${name} says: "${tagline || description || name}". ${description ? `Its own description reads "${description}".` : ""} The page was read for what its designers chose on purpose: the background (${colors.ground}), the color that text is set in (${colors.ink}), the fills of its buttons and the colors of its links and headings. The rest of the palette was clustered from the pixels the page actually shows, so a gradient or a photo counts once.`,
      `The voice reads as ${tone.words.join(" and ")} (motion energy ${tone.energy}, weight ${tone.weight}), so the nearest built-in pack is ${near.id}${near.reasons.length ? `: ${near.reasons.join(", ")}` : ""}. The brand's display type is ${fontLine(display)} and its text type ${fontLine(text)}; the closest bundled families stand in for them.`,
      `Every contrast pair was checked after the colors were chosen: ink on ground at 7 to 1, muted text at 4.5 to 1, accents at 3 to 1. ${fixes.length ? `${fixes.length} color${fixes.length === 1 ? " needed" : "s needed"} a lightness change to get there.` : "None needed changing."}`,
    ],
    decisions: [
      `Started from ${near.id} because ${near.reasons.join(" and ") || "it was the closest overall"}.`,
      `Mode is ${picked.mode}: the page background ${colors.ground} has ${picked.mode === "dark" ? "low" : "high"} lightness.`,
      ...notes.filter((n) => /^(Accent|Second accent|Ink)/.test(n)),
      ...fixes,
    ],
  });
  const validation = validatePack(id);

  // ---- files ------------------------------------------------------------------------------------
  let logo: BrandProfile["logo"] = null;
  if (logoData) {
    const dir = join(projectDir, "assets", "brand");
    mkdirSync(dir, { recursive: true });
    const file = `assets/brand/logo.${logoData.kind}`;
    writeFileSync(join(projectDir, file), logoData.bytes);
    logo = { file, kind: logoData.kind, from: logoData.from };
    notes.push(
      `Logo: ${logoData.from}, saved as ${file}${logoData.kind === "svg" ? " (vector, so every reveal works)" : " (raster, so only mask and light reveals work)"}.`,
    );
  } else
    notes.push(
      "No logo was found on the page. Add one at assets/brand/logo.svg, or use a wordmark.",
    );

  const profile: BrandProfile = {
    schema: 1,
    name,
    source: { kind: url ? "url" : "folder", value: options.source },
    tagline,
    description,
    tone,
    colors,
    mode: picked.mode,
    palette: swatches
      .slice(0, 8)
      .map((s) => ({ hex: s.hex, share: Math.round(s.share * 1000) / 1000 })),
    fonts: {
      display: {
        asked: display.asked ?? null,
        family: display.family,
        weight: display.weight,
        exact: display.exact,
        reason: display.reason,
      },
      text: {
        asked: text.asked ?? null,
        family: text.family,
        weight: text.weight,
        exact: text.exact,
        reason: text.reason,
      },
    },
    logo,
    pack: { id, basedOn: near.id, dir: `styles/${id}`, why: near.reasons },
    notes,
  };
  const brandJson = join(projectDir, "brand.json");
  writeFileSync(brandJson, `${JSON.stringify(profile, null, 2)}\n`);
  addStylesRoot(stylesDir);
  return { profile, brandJson, validation };
}
