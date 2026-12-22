import { BARK, CREAM, EARTH, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { flipped, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { IRON, spr, type Sprite } from "./pal.ts";

const swung = (moment: number): number => (moment === 1 ? 1 : 0);
const lifted = (moment: number): number => (moment === 1 || moment === 2 ? 1 : 0);
export const ROLL = 5;
export const TURNS_A_SECOND = 9;

const COAT = [EARTH[1], PAPER[0], PAPER[1]] as const;
const MANE = BARK[0];

function cartWheel(g: Ctx, cx: number, cy: number, turned: boolean): void {
  for (let y = -5; y <= 5; y++)
    for (let x = -5; x <= 5; x++) {
      const far = x * x + y * y;
      if (far > 27) continue;
      const spoke = turned ? Math.abs(x) === Math.abs(y) : x === 0 || y === 0;
      if (far >= 17) R(g, cx + x, cy + y, 1, 1, IRON[1]);
      else if (spoke || far <= 1) R(g, cx + x, cy + y, 1, 1, BARK[4]);
    }
  R(g, cx, cy, 1, 1, IRON[3]);
}

function leg(g: Ctx, x: number, y: number, how: -1 | 0 | 1, far: boolean): void {
  const c = far ? COAT[0] : COAT[1];
  if (how === 0) {
    R(g, x, y, 2, 5, c);
    R(g, x, y + 5, 2, 1, IRON[0]);
  } else if (how === 1) {
    R(g, x, y, 2, 2, c);
    R(g, x + 1, y + 2, 2, 2, c);
    R(g, x + 2, y + 4, 2, 1, IRON[0]);
  } else {
    R(g, x, y, 2, 2, c);
    R(g, x - 1, y + 2, 2, 2, c);
    R(g, x - 2, y + 4, 2, 2, c);
    R(g, x - 3, y + 5, 2, 1, IRON[0]);
  }
}

const TROT: readonly (readonly [-1 | 0 | 1, -1 | 0 | 1])[] = [
  [0, 0],
  [1, -1],
  [-1, 1],
];

function ponySide(g: Ctx, ox: number, oy: number, moment: number): void {
  const [sway, up] = [swung(moment), lifted(moment)];
  const y = oy + 11 - up;
  const [a, b] = TROT[moment] ?? [0, 0];
  leg(g, ox + 23, y + 6 + up, b, true);
  leg(g, ox + 29, y + 6 + up, a, true);
  R(g, ox + 20 - sway, y + 1, 1, 6, MANE);
  R(g, ox + 21, y, 10, 6, COAT[2]);
  R(g, ox + 21, y + 5, 10, 1, COAT[1]);
  R(g, ox + 25, y, 1, 6, BARK[2]);
  leg(g, ox + 21, y + 6 + up, a, false);
  leg(g, ox + 27, y + 6 + up, b, false);
  R(g, ox + 29, y - 3, 3, 5, COAT[2]);
  R(g, ox + 31, y - 5, 4, 4, COAT[2]);
  R(g, ox + 34, y - 3, 2, 2, PAPER[2]);
  R(g, ox + 31, y - 6, 1, 1, COAT[1]);
  R(g, ox + 33, y - 4, 1, 1, IRON[0]);
  R(g, ox + 28 - sway, y - 4, 3, 2, MANE);
  R(g, ox + 28, y - 2, 2, 3, MANE);
  R(g, ox + 28, y + 1, 1, 5, IRON[1]);
}

function ponyFront(g: Ctx, ox: number, oy: number, moment: number): void {
  const [sway, up] = [swung(moment), lifted(moment)];
  R(g, ox + 9, oy + 22, 2, moment === 1 ? 3 : 5, COAT[1]);
  R(g, ox + 13, oy + 22, 2, moment === 2 ? 3 : 5, COAT[1]);
  R(g, ox + 9, oy + (moment === 1 ? 25 : 27), 2, 1, IRON[0]);
  R(g, ox + 13, oy + (moment === 2 ? 25 : 27), 2, 1, IRON[0]);
  const y = oy + 15 - up;
  R(g, ox + 7, y + 1, 10, 7, COAT[2]);
  R(g, ox + 7, y + 7, 10, 1, COAT[1]);
  R(g, ox + 8, y + 1, 1, 7, IRON[1]);
  R(g, ox + 15, y + 1, 1, 7, IRON[1]);
  R(g, ox + 9, y - 4, 6, 8, COAT[2]);
  R(g, ox + 11, y - 3, 2, 5, CREAM);
  R(g, ox + 10, y + 2, 4, 2, PAPER[2]);
  R(g, ox + 9, y - 5, 1, 1, COAT[1]);
  R(g, ox + 14, y - 5, 1, 1, COAT[1]);
  R(g, ox + 10, y - 2, 1, 1, IRON[0]);
  R(g, ox + 13, y - 2, 1, 1, IRON[0]);
  R(g, ox + 11 - sway, y - 5, 3, 2, MANE);
}

function ponyBack(g: Ctx, ox: number, oy: number, moment: number): void {
  const sway = swung(moment);
  for (const x of [9, 14]) R(g, ox + x, oy, 1, 2, COAT[1]);
  R(g, ox + 9, oy + 1, 6, 3, COAT[2]);
  R(g, ox + 10, oy + 4, 4, 2, COAT[1]);
  R(g, ox + 11 + sway, oy, 2, 5, MANE);
  R(g, ox + 8, oy + 6, 8, 6, COAT[1]);
  R(g, ox + 9, oy + 5, 6, 1, COAT[2]);
  for (const x of [8, 15]) R(g, ox + x, oy + 7, 1, 5, COAT[0]);
  R(g, ox + 11 - sway, oy + 6, 2, 6, MANE);
}

function wheelEnd(g: Ctx, x: number, y: number, turned: boolean): void {
  R(g, x, y, 3, 13, BARK[2]);
  R(g, x, y, 3, 1, IRON[1]);
  R(g, x, y + 12, 3, 1, IRON[1]);
  for (let at = y + (turned ? 2 : 3); at < y + 12; at += 3) R(g, x, at, 3, 1, BARK[4]);
}

const SLANT = 0.25;
const SLANT_ROOM = 8;

function slanted(side: Sprite, slope: number): Sprite {
  const { c: src, ax, ay } = side;
  const { c, g } = makeCanvas(src.width, src.height + SLANT_ROOM * 2);
  for (let x = 0; x < src.width; x++)
    g.drawImage(src, x, 0, 1, src.height, x, SLANT_ROOM + Math.round((x - ax) * SLANT * slope), 1, src.height);
  return { c, ax, ay: ay + SLANT_ROOM };
}

const mirror = (s: Sprite): Sprite => ({ c: flipped(s.c), ax: s.c.width - s.ax, ay: s.ay });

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

export interface CartLook {
  readonly frames: readonly (readonly (readonly [empty: Sprite, loaded: Sprite])[])[];
}

/** Each moment, empty and loaded, of a way drawn by `draw`. */
const moments = (draw: (moment: number, loaded: boolean) => Sprite): (readonly [Sprite, Sprite])[] =>
  [0, 1, 2].map((m) => [draw(m, false), draw(m, true)] as const);

/** Drawn once, the first time it is asked for. */
const kept: { look: CartLook | null; landing: Sprite | null } = { look: null, landing: null };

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
