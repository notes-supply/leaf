/**
 * The pony trap's pictures: a sturdy chestnut pony between the shafts of a small timber cart on two
 * iron-rimmed wheels, a bench for two, a canvas pack behind, and a lantern on a pole at the front
 * corner. Outworks' trap (`apps/page/src/art/vehicles.ts` at `eff89a0`), pixel for pixel, drawn as
 * the Works draws: its palette, its dark edge (`spr`).
 *
 * It is drawn eight ways (the kit's figure's four: down, left, right, up; and the four between, its
 * side slanted a pixel in four, the pony lower coming toward you and higher going away), at three
 * moments (at rest, and the two halves of a trot), in two layers: `under` whoever sits in it and `over` them; its
 * driver is the player's own figure, sitting, drawn between. Its spot is on the ground under its
 * middle. By the way it faces it says where its seats are and where its lantern hangs.
 */
import { BARK, CREAM, EARTH, GOLD, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { flipped, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { founderBanner } from "./founder.ts";
import { CLAY, IRON, spr, type Sprite } from "./pal.ts";

/** Moments of its going: at rest, and the two halves of a trot; and standing with its tail and lantern swung (`IDLE`). */
export const TURNS = 3;
export const IDLE = 3;
/** Whether a moment swings the mane, tail and lantern (a trot's first half, or idle), and whether it lifts the pony a pixel. */
const swung = (moment: number): number => (moment === 1 || moment === IDLE ? 1 : 0);
const lifted = (moment: number): number => (moment === 1 || moment === 2 ? 1 : 0);
/** Pixels rolled between one moment and the next, and the most moments a second (legs that changed every few pixels would flicker at speed). */
export const ROLL = 5;
export const TURNS_A_SECOND = 9;

/** The pony's coat, darkest first, and its mane and tail. */
const COAT = [EARTH[1], PAPER[0], PAPER[1]] as const;
const MANE = BARK[0];

/** A spoked timber wheel with an iron rim, from the side. */
export function cartWheel(g: Ctx, cx: number, cy: number, turned: boolean): void {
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

/** One of the pony's legs from the side: straight at rest, reaching forward with its hoof up, or stretched back. */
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

/** How a pony's two pairs of legs stand at each moment. */
const TROT: readonly (readonly [-1 | 0 | 1, -1 | 0 | 1])[] = [
  [0, 0],
  [1, -1],
  [-1, 1],
  [0, 0],
];

/** The pony from its right side: its hooves on row 22 from `oy`. Going, its legs trot, it rises a pixel each stride, and its mane and tail swing. */
export function ponySide(g: Ctx, ox: number, oy: number, moment: number): void {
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

/** The pony coming, from the front: its legs, its chest in its collar, its head with a blaze, its ears; hooves on row 27 from `oy`. */
export function ponyFront(g: Ctx, ox: number, oy: number, moment: number): void {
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

/** The pony going away: its ears, its head and its swinging mane, a narrow neck, and its round rump with its tail down the middle. */
export function ponyBack(g: Ctx, ox: number, oy: number, moment: number): void {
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

/** A lantern hung from the arm of a pole whose top is at (x, y): it swings `sway` pixels toward the side its arm is on (`side`: 1 for the right). */
function lantern(g: Ctx, x: number, y: number, tall: number, side: 1 | -1, sway: number): void {
  R(g, x, y, 1, tall, BARK[2]);
  R(g, side === 1 ? x : x - 2, y, 3, 1, IRON[2]);
  const at = side === 1 ? x + 2 + sway : x - 2 - sway;
  R(g, at, y + 1, 2, 3, GOLD[2]);
  R(g, at, y + 2, 1, 1, CREAM);
}

/** A cart's wheel edge on: a tall timber block, iron at its top and its foot, whose spokes move with the turn. */
export function wheelEnd(g: Ctx, x: number, y: number, turned: boolean): void {
  R(g, x, y, 3, 13, BARK[2]);
  R(g, x, y, 3, 1, IRON[1]);
  R(g, x, y + 12, 3, 1, IRON[1]);
  for (let at = y + (turned ? 2 : 3); at < y + 12; at += 3) R(g, x, at, 3, 1, BARK[4]);
}

/** Two layers of one size with one spot, under the sitters and over them. */
export interface Layers {
  readonly under: Sprite;
  readonly over: Sprite;
}
/** Two layers `w` by `h`, `up` rows more over the top for what stands above it (a founder's banner), drawn from the same corner. */
function layered(w: number, h: number, draw: (under: Ctx, over: Ctx) => void, up = 0): Layers {
  const [u, o] = [makeCanvas(w, h + up), makeCanvas(w, h + up)];
  u.g.translate(0, up);
  o.g.translate(0, up);
  draw(u.g, o.g);
  return { under: spr(u.c, w / 2, h + up), over: spr(o.c, w / 2, h + up) };
}

/**
 * How far above its spot a founder's banner's gold top stands: its cloth (7 down) hangs clear over the lantern and the
 * driver's head (23 to 26 up, by the way it faces) with room between, the trap's outline changed whichever way it goes.
 */
export const BANNER_TOP = 37;
/** The rows a founder's trap picture `h` down needs over it for its banner. */
const above = (h: number, founder: boolean): number => (founder ? Math.max(0, BANNER_TOP - h) : 0);
/** A founder's banner on its pole, from its gold top over a picture `h` down to `foot`, the cloth across it. */
const flown = (g: Ctx, x: number, h: number, foot: number): void =>
  founderBanner(g, x, h - BANNER_TOP, foot - (h - BANNER_TOP), { w: 5, h: 7, side: 0 });
/** A gold hub on a wheel seen edge on (`wheelEnd`), whose top is at `x`, `y`. */
const goldEnd = (g: Ctx, x: number, y: number): void => {
  R(g, x, y + 5, 3, 3, GOLD[1]);
  R(g, x + 1, y + 6, 1, 1, GOLD[3]);
};

/**
 * A founder's trappings (`founderCloth`), the pony's from its right side: a clay saddle cloth edged in gold over its
 * back, and a clay rosette at its brow, where `y` is its back's row and `ox` its picture's left.
 */
function trappedSide(g: Ctx, ox: number, y: number): void {
  R(g, ox + 22, y, 6, 4, CLAY[1]);
  R(g, ox + 22, y, 6, 1, CLAY[2]);
  R(g, ox + 22, y + 4, 6, 1, GOLD[0]);
  R(g, ox + 25, y, 1, 4, CLAY[0]);
  R(g, ox + 32, y - 6, 1, 1, CLAY[2]);
}

/**
 * The trap from its right side: the bench's back and the lantern's pole behind the sitters; the cart's planks, the pack,
 * the shaft, a wheel and the pony before them. A `founder`'s flies the founder's banner high on a pole at the bench's
 * back (`BANNER_TOP`), its wheel has a gold hub and its pony wears a saddle cloth.
 */
export function trapSide(moment: number, turned = moment === 1, founder = false): Layers {
  const sway = swung(moment);
  return layered(
    38,
    24,
    (u, o) => {
      if (founder) flown(u, 3, 24, 7);
      R(u, 3, 7, 2, 5, BARK[2]);
      lantern(u, 16, 1, 11, 1, sway);
      R(u, 18 + sway, 5, 2, 1, IRON[1]);
      R(o, 3, 11, 13, 5, BARK[3]);
      R(o, 3, 11, 13, 1, BARK[4]);
      R(o, 3, 15, 13, 1, BARK[1]);
      R(o, 12, 16, 5, 3, BARK[0]);
      for (const x of [6, 9, 12]) R(o, x, 12, 1, 3, BARK[1]);
      R(o, 0, 8, 3, 5, PAPER[0]);
      R(o, 0, 8, 3, 1, PAPER[1]);
      R(o, 1, 8, 1, 5, BARK[2]);
      R(o, 16, 14, 12, 1, BARK[2]);
      cartWheel(o, 9, 18, turned);
      ponySide(o, 0, 0, moment);
      if (founder) {
        trappedSide(o, 0, 11 - lifted(moment));
        R(o, 8, 17, 3, 3, GOLD[1]);
        R(o, 9, 18, 1, 1, GOLD[3]);
      }
    },
    above(24, founder),
  );
}

/** The trap coming: the bench's back behind the sitters; the front board between the wheels, the lantern and the pony before them. A `founder`'s flies the banner high from its far left corner, its wheels have gold hubs, and its pony wears a saddle cloth. */
export function trapFront(moment: number, turned = moment === 1, founder = false): Layers {
  const sway = swung(moment);
  return layered(
    24,
    28,
    (u, o) => {
      if (founder) flown(u, 4, 28, 7);
      R(u, 5, 7, 14, 4, BARK[2]);
      R(u, 5, 7, 14, 1, BARK[3]);
      for (const x of [0, 21]) wheelEnd(o, x, 13, turned);
      R(o, 4, 12, 16, 7, BARK[3]);
      R(o, 4, 12, 16, 1, BARK[4]);
      R(o, 4, 18, 16, 2, BARK[0]);
      for (const x of [8, 12, 16]) R(o, x, 13, 1, 5, BARK[1]);
      lantern(o, 20, 2, 11, -1, sway);
      ponyFront(o, 0, 0, moment);
      if (founder) {
        // The saddle cloth's two sides either side of its chest, and the rosette at its brow.
        const y = 15 - lifted(moment);
        R(o, 7, y + 1, 1, 5, CLAY[1]);
        R(o, 16, y + 1, 1, 5, CLAY[1]);
        R(o, 7, y + 6, 1, 1, GOLD[0]);
        R(o, 16, y + 6, 1, 1, GOLD[0]);
        R(o, 11, y - 4, 2, 1, CLAY[2]);
        for (const x of [0, 21]) goldEnd(o, x, 13);
      }
    },
    above(28, founder),
  );
}

/** The trap going away: the pony and the lantern beyond the sitters; the bench's back, the back board with its pack and the wheels before them. A `founder`'s flies the banner high from its near left corner, its wheels have gold hubs, and its pony wears a saddle cloth. */
export function trapBack(moment: number, turned = moment === 1, founder = false): Layers {
  const sway = swung(moment);
  return layered(
    24,
    26,
    (u, o) => {
      ponyBack(u, 0, 0, moment);
      if (founder) {
        // The saddle cloth over its rump, under its tail, edged in gold.
        R(u, 9, 6, 6, 3, CLAY[1]);
        R(u, 9, 6, 6, 1, CLAY[2]);
        R(u, 9, 9, 6, 1, GOLD[0]);
        R(u, 11 - sway, 6, 2, 6, BARK[0]);
      }
      lantern(u, 20, 0, 12, -1, sway);
      R(o, 5, 8, 14, 3, BARK[2]);
      R(o, 5, 8, 14, 1, BARK[3]);
      for (const x of [0, 21]) wheelEnd(o, x, 12, turned);
      R(o, 4, 11, 16, 7, BARK[3]);
      R(o, 4, 11, 16, 1, BARK[4]);
      R(o, 4, 17, 16, 1, BARK[1]);
      R(o, 4, 18, 16, 2, BARK[0]);
      for (const x of [6, 18]) R(o, x, 12, 1, 5, BARK[1]);
      R(o, 8, 12, 8, 5, PAPER[0]);
      R(o, 8, 12, 8, 1, PAPER[1]);
      R(o, 10, 12, 1, 5, BARK[2]);
      R(o, 13, 12, 1, 5, BARK[2]);
      if (founder) {
        for (const x of [0, 21]) goldEnd(o, x, 12);
        flown(o, 4, 26, 11);
      }
    },
    above(26, founder),
  );
}

/** How far the far end of a trap seen between two ways is lowered (coming toward you) or raised (going away): a pixel for each four along it. */
export const SLANT = 0.25;
/** Rows added above and below a side picture to make room for its slant. */
const SLANT_ROOM = 8;

/**
 * A side picture (`trapSide`) slanted: each column of it moved down by a quarter of a pixel for each
 * pixel it lies right of the spot (`slope` +1, the pony coming toward you down the screen) or up
 * (`slope` -1, going away up it). Upright lines stay upright (legs, the lantern's pole, a wheel's
 * spoke), the pony keeps its own profile, and the long lines of cart and shaft step a pixel in four.
 */
export function slanted(side: Sprite, slope: number): Sprite {
  const { c: src, ax, ay } = side;
  const { c, g } = makeCanvas(src.width, src.height + SLANT_ROOM * 2);
  for (let x = 0; x < src.width; x++)
    g.drawImage(src, x, 0, 1, src.height, x, SLANT_ROOM + Math.round((x - ax) * SLANT * slope), 1, src.height);
  return { c, ax, ay: ay + SLANT_ROOM };
}

/** The trap seen between two ways: its side, slanted, coming toward you (`slope` 1) or going away (-1), the right side showing. */
function trapSlanted(moment: number, slope: 1 | -1): Layers {
  const side = trapSide(moment);
  return { under: slanted(side.under, slope), over: slanted(side.over, slope) };
}

export const mirror = (s: Sprite): Sprite => ({ c: flipped(s.c), ax: s.c.width - s.ax, ay: s.ay });
const mirrored = (l: Layers): Layers => ({ under: mirror(l.under), over: mirror(l.over) });

/** So far across from its spot and so far up, by the way it faces (down, left, right, up, then down-left, down-right, up-left, up-right). */
type Spot = readonly [across: number, up: number];

/** The trap's pictures: each of its eight ways (`Face`: the kit's four, then the four between), each moment, its two layers; its seats, the driver's first; and its lantern. */
export interface TrapLook {
  readonly frames: readonly (readonly Layers[])[];
  readonly seats: readonly (readonly Spot[])[];
  readonly lamp: readonly Spot[];
}

/** Drawn once, the first time it is asked for. */
const kept: { look: TrapLook | null } = { look: null };

/** The trap's pictures (above). Seats and the lantern are Outworks', the left side the right turned over. */
export function trapLook(): TrapLook {
  kept.look ??= {
    frames: [
      [0, 1, 2].map((m) => trapFront(m)),
      [0, 1, 2].map((m) => {
        const side = trapSide(m);
        return { under: mirror(side.under), over: mirror(side.over) };
      }),
      [0, 1, 2].map((m) => trapSide(m)),
      [0, 1, 2].map((m) => trapBack(m)),
      [0, 1, 2].map((m) => mirrored(trapSlanted(m, 1))),
      [0, 1, 2].map((m) => trapSlanted(m, 1)),
      [0, 1, 2].map((m) => mirrored(trapSlanted(m, -1))),
      [0, 1, 2].map((m) => trapSlanted(m, -1)),
    ],
    seats: [
      [
        [-4, 9],
        [4, 9],
      ],
      [
        [8, 6],
        [11, 8],
      ],
      [
        [-8, 6],
        [-11, 8],
      ],
      [
        [4, 8],
        [-4, 8],
      ],
      [
        [8, 8],
        [11, 10],
      ],
      [
        [-8, 8],
        [-11, 10],
      ],
      [
        [8, 4],
        [11, 5],
      ],
      [
        [-8, 4],
        [-11, 5],
      ],
    ],
    lamp: [
      [7, 24],
      [0, 20],
      [0, 20],
      [7, 23],
      [0, 20],
      [0, 20],
      [0, 20],
      [0, 20],
    ],
  };
  return kept.look;
}
