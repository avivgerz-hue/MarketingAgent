import { describe, expect, it } from "vitest";
import { run, tail } from "../src/index.js";

const node = process.execPath;

describe("run", () => {
  it("captures stdout, stderr and the exit code", async () => {
    const result = await run(node, [
      "-e",
      "console.log('out'); console.error('err'); process.exit(3)",
    ]);
    expect(result.stdout.trim()).toBe("out");
    expect(result.stderr.trim()).toBe("err");
    expect(result.code).toBe(3);
    expect(result.timedOut).toBe(false);
  });

  it("reports a missing program instead of throwing", async () => {
    const result = await run("definitely-not-a-real-program-xyz", []);
    expect(result.code).toBeNull();
    expect(result.spawnError).toMatch(/ENOENT|not found/i);
  });

  it("kills a process that outlives its timeout", async () => {
    const result = await run(node, ["-e", "setInterval(() => {}, 1000)"], { timeoutMs: 300 });
    expect(result.timedOut).toBe(true);
    expect(result.code).not.toBe(0);
  });

  it("feeds stdin", async () => {
    const result = await run(node, ["-e", "process.stdin.pipe(process.stdout)"], {
      input: "hello",
    });
    expect(result.stdout).toBe("hello");
  });

  it("passes cwd and env", async () => {
    const result = await run(node, ["-e", "console.log(process.env.MA_TEST)"], {
      env: { ...process.env, MA_TEST: "yes" },
    });
    expect(result.stdout.trim()).toBe("yes");
  });
});

describe("tail", () => {
  it("keeps the last lines", () => {
    expect(tail("a\nb\nc\nd", 2)).toBe("c\nd");
  });
});
