import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type BrowserDeps, browserCandidates, findBrowser } from "../src/index.js";

function deps(overrides: Partial<BrowserDeps> & { existing?: string[] }): BrowserDeps {
  const existing = new Set(overrides.existing ?? []);
  return {
    env: {},
    platform: "linux",
    isExecutable: (path) => existing.has(path),
    listDir: () => [],
    home: "/home/test",
    ...overrides,
  };
}

describe("browser discovery", () => {
  it("returns nothing when there is no browser", () => {
    expect(findBrowser(deps({}))).toBeUndefined();
  });

  it("prefers MARKETINGAGENT_BROWSER over everything else", () => {
    const found = findBrowser(
      deps({
        env: { MARKETINGAGENT_BROWSER: "/x/mine", CHROME_PATH: "/x/chrome", PATH: "/usr/bin" },
        existing: ["/x/mine", "/x/chrome", "/usr/bin/chromium"],
      }),
    );
    expect(found).toEqual({ path: "/x/mine", source: "env:MARKETINGAGENT_BROWSER" });
  });

  it("skips environment variables that point at missing files", () => {
    const found = findBrowser(
      deps({
        env: { CHROME_PATH: "/gone", PUPPETEER_EXECUTABLE_PATH: "/x/p" },
        existing: ["/x/p"],
      }),
    );
    expect(found?.source).toBe("env:PUPPETEER_EXECUTABLE_PATH");
  });

  // these two model a POSIX machine (":" separated PATH, "/" paths), so they run where the host is POSIX
  it.skipIf(process.platform === "win32")("finds a browser on PATH", () => {
    const found = findBrowser(
      deps({ env: { PATH: "/a:/usr/bin" }, existing: ["/usr/bin/chromium"] }),
    );
    expect(found).toEqual({ path: "/usr/bin/chromium", source: "PATH" });
  });

  it("knows the macOS install location", () => {
    const mac = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
    expect(findBrowser(deps({ platform: "darwin", existing: [mac] }))?.path).toBe(mac);
  });

  it("builds Windows install locations from Program Files and the local app data folder", () => {
    const expected = join("C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe");
    const found = findBrowser(
      deps({ platform: "win32", env: { PROGRAMFILES: "C:\\Program Files" }, existing: [expected] }),
    );
    expect(found).toEqual({ path: expected, source: "known location" });
  });

  it.skipIf(process.platform === "win32")("finds Playwright's cached Chromium", () => {
    const found = findBrowser(
      deps({
        env: { PLAYWRIGHT_BROWSERS_PATH: "/pw" },
        listDir: () => ["chromium-1200", "chromium-1100", "ffmpeg-1"],
        existing: ["/pw/chromium-1200/chrome-linux/chrome"],
      }),
    );
    expect(found).toEqual({
      path: "/pw/chromium-1200/chrome-linux/chrome",
      source: "Playwright cache",
    });
  });

  it("lists each browser once", () => {
    const list = browserCandidates(
      deps({
        env: { CHROME_PATH: "/usr/bin/chromium", PATH: "/usr/bin" },
        existing: ["/usr/bin/chromium"],
      }),
    );
    expect(list).toHaveLength(1);
  });
});
