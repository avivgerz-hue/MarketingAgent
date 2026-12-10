import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error a plain script with no types
import { build, genreScores, renderMarkdown } from "../build-site.mjs";

function htmlFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? htmlFiles(join(dir, e.name))
      : e.name.endsWith(".html")
        ? [join(dir, e.name)]
        : [],
  );
}

describe("markdown renderer", () => {
  it("renders headings, lists, code, tables and escapes html", () => {
    const html = renderMarkdown(
      "# Title\n\nSome `code` and **bold** <b>\n\n- one\n- two\n\n```bash\nls <x>\n```\n\n| a | b |\n| - | - |\n| 1 | 2 |\n",
    );
    expect(html).toContain('<h1 id="title">Title</h1>');
    expect(html).toContain("<code>code</code>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("&lt;b&gt;");
    expect(html).toContain("<li>one</li>");
    expect(html).toContain("ls &lt;x&gt;");
    expect(html).toContain("<td>2</td>");
  });
});

describe("genre scores", () => {
  it("groups briefs by genre and reports mean and lowest", () => {
    const rows = genreScores({
      briefs: {
        "explainer-a": { score: 80 },
        "explainer-b": { score: 60 },
        "comedy-a": { score: 90 },
      },
    });
    expect(rows).toEqual([
      { genre: "comedy", briefs: 1, mean: 90, min: 90 },
      { genre: "explainer", briefs: 2, mean: 70, min: 60 },
    ]);
  });
});

describe("site build", () => {
  const out = mkdtempSync(join(tmpdir(), "ma-site-"));
  const pages: string[] = build({ out });

  it("writes the main pages", () => {
    for (const p of [
      "index.html",
      "styles.html",
      "gallery.html",
      "evals.html",
      "docs/index.html",
    ]) {
      expect(existsSync(join(out, p)), p).toBe(true);
    }
    expect(pages.length).toBeGreaterThan(20);
  });

  it("every internal link points at a page that exists", () => {
    const broken: string[] = [];
    for (const file of htmlFiles(out)) {
      const html = readFileSync(file, "utf8");
      for (const m of html.matchAll(/href="([^"]+)"/g)) {
        const href = m[1] as string;
        if (/^(https?:|mailto:|#)/.test(href)) continue;
        const target = resolve(dirname(file), href.split("#")[0] as string);
        if (!existsSync(target)) broken.push(`${file} -> ${href}`);
      }
    }
    expect(broken).toEqual([]);
  });

  it("contains no video files and no em dashes", () => {
    const names = readdirSync(out, { recursive: true }) as string[];
    expect(names.filter((n) => /\.(mp4|webm|mov|gif)$/.test(n))).toEqual([]);
    for (const file of htmlFiles(out)) {
      expect(readFileSync(file, "utf8").includes(String.fromCharCode(0x2014)), file).toBe(false);
    }
  });
});
