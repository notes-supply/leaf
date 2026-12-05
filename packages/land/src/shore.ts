/**
 * Where a lake's water's edge lies about a place in or beside the lake, as the world and every page
 * work it out (`Land`, and `Waters.still` for where a river's mouth must reach).
 */
import { lakeEdgeSlope, lakeHold, lakeLine, shoreAside } from "./cover.ts";
import type { Fields } from "./fields.ts";
import { apart, ramp } from "./noise.ts";
import { detailSlope } from "./relief.ts";
import type { LakeNear } from "./waters.ts";

/** For `shoreOf`: two slopes. */
export interface ShoreRoom {
  readonly fall: { gx: number; gy: number };
  readonly edge: { gx: number; gy: number };
}

export const shoreRoom = (): ShoreRoom => ({ fall: { gx: 0, gy: 0 }, edge: { gx: 0, gy: 0 } });

/**
 * Where a lake's water's edge lies about a place in or beside the lake (`lake`, holding it `hold`
 * firmly, more than 0), its smooth height `sm` known: how much higher the place is taken to be when
 * the lake's water is looked for (`shoreAside`, by how the smooth height and the hold fall there), and
 * how far above the water's edge it then lies, in tiles (below 0 in the lake's own water), into
 * `out`. The world and every page work a lake's edge out by this alone.
 */
export function shoreOf(
  fields: Fields,
  lake: LakeNear,
  x: number,
  y: number,
  sm: number,
  hold: number,
  seed: number,
  room: ShoreRoom,
  out: { aside: number; above: number },
): void {
  const { fall, edge } = room;
  fields.slope(x, y, fall);
  lakeHold(lake, x, y, seed, edge);
  lakeEdgeSlope(lake, fall.gx, fall.gy, hold, edge.gx, edge.gy, edge);
  const steep = Math.sqrt(edge.gx * edge.gx + edge.gy * edge.gy);
  const line = sm - lakeLine(lake, hold);
  const far = steep > 0 ? Math.abs(line) / steep : Number.POSITIVE_INFINITY;
  // The wave is the edge's alone: it fades out from 6 to 20 tiles off the edge, where the water's depth or the land's rise is the lake's own.
  out.aside = far >= 20 ? 0 : shoreAside(x, y, edge.gx, edge.gy, seed) * (1 - ramp(far, 6, 20));
  const above = line + out.aside;
  out.above = steep > 0 ? above / steep : above > 0 ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
}

/** Whether still water whose edge rises the way `gx`, `gy` (toward the land) lies across a place from a river it lies the way `nx`, `ny` from, or ahead of it: not well on the river's own side. */
export function stillAcross(gx: number, gy: number, nx: number, ny: number): boolean {
  const steep = apart(gx, gy);
  return steep > 0 && (gx * nx + gy * ny) / steep < 0.3;
}

/**
 * How far above the sea's water's edge a place is, in tiles, by its height before any river carves
 * it (`h`, smooth height `sm`, its lake's share `inside`) and how that falls there; as far as wanted
 * where the sea does not lie across the place from its river `river` (a unit step `nx`, `ny` out from
 * it) or ahead of it (`stillAcross`).
 */
export function seaAbove(
  fields: Fields,
  x: number,
  y: number,
  h: number,
  sm: number,
  inside: number,
  river: { readonly nx: number; readonly ny: number },
  seed: number,
  room: ShoreRoom,
): number {
  const { fall, edge } = room;
  fields.slope(x, y, fall);
  detailSlope(x, y, sm, seed, edge);
  const calm = 1 - 0.85 * inside;
  const [gx, gy] = [fall.gx + edge.gx * calm, fall.gy + edge.gy * calm];
  return stillAcross(gx, gy, river.nx, river.ny) ? h / apart(gx, gy) : Number.POSITIVE_INFINITY;
}
