import { existsSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { motionBundlePath, readMotionBundle } from "../src/index.js";

describe("browser bundle", () => {
  it("was built by pnpm build", () => {
    expect(existsSync(motionBundlePath())).toBe(true);
  });

  it("defines the MA global and a working Timeline when loaded as a plain script", () => {
    const context = createContext({});
    runInContext(readMotionBundle(), context);
    const result = runInContext(
      `(() => {
        const t = { v: 0 };
        const tl = new MA.Timeline({ duration: 2, resolve: () => [] });
        tl.fromTo(t, { v: 0 }, { v: 10 }, { at: 0, duration: 1, ease: "drift" });
        tl.time(0.5);
        return [typeof MA.eases.out, typeof MA.createRandom, t.v];
      })()`,
      context,
    ) as [string, string, number];
    expect(result).toEqual(["function", "function", 5]);
  });

  it("contains no wall clock, random or timer calls", () => {
    const source = readMotionBundle();
    for (const banned of [
      "Date.now",
      "Math.random",
      "setTimeout",
      "requestAnimationFrame",
      "performance.now",
    ]) {
      expect(source.includes(banned), banned).toBe(false);
    }
  });
});
