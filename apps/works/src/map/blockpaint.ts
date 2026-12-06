/**
 * A block of the land's own tiles as pixels: `TILE_BLOCK` tiles a side at `k` pixels a tile, each tile a
 * cell of its ground read with the four round it (`looks.ts`), with what stands on it (`stands.ts`), the
 * way it is on (`ways.ts`) and what crosses water there (`crossings.ts`). Of the land alone and no page:
 * made on the page or in its land worker (`land.worker.ts`) alike.
 */
import { SEED } from "@sequoia-leaf/country/ground";
import { type Land, LAND_CHUNK } from "@sequoia-leaf/land";

import { coverOf } from "../art/country/looks.ts";
import { CROSS, CROSS_REACH, crossingsIn, kindsIn } from "./crossings.ts";
import type { Line } from "./lines.ts";
import { type TileAt, tilePixel } from "./looks.ts";
import { STAND } from "./stands.ts";
import { waysIn } from "./ways.ts";
import type { Bounds } from "./zoom.ts";

/** Tiles along a side of a block: a chunk of the land. */
export const TILE_BLOCK = LAND_CHUNK;
/** What of the land a map draws from: its grounds, by chunk, and each tile's more (a crossing's kind). */
export type MapLand = Pick<Land, "at" | "chunk" | "more">;
/** What stands on each tile of a box of tiles (`stands.ts`), row by row. */
export type Stands = (tx0: number, ty0: number, w: number, h: number) => Uint8Array;
/** The roads and lanes that pass near a box of tiles (`ways.ts`). */
export type Ways = (box: Bounds) => readonly Line[];

/** What a block is drawn from: the land, its towns' squares (setts), what stands, and the ways. */
export interface BlockLand {
  readonly land: MapLand;
  readonly square: (x: number, y: number) => boolean;
  readonly stands: Stands;
  readonly ways: Ways;
}

/** The ground of a road or lane, as the land has it, and water's. */
const ROAD = SEED.road;
const WET: ReadonlySet<number> = new Set([SEED.water, SEED.shallows]);

/** A tile's cell and the four round it, as read for a block whose corner tile is (`x0`, `y0`). */
function tilesOf(b: BlockLand, x0: number, y0: number): (i: number, j: number, tx: number, ty: number) => TileAt {
  const side = TILE_BLOCK + 2;
  const grounds = new Uint8Array(side * side);
  for (let j = 0; j < side; j++)
    for (let i = 0; i < side; i++) grounds[j * side + i] = b.land.at(x0 + i - 1, y0 + j - 1);
  const at = (i: number, j: number): number => grounds[(j + 1) * side + i + 1] ?? 0;
  const stood = b.stands(x0 - 1, y0 - 1, side, side);
  const st = (i: number, j: number): number => stood[(j + 1) * side + i + 1] ?? 0;
  const trunk = (i: number, j: number): number => (st(i, j) === STAND.trunk ? 1 : 0);
  const box = { x0: x0 - 1, y0: y0 - 1, x1: x0 - 1 + side, y1: y0 - 1 + side };
  const laid = waysIn(b.ways(box), box.x0, box.y0, side, side);
  const wayAt = (i: number, j: number): number => laid[(j + 1) * side + i + 1] ?? 0;
  // A line of the plan over water the land laid no crossing on is water there, as near: on no way.
  const onWay = (i: number, j: number): number =>
    (wayAt(i, j) > 0 && !WET.has(at(i, j))) || at(i, j) === ROAD ? 1 : 0;
  const R = CROSS_REACH;
  const W = TILE_BLOCK + 2 * R;
  const kinds = kindsIn(b.land, x0 - R, y0 - R, W, W);
  const crossings = crossingsIn(b.land, x0 - R, y0 - R, W, W, kinds);
  // A meadow's cover (`COVER`), which its flowers go by.
  const cover = (i: number, j: number): number =>
    at(i, j) === SEED.grass ? coverOf(kinds[(j + R) * W + i + R] ?? 0) : 0;
  return (i, j, tx, ty) => ({
    ground: at(i, j),
    n: at(i, j - 1),
    e: at(i + 1, j),
    s: at(i, j + 1),
    w: at(i - 1, j),
    square: b.square(tx, ty),
    cover: cover(i, j),
    crossing: crossings.at(i + R, j + R),
    across: crossings.at(i + R, j + R) !== CROSS.none && crossings.across(i + R, j + R),
    stand: st(i, j),
    way: wayAt(i, j),
    ways: onWay(i, j - 1) | (onWay(i + 1, j) << 1) | (onWay(i, j + 1) << 2) | (onWay(i - 1, j) << 3),
    trunks:
      trunk(i, j) | (trunk(i, j - 1) << 1) | (trunk(i + 1, j) << 2) | (trunk(i, j + 1) << 3) | (trunk(i - 1, j) << 4),
  });
}

/** The block whose corner tile is (`x0`, `y0`) at `k` pixels a tile, as packed pixels row by row (`TILE_BLOCK * k` a side). */
export function blockPixels(b: BlockLand, x0: number, y0: number, k: number): Uint32Array<ArrayBuffer> {
  const tile = tilesOf(b, x0, y0);
  const px = TILE_BLOCK * k;
  const out = new Uint32Array(px * px);
  for (let j = 0; j < TILE_BLOCK; j++)
    for (let i = 0; i < TILE_BLOCK; i++) {
      const [tx, ty] = [x0 + i, y0 + j];
      const t = tile(i, j, tx, ty);
      for (let v = 0; v < k; v++)
        for (let u = 0; u < k; u++) out[(j * k + v) * px + i * k + u] = tilePixel(t, tx, ty, u, v, k);
    }
  return out;
}
