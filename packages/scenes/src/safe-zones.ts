import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { Rect } from "./types.js";

const ZoneSchema = z
  .object({
    id: z.string(),
    label: z.string(),
    x: z.number(),
    y: z.number(),
    w: z.number().positive(),
    h: z.number().positive(),
  })
  .strict();
const FileSchema = z
  .object({
    version: z.literal(1),
    canvas: z.object({ width: z.number(), height: z.number() }).strict(),
    note: z.string(),
    platforms: z.record(
      z.string(),
      z.object({ name: z.string(), zones: z.array(ZoneSchema).min(1) }).strict(),
    ),
  })
  .strict();
export type SafeZoneFile = z.infer<typeof FileSchema>;
export type SafeZone = z.infer<typeof ZoneSchema>;

let cache: SafeZoneFile | undefined;

/** The platform interface masks, stored as data in data/safe-zones.json. */
export function safeZones(): SafeZoneFile {
  cache ??= FileSchema.parse(
    JSON.parse(
      readFileSync(
        fileURLToPath(new URL("../../../data/safe-zones.json", import.meta.url)),
        "utf8",
      ),
    ),
  );
  return cache;
}

export function listPlatforms(): string[] {
  return Object.keys(safeZones().platforms);
}

/** Zones that a rectangle (in canvas pixels of a 9:16 frame) covers by more than a sliver. */
export function zonesHit(
  ink: Rect,
  canvasWidth: number,
  canvasHeight: number,
  platform: string,
): SafeZone[] {
  const data = safeZones();
  const zones = data.platforms[platform]?.zones ?? [];
  const sx = data.canvas.width / canvasWidth;
  const sy = data.canvas.height / canvasHeight;
  const box = { x: ink.x * sx, y: ink.y * sy, w: ink.w * sx, h: ink.h * sy };
  const area = box.w * box.h;
  if (area <= 0) return [];
  return zones.filter((z) => {
    const w = Math.min(box.x + box.w, z.x + z.w) - Math.max(box.x, z.x);
    const h = Math.min(box.y + box.h, z.y + z.h) - Math.max(box.y, z.y);
    return w > 0 && h > 0 && (w * h) / area > 0.04;
  });
}
