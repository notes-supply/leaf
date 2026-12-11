/**
 * What stands on the country's land in a box of it, as a list of plain values for a view to draw
 * among its own standing things, far to near by their feet, as the yard's redwoods are drawn: trees
 * where the land says a trunk stands, undergrowth, reeds, boulders and fallen trunks by the land's
 * dressing (`dressing.ts`), and each town's things (`TOWN` and `SMALL_TOWN` in the land: hall,
 * houses, sheds, the well, lamps, crates, the signpost) with its notice board; and the lights of the
 * lamps and windows among them, for the Works' own lamp light (`lamplight.ts`). Each thing's picture
 * is its list's, drawn by code (`sprites.ts`); a town's gnomes are its people's, not the land's.
 */

import { lightsOf, type Prop, type Region } from "@sequoia-leaf/land";

import type { Box } from "../../ground-source.ts";
import type { Light } from "../../lamplight.ts";
import { fallenOn, growthAt, growthSpot, lyingSpot, overGate, treeAt, trunkOn } from "./dressing.ts";
import type { Growth, Trees } from "./dressing.ts";
import { Patch } from "./patch.ts";

/** The lists of what stands: trees, what grows, a fallen trunk, a town's things and its notice board. */
export type StandList =
  | Trees
  | Exclude<Growth, "heather">
  | "fallen"
  | Exclude<Prop["is"], "gnome">
  | "board"
  | "stall"
  | "cart"
  | "bench"
  | "trough";

/** A thing that stands: its list, which of it, and its foot in the country's pixels. */
export interface Stand {
  readonly list: StandList;
  readonly n: number;
  readonly x: number;
  readonly y: number;
}

/** What stands in a box, and the lights among it, in the country's pixels. */
export interface Standing {
  readonly things: readonly Stand[];
  readonly lights: readonly Light[];
}

/** How far past a box each way, in pixels. */
interface Reach {
  readonly side: number;
  readonly above: number;
  readonly below: number;
}

/** How far past a box a thing's foot may be and its picture still reach into it: the largest picture is the hall, 66 by 98. */
const REACH: Reach = { side: 34, above: 16, below: 100 };

/** Where a town's notice board stands: at the foot of its square's west side (Outworks' `boardOf`). */
const boardAt = (t: { x: number; y: number; square: readonly [number, number] }): { x: number; y: number } => ({
  x: (t.x - t.square[0] + 3) * 16 + 8,
  y: (t.y + t.square[1] - 2) * 16 + 8,
});

/** The land's things in a box: its trees, what grows and its fallen trunks. */
function landThings(region: Region, b: Box, out: Stand[]): void {
  const tx0 = Math.floor((b.x - REACH.side) / 16);
  const ty0 = Math.floor((b.y - REACH.above) / 16);
  const tx1 = Math.floor((b.x + b.w + REACH.side) / 16);
  const ty1 = Math.floor((b.y + b.h + REACH.below) / 16);
  const p = new Patch(region.land, region.layout, tx0 - 2, ty0 - 2, tx1 - tx0 + 5, ty1 - ty0 + 5);
  for (let ty = ty0; ty <= ty1; ty++)
    for (let tx = tx0; tx <= tx1; tx++) {
      if (overGate(p, tx, ty)) continue;
      if (trunkOn(p, tx, ty)) {
        const tree = p.tree[p.at(tx, ty)] ?? 0;
        out.push({ ...treeAt(p, tx, ty), x: tx * 16 + ((tree & 7) << 1), y: ty * 16 + (((tree >> 3) & 7) << 1) });
        continue;
      }
      if (fallenOn(p, tx, ty)) {
        const [sx, sy] = lyingSpot(tx, ty);
        out.push({ list: "fallen", n: tx & 1, x: tx * 16 + sx, y: ty * 16 + sy });
      }
      const grows = growthAt(p, tx, ty);
      if (grows === null || grows.list === "heather") continue;
      const [sx, sy] = growthSpot(tx, ty);
      out.push({ list: grows.list, n: grows.n, x: tx * 16 + sx, y: ty * 16 + sy });
    }
}

/** Whether a foot (pixels of the country) may show its picture in a box. */
const near = (b: Box, x: number, y: number, reach = REACH): boolean =>
  x >= b.x - reach.side && x < b.x + b.w + reach.side && y >= b.y - reach.above && y < b.y + b.h + reach.below;

/** What stands in a box of the country (its pixels), and the lights among it. */
export function standingIn(region: Region, b: Box): Standing {
  const things: Stand[] = [];
  const lights: Light[] = [];
  landThings(region, b, things);
  for (const prop of region.layout.props) {
    if (prop.is === "gnome") continue;
    const [x, y] = [Math.round(prop.x * 16), Math.round(prop.y * 16)];
    if (near(b, x, y, { side: 64, above: 16, below: 72 })) things.push({ list: prop.is, n: prop.look ?? 0, x, y });
    for (const l of lightsOf(prop))
      if (near(b, x + l.x, y + l.y, { side: l.reach, above: l.reach, below: l.reach }))
        lights.push({ x: x + l.x, y: y + l.y, r: l.reach, power: l.power, reach: false });
  }
  for (const t of region.layout.towns) {
    const at = boardAt(t);
    if (near(b, at.x, at.y)) things.push({ list: "board", n: 0, ...at });
  }
  return { things, lights };
}
