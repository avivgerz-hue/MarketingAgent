import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { findBrowser } from "@marketingagent/engine";
import { z } from "zod";

/**
 * Captures real interfaces for app demos. A spec lists screens ("shots"). For each shot the page
 * is driven to the state to show (`setup`), photographed at high resolution, and then the
 * interactions the film will show on that screen (`then`) are measured and performed, which
 * leads to the next shot. The result is the PNGs and a manifest of where every target sits, as
 * shares of the screenshot, ready for the `app-shot` template.
 */

const Step = z.union([
  z.object({ navigate: z.string() }).strict(),
  z.object({ click: z.string(), label: z.string().optional() }).strict(),
  z.object({ hover: z.string(), label: z.string().optional() }).strict(),
  z.object({ type: z.tuple([z.string(), z.string()]), label: z.string().optional() }).strict(),
  z.object({ press: z.string() }).strict(),
  z.object({ scroll: z.union([z.number(), z.string()]) }).strict(),
  z.object({ wait: z.number().min(0).max(10000) }).strict(),
]);

export const CaptureSpecSchema = z
  .object({
    url: z
      .string()
      .optional()
      .describe("The site to capture: a URL. Relative `navigate` steps resolve against it."),
    serve: z
      .string()
      .optional()
      .describe(
        "A folder in the project with a static site. It is served on a local port and used as the base URL.",
      ),
    viewport: z
      .object({
        width: z.number().int().min(320).max(3840),
        height: z.number().int().min(320).max(2400),
      })
      .strict()
      .optional(),
    scale: z
      .number()
      .min(1)
      .max(3)
      .optional()
      .describe("Device scale factor. 2 gives crisp text when zoomed. Default 2."),
    colorScheme: z.enum(["light", "dark"]).optional(),
    shots: z
      .array(
        z
          .object({
            name: z.string().regex(/^[a-z][a-z0-9-]*$/),
            setup: z
              .array(Step)
              .optional()
              .describe("Steps to reach the state before the photograph."),
            // biome-ignore lint/suspicious/noThenProperty: `then` reads naturally in a capture spec and this is not a thenable.
            then: z
              .array(Step)
              .optional()
              .describe("Interactions to measure and then perform, leading to the next shot."),
            settle: z
              .number()
              .min(0)
              .max(5000)
              .optional()
              .describe("Milliseconds to wait before the photograph. Default 400."),
          })
          .strict(),
      )
      .min(1),
  })
  .strict()
  .refine((s) => s.url || s.serve, "Give `url` or `serve`.");
export type CaptureSpec = z.infer<typeof CaptureSpecSchema>;

export interface CapturedStep {
  action: string;
  selector?: string;
  label?: string;
  target?: { x: number; y: number; w: number; h: number };
}

export interface CaptureManifest {
  version: 1;
  viewport: { width: number; height: number };
  scale: number;
  shots: { name: string; file: string; steps: CapturedStep[] }[];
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
};

/** A static file server that only ever serves inside one folder. Closed when the capture ends. */
function serveFolder(folder: string): Promise<{ server: Server; url: string }> {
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

export class CaptureError extends Error {
  override name = "CaptureError";
}

export async function capture(
  specInput: unknown,
  options: { projectDir: string; outDir?: string },
): Promise<{ manifest: CaptureManifest; manifestPath: string; files: string[] }> {
  const parsed = CaptureSpecSchema.safeParse(specInput);
  if (!parsed.success) {
    throw new CaptureError(
      `The capture spec is not valid:\n${parsed.error.issues.map((i) => `  ${i.path.join(".") || "spec"}: ${i.message}`).join("\n")}`,
    );
  }
  const spec = parsed.data;
  const browser = findBrowser();
  if (!browser)
    throw new CaptureError(
      "No Chrome or Chromium found. Run `marketingagent doctor` for how to install one.",
    );
  const { chromium } = await import("playwright-core");
  const out = resolve(options.projectDir, options.outDir ?? "captures");
  mkdirSync(out, { recursive: true });
  const viewport = spec.viewport ?? { width: 1440, height: 900 };
  const scale = spec.scale ?? 2;

  let served: Awaited<ReturnType<typeof serveFolder>> | undefined;
  if (spec.serve) served = await serveFolder(resolve(options.projectDir, spec.serve));
  const base = served ? served.url : (spec.url as string);
  const instance = await chromium.launch({ executablePath: browser.path, args: ["--no-sandbox"] });
  try {
    const context = await instance.newContext({
      viewport,
      deviceScaleFactor: scale,
      colorScheme: spec.colorScheme ?? "light",
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const resolveUrl = (target: string) =>
      new URL(target, base.endsWith("/") ? base : `${base}/`).toString();
    const measure = async (selector: string) => {
      const box = await page.locator(selector).first().boundingBox({ timeout: 5000 });
      if (!box) throw new CaptureError(`No element matches "${selector}".`);
      const round = (n: number) => Math.round(n * 10000) / 10000;
      return {
        x: round(box.x / viewport.width),
        y: round(box.y / viewport.height),
        w: round(box.width / viewport.width),
        h: round(box.height / viewport.height),
      };
    };
    const run = async (step: z.infer<typeof Step>, record?: CapturedStep[]) => {
      if ("navigate" in step) await page.goto(resolveUrl(step.navigate), { waitUntil: "load" });
      else if ("click" in step) {
        const target = await measure(step.click);
        record?.push({
          action: "click",
          selector: step.click,
          target,
          ...(step.label ? { label: step.label } : {}),
        });
        await page.locator(step.click).first().click();
      } else if ("hover" in step) {
        const target = await measure(step.hover);
        record?.push({
          action: "hover",
          selector: step.hover,
          target,
          ...(step.label ? { label: step.label } : {}),
        });
        await page.locator(step.hover).first().hover();
      } else if ("type" in step) {
        const [selector, text] = step.type;
        const target = await measure(selector);
        record?.push({
          action: "type",
          selector,
          target,
          ...(step.label ? { label: step.label } : {}),
        });
        await page.locator(selector).first().fill(text);
      } else if ("press" in step) await page.keyboard.press(step.press);
      else if ("scroll" in step) {
        if (typeof step.scroll === "number")
          await page.evaluate(`window.scrollTo(0, ${Number(step.scroll)})`);
        else await page.locator(step.scroll).first().scrollIntoViewIfNeeded();
      } else await page.waitForTimeout(step.wait);
    };
    const manifest: CaptureManifest = { version: 1, viewport, scale, shots: [] };
    const files: string[] = [];
    for (const shot of spec.shots) {
      for (const step of shot.setup ?? []) await run(step);
      await page.waitForTimeout(shot.settle ?? 400);
      const file = `${shot.name}.png`;
      await page.screenshot({ path: join(out, file), type: "png" });
      files.push(join(out, file));
      const steps: CapturedStep[] = [];
      for (const step of shot.then ?? []) {
        await run(step, steps);
        await page.waitForTimeout(250);
      }
      manifest.shots.push({
        name: shot.name,
        file: `${options.outDir ?? "captures"}/${file}`,
        steps,
      });
    }
    const manifestPath = join(out, "capture.json");
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    return { manifest, manifestPath, files };
  } finally {
    await instance.close();
    served?.server.close();
  }
}
