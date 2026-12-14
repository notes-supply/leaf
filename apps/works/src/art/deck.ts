/** The freight deck at yard scale. A steel plate is a buildable tile. Everything
 * hanging from the spars lies outside the grid, so nothing covers a member's line. */
import type { Deck } from "@sequoia-leaf/factory";
import { GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./belts.ts";
import { dockDish } from "./high-dock.ts";
import { CLAY, HULL, IRON, LILAC, spr, type Sprite, STEEL, TEAL } from "./pal.ts";

const [shadow, edge, rim, shine] = HULL;
const [amber, lit] = GOLD;
export const SPAR = 64;

const pictures: { sprite?: Sprite; horizon?: HTMLCanvasElement } = {};

/** The same lilac limb as in the assembly drawing, well below the deck. */
export function horizon(): HTMLCanvasElement {
  if (pictures.horizon) return pictures.horizon;
  const { c, g } = makeCanvas(480, 128);
  for (let x = 0; x < c.width; x++) {
    const y = 6 + Math.round((x - 164) ** 2 / 1600);
    R(g, x, y, 1, 1, LILAC[3]);
    R(g, x, y + 1, 1, 3, LILAC[2]);
    R(g, x, y + 4, 1, 128, LILAC[1]);
    for (let i = 0; i < 8; i++) {
      const wind = Math.sin(x * 0.057 + i * 5) + Math.cos(x * 0.031 + i * 8);
      if (wind < 0.38) continue;
      const at = y + 7 + i * 8 + Math.round(Math.sin(x * 0.083 + i) * 2);
      R(g, x, at, 1, Math.ceil(wind * 2), i % 3 === 0 ? LILAC[2] : LILAC[0]);
    }
  }
  pictures.horizon = c;
  return c;
}

/** Meteor iron, caught in the jaws of a collector. The bare metal has the steel item's colours. */
function iron(g: Ctx, x: number, y: number): void {
  R(g, x, y, 16, 16, shadow);
  R(g, x + 1, y + 1, 14, 14, INK);
  for (const a of [1, 12])
    for (const b of [1, 12]) {
      R(g, x + a, y + b, 3, 3, amber);
      R(g, x + a, y + b, 3, 1, lit);
    }
  for (const [a, b, r] of [
    [5, 4, 3],
    [8, 7, 3],
    [4, 9, 2],
  ] as const) {
    R(g, x + a - 1, y + b + 1, r * 2, r * 2 - 1, STEEL[0]);
    R(g, x + a, y + b, r * 2 - 2, r * 2, STEEL[1]);
    R(g, x + a, y + b, r, r, STEEL[2]);
    R(g, x + a, y + b, r, 1, STEEL[3]);
  }
}

/** Navigation lights on the outside rail, I-beams through the joins and turbines below. */
function spars(g: Ctx, w: number, h: number): void {
  for (const y of [-7, h]) {
    R(g, -5, y, w + 10, 7, shadow);
    R(g, -5, y, w + 10, 1, rim);
    R(g, -4, y + 2, w + 8, 2, edge);
    for (let x = 0; x < w; x += TILE) {
      R(g, x + 1, y + 1, 2, 5, STEEL[1]);
      R(g, x + 5, y + 2, 7, 2, IRON[1]);
      if (x % (4 * TILE) === 0) R(g, x + 6, y + 2, 5, 1, lit);
    }
  }
  for (const right of [false, true]) {
    const x = right ? w : -7;
    // The four dishes fitted by the Relay, on trusses clear of the buildable tiles.
    for (const top of [false, true]) {
      const a = right ? w + 23 : -41;
      const b = top ? 36 : h - 58;
      const join = top ? b + 22 : b;
      const foot = right ? w + 5 : -35;
      R(g, foot, join - 3, 30, 8, shadow);
      R(g, foot, join - 3, 30, 1, rim);
      R(g, foot, join + 4, 30, 1, edge);
      for (let i = 0; i < 30; i++) R(g, foot + i, join - 2 + Math.abs(5 - (i % 10)), 1, 1, STEEL[1]);
      dockDish((p, q, dx, dy, colour) => R(g, a + 2 * p, b + 2 * q, dx * 2, dy * 2, colour), 0, 0, right, top);
      R(g, a + 5, join - 2, 8, 6, edge);
      R(g, a + 7, join, 4, 2, lit);
    }
    R(g, x, -6, 7, h + 12, shadow);
    R(g, x + 1, 0, 3, h, edge);
    for (let y = 0; y < h; y += 2 * TILE) {
      R(g, x, y, 6, 6, rim);
      R(g, x + 1, y + 2, 5, 3, STEEL[0]);
      R(g, x + 1, y + 1, 4, 1, shine);
      R(g, x + 1, y + 16, 3, 2, amber);
    }
  }
  for (const x of [18, 54, w - 82, w - 46]) {
    R(g, x, h + 7, 28, 12, shadow);
    for (let j = 0; j < 2; j++) {
      const a = x + j * 14;
      R(g, a + 1, h + 7, 12, 11, STEEL[1]);
      R(g, a + 2, h + 8, 3, 9, rim);
      R(g, a + 1, h + 11, 12, 2, edge);
      R(g, a + 3, h + 18, 8, 2, IRON[0]);
      R(g, a + 4, h + 18, 6, 1, TEAL);
    }
  }
  for (const x of [20, w - 68]) {
    for (const a of [x, x + 24, x + 48]) {
      R(g, a - 1, -23, 3, 17, edge);
      R(g, a, -23, 1, 17, shine);
      R(g, a - 5, -21, 11, 2, rim);
      R(g, a - 1, -26, 3, 3, CLAY[1]);
      R(g, a - 1, -26, 3, 1, CLAY[3]);
    }
    for (let i = 0; i < 48; i++) {
      const y = -18 + Math.round(4 * Math.sin((Math.PI * (i % 24)) / 24));
      R(g, x + i, y, 1, 1, rim);
      if (i % 8 === 4) {
        R(g, x + i - 1, y + 1, 3, 2, amber);
        R(g, x + i, y + 2, 1, 1, lit);
      }
    }
  }
}

function made(d: Deck): HTMLCanvasElement {
  const w = d.width * TILE,
    h = d.height * TILE;
  const { c, g } = makeCanvas(w + SPAR * 2, h + SPAR * 2);
  g.translate(SPAR, SPAR);
  spars(g, w, h);
  for (let y = 0; y < h; y += TILE)
    for (let x = 0; x < w; x += TILE) {
      // Keep both seams legible at one screen pixel, beyond the reach of the lamps.
      R(g, x, y, TILE, TILE, INK);
      R(g, x + 1, y + 1, 15, 15, edge);
      R(g, x + 1, y + 1, 15, 1, STEEL[1]);
      R(g, x + 1, y + 2, 1, 14, STEEL[1]);
      R(g, x + 2, y + 2, 1, 1, rim);
      R(g, x + 14, y + 14, 1, 1, shadow);
      if ((x + y * 3) % (8 * TILE) === 0) for (let j = 0; j < 3; j++) R(g, x + 8, y + 5 + j * 2, 5, 1, shadow);
      if (x === 0 || x === w - TILE) R(g, x + (x === 0 ? 2 : 12), y + 3, 2, 10, STEEL[1]);
      if (y === 0 || y === h - TILE) R(g, x + 3, y + (y === 0 ? 3 : 12), 10, 2, STEEL[1]);
    }
  for (const [x, y] of d.spots) iron(g, x * TILE, y * TILE);
  return c;
}

const floors = new WeakMap<Deck, HTMLCanvasElement>();
export const deckFloor = (d: Deck): HTMLCanvasElement => {
  const kept = floors.get(d);
  if (kept) return kept;
  const c = made(d);
  floors.set(d, c);
  return c;
};
export const deckBounds = (d: Deck) => ({
  // Leave room to slide tiles out from under the books on a phone. Centre the
  // plates vertically whenever the whole grid fits between the two bars.
  x: -SPAR,
  y: -6,
  w: d.width * TILE + 2 * SPAR,
  h: d.height * TILE + 12,
});

/** The same windows, hoist and brass lintel as on the finished project. */
function lock(): Sprite {
  const { c, g } = makeCanvas(52, 64);
  R(g, 3, 25, 46, 36, shadow);
  R(g, 5, 23, 42, 35, edge);
  R(g, 5, 24, 42, 4, shine);
  R(g, 7, 28, 38, 27, rim);
  for (let x = 6; x < 44; x += 8) {
    R(g, x, 32, 8, 2, STEEL[1]);
    R(g, x, 33, 1, 17, STEEL[1]);
  }
  R(g, 9, 36, 34, 8, shadow);
  for (let i = 0; i < 5; i++) {
    R(g, 11 + 6 * i, 38, 5, 3, TEAL);
    R(g, 11 + 6 * i, 41, 5, 1, edge);
  }
  for (const x of [2, 43]) {
    R(g, x, 41, 7, 21, shadow);
    R(g, x + 1, 41, 5, 18, edge);
    R(g, x + 1, 40, 5, 2, shine);
    R(g, x + 1, 49, 5, 2, amber);
  }
  R(g, 16, 46, 20, 16, shadow);
  R(g, 17, 46, 18, 2, amber);
  R(g, 18, 49, 16, 13, INK);
  R(g, 19, 50, 6, 10, edge);
  R(g, 27, 50, 6, 10, edge);
  R(g, 12, 60, 28, 4, STEEL[0]);
  R(g, 13, 60, 26, 1, rim);
  R(g, 15, 62, 22, 1, shadow);
  R(g, 13, 16, 24, 8, shadow);
  R(g, 14, 16, 22, 2, rim);
  R(g, 16, 19, 18, 2, edge);
  R(g, 15, 6, 4, 13, edge);
  R(g, 16, 6, 1, 12, shine);
  R(g, 13, 3, 8, 4, shadow);
  R(g, 14, 3, 6, 2, lit);
  R(g, 25, 7, 6, 12, STEEL[0]);
  R(g, 26, 7, 2, 9, rim);
  R(g, 24, 5, 23, 4, amber);
  R(g, 25, 5, 21, 1, lit);
  R(g, 43, 9, 1, 8, shine);
  R(g, 46, 9, 1, 8, rim);
  R(g, 42, 17, 6, 2, amber);
  return spr(c, 26, 64);
}
export const airlock = (): Sprite => (pictures.sprite ??= lock());
