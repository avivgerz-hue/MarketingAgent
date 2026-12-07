import { describe, expect, it } from "vitest";
import { lintSources } from "../src/index.js";

const page = (head: string, body = "", script = "") => `<!doctype html>
<html><head><style>${head}</style></head>
<body>${body}<script>${script}</script></body></html>`;

function rulesFor(sources: Record<string, string>): string[] {
  return lintSources(sources).findings.map((f) => f.rule);
}

describe("determinism rules", () => {
  it("flags the wall clock", () => {
    const rules = rulesFor({
      "a.html": page(
        "",
        "",
        "const t = Date.now(); const u = new Date(); const p = performance.now();",
      ),
    });
    expect(rules.filter((r) => r === "no-wall-clock")).toHaveLength(3);
  });

  it("allows new Date with an argument", () => {
    expect(rulesFor({ "a.html": page("", "", "const d = new Date(2026, 0, 1);") })).toEqual([]);
  });

  it("flags Math.random and crypto randomness", () => {
    const rules = rulesFor({
      "a.html": page("", "", "Math.random(); crypto.getRandomValues(new Uint8Array(2));"),
    });
    expect(rules.filter((r) => r === "no-unseeded-random")).toHaveLength(2);
  });

  it("flags timers and animation loops, including window.-prefixed calls", () => {
    const rules = rulesFor({
      "a.html": page(
        "",
        "",
        "setTimeout(f, 1); window.requestAnimationFrame(f); setInterval(f, 5);",
      ),
    });
    expect(rules.filter((r) => r === "no-timers")).toHaveLength(3);
  });

  it("does not flag the words inside strings or comments", () => {
    const script = `// Math.random() and Date.now() would be bad\nconst s = "setTimeout(Date.now())";`;
    expect(rulesFor({ "a.html": page("", "", script) })).toEqual([]);
  });

  it("reports the right line for code in a later inline script", () => {
    const html = `<!doctype html>\n<html><body>\n<script>var a = 1;</script>\n<p>x</p>\n<script>\n\nMath.random();\n</script></body></html>`;
    const finding = lintSources({ "a.html": html }).findings[0];
    expect(finding?.rule).toBe("no-unseeded-random");
    expect(finding?.line).toBe(7);
  });
});

describe("network rule", () => {
  it("flags CDN scripts, remote images, remote css urls and fetch", () => {
    const html = `<!doctype html><html><head>
<script src="https://cdn.example.com/lib.js"></script>
<style>@import url("https://fonts.example.com/x.css"); .a{background:url(https://x.test/a.png)}</style>
</head><body><img src="//x.test/y.png"><script>fetch("/data.json"); new WebSocket("ws://x");</script></body></html>`;
    const rules = rulesFor({ "a.html": html });
    expect(rules.filter((r) => r === "no-network")).toHaveLength(6);
  });

  it("allows relative and data URLs and the svg namespace", () => {
    const html = `<!doctype html><html><body><svg xmlns="http://www.w3.org/2000/svg"></svg>
<img src="assets/a.png"><img src="data:image/png;base64,AAAA"><script src="assets/ma-motion.js"></script></body></html>`;
    expect(rulesFor({ "a.html": html })).toEqual([]);
  });
});

describe("banned libraries", () => {
  it("flags gsap and remotion scripts and globals", () => {
    const html = `<!doctype html><html><body>
<script src="assets/gsap.min.js"></script><script src="lib/remotion.js"></script>
<script>const tl = gsap.timeline({ paused: true });</script></body></html>`;
    const rules = rulesFor({ "a.html": html });
    expect(rules.filter((r) => r === "no-banned-libraries")).toHaveLength(3);
  });
});

describe("css motion rules", () => {
  it("flags transitions but not transition: none", () => {
    const bad = rulesFor({
      "a.html": page(".a{transition: opacity 0.3s}", '<i style="transition:all 1s"></i>'),
    });
    expect(bad.filter((r) => r === "no-css-transitions")).toHaveLength(2);
    expect(rulesFor({ "a.html": page(".a{transition: none}") })).toEqual([]);
  });

  it("warns on css animations", () => {
    const report = lintSources({ "a.html": page(".a{animation: spin 1s infinite}") });
    expect(report.findings[0]?.rule).toBe("no-css-animations");
    expect(report.ok).toBe(true);
    expect(report.warningCount).toBe(1);
  });

  it("flags linear easing in css and in motion calls but allows drift", () => {
    const css = rulesFor({ "a.html": page(".a{animation-timing-function: linear}") });
    expect(css).toContain("no-linear-easing");
    const js = rulesFor({
      "a.html": page("", "", 'tl.to(x, {y: 1}, {at: 0, duration: 1, ease: "linear"});'),
    });
    expect(js).toEqual(["no-linear-easing"]);
    expect(
      rulesFor({
        "a.html": page("", "", 'tl.to(x, {y: 1}, {at: 0, duration: 1, ease: "drift"});'),
      }),
    ).toEqual([]);
  });
});

describe("typography and emoji", () => {
  const faces = (...names: string[]) =>
    names.map((n) => `.${n.replace(/\W/g, "")}{font-family:"${n}", sans-serif}`).join("");

  it("allows three typefaces and rejects four", () => {
    expect(rulesFor({ "a.html": page(faces("Inter", "Bricolage Grotesque")) })).toEqual([]);
    expect(
      rulesFor({
        "a.html": page(faces("Inter", "Bricolage Grotesque", "Playfair Display", "Caveat")),
      }),
    ).toEqual(["max-three-typefaces"]);
  });

  it("counts a font-face family and its usage once", () => {
    const css = `@font-face{font-family:"Inter";src:url(assets/i.woff2)} .a{font-family:"Inter",sans-serif} .b{font-family:Georgia,serif}`;
    expect(rulesFor({ "a.html": page(css) })).toEqual([]);
  });

  it("ignores generic families and var()", () => {
    expect(
      rulesFor({
        "a.html": page(
          ".a{font-family:sans-serif}.b{font-family:var(--f)}.c{font-family:monospace}.d{font-family:Inter}",
        ),
      }),
    ).toEqual([]);
  });

  it("warns about emoji in visible text but not in code", () => {
    const withEmoji = lintSources({ "a.html": page("", "<h1>Launch 🚀</h1>") });
    expect(withEmoji.findings.map((f) => f.rule)).toEqual(["no-emoji-design"]);
    expect(withEmoji.ok).toBe(true);
    expect(rulesFor({ "a.html": page("", "<h1>Launch</h1>", 'const x = "🚀";') })).toEqual([]);
  });
});

describe("suppression and parse errors", () => {
  it("honours ma-lint-allow on the same or previous line", () => {
    const script = `// ma-lint-allow no-timers: preview only\nsetTimeout(f, 1);\nsetTimeout(g, 1); // ma-lint-allow no-timers`;
    expect(rulesFor({ "a.html": page("", "", script) })).toEqual([]);
  });

  it("only silences the named rule", () => {
    const script = `// ma-lint-allow no-timers\nMath.random();`;
    expect(rulesFor({ "a.html": page("", "", script) })).toEqual(["no-unseeded-random"]);
  });

  it("reports a script syntax error instead of skipping silently", () => {
    const report = lintSources({ "a.html": page("", "", "const = ;") });
    expect(report.ok).toBe(false);
    expect(report.findings[0]?.rule).toBe("script-syntax");
  });

  it("reports a css syntax error", () => {
    const report = lintSources({ "a.html": page(".a{color:red") });
    expect(report.findings.map((f) => f.rule)).toContain("css-syntax");
  });

  it("ignores non-javascript script types", () => {
    const html = `<!doctype html><html><body><script type="application/json">{"a":1}</script></body></html>`;
    expect(rulesFor({ "a.html": html })).toEqual([]);
  });
});

describe("file kinds", () => {
  it("lints standalone js and css files", () => {
    const report = lintSources({ "s/a.js": "Date.now();", "s/a.css": ".a{transition:all 1s}" });
    expect(report.findings.map((f) => f.rule).sort()).toEqual([
      "no-css-transitions",
      "no-wall-clock",
    ]);
  });
});
