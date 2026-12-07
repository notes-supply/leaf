/**
 * The two docks a cart route joins (`docs/COUNTRY.md` 10), in the cart's hand (`cart.ts`): a timber
 * deck on a tile, its planks lit along the front edge, its face in shade, and on it what the dock is
 * for. Each is drawn at four fills, from none to a cartload (`DOCK_FILLS`), so a dock shows how much
 * waits on it.
 *
 * - The loading dock: a hoist at its back corner, its rope and hook hanging, and the cartload waiting
 *   stacked on the deck, a crate for each quarter of a cart.
 * - The cart dock: a landing with a hatch in its deck, which what came by cart comes up through: shut
 *   while nothing has come, propped open with the goods rising in it as they fill it, which it gives
 *   onto the belt ahead (they hop out, `kinds/cartdock.ts`).
 *
 * Each has a bell on a bracket at its back (`bellSprites`), which swings while a cart of its route
 * stands at the gate for it: the dock is often a long way from the gate, out of view.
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
const made: {
  sprites: { readonly loading: readonly Sprite[]; readonly cartdock: readonly Sprite[] } | null;
  bells: readonly Sprite[] | null;
  crate: HTMLCanvasElement | null;
} = { sprites: null, bells: null, crate: null };
export function dockSprites(): { readonly loading: readonly Sprite[]; readonly cartdock: readonly Sprite[] } {
  made.sprites ??= {
    loading: Array.from({ length: DOCK_FILLS }, (_, f) => loadingDock(f)),
    cartdock: Array.from({ length: DOCK_FILLS }, (_, f) => cartDock(f)),
  };
  return made.sprites;
}

/** The post at a dock's back right that its bell hangs from (`bellSprites`, drawn over it), and its bracket. */
function bellPost(g: Ctx): void {
  R(g, 13, 2, 2, 11, BARK[2]);
  R(g, 13, 2, 1, 11, BARK[4]);
  R(g, 11, 2, 3, 1, IRON[2]);
}

/**
 * The cart dock at a fill: a landing, its hatch (on the left of the deck) shut while nothing has come;
 * open, its lid stood up behind the dark hole on its hinges, with what came by cart rising in the hole,
 * more as it fills.
 */
export function cartDock(fill: number): Sprite {
  const { c, g } = makeCanvas(16, TALL);
  bellPost(g);
  deck(g);
  // The hatch: a square in the deck, framed in iron.
  R(g, 2, 12, 8, 5, IRON[1]);
  if (fill === 0) {
    // Shut: its lid's planks, a ring to lift it by.
    R(g, 3, 13, 6, 3, BARK[2]);
    R(g, 3, 13, 6, 1, BARK[3]);
    R(g, 5, 14, 1, 2, BARK[1]);
    R(g, 7, 14, 1, 1, IRON[3]);
    return spr(c, 8, TALL);
  }
  // Open: the lid stood up behind the hole on its two hinges, its planks lit along their edge; the hole dark.
  R(g, 2, 5, 8, 7, BARK[0]);
  R(g, 3, 6, 6, 6, BARK[3]);
  R(g, 3, 6, 6, 1, BARK[4]);
  R(g, 5, 7, 1, 5, BARK[2]);
  for (const x of [3, 8]) R(g, x, 11, 1, 1, IRON[3]);
  R(g, 3, 13, 6, 3, BARK[0]);
  // What came, coming up in it: a crate, then a sack beside it, then a crate over them.
  const rising: readonly (readonly [number, number, number, number])[] = [
    [3, 11, 4, 4],
    [5, 8, 4, 4],
  ];
  for (const [x, y, w, h] of rising.slice(0, Math.min(2, fill))) crate(g, x, y, w, h);
  if (fill > 2) sack(g, 4, 6);
  return spr(c, 8, TALL);
}

/**
 * A dock's bell, at rest and swung each way: drawn over the dock where it hangs (`BELL_AT`), from the
 * cart dock's bracket or the loading dock's hoist arm, clear of the hatch and the cartload. Brass, its
 * clapper showing when it swings.
 */
export function bellSprites(): readonly Sprite[] {
  made.bells ??= [0, -1, 1].map((lean) => {
    const { c, g } = makeCanvas(7, 6);
    R(g, 3, 0, 1, 1, IRON[2]);
    R(g, 2 + lean, 1, 3, 1, GOLD[0]);
    R(g, 2 + lean, 2, 3, 2, GOLD[1]);
    R(g, 2 + lean, 2, 1, 1, GOLD[2]);
    R(g, 1 + lean, 4, 5, 1, GOLD[0]);
    if (lean !== 0) R(g, 3 + lean * 2, 5, 1, 1, IRON[3]);
    return spr(c, 3, 0);
  });
  return made.bells;
}

/** Where a dock's bell hangs, from its spot's foot: under the cart dock's bracket, and under the loading dock's hoist arm, over the deck's back right. */
export const BELL_AT = { x: 4, y: -19 } as const;

/** A crate, small, as a cart's load hops off it and up off a loading dock (`hops.ts`). */
export function crateSprite(): HTMLCanvasElement {
  if (made.crate === null) {
    const { c, g } = makeCanvas(6, 5);
    crate(g, 0, 0, 6, 5);
    made.crate = c;
  }
  return made.crate;
}
