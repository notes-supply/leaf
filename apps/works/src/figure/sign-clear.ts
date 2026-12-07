/**
 * A claimed site's sign stands clear of an outpost's house. An outpost's house stands on the nine tiles
 * nearest its gate (`packages/country`'s outpost rule), so a sign beside the gate (`out-draw.ts`) would
 * stand over its picture: where it would, it is moved out to the side of the house its gate is on, its
 * foot on the same line. Only a house that is drawn is cleared: the yard you build in, and the yards
 * drawn round you (`stillsShown`); a sign by a yard not drawn stands over nothing.
 */
import type { Yard } from "@sequoia-leaf/factory";

import { TILE } from "../art/belts.ts";
import { fromCountry } from "../origin.ts";
import { S } from "../state.ts";
import { stillsShown } from "../stills/drawn.ts";

/** A box of the page's pixels. */
export interface Box {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}

/** The house's picture (`art/house.ts`): 52 pixels wide on its middle, 64 tall from its foot. */
const HOUSE = { w: 52, h: 64 } as const;
/** Room left between a sign and a house it is moved clear of. */
const GAP = 2;

/** An outpost's house's picture's box, its land's corner at `corner` (the page's pixels), on the depot's tile `depot`, as the scene stands it (two tiles below its middle). */
export function houseBox(corner: { readonly x: number; readonly y: number }, depot: readonly [number, number]): Box {
  const x = corner.x + depot[0] * TILE + 8;
  const foot = corner.y + (depot[1] + 2) * TILE;
  return { x0: x - HOUSE.w / 2, x1: x + HOUSE.w / 2, y0: foot - HOUSE.h, y1: foot };
}

/** The houses drawn now: of the yard you build in (its land at the page's corner) and of each yard drawn round you, where it is an outpost. */
export function housesDrawn(): readonly Box[] {
  const yards: { readonly yard: Yard; readonly corner: { readonly x: number; readonly y: number } }[] = [
    { yard: S.world, corner: { x: 0, y: 0 } },
    ...stillsShown().map((d) => ({ yard: d.yard, corner: fromCountry(d.at.x, d.at.y) })),
  ];
  return yards.filter((v) => v.yard.site !== null).map((v) => houseBox(v.corner, v.yard.land.depot));
}

/**
 * Where a sign stands (its foot, `at`), clear of every house in `houses`: as it is where it stands over
 * none, else moved out to the side of the house its foot is on, `GAP` beyond it. A sign is `w` wide, `h`
 * tall and stands `ax` in from its left.
 */
export function clearOfHouses(
  at: { readonly x: number; readonly y: number },
  sign: { readonly w: number; readonly h: number; readonly ax: number },
  houses: readonly Box[],
): { x: number; y: number } {
  const over = houses.find(
    (b) => at.x - sign.ax < b.x1 && at.x - sign.ax + sign.w > b.x0 && at.y - sign.h < b.y1 && at.y > b.y0,
  );
  if (over === undefined) return { x: at.x, y: at.y };
  const east = at.x >= (over.x0 + over.x1) / 2;
  return { x: east ? over.x1 + GAP + sign.ax : over.x0 - GAP - (sign.w - sign.ax), y: at.y };
}
