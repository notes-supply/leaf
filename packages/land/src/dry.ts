/**
 * Whether a stretch of the land is dry ground, for the roads and the lanes (`roads.ts`, `lanes.ts`):
 * surely, by what bounds the land, cheaply (`surelyDry`); or tile by tile, where that cannot say
 * (`dryAlong`). And what is sure of a box of it (`surelyIn`, `surelySea`), for the cuts of the
 * country's parcels (`held.ts`).
 */
import { BANK_OUT_MOST, P } from "./cover.ts";
import { FACE_SLOPE } from "./faces.ts";
import { LATTICE } from "./fields.ts";
import type { Land } from "./land.ts";
import { fromLine } from "./lines.ts";
import { outAtSea } from "./relief.ts";
import { GAP_LEAST } from "./span.ts";

/** How high the smooth height is, at least, where the sea's water surely cannot stand: higher than the ground's small rise and fall can take it down. */
const SEA_SURE = 0.03;

/** The tiles whose middles lie within `half` tiles of the stretch from `ax`, `ay` to `bx`, `by`. */
export function* tilesNear(ax: number, ay: number, bx: number, by: number, half: number): Generator<[number, number]> {
  const [x0, y0] = [Math.floor(Math.min(ax, bx) - half), Math.floor(Math.min(ay, by) - half)];
  const [x1, y1] = [Math.ceil(Math.max(ax, bx) + half), Math.ceil(Math.max(ay, by) + half)];
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) if (fromLine(x, y, ax, ay, bx, by) <= half) yield [x, y];
}

/**
 * Whether every tile within `half` tiles of the stretch from `ax`, `ay` to `bx`, `by` is surely dry
 * land and no rock face, judged by what bounds the land and not tile by tile: no lake's squares near,
 * the smooth height everywhere above where the sea's water can stand (`SEA_SURE`), its slope nowhere
 * steep enough for a rock face, and no river's channel within its banks' furthest reach
 * (`Waters.clearOf`). Cheap; where it cannot say, `dryAlong` reads the tiles.
 */
export function surelyDry(land: Land, ax: number, ay: number, bx: number, by: number, half: number): boolean {
  const reach = half + 1;
  const [x0, y0] = [Math.floor(Math.min(ax, bx) - reach), Math.floor(Math.min(ay, by) - reach)];
  const [x1, y1] = [Math.ceil(Math.max(ax, bx) + reach), Math.ceil(Math.max(ay, by) + reach)];
  if (land.waters.lakeNear(x0, y0, x1 + 1, y1 + 1)) return false;
  const b = { least: 0, steepest: 0 };
  land.bounds(x0, y0, x1, y1, b);
  if (b.least < SEA_SURE || b.steepest >= FACE_SLOPE) return false;
  return land.waters.clearOf(ax, ay, bx, by, reach + Math.max(BANK_OUT_MOST, GAP_LEAST));
}

/** What `surelyIn` says of a box of tiles: nothing; that no water stands on any of them, though a rock face may; or that every one is dry land and no rock face. */
export const SURELY = { nothing: 0, noWater: 1, dry: 2 } as const;

/**
 * What is sure of every tile of a box (`x0`, `y0` to `x1`, `y1`, both in it), judged as `surelyDry`
 * judges a stretch, by what bounds the land and not tile by tile (`SURELY`). No water: no lake's
 * squares near, the smooth height above where the sea's water can stand (over the box and the tile
 * round it, which a tile is read with), and no river's channel within its banks' furthest reach of
 * any tile (`Waters.clearOfBox`). Dry land and no rock face: that, and the smooth height nowhere
 * steep enough for a rock face.
 */
export function surelyIn(land: Land, x0: number, y0: number, x1: number, y1: number): number {
  const [ax, ay, bx, by] = [x0 - 1, y0 - 1, x1 + 1, y1 + 1];
  if (land.waters.lakeNear(ax, ay, bx + 1, by + 1)) return SURELY.nothing;
  const b = { least: 0, steepest: 0 };
  land.bounds(ax, ay, bx, by, b);
  if (b.least < SEA_SURE) return SURELY.nothing;
  if (!land.waters.clearOfBox(x0, y0, x1 - x0 + 1, y1 - y0 + 1, 1 + Math.max(BANK_OUT_MOST, GAP_LEAST)))
    return SURELY.nothing;
  return b.steepest < FACE_SLOPE ? SURELY.dry : SURELY.noWater;
}

/**
 * Whether every tile of a box (`x0`, `y0` to `x1`, `y1`, both in it) is surely the open sea's
 * water, judged by the coast's line and not tile by tile (`outAtSea`): the box, the tile round it
 * and the lattice's points round those lie so far out at sea that the land's smooth height is the
 * broad height alone and well below the sea (`SEA_UNDER`, more than the ground's small rise and
 * fall can raise it), with no lake's or raised hollow's squares near and no river within its
 * valley's reach, which could raise ground out of the sea. Cheap, and never wrong where it says
 * yes. Whatever is laid there, a tile of it is water or a bridge: nothing a parcel may hold.
 */
export function surelySea(land: Land, x0: number, y0: number, x1: number, y1: number): boolean {
  const m = LATTICE + 1;
  const [ax, ay, bx, by] = [x0 - m, y0 - m, x1 + m, y1 + m];
  if (!outAtSea(ax, ay, bx, by, land.seed)) return false;
  if (land.waters.lakeNear(ax, ay, bx + 1, by + 1) || land.waters.raisedNear(ax, ay, bx + 1, by + 1)) return false;
  return !land.waters.riverNear(ax, ay, bx - ax + 1, by - ay + 1);
}

/** Whether every tile within `half` tiles of the stretch from `ax`, `ay` to `bx`, `by` is dry land and no rock face, read tile by tile (`Land.part`): what `surelyDry` cannot say. */
export function dryAlong(land: Land, ax: number, ay: number, bx: number, by: number, half: number): boolean {
  for (const [x, y] of tilesNear(ax, ay, bx, by, half)) {
    const part = land.part(x, y);
    if (part === P.water || part === P.shallows || part === P.face) return false;
  }
  return true;
}
