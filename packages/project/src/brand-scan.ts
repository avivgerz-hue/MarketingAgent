/**
 * The script that reads a web page for its brand: colors on purpose, fonts, copy and logo
 * candidates. It runs inside the page (Playwright evaluates this string as an expression), so it
 * is plain JavaScript and uses only page globals. It returns plain data.
 */
export const BRAND_SCAN_SCRIPT = String.raw`(() => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const toHex = (value) => {
    if (!value) return null;
    try {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "#000";
      ctx.fillStyle = value;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      if (a < 128) return null;
      return "#" + [r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("");
    } catch (e) {
      return null;
    }
  };
  const meta = (sel) => {
    const el = document.querySelector(sel);
    return el ? (el.getAttribute("content") || "").trim() : "";
  };
  const textOf = (el) => (el ? (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim() : "");
  const rectOf = (el) => el.getBoundingClientRect();
  const visible = (el) => {
    const r = rectOf(el);
    const cs = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && r.top < 1400 && cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
  };
  const add = (list, hex, weight) => {
    if (!hex || !(weight > 0)) return;
    const found = list.find((c) => c.hex === hex);
    if (found) found.weight += weight;
    else list.push({ hex, weight });
  };

  const text = [], buttons = [], links = [], headings = [];
  const fontChars = new Map();
  let headingFont = null;
  let headingPx = 0;
  const all = Array.from(document.body ? document.body.querySelectorAll("*") : []).slice(0, 4000);
  for (const el of all) {
    if (!visible(el)) continue;
    const cs = getComputedStyle(el);
    const tag = el.tagName.toLowerCase();
    const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent || "").join("").replace(/\s+/g, " ").trim();
    if (own.length > 0 && tag !== "script" && tag !== "style") {
      const color = toHex(cs.color);
      const isHeading = /^h[1-3]$/.test(tag);
      if (isHeading) add(headings, color, own.length);
      else if (tag === "a") add(links, color, 1);
      else add(text, color, own.length);
      const key = cs.fontFamily;
      if (!isHeading) fontChars.set(key + "|" + cs.fontWeight, (fontChars.get(key + "|" + cs.fontWeight) || 0) + own.length);
      const px = parseFloat(cs.fontSize) || 0;
      if (isHeading && px >= headingPx) {
        headingPx = px;
        headingFont = { family: cs.fontFamily, weight: parseInt(cs.fontWeight, 10) || 400 };
      }
    }
    const isButton = tag === "button" || tag === "input" && /submit|button/.test(el.type) || el.getAttribute("role") === "button" || (tag === "a" && /btn|button|cta/i.test(el.className || ""));
    if (isButton) {
      const bg = toHex(cs.backgroundColor);
      const r = rectOf(el);
      if (bg) add(buttons, bg, r.width * r.height);
    }
  }
  let bodyFont = null;
  let best = 0;
  for (const [key, n] of fontChars) {
    if (n > best) {
      best = n;
      const [family, weight] = key.split("|");
      bodyFont = { family, weight: parseInt(weight, 10) || 400 };
    }
  }
  const body = document.body;
  let background = toHex(getComputedStyle(body).backgroundColor) || toHex(getComputedStyle(document.documentElement).backgroundColor);
  if (!background && body) {
    // A page that leaves the body transparent shows the browser's white.
    background = "#ffffff";
  }

  const h1 = document.querySelector("h1");
  const lead = h1 ? textOf(h1.parentElement && h1.parentElement.querySelector("p") || document.querySelector("main p, header p, p")) : textOf(document.querySelector("p"));
  const title = (document.title || "").trim();

  // Logo candidates: marks near the top of the page, scored by how logo-like they look.
  const hint = /logo|brand|wordmark|mark\b/i;
  const logos = [];
  const seen = new Set();
  const consider = (el, kind) => {
    if (seen.has(el)) return;
    seen.add(el);
    const r = rectOf(el);
    if (r.width < 12 || r.height < 12 || r.top > 240 || r.width > 520) return;
    const attrs = [el.getAttribute("class"), el.id, el.getAttribute("alt"), el.getAttribute("src"), el.getAttribute("aria-label"), el.parentElement && el.parentElement.getAttribute("class"), el.closest("a") && el.closest("a").getAttribute("class")].filter(Boolean).join(" ");
    let score = 0;
    if (hint.test(attrs)) score += 3;
    const anchor = el.closest("a");
    if (anchor && /^(\/|\.\/|index\.html|#?)$/.test(anchor.getAttribute("href") || "") ) score += 2;
    if (el.closest("header, nav, [role=banner]")) score += 2;
    if (r.top < 120) score += 1;
    if (r.height <= 96) score += 1;
    const colorSource = kind === "svg" ? getComputedStyle(el).color : "";
    logos.push({
      kind,
      score,
      rect: { x: r.x, y: r.y, w: r.width, h: r.height },
      alt: el.getAttribute("alt") || el.getAttribute("aria-label") || "",
      src: kind === "img" ? el.currentSrc || el.src || "" : "",
      markup: kind === "svg" ? el.outerHTML : "",
      color: colorSource ? toHex(colorSource) : null,
    });
  };
  document.querySelectorAll("svg").forEach((el) => { if (visible(el)) consider(el, "svg"); });
  document.querySelectorAll("img").forEach((el) => { if (visible(el)) consider(el, "img"); });
  logos.sort((a, b) => b.score - a.score || a.rect.y - b.rect.y);
  const wordmarkEl = document.querySelector("[class*=logo], [class*=brand], header a, nav a");
  const icons = Array.from(document.querySelectorAll("link[rel~=icon], link[rel=apple-touch-icon]")).map((l) => ({ href: l.href, type: l.getAttribute("type") || "", sizes: l.getAttribute("sizes") || "" }));

  return {
    title,
    siteName: meta('meta[property="og:site_name"]') || meta('meta[name="application-name"]'),
    description: meta('meta[name="description"]') || meta('meta[property="og:description"]'),
    h1: textOf(h1),
    lead,
    wordmarkText: textOf(wordmarkEl).slice(0, 40),
    lang: document.documentElement.lang || "",
    background,
    text, buttons, links, headings,
    headingFont, bodyFont,
    logos: logos.slice(0, 6),
    icons,
    themeColor: toHex(meta('meta[name="theme-color"]')),
  };
})()`;

export interface BrandScan {
  title: string;
  siteName: string;
  description: string;
  h1: string;
  lead: string;
  wordmarkText: string;
  lang: string;
  background: string | null;
  text: { hex: string; weight: number }[];
  buttons: { hex: string; weight: number }[];
  links: { hex: string; weight: number }[];
  headings: { hex: string; weight: number }[];
  headingFont: { family: string; weight: number } | null;
  bodyFont: { family: string; weight: number } | null;
  logos: {
    kind: "svg" | "img";
    score: number;
    rect: { x: number; y: number; w: number; h: number };
    alt: string;
    src: string;
    markup: string;
    color: string | null;
  }[];
  icons: { href: string; type: string; sizes: string }[];
  themeColor: string | null;
}
