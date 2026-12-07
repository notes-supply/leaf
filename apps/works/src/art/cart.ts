/**
 * The carts that go along the roads between a player's yards (`docs/COUNTRY.md` 10), of the pony trap's
 * family (`trap.ts`): the same pony between the shafts and the same iron-rimmed wheels, drawing a longer
 * flat cart with low rails and no bench, lantern or rider. Going out it is loaded with crates; coming
 * back it is empty. It is drawn eight ways as the trap is (down, left, right, up, then the four between,
 * the side slanted), at the trap's three moments (at rest, and the two halves of a trot), in one layer
 * (nobody sits in it). Its spot is on the ground under its middle.
 */
import { BARK, EARTH, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { spr, type Sprite } from "./pal.ts";
import { cartWheel, mirror, ponyBack, ponyFront, ponySide, slanted, wheelEnd } from "./trap.ts";

/** A crate on the cart, of paler wood than the cart's so the load reads apart from it: plank faces in a dark frame, lit along its top, a batten across its middle. */
export function crate(g: Ctx, x: number, y: number, w: number, h: number): void {
  R(g, x, y, w, h, BARK[0]);
  R(g, x + 1, y + 1, w - 2, h - 2, EARTH[2]);
  R(g, x + 1, y + 1, w - 2, 1, PAPER[0]);
  R(g, x + 1, y + Math.floor(h / 2), w - 2, 1, EARTH[0]);
}

/** A sack on the cart, tied at its neck: cloth, shaded on its far side. */
export function sack(g: Ctx, x: number, y: number): void {
  R(g, x + 1, y, 3, 1, BARK[0]);
  R(g, x, y + 1, 5, 5, BARK[0]);
  R(g, x + 1, y + 1, 3, 4, PAPER[1]);
  R(g, x + 3, y + 2, 1, 3, PAPER[0]);
  R(g, x + 2, y + 1, 1, 1, BARK[1]);
}

/** The cart from its right side: its rails, its bed and a wheel, the crates on it when loaded, the shaft and the pony before them. */
function cartSide(moment: number, loaded: boolean): Sprite {
  const { c, g } = makeCanvas(42, 24);
  // The pony walks four pixels further ahead of a cart than of a trap: the bed is longer.
  if (loaded) {
    crate(g, 1, 2, 8, 8);
    crate(g, 9, 4, 6, 6);
    sack(g, 14, 4);
  }
  R(g, 0, 9, 20, 3, BARK[2]);
  R(g, 0, 9, 20, 1, BARK[3]);
  for (const x of [0, 19]) R(g, x, 9, 1, 3, BARK[1]);
  R(g, 0, 12, 20, 4, BARK[3]);
  R(g, 0, 12, 20, 1, BARK[4]);
  R(g, 0, 15, 20, 1, BARK[1]);
  for (const x of [4, 8, 12, 16]) R(g, x, 13, 1, 2, BARK[1]);
  R(g, 14, 16, 6, 2, BARK[0]);
  R(g, 20, 14, 12, 1, BARK[2]);
  cartWheel(g, 10, 18, moment === 1);
  ponySide(g, 4, 0, moment);
  return spr(c, 21, 24);
}

/** The cart coming: the pony before it, the front board between the wheels, and over it the crates when loaded. */
function cartFront(moment: number, loaded: boolean): Sprite {
  const { c, g } = makeCanvas(24, 28);
  if (loaded) {
    crate(g, 4, 3, 8, 7);
    crate(g, 12, 4, 8, 6);
  }
  R(g, 4, 9, 16, 3, BARK[2]);
  R(g, 4, 9, 16, 1, BARK[3]);
  for (const x of [0, 21]) wheelEnd(g, x, 13, moment === 1);
  R(g, 4, 12, 16, 7, BARK[3]);
  R(g, 4, 12, 16, 1, BARK[4]);
  R(g, 4, 18, 16, 2, BARK[0]);
  for (const x of [8, 12, 16]) R(g, x, 13, 1, 5, BARK[1]);
  ponyFront(g, 0, 0, moment);
  return spr(c, 12, 28);
}

/** The cart going away: the pony beyond it, then the crates when loaded, the back board and the wheels before them. */
function cartBack(moment: number, loaded: boolean): Sprite {
  const { c, g } = makeCanvas(24, 26);
  ponyBack(g, 0, 0, moment);
  if (loaded) {
    crate(g, 4, 2, 8, 7);
    crate(g, 12, 3, 8, 6);
  }
  R(g, 4, 8, 16, 3, BARK[2]);
  R(g, 4, 8, 16, 1, BARK[3]);
  for (const x of [0, 21]) wheelEnd(g, x, 12, moment === 1);
  R(g, 4, 11, 16, 7, BARK[3]);
  R(g, 4, 11, 16, 1, BARK[4]);
  R(g, 4, 17, 16, 1, BARK[1]);
  R(g, 4, 18, 16, 2, BARK[0]);
  for (const x of [6, 10, 14, 18]) R(g, x, 12, 1, 5, BARK[1]);
  return spr(c, 12, 26);
}

/** A cart's pictures: by the way it faces (the trap's eight, `Face`), by moment, empty and loaded. */
export interface CartLook {
  readonly frames: readonly (readonly (readonly [empty: Sprite, loaded: Sprite])[])[];
}

/** Each moment, empty and loaded, of a way drawn by `draw`. */
const moments = (draw: (moment: number, loaded: boolean) => Sprite): (readonly [Sprite, Sprite])[] =>
  [0, 1, 2].map((m) => [draw(m, false), draw(m, true)] as const);

/** Drawn once, the first time it is asked for. */
const kept: { look: CartLook | null; landing: Sprite | null } = { look: null, landing: null };

/** The cart's pictures (above): its left side the right turned over, the four between its side slanted as the trap's. */
export function cartLook(): CartLook {
  kept.look ??= {
    frames: [
      moments(cartFront),
      moments((m, l) => mirror(cartSide(m, l))),
      moments(cartSide),
      moments(cartBack),
      moments((m, l) => mirror(slanted(cartSide(m, l), 1))),
      moments((m, l) => slanted(cartSide(m, l), 1)),
      moments((m, l) => mirror(slanted(cartSide(m, l), -1))),
      moments((m, l) => slanted(cartSide(m, l), -1)),
    ],
  };
  return kept.look;
}

/**
 * The landing by a gate where a cart's load is set down and taken up (`carts/landing.ts`): a low stage
 * of planks on two legs, lit along its front edge. Its spot is the middle of its foot.
 */
export function landingSprite(): Sprite {
  kept.landing ??= (() => {
    const { c, g } = makeCanvas(14, 7);
    R(g, 0, 0, 14, 4, BARK[3]);
    R(g, 0, 0, 14, 1, BARK[4]);
    for (const x of [4, 9]) R(g, x, 1, 1, 3, BARK[2]);
    R(g, 0, 3, 14, 1, BARK[1]);
    R(g, 0, 4, 14, 1, BARK[0]);
    for (const x of [1, 12]) R(g, x, 4, 1, 3, BARK[0]);
    return spr(c, 7, 7);
  })();
  return kept.landing;
}
