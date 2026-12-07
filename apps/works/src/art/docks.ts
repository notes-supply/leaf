/**
 * The two docks a cart route joins (`docs/COUNTRY.md` 10), in the cart's hand (`cart.ts`): a timber
 * deck on a tile, its planks lit along the front edge, its face in shade, and on it what the dock is
 * for. Each is drawn at four fills, from none to a cartload (`DOCK_FILLS`), so a dock shows how much
 * waits on it.
 *
 * - The loading dock: a hoist at its back corner, its rope and hook hanging, and the cartload waiting
 *   stacked on the deck, a crate for each quarter of a cart.
 * - The cart dock: an open hopper on the deck, heaped with what came by cart as it fills, which it
 *   gives onto the belt ahead; and a spare wheel of the cart's, iron-rimmed, against its side.
 */
import { BARK, GOLD, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { crate, sack } from "./cart.ts";
import { IRON, spr, type Sprite } from "./pal.ts";

/** How many fills a dock is drawn at: empty, and a quarter, half and three quarters of a cartload and over. */
export const DOCK_FILLS = 4;
/** How tall a dock's picture is, in pixels: its deck stands on its tile and what is on it rises over the tile above. */
const TALL = 22;

/** The fill to draw for `held` things of a cart's `most`: 0 for none, then a step a quarter of a cart. */
export const fillOf = (held: number, most: number): number =>
  held <= 0 ? 0 : Math.min(DOCK_FILLS - 1, 1 + Math.floor(((DOCK_FILLS - 1) * held) / Math.max(1, most)));

/** The deck: planks across the tile, lit along their front edge and seamed, on a face in shade between two legs. */
function deck(g: Ctx): void {
  R(g, 0, 12, 16, 6, BARK[3]);
  R(g, 0, 12, 16, 1, BARK[4]);
  for (const x of [4, 8, 12]) R(g, x, 13, 1, 5, BARK[2]);
  R(g, 0, 17, 16, 1, GOLD[0]);
  R(g, 0, 18, 16, 4, BARK[1]);
  R(g, 0, 21, 16, 1, BARK[0]);
  for (const x of [1, 14]) R(g, x, 18, 1, 4, BARK[0]);
}

/** A small wheel of the cart's, iron-rimmed with four spokes, its middle at (`cx`, `cy`). */
function spareWheel(g: Ctx, cx: number, cy: number): void {
  for (let y = -3; y <= 3; y++)
    for (let x = -3; x <= 3; x++) {
      const far = x * x + y * y;
      if (far > 10) continue;
      if (far >= 6) R(g, cx + x, cy + y, 1, 1, IRON[1]);
      else if (x === 0 || y === 0) R(g, cx + x, cy + y, 1, 1, BARK[4]);
    }
  R(g, cx, cy, 1, 1, IRON[3]);
}

/** The loading dock at a fill: its hoist, and a crate on the deck for each quarter of a cartload waiting. */
export function loadingDock(fill: number): Sprite {
  const { c, g } = makeCanvas(16, TALL);
  // The hoist: a post at the back right, its arm over the deck, the rope and its hook.
  R(g, 13, 0, 2, 13, BARK[2]);
  R(g, 13, 0, 1, 13, BARK[4]);
  R(g, 6, 1, 9, 2, BARK[2]);
  R(g, 6, 1, 9, 1, BARK[4]);
  R(g, 7, 3, 1, 4, PAPER[0]);
  R(g, 6, 7, 3, 1, IRON[3]);
  deck(g);
  const stacked: readonly (readonly [number, number, number, number])[] = [
    [1, 7, 7, 7],
    [8, 8, 5, 6],
    [2, 2, 5, 5],
  ];
  for (const [x, y, w, h] of stacked.slice(0, fill)) crate(g, x, y, w, h);
  return spr(c, 8, TALL);
}

/** The two docks' pictures at each fill, made the first time they are asked for. */
const made: { sprites: { readonly loading: readonly Sprite[]; readonly cartdock: readonly Sprite[] } | null } = {
  sprites: null,
};
export function dockSprites(): { readonly loading: readonly Sprite[]; readonly cartdock: readonly Sprite[] } {
  made.sprites ??= {
    loading: Array.from({ length: DOCK_FILLS }, (_, f) => loadingDock(f)),
    cartdock: Array.from({ length: DOCK_FILLS }, (_, f) => cartDock(f)),
  };
  return made.sprites;
}

/** The cart dock at a fill: its hopper, heaped as it fills, and the spare wheel against its side. */
export function cartDock(fill: number): Sprite {
  const { c, g } = makeCanvas(16, TALL);
  // The hopper's back board and sides, its mouth dark until something heaps in it.
  R(g, 2, 4, 11, 9, BARK[2]);
  R(g, 2, 4, 11, 1, BARK[4]);
  R(g, 3, 5, 9, 3, BARK[0]);
  if (fill > 0) {
    const heap = 3 - Math.min(3, fill);
    R(g, 3, 5 + heap, 9, 3 - heap, PAPER[0]);
    R(g, 4, 4 + heap, 6, 1, PAPER[1]);
    if (fill > 1) sack(g, 7, 1 + heap);
    if (fill > 2) R(g, 4, 3, 2, 2, GOLD[1]);
  }
  for (const x of [2, 12]) R(g, x, 4, 1, 9, BARK[1]);
  R(g, 3, 8, 9, 5, BARK[3]);
  R(g, 3, 8, 9, 1, BARK[4]);
  for (const x of [6, 9]) R(g, x, 9, 1, 4, BARK[2]);
  deck(g);
  spareWheel(g, 13, 14);
  return spr(c, 8, TALL);
}
