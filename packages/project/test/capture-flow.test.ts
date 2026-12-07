import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { findBrowser } from "@marketingagent/engine";
import { describe, expect, it } from "vitest";
import {
  CaptureFlowError,
  captureFlow,
  findSensitive,
  normalizeStep,
  parseFlow,
  typingMarks,
} from "../src/index.js";

const haveBrowser = findBrowser() !== undefined;
if (!haveBrowser && process.env.MARKETINGAGENT_REQUIRE_TOOLS === "1") {
  throw new Error("Chrome or Chromium is required for the capture tests.");
}
const site = fileURLToPath(new URL("../../../examples/demo-app/site", import.meta.url));
const tour = readFileSync(
  fileURLToPath(new URL("../../../examples/demo-app/flow-tour.yaml", import.meta.url)),
  "utf8",
);

describe("the flow file", () => {
  it("reads YAML and normalizes every step to one shape", () => {
    const flow = parseFlow(`
name: shop
steps:
  - goto: /
  - click: "#a"
    label: Buy now
  - type: { selector: "#q", text: hello }
  - type: "#r"
    text: again
  - select: "#s"
    value: two
  - hover: .card
  - press: Enter
  - scroll: 600
  - scroll: { by: 200 }
  - scroll: .footer
  - wait: 500
  - wait: ".done"
`);
    const steps = flow.steps.map(normalizeStep);
    expect(steps.map((s) => s.action)).toEqual([
      "goto",
      "click",
      "type",
      "type",
      "select",
      "hover",
      "press",
      "scroll",
      "scroll",
      "scroll",
      "wait",
      "wait",
    ]);
    expect(steps[1]?.label).toBe("Buy now");
    expect(steps[2]).toMatchObject({ selector: "#q", text: "hello" });
    expect(steps[3]).toMatchObject({ selector: "#r", text: "again" });
    expect(steps[9]?.scroll).toEqual({ selector: ".footer" });
    expect(steps[10]?.ms).toBe(500);
    expect(steps[11]?.selector).toBe(".done");
  });
  it("names the problem when a flow is wrong", () => {
    expect(() => parseFlow("steps: []")).toThrow(CaptureFlowError);
    expect(() => parseFlow("steps:\n  - jump: 1")).toThrow(/not valid/);
    expect(() => parseFlow(": : :\n  - [")).toThrow(/YAML/);
    expect(() => normalizeStep(parseFlow('steps:\n  - type: "#a"').steps[0] as never)).toThrow(
      /needs a `text`/,
    );
  });
  it("splits long text into at most 36 frames and always ends on the last character", () => {
    expect(typingMarks(5)).toEqual([1, 2, 3, 4, 5]);
    const marks = typingMarks(300);
    expect(marks.length).toBeLessThanOrEqual(36);
    expect(marks[marks.length - 1]).toBe(300);
    expect(new Set(marks).size).toBe(marks.length);
  });
});

describe("what looks private", () => {
  it("finds emails, phone numbers and keys, and leaves ordinary numbers alone", () => {
    const text =
      "Mail jane.doe@example.com or call +1 415 555 0134. Key sk-live-4f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c. Order 2026-12-07 total 1,299.00 for 3 items.";
    const found = findSensitive(text);
    expect(found.map((f) => f.kind)).toEqual(["email", "phone", "key"]);
    expect(found[0]?.text).toBe("jane.doe@example.com");
    expect(found.some((f) => f.text.includes("1,299"))).toBe(false);
    expect(found.some((f) => f.text.includes("2026"))).toBe(false);
  });
  it("catches common key formats", () => {
    for (const key of [
      "ghp_abcdefghijklmnopqrstuvwxyz0123456789",
      "AKIAIOSFODNN7EXAMPLE",
      "xoxb-1234567890-abcdefghij",
      "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N",
      "AIzaSyA1234567890abcdefghijklmnopqrstu",
    ]) {
      expect(findSensitive(`token ${key} end`).some((f) => f.kind === "key")).toBe(true);
    }
  });
  it("lets a demo address through when it is allowed", () => {
    expect(findSensitive("hi demo@acme.test", ["demo@acme.test"])).toEqual([]);
  });
});

describe.skipIf(!haveBrowser)("capture, end to end and offline", () => {
  it("drives the sample app through every kind of step", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ma-capture-"));
    try {
      const result = await captureFlow({ target: site, flow: tour, projectDir: dir });
      const m = result.manifest;
      expect(m.name).toBe("fieldnotes");
      expect(m.scale).toBe(2);
      expect(m.screens.length).toBeGreaterThanOrEqual(m.steps.length);
      const actions = m.steps.map((s) => s.action);
      for (const a of ["hover", "click", "type", "select", "scroll"]) expect(actions).toContain(a);

      // Every target is a box inside the viewport, as shares.
      for (const s of m.steps.filter((x) => x.target)) {
        const t = s.target as { x: number; y: number; w: number; h: number };
        expect(t.x).toBeGreaterThanOrEqual(0);
        expect(t.x + t.w).toBeLessThanOrEqual(1.001);
        expect(t.w).toBeGreaterThan(0);
      }
      // Typing is photographed after characters and ends on the last one.
      const typed = m.steps.find((s) => s.action === "type" && s.text === "Launch checklist");
      expect(typed?.typing?.frames[0]?.chars).toBe(0);
      expect(typed?.typing?.frames.at(-1)?.chars).toBe("Launch checklist".length);
      expect(typed?.typing?.frames.some((f) => f.caretX !== null)).toBe(true);
      expect(typed?.element?.fontPx).toBeGreaterThan(8);
      // The composer is a panel around the field.
      expect(typed?.context).toBeDefined();
      // A scroll that moved has a whole page image.
      const scroll = m.steps.find((s) => s.action === "scroll" && s.scroll && s.scroll.toY > 0);
      expect(scroll?.scroll?.page).toBeDefined();
      expect(scroll?.scroll?.pageHeight).toBeGreaterThan(m.viewport.height);
      // All the files exist, the profile was fresh, nothing was blurred in this app.
      expect(result.files.length).toBeGreaterThan(m.screens.length);
      expect(m.privacy.freshProfile).toBe(true);
      expect(m.privacy.totals).toEqual({ email: 0, phone: 0, key: 0, selector: 0 });
      // A screenshot is at the scaled size.
      const png = readFileSync(join(result.dir, m.screens[0] as string));
      expect(png.readUInt32BE(16)).toBe(m.viewport.width * m.scale);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);

  it("blurs what looks private, and what the flow lists, and reports it", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ma-capture-"));
    const privateSite = fileURLToPath(new URL("./fixtures/private-site", import.meta.url));
    try {
      const flow = (extra: string) =>
        `name: p\nviewport: { width: 800, height: 600 }\nscale: 1\n${extra}steps:\n  - goto: /\n  - click: "#go"\n`;
      const blurred = await captureFlow({
        target: privateSite,
        flow: flow('redact: ["#card"]\n'),
        projectDir: dir,
        outDir: "a",
      });
      // Each screenshot reports what it blurred; the totals add the screenshots up.
      const first = blurred.manifest.privacy.blurred[0];
      expect(first).toMatchObject({ email: 1, phone: 1, key: 1, selector: 1 });
      const shots = blurred.manifest.privacy.blurred.length;
      expect(blurred.manifest.privacy.totals).toEqual({
        email: shots,
        phone: shots,
        key: shots,
        selector: shots,
      });
      expect(blurred.manifest.privacy.blurred.length).toBeGreaterThan(0);
      const plain = await captureFlow({
        target: privateSite,
        flow: flow("blur: { auto: false }\n"),
        projectDir: dir,
        outDir: "b",
      });
      expect(plain.manifest.privacy.totals).toEqual({ email: 0, phone: 0, key: 0, selector: 0 });
      // The pixels differ: the blurred screenshot is not the plain one.
      const a = readFileSync(join(blurred.dir, "screen-00.png"));
      const b = readFileSync(join(plain.dir, "screen-00.png"));
      expect(Buffer.compare(a, b)).not.toBe(0);
      // An allowed string is left alone.
      const allowed = await captureFlow({
        target: privateSite,
        flow: flow('blur: { allow: ["jane.doe@example.com"] }\n'),
        projectDir: dir,
        outDir: "c",
      });
      expect(allowed.manifest.privacy.totals.email).toBe(0);
      expect(allowed.manifest.privacy.totals.phone).toBeGreaterThan(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);

  it("keeps to the origin it was given and says so when a click would leave", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ma-capture-"));
    try {
      await expect(
        captureFlow({
          target: site,
          flow: "steps:\n  - goto: https://example.com/\n",
          projectDir: dir,
        }),
      ).rejects.toThrow(/outside/);
      await expect(
        captureFlow({ target: site, flow: "steps:\n  - click: '#new-note'\n", projectDir: dir }),
      ).rejects.toThrow(/first step must be `goto`/);
      await expect(
        captureFlow({
          target: site,
          flow: "steps:\n  - goto: /\n  - click: '#nope'\n",
          projectDir: dir,
        }),
      ).rejects.toThrow(/No visible element/);
      await expect(
        captureFlow({
          target: "/definitely/not/here",
          flow: "steps:\n  - goto: /\n",
          projectDir: dir,
        }),
      ).rejects.toThrow(/not a URL/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);
});
