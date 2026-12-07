import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { expandVideo } from "@marketingagent/scenes";
import { parseVideo } from "@marketingagent/schema";
import { afterEach, describe, expect, it } from "vitest";
import { buildScreens, ProjectError } from "../src/index.js";

const CRC = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = (table[(c ^ b) & 0xff] as number) ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
})();

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(CRC(body));
  return Buffer.concat([len, body, crc]);
}

/** A real, valid, solid colour PNG. */
function png(width: number, height: number, rgb: [number, number, number]): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(width).fill(rgb).flat())]);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const dirs: string[] = [];
function temp(): string {
  const d = mkdtempSync(join(tmpdir(), "ma-screens-"));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function shots(dir: string, size: [number, number], names: string[]): string[] {
  mkdirSync(dir, { recursive: true });
  return names.map((n, i) => {
    const file = join(dir, n);
    writeFileSync(file, png(size[0], size[1], [40 * (i + 1), 90, 200]));
    return file;
  });
}

describe("screens mode", () => {
  it("makes a project, copies the shots with clean names and guesses a phone", async () => {
    const root = temp();
    const files = shots(join(root, "in"), [195, 422], ["Home Screen.png", "Done!.png"]);
    const result = await buildScreens({ projectDir: join(root, "p"), files, name: "Phone" });
    expect(result.created).toBe(true);
    expect(result.device).toBe("phone");
    expect(result.reason).toMatch(/tall and narrow/);
    expect(result.screens.map((s) => s.src)).toEqual([
      "assets/screens/home-screen.png",
      "assets/screens/done.png",
    ]);
    const video = parseVideo(JSON.parse(readFileSync(join(root, "p", "video.json"), "utf8")));
    expect(video.ok).toBe(true);
    if (!video.ok) return;
    expect(video.video.scenes).toHaveLength(1);
    expect(video.video.scenes[0]?.template).toBe("screens-demo");
  });

  it("gives the scene its own length, so a demo needs no duration", async () => {
    const root = temp();
    const files = shots(join(root, "in"), [195, 422], ["a.png", "b.png"]);
    await buildScreens({ projectDir: join(root, "p"), files });
    const raw = JSON.parse(readFileSync(join(root, "p", "video.json"), "utf8"));
    raw.scenes[0].params.screens[0].hotspots = [
      { x: 0.1, y: 0.8, w: 0.8, h: 0.08, label: "Start", action: "tap" },
    ];
    const parsed = parseVideo(raw);
    if (!parsed.ok) throw new Error("invalid");
    const expanded = expandVideo(parsed.video, (p) => readFileSync(join(root, "p", p)));
    expect(expanded.diagnostics).toEqual([]);
    expect(expanded.video.scenes[0]?.duration).toBeGreaterThan(2);
  });

  it("guesses a browser for a wide shot and lets --device win", async () => {
    const root = temp();
    const files = shots(join(root, "in"), [320, 200], ["wide.png"]);
    const a = await buildScreens({ projectDir: join(root, "a"), files });
    expect(a.device).toBe("browser");
    const b = await buildScreens({ projectDir: join(root, "b"), files, device: "laptop" });
    expect(b.device).toBe("laptop");
    expect(b.reason).toMatch(/--device/);
  });

  it("adds a second scene to an existing project and warns about a different shape", async () => {
    const root = temp();
    const first = shots(join(root, "in1"), [195, 422], ["a.png"]);
    await buildScreens({ projectDir: join(root, "p"), files: first });
    const more = [
      ...shots(join(root, "in2"), [195, 422], ["b.png"]),
      ...shots(join(root, "in3"), [400, 300], ["c.png"]),
    ];
    const second = await buildScreens({ projectDir: join(root, "p"), files: more });
    expect(second.created).toBe(false);
    expect(second.scene).toBe("screens-2");
    expect(second.mismatched).toEqual(["assets/screens/c.png"]);
    const raw = JSON.parse(readFileSync(join(root, "p", "video.json"), "utf8"));
    expect(raw.scenes.map((s: { id: string }) => s.id)).toEqual(["screens", "screens-2"]);
  });

  it("says what is wrong with the input", async () => {
    const root = temp();
    await expect(buildScreens({ projectDir: root, files: [] })).rejects.toThrow(ProjectError);
    const txt = join(root, "x.txt");
    writeFileSync(txt, "hi");
    await expect(buildScreens({ projectDir: root, files: [txt] })).rejects.toThrow(
      /not a PNG, JPEG or WebP/,
    );
    await expect(
      buildScreens({ projectDir: root, files: [join(root, "missing.png")] }),
    ).rejects.toThrow(/does not exist/);
  });
});
