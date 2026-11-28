import { accessSync, constants, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

export interface BrowserCandidate {
  path: string;
  /** Where the path came from, for example "env:CHROME_PATH" or "PATH". */
  source: string;
}

export interface BrowserDeps {
  env: NodeJS.ProcessEnv;
  platform: NodeJS.Platform;
  /** True when the path exists and is a file that can be executed. */
  isExecutable: (path: string) => boolean;
  listDir: (path: string) => string[];
  home: string;
}

/** Environment variables checked first, in priority order. */
export const BROWSER_ENV_VARS = [
  "MARKETINGAGENT_BROWSER",
  "HYPERFRAMES_BROWSER_PATH",
  "CHROME_PATH",
  "CHROME_BIN",
  "PUPPETEER_EXECUTABLE_PATH",
] as const;

const PATH_NAMES_UNIX = [
  "google-chrome",
  "google-chrome-stable",
  "chromium",
  "chromium-browser",
  "chrome",
];
const PATH_NAMES_WIN = ["chrome.exe", "chromium.exe"];

export function defaultBrowserDeps(): BrowserDeps {
  return {
    env: process.env,
    platform: process.platform,
    isExecutable: (path) => {
      try {
        if (!statSync(path).isFile()) return false;
        if (process.platform !== "win32") accessSync(path, constants.X_OK);
        return true;
      } catch {
        return false;
      }
    },
    listDir: (path) => {
      try {
        return readdirSync(path);
      } catch {
        return [];
      }
    },
    home: homedir(),
  };
}

function wellKnownPaths(deps: BrowserDeps): string[] {
  const { platform, env, home } = deps;
  if (platform === "darwin") {
    return [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
      join(home, "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
    ];
  }
  if (platform === "win32") {
    const roots = [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].filter(
      (value): value is string => Boolean(value),
    );
    return roots.flatMap((root) => [
      join(root, "Google", "Chrome", "Application", "chrome.exe"),
      join(root, "Chromium", "Application", "chrome.exe"),
    ]);
  }
  return [
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/snap/bin/chromium",
    "/opt/google/chrome/chrome",
  ];
}

function playwrightPaths(deps: BrowserDeps): string[] {
  const root = deps.env.PLAYWRIGHT_BROWSERS_PATH;
  if (!root) return [];
  const direct = join(root, "chromium");
  const versioned = deps
    .listDir(root)
    .filter((name) => /^chromium-\d+$/.test(name))
    .sort()
    .reverse()
    .flatMap((name) => [
      join(root, name, "chrome-linux", "chrome"),
      join(root, name, "chrome-linux64", "chrome"),
      join(root, name, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"),
      join(root, name, "chrome-win", "chrome.exe"),
    ]);
  return [direct, ...versioned];
}

/** Every browser we could use, best first, with duplicates removed. */
export function browserCandidates(deps: BrowserDeps = defaultBrowserDeps()): BrowserCandidate[] {
  const found: BrowserCandidate[] = [];
  const seen = new Set<string>();
  const add = (path: string | undefined, source: string) => {
    if (!path || seen.has(path)) return;
    if (!deps.isExecutable(path)) return;
    seen.add(path);
    found.push({ path, source });
  };

  for (const name of BROWSER_ENV_VARS) add(deps.env[name], `env:${name}`);

  const names = deps.platform === "win32" ? PATH_NAMES_WIN : PATH_NAMES_UNIX;
  const pathDirs = (deps.env.PATH ?? deps.env.Path ?? "").split(delimiter).filter(Boolean);
  for (const dir of pathDirs) for (const name of names) add(join(dir, name), "PATH");

  for (const path of wellKnownPaths(deps)) add(path, "known location");
  for (const path of playwrightPaths(deps)) add(path, "Playwright cache");
  return found;
}

/** The best browser to render with, or undefined when none is installed. */
export function findBrowser(deps?: BrowserDeps): BrowserCandidate | undefined {
  return browserCandidates(deps)[0];
}
