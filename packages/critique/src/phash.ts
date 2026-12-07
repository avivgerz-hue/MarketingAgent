import { type Image, lumaOf } from "./frames.js";

/**
 * A perceptual hash of a picture: it changes when the picture looks different and stays put when
 * only compression noise or a one pixel shift changes. 64 bits, written as 16 hex digits.
 * `dhash` compares each cell of a 9 by 8 grid with its right hand neighbour (a bit is set only when
 * the left cell is clearly brighter, so flat areas do not flip on noise), so it follows the layout
 * and the shape of what is on screen rather than exact colors.
 */
export function dhash(image: Image): string {
  const luma = lumaOf(image);
  const cols = 9;
  const rows = 8;
  const cell: number[] = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x0 = Math.floor((c * image.width) / cols);
      const x1 = Math.max(x0 + 1, Math.floor(((c + 1) * image.width) / cols));
      const y0 = Math.floor((r * image.height) / rows);
      const y1 = Math.max(y0 + 1, Math.floor(((r + 1) * image.height) / rows));
      let sum = 0;
      let n = 0;
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          sum += luma[y * image.width + x] as number;
          n += 1;
        }
      }
      cell.push(sum / n);
    }
  }
  let bits = 0n;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols - 1; c += 1) {
      bits =
        (bits << 1n) |
        ((cell[r * cols + c] as number) > (cell[r * cols + c + 1] as number) + 0.012 ? 1n : 0n);
    }
  }
  return bits.toString(16).padStart(16, "0");
}

/** The number of differing bits between two hashes, 0 to 64. */
export function hamming(a: string, b: string): number {
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let count = 0;
  while (x > 0n) {
    count += Number(x & 1n);
    x >>= 1n;
  }
  return count;
}

/**
 * Colors the dhash cannot see (a changed accent, a darker ground) are caught by a coarse color
 * signature: the mean color of a 4 by 4 grid, quantized to 16 levels per channel.
 */
export function colorSignature(image: Image): string {
  if (image.channels !== 3) return "";
  const out: string[] = [];
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      const x0 = Math.floor((c * image.width) / 4);
      const x1 = Math.floor(((c + 1) * image.width) / 4);
      const y0 = Math.floor((r * image.height) / 4);
      const y1 = Math.floor(((r + 1) * image.height) / 4);
      const sum = [0, 0, 0];
      let n = 0;
      for (let y = y0; y < y1; y += 2) {
        for (let x = x0; x < x1; x += 2) {
          for (let k = 0; k < 3; k += 1)
            sum[k] = (sum[k] as number) + (image.data[(y * image.width + x) * 3 + k] as number);
          n += 1;
        }
      }
      out.push(sum.map((v) => Math.min(15, Math.floor(v / n / 16)).toString(16)).join(""));
    }
  }
  return out.join("");
}

/** How far apart two color signatures are: the largest difference in any channel, in sixteenths. */
export function colorDistance(a: string, b: string): number {
  let worst = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    worst = Math.max(
      worst,
      Math.abs(Number.parseInt(a[i] as string, 16) - Number.parseInt(b[i] as string, 16)),
    );
  }
  return worst;
}
