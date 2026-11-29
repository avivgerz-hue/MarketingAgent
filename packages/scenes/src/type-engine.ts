import type { Aspect, Role, StylePack } from "@marketingagent/schema";
import { type FontFile, findFont, findNearestFont } from "./fonts.js";

/**
 * The type engine's rules that are not about measuring: how tracking tightens as type gets
 * bigger, and how big each role is on each aspect ratio. Taste lives here as numbers.
 */

/** Sizes, in design pixels at a 1080 short side, between which display tightening ramps in. */
const OPTICAL_FROM = 96;
const OPTICAL_TO = 240;

/**
 * Optical tracking: large type looks loose at the same spacing as small type, so tracking
 * tightens with size. Returns the extra tracking in em, zero or negative.
 */
export function opticalTracking(designSizePx: number, amountEm: number): number {
  const t = Math.min(1, Math.max(0, (designSizePx - OPTICAL_FROM) / (OPTICAL_TO - OPTICAL_FROM)));
  // Ease in so the first sizes above the threshold barely change and the biggest get the full amount.
  const tightening = amountEm * t * t * (3 - 2 * t);
  return tightening === 0 ? 0 : -tightening;
}

/** The size multiplier a pack asks for on this aspect ratio. */
export function aspectScale(pack: StylePack, aspect: Aspect): number {
  return pack.scale[aspect];
}

export interface RoleType {
  font: FontFile;
  /** Pixel size on this canvas, before any layer scale. */
  sizePx: number;
  /** Tracking in em, with optical tightening applied. */
  trackingEm: number;
  leading: number;
  upper: boolean;
}

/**
 * Everything a text layer needs to know about a role in a pack on a canvas: the exact font
 * (weight and variable axes), the size with the aspect scale, tracking tightened for display
 * sizes, leading and case.
 */
export function roleType(
  style: StylePack,
  role: Role,
  canvas: { aspect: Aspect; unit: number },
  overrides: {
    slot?: "display" | "text" | "accent" | undefined;
    weight?: number | undefined;
    scale?: number | undefined;
    tracking?: number | undefined;
    leading?: number | undefined;
  } = {},
): RoleType {
  const spec = style.type[role];
  const slot = style.fonts[overrides.slot ?? spec.font];
  const axes = { ...slot.axes, ...spec.axes };
  const pick = overrides.weight === undefined ? findFont : findNearestFont;
  const font = pick(
    slot.family,
    overrides.weight ?? slot.weight,
    Object.keys(axes).length ? axes : undefined,
  );
  const designSize = spec.size * aspectScale(style, canvas.aspect) * (overrides.scale ?? 1);
  const tracking =
    overrides.tracking ??
    spec.tracking + opticalTracking(designSize, style.typography.opticalTracking);
  return {
    font,
    sizePx: designSize * canvas.unit,
    trackingEm: tracking,
    leading: overrides.leading ?? spec.leading,
    upper: spec.case === "upper",
  };
}
