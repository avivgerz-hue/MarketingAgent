import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { compileFilm, hasErrors } from "@marketingagent/compiler";
import { parseVideo } from "@marketingagent/schema";
import { afterEach, describe, expect, it } from "vitest";
import { buildLogo, ProjectError } from "../src/index.js";

const logos = fileURLToPath(new URL("../../../examples/logos/", import.meta.url));
const NAMES = ["orbit", "pulse", "bloom", "stack", "kite", "leaf", "wave", "gear", "ripple"];

const dirs: string[] = [];
function temp(): string {
  const d = mkdtempSync(join(tmpdir(), "ma-logo-"));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** A small valid RGB PNG with a coloured disc, so it is a real bitmap logo. */
function png(size: number): Buffer {
  const table = new Uint32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = (table[(c ^ b) & 0xff] as number) ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rows: Buffer[] = [];
  for (let y = 0; y < size; y++) {
    const row = [0];
    for (let x = 0; x < size; x++) {
      const inside = (x - size / 2) ** 2 + (y - size / 2) ** 2 < (size * 0.4) ** 2;
      row.push(...(inside ? [220, 60, 90] : [255, 255, 255]));
    }
    rows.push(Buffer.from(row));
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function compiles(dir: string): void {
  const parsed = parseVideo(JSON.parse(readFileSync(join(dir, "video.json"), "utf8")));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
  for (const aspect of ["16:9", "9:16"] as const) {
    const film = compileFilm({
      video: parsed.video,
      aspect,
      shortSide: 360,
      fps: 15,
      readAsset: (p) => readFileSync(join(dir, p)),
    });
    expect(
      film.diagnostics.filter((d) => d.severity === "error"),
      aspect,
    ).toEqual([]);
    expect(hasErrors(film.diagnostics)).toBe(false);
  }
}

describe("buildLogo", () => {
  for (const name of NAMES) {
    it(`makes a sting and an outro for ${name}.svg that compile in both frames`, async () => {
      const dir = join(temp(), "p");
      const result = await buildLogo({ projectDir: dir, file: `${logos}${name}.svg` });
      expect(result.created).toBe(true);
      expect(result.analysis.kind).toBe("vector");
      expect(result.scenes).toEqual(["logo-sting", "logo-outro"]);
      expect(result.hit).toBeGreaterThan(0.9);
      const raw = JSON.parse(readFileSync(join(dir, "video.json"), "utf8"));
      expect(raw.markers.hits.logo).toBe(result.hit);
      expect(raw.scenes[0].params.style).toBe(result.style);
      compiles(dir);
    });
  }

  it("can force every reveal on a vector logo", async () => {
    for (const style of ["stroke", "assemble", "mask", "morph", "sweep"] as const) {
      const dir = join(temp(), "p");
      const result = await buildLogo({
        projectDir: dir,
        file: `${logos}kite.svg`,
        style,
        outro: 0,
      });
      expect(result.style).toBe(style);
      expect(result.reason).toMatch(/--style/);
      expect(result.scenes).toEqual(["logo-sting"]);
      compiles(dir);
    }
  });

  it("keeps the colors of a multicolor file", async () => {
    const dir = join(temp(), "p");
    await buildLogo({ projectDir: dir, file: `${logos}bloom.svg` });
    const raw = JSON.parse(readFileSync(join(dir, "video.json"), "utf8"));
    expect(raw.scenes[0].params.colors).toBe("file");
  });

  it("gives a bitmap only the mask or sweep reveal and refuses tracing", async () => {
    const root = temp();
    const file = join(root, "Mark Logo.png");
    writeFileSync(file, png(64));
    const dir = join(root, "p");
    const result = await buildLogo({ projectDir: dir, file });
    expect(result.analysis.kind).toBe("raster");
    expect(["mask", "sweep"]).toContain(result.style);
    expect(result.file).toBe("assets/brand/mark-logo.png");
    compiles(dir);
    await expect(buildLogo({ projectDir: join(root, "q"), file, style: "stroke" })).rejects.toThrow(
      /bitmap logo can only use/,
    );
  });

  it("makes a wordmark when there is no file, and appends to an existing film", async () => {
    const dir = join(temp(), "p");
    const first = await buildLogo({ projectDir: dir, text: "Bloop", sting: 3, outro: 0 });
    expect(first.analysis.kind).toBe("wordmark");
    const again = await buildLogo({ projectDir: dir, text: "Bloop", sting: 0, outro: 2 });
    expect(again.created).toBe(false);
    const raw = JSON.parse(readFileSync(join(dir, "video.json"), "utf8"));
    expect(raw.scenes.map((s: { id: string }) => s.id)).toEqual(["logo-sting", "logo-outro"]);
    compiles(dir);
  });

  it("says what is wrong", async () => {
    const root = temp();
    await expect(buildLogo({ projectDir: root })).rejects.toThrow(ProjectError);
    await expect(buildLogo({ projectDir: root, file: join(root, "none.svg") })).rejects.toThrow(
      /does not exist/,
    );
    const txt = join(root, "x.txt");
    writeFileSync(txt, "hi");
    await expect(buildLogo({ projectDir: root, file: txt })).rejects.toThrow(/not an SVG/);
    const empty = join(root, "empty.svg");
    writeFileSync(empty, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>');
    await expect(buildLogo({ projectDir: root, file: empty })).rejects.toThrow(/no shapes/);
  });
});
