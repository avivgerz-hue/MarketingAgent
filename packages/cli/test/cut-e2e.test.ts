import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const BIN = fileURLToPath(new URL("../bin/marketingagent.mjs", import.meta.url));

const haveFfmpeg = (() => {
  try {
    return execFileSync("ffmpeg", ["-hide_banner", "-filters"]).toString().includes(" ass ");
  } catch {
    return false;
  }
})();
if (!haveFfmpeg && process.env.MARKETINGAGENT_REQUIRE_TOOLS === "1")
  throw new Error("FFmpeg with libass is required for the cut tests.");

const dir = mkdtempSync(join(tmpdir(), "ma-cut-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

interface Answer {
  ok: boolean;
  error?: { message: string };
  data: { seconds: number; outSeconds: number; script: string; pieces: unknown[] };
}

const run = (...args: string[]): Answer => {
  try {
    return JSON.parse(
      execFileSync(process.execPath, [BIN, ...args, "--json"], {
        cwd: dir,
        stdio: ["ignore", "pipe", "ignore"],
      }).toString(),
    );
  } catch (error) {
    return JSON.parse((error as { stdout: Buffer }).stdout.toString());
  }
};

const word = (n: number, text: string, start: number, filler = false) => ({
  id: `w${n}`,
  text,
  start,
  end: start + 0.5,
  ...(filler ? { filler } : {}),
});

describe.skipIf(!haveFfmpeg)("cut, on a real file", () => {
  beforeAll(() => {
    execFileSync("ffmpeg", [
      ..."-y -v error -f lavfi -i testsrc=size=640x360:rate=30:duration=8".split(" "),
      ..."-f lavfi -i sine=frequency=440:duration=8 -shortest -pix_fmt yuv420p".split(" "),
      join(dir, "talk.mp4"),
    ]);
    writeFileSync(
      join(dir, "t.json"),
      JSON.stringify({
        version: 1,
        duration: 8,
        words: [
          word(1, "Um", 0.5, true),
          word(2, "hello", 1.2),
          word(3, "world.", 1.8),
          word(4, "goodbye", 5),
          word(5, "now.", 5.6),
        ],
        lines: [
          { id: "L1", start: 0.5, end: 1, first: 1, last: 1, text: "Um" },
          { id: "L2", start: 1.2, end: 2.3, first: 2, last: 3, text: "hello world." },
          { id: "L3", start: 5, end: 6.1, first: 4, last: 5, text: "goodbye now." },
        ],
        sounds: [],
      }),
    );
  });

  it("says what it would do and writes nothing", () => {
    const plan = run("cut", "talk.mp4", "--transcript", "t.json", "--fillers", "--dry-run");
    expect(plan.data.script).toBe("hello world. goodbye now.");
    expect(plan.data.pieces).toHaveLength(2);
  });

  it("cuts, reorders, reframes, captions and writes subtitles", () => {
    const made = run(
      ...["cut", "talk.mp4", "--transcript", "t.json", "--keep", "L3,L2", "--out", "o/e.mp4"],
      ...["--aspect", "9:16", "--captions", "swiss-minimal", "--title", "Sam|Lead"],
      ...["--punch", "1.1", "--focus", "0.3,L2=0.7"],
    );
    expect(made.ok).toBe(true);
    expect(Math.abs(made.data.outSeconds - made.data.seconds)).toBeLessThan(0.1);
    const size = execFileSync("ffprobe", [
      ..."-v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0".split(" "),
      join(dir, "o/e.mp4"),
    ])
      .toString()
      .trim();
    expect(size).toBe("1080,1920");
    expect(readFileSync(join(dir, "o/e.srt"), "utf8")).toContain("goodbye now.");
    // The caption plate is on screen: the same frame without captions differs where it sits.
    const plain = run(
      ...["cut", "talk.mp4", "--transcript", "t.json", "--keep", "L3,L2", "--out", "o/p.mp4"],
      ...["--aspect", "9:16", "--punch", "1.1", "--focus", "0.3,L2=0.7"],
    );
    expect(plain.ok).toBe(true);
    const band = (file: string) =>
      execFileSync("ffmpeg", [
        ..."-v error -ss 0.3 -i".split(" "),
        join(dir, file),
        ..."-frames:v 1 -vf crop=200:80:440:1330,scale=20:8 -f rawvideo -pix_fmt gray -".split(" "),
      ]);
    expect(band("o/e.mp4").equals(band("o/p.mp4"))).toBe(false);
    expect(existsSync(join(dir, "o"))).toBe(true);
  }, 120_000);

  it("edits sound alone", () => {
    execFileSync("ffmpeg", [
      ..."-y -v error -f lavfi -i sine=frequency=300:duration=8".split(" "),
      join(dir, "talk.wav"),
    ]);
    const made = run("cut", "talk.wav", "--transcript", "t.json", "--drop", "L1", "--out", "a.wav");
    expect(made.ok).toBe(true);
    expect(made.data.outSeconds).toBeLessThan(4);
  });

  it("refuses a transcript of another recording, and overwriting the original", () => {
    execFileSync("ffmpeg", [
      ..."-y -v error -f lavfi -i sine=duration=3".split(" "),
      join(dir, "other.wav"),
    ]);
    expect(run("cut", "other.wav", "--transcript", "t.json", "--dry-run").error?.message).toMatch(
      /Transcribe this file/,
    );
    expect(
      run("cut", "talk.mp4", "--transcript", "t.json", "--out", "talk.mp4").error?.message,
    ).toMatch(/original/);
  });
});
