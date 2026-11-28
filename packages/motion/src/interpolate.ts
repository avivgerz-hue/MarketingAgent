import { formatColor, mixColors, parseColor } from "./color.js";

export type Value = number | string;

const NUMBER = /-?\d*\.?\d+(?:e[-+]?\d+)?/gi;

export const lerp = (from: number, to: number, progress: number) => from + (to - from) * progress;

/** Rounds away floating point noise so frame output is stable and compact. */
const tidy = (value: number) => Number(value.toFixed(4));

/**
 * Interpolates two values of the same shape:
 * numbers, colours (in OKLab), or strings with matching text around their numbers,
 * such as "blur(8px)" to "blur(0px)" or "inset(0% 100% 0% 0%)" to "inset(0% 0% 0% 0%)".
 */
export function interpolate(from: Value, to: Value, progress: number): Value {
  if (typeof from === "number" && typeof to === "number") return tidy(lerp(from, to, progress));
  const a = String(from);
  const b = String(to);

  const colorA = parseColor(a);
  const colorB = parseColor(b);
  if (colorA && colorB) return formatColor(mixColors(colorA, colorB, progress));

  const numbersA = a.match(NUMBER);
  const numbersB = b.match(NUMBER);
  const skeletonA = a.replace(NUMBER, "#");
  const skeletonB = b.replace(NUMBER, "#");
  if (numbersA && numbersB && skeletonA === skeletonB && numbersA.length === numbersB.length) {
    let index = 0;
    return skeletonA.replace(/#/g, () => {
      const n = tidy(lerp(Number(numbersA[index]), Number(numbersB[index]), progress));
      index += 1;
      return String(n);
    });
  }
  // Values that cannot be blended switch at the halfway point.
  return progress < 0.5 ? a : b;
}
