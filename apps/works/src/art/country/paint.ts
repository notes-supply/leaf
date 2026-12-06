/**
 * A box of the country's ground painted as numbers (`painted`): its tiles read into a patch once
 * (`patch.ts`), each pixel worked out from them (`pixels.ts`), a row a step, and what lies flat laid
 * over them (`dressing.ts`, `pix.ts`): pebbles, flowers, heather, lilies, rocks, lumps of clay.
 * Every pixel is a pure function of its place in the country, so a box painted alone is the same,
 * to the pixel, as that box cut from a larger painting (`country.test.ts`). A flat thing is laid
 * from a tile within two of the box, and the tiles are visited row by row from the north-west
 * whatever the box, so where two overlap the same one is on top in every box.
 */

import { LAND_CHUNK, type Region } from "@sequoia-leaf/land";

import { growthAt, growthSpot, heathOn, lyingAt, lyingSpot, overGate } from "./dressing.ts";
import { BORDER, Patch } from "./patch.ts";
import { FLAT, lay } from "./pix.ts";
import { Pixels } from "./pixels.ts";

/** A flat thing reaches less than this many tiles past its own tile. */
const FLAT_REACH = 2;

/** The tiles a box of the country's pixels is painted from: its own and `BORDER` more each way, first and last. */
function tilesOf(x: number, y: number, w: number, h: number): { tx0: number; ty0: number; tx1: number; ty1: number } {
  return {
    tx0: Math.floor(x / 16) - BORDER,
    ty0: Math.floor(y / 16) - BORDER,
    tx1: Math.floor((x + w - 1) / 16) + BORDER,
    ty1: Math.floor((y + h - 1) / 16) + BORDER,
  };
}

/** The patch a box of the country's pixels is painted from. */
export function patchOf(region: Region, x: number, y: number, w: number, h: number): Patch {
  const t = tilesOf(x, y, w, h);
  return new Patch(region.land, region.layout, t.tx0, t.ty0, t.tx1 - t.tx0 + 1, t.ty1 - t.ty0 + 1);
}

/**
 * Paints the box of the country's pixels at (`x`, `y`), `w` by `h`, into `out` (row by row, packed
 * as `pack` packs a colour), a step at a time: each of the land's chunks the patch reads, the patch,
 * then a row of pixels a step, then a row of tiles' flat things a step.
 */
export function* painted(
  region: Region,
  x: number,
  y: number,
  w: number,
  h: number,
  out: Uint32Array,
): Generator<void, void, undefined> {
  // The land makes a chunk of its tiles the first time one is read, in one go (up to about 12 ms):
  // each is asked for in a step of its own, so no step makes more than one.
  const t = tilesOf(x, y, w, h);
  for (let cy = Math.floor(t.ty0 / LAND_CHUNK); cy <= Math.floor(t.ty1 / LAND_CHUNK); cy++)
    for (let cx = Math.floor(t.tx0 / LAND_CHUNK); cx <= Math.floor(t.tx1 / LAND_CHUNK); cx++, yield)
      region.land.chunk(cx, cy);
  const p = patchOf(region, x, y, w, h);
  const pixels = new Pixels(p);
  yield;
  for (let row = 0; row < h; row++, yield) pixels.row(out, row * w, x, y + row, w);
  const tx0 = Math.floor(x / 16) - FLAT_REACH;
  const tx1 = Math.floor((x + w - 1) / 16) + FLAT_REACH;
  for (let ty = Math.floor(y / 16) - FLAT_REACH; ty <= Math.floor((y + h - 1) / 16) + FLAT_REACH; ty++, yield)
    for (let tx = tx0; tx <= tx1; tx++) {
      const lies = lyingAt(p, tx, ty);
      const lying = lies && FLAT[lies.list][lies.n];
      if (lying) {
        const [sx, sy] = lyingSpot(tx, ty);
        lay(out, w, h, lying, tx * 16 + sx - x, ty * 16 + sy - y);
      }
      // Heather grows where undergrowth would, but lies low: it is painted with the ground.
      const grows = heathOn(p, tx, ty) && !overGate(p, tx, ty) ? growthAt(p, tx, ty) : null;
      const heather = grows?.list === "heather" && FLAT.heather[grows.n];
      if (!heather) continue;
      const [sx, sy] = growthSpot(tx, ty);
      lay(out, w, h, heather, tx * 16 + sx - x, ty * 16 + sy - y);
    }
}

/** The same, all at once. */
export function paintAll(region: Region, x: number, y: number, w: number, h: number, out: Uint32Array): void {
  const steps = painted(region, x, y, w, h, out);
  while (!steps.next().done);
}
