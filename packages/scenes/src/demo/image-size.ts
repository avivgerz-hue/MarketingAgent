/** The pixel size of a PNG, JPEG or WebP, read from its header. Returns undefined for anything else. */
export function imageSize(bytes: Uint8Array): { width: number; height: number } | undefined {
  const b = bytes;
  // PNG: 8 byte signature, then IHDR with width and height as big endian 32 bit numbers.
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    return { width: dv.getUint32(16), height: dv.getUint32(20) };
  }
  // JPEG: walk the segments until a start of frame marker.
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) {
        i += 1;
        continue;
      }
      const marker = b[i + 1] as number;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { height: dv.getUint16(i + 5), width: dv.getUint16(i + 7) };
      }
      i += 2 + dv.getUint16(i + 2);
    }
    return undefined;
  }
  // WebP: RIFF container, VP8, VP8L or VP8X.
  if (b.length > 30 && b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45) {
    const kind = String.fromCharCode(
      b[12] as number,
      b[13] as number,
      b[14] as number,
      b[15] as number,
    );
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const at = (i: number) => b[i] ?? 0;
    if (kind === "VP8X")
      return {
        width: 1 + (at(24) | (at(25) << 8) | (at(26) << 16)),
        height: 1 + (at(27) | (at(28) << 8) | (at(29) << 16)),
      };
    if (kind === "VP8L") {
      const v = dv.getUint32(21, true);
      return { width: (v & 0x3fff) + 1, height: ((v >> 14) & 0x3fff) + 1 };
    }
    if (kind === "VP8 ")
      return { width: dv.getUint16(26, true) & 0x3fff, height: dv.getUint16(28, true) & 0x3fff };
  }
  return undefined;
}

export type DeviceGuess = "phone" | "tablet" | "browser" | "laptop";

/**
 * Which device a screenshot came from, by its shape. Tall and narrow is a phone, near square or
 * a little wider than tall is a tablet, 16:10 and 16:9 are a desktop browser window or a laptop.
 */
export function guessDevice(width: number, height: number): { kind: DeviceGuess; reason: string } {
  const ratio = width / height;
  const shape = `${width}x${height} (${ratio.toFixed(2)} wide over tall)`;
  if (ratio < 0.62)
    return { kind: "phone", reason: `${shape} is tall and narrow, like a phone held upright` };
  if (ratio < 1.05)
    return { kind: "tablet", reason: `${shape} is close to square, like a tablet held upright` };
  if (ratio < 1.45)
    return { kind: "tablet", reason: `${shape} is a 4:3 shape, like a tablet held sideways` };
  if (ratio < 1.7)
    return { kind: "browser", reason: `${shape} is a 16:10 shape, like a browser window` };
  if (ratio < 2.2)
    return {
      kind: "browser",
      reason: `${shape} is wide, like a browser window on a desktop monitor`,
    };
  return { kind: "browser", reason: `${shape} is very wide, shown in a browser frame` };
}
