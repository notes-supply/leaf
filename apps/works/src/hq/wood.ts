/** Wood, velvet and woven carpet. Each piece faces across the room or along it. */
import { BARK, CREAM, GOLD, GREEN, INK, PAPER, SKY, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, hash } from "@sequoia-leaf/kit/util.ts";

import { CLAY, IRON } from "../art/pal.ts";
import { shelf } from "./loft.ts";

const walnut = BARK[1],
  oak = BARK[2],
  rim = BARK[3];

/** Torn cloth, one strip at a time: a rug in the warm strips, a runner in the cool ones. */
const WARM = [CLAY[0], BARK[2], CLAY[1], SKY[1], PAPER[0], BARK[1]] as const;
const COOL = [WATER[0], SKY[1], WATER[1], GREEN[0], PAPER[0], IRON[2]] as const;

/** A rag rug: bands of irregular width across its length, bound along the sides,
 * fringed at the ends, and one corner kicked over to show the hessian backing. */
export function carpet(g: Ctx, w: number, h: number, long: boolean) {
  const strips = long ? COOL : WARM;
  const across = w >= h;
  const length = across ? w : h;
  const x0 = -w / 2,
    y0 = -h;
  R(g, x0 + 1, y0 + 1, w - 2, h - 2, INK);
  let band = 0,
    at = 3;
  while (at < length - 3) {
    const deep = 2 + Math.floor(hash(band, 1, 51) ** 1.5 * 7);
    const pickOne = hash(band, 2, 51);
    const colour =
      (pickOne < 0.45
        ? strips[0]
        : pickOne < 0.7
          ? strips[1]
          : pickOne < 0.82
            ? strips[2]
            : pickOne < 0.92
              ? strips[3]
              : strips[4]) ?? INK;
    const fleck = strips[Math.floor(hash(band, 3, 51) * strips.length)] ?? INK;
    for (let k = 0; k < deep && at + k < length - 3; k++) {
      const u = at + k;
      if (across) R(g, x0 + u, y0 + 3, 1, h - 6, colour);
      else R(g, x0 + 3, y0 + u, w - 6, 1, colour);
      for (let v = 3 + ((u * 3) % 4); v < (across ? h : w) - 3; v += 4)
        if (hash(u, v, 52) < 0.3) {
          if (across) R(g, x0 + u, y0 + v, 1, 2, fleck);
          else R(g, x0 + v, y0 + u, 2, 1, fleck);
        }
    }
    at += deep;
    band++;
  }
  // The binding along the long sides.
  for (const v of [2, (across ? h : w) - 3]) {
    if (across) R(g, x0 + 3, y0 + v, w - 6, 1, BARK[0]);
    else R(g, x0 + v, y0 + 3, 1, h - 6, BARK[0]);
  }
  // Fringe at the two ends, uneven as a knotted warp is.
  for (const end of [0, 1]) {
    for (let v = 3; v < (across ? h : w) - 3; v += 2) {
      const reach = 2 + (hash(v, end, 53) > 0.6 ? 1 : 0);
      const tone = hash(v, end, 54) > 0.25 ? PAPER[0] : PAPER[1];
      if (across) R(g, end ? x0 + w - 3 : x0 + 3 - reach, y0 + v, reach, 1, tone);
      else R(g, x0 + v, end ? y0 + h - 3 : y0 + 3 - reach, 1, reach, tone);
    }
  }
  // One corner turned over.
  for (let i = 0; i < 6; i++) R(g, x0 + w - 9 + i, y0 + h - 4 - i, 6 - i, 1, i < 1 ? INK : PAPER[0]);
  R(g, x0 + w - 4, y0 + h - 9, 1, 6, INK);
}

function cushion(g: Ctx, x: number, y: number, w: number, h: number) {
  R(g, x, y, w, h, INK);
  R(g, x + 1, y + 1, w - 2, h - 2, "#873145");
  R(g, x + 1, y + 1, w - 2, h - 4, "#bf4e48");
  R(g, x + 2, y + 1, w - 4, 2, "#f58656");
  R(g, x + (w >> 1), y + (h >> 1), 1, 2, "#782c40");
  R(g, x + (w >> 1), y + (h >> 1) + 2, 1, 1, GOLD[1]);
}

export function couch(g: Ctx, side: boolean) {
  const x = side ? -7 : -23;
  for (const a of [x, -x - 4]) {
    R(g, a, -8, 4, 8, INK);
    R(g, a + 1, -6, 2, 5, oak);
    R(g, a + 1, -2, 2, 1, GOLD[1]);
  }
  if (side) {
    cushion(g, -8, -49, 7, 44);
    for (let i = 0; i < 3; i++) cushion(g, -3, -43 + i * 12, 11, 13);
    for (const a of [-49, -12]) cushion(g, -7, a, 15, 10);
  } else {
    R(g, -22, -19, 44, 17, walnut);
    for (let i = 0; i < 3; i++) {
      const left = -20 + i * 13;
      cushion(g, left, -20, 15, 12);
      cushion(g, left, -10, 15, 8);
    }
    for (const a of [-24, 17]) cushion(g, a, -15, 7, 14);
    R(g, -20, -4, 40, 1, rim);
    R(g, -14, -13, 8, 7, "#ffca73");
    R(g, -13, -12, 6, 5, "#5c9691");
    R(g, -11, -11, 2, 3, CREAM);
  }
}

export function chair(g: Ctx, side: boolean) {
  for (const a of [-6, 3]) {
    R(g, a, -18, 3, 18, INK);
    R(g, a + 1, -17, 1, 16, rim);
  }
  if (!side) {
    R(g, -6, -20, 12, 8, INK);
    R(g, -5, -19, 10, 6, oak);
    R(g, -4, -19, 8, 1, GOLD[1]);
    for (const a of [-2, 1]) R(g, a, -16, 1, 4, walnut);
  }
  R(g, -7, -10, 14, 7, INK);
  R(g, -6, -9, 12, 5, rim);
  R(g, -5, -8, 10, 3, CLAY[0]);
  if (side) {
    R(g, 2, -18, 6, 13, INK);
    R(g, 3, -17, 4, 11, oak);
    R(g, 4, -17, 2, 1, GOLD[1]);
    R(g, 5, -15, 1, 8, rim);
  }
}

function table(g: Ctx, w: number, h: number) {
  const x = 1 - w / 2;
  for (const a of [x + 1, -x - 5]) {
    R(g, a, -13, 4, 13, INK);
    R(g, a + 1, -8, 2, 7, oak);
    R(g, a + 1, -8, 1, 7, rim);
  }
  R(g, x, -h - 4, w - 2, h + 1, INK);
  R(g, x + 1, -h - 3, w - 4, h - 1, walnut);
  // Three boards across the top, the middle one a shade lighter where the lamp falls.
  for (let i = 0, k = 0; i < h - 4; i += 5, k++) {
    R(g, x + 1, -h - 3 + i, w - 4, 4, k === 1 ? rim : oak);
    R(g, x + 3 + ((k * 7) % 9), -h - 1 + i, 5, 1, walnut);
  }
  R(g, x + 1, -h - 3, w - 4, 1, BARK[4]);
  R(g, x + 1, -7, w - 4, 2, BARK[0]);
  R(g, x + 1, -7, w - 4, 1, rim);
}

export function desk(g: Ctx, side: boolean, on: boolean) {
  const w = side ? 16 : 32,
    h = side ? 32 : 16;
  table(g, w, h);
  if (!side) {
    R(g, 4, -6, 9, 5, INK);
    R(g, 5, -5, 7, 3, oak);
    R(g, 7, -4, 3, 1, GOLD[1]);
  }
  g.save();
  g.translate(0, -h / 2 - 5);
  if (side) g.rotate(-Math.PI / 2);
  if (on) {
    R(g, -11, -6, 16, 11, walnut);
    R(g, -11, -6, 16, 10, PAPER[1]);
    R(g, -10, -5, 14, 8, WATER[1]);
    for (const a of [-9, -3]) {
      R(g, a, -4, 5, 6, WATER[3]);
      R(g, a + 1, -3, 3, 4, WATER[1]);
    }
    R(g, -6, -2, 6, 1, PAPER[2]);
  } else {
    for (let j = 0; j < 3; j++) {
      R(g, -10 + j, -6 + j * 3, 11, 3, walnut);
      R(g, -10 + j, -6 + j * 3, 11, 2, j === 1 ? PAPER[1] : PAPER[2]);
      R(g, -6 + j, -6 + j * 3, 2, 2, CLAY[1]);
    }
  }
  R(g, 7, -2, 5, 5, INK);
  R(g, 8, -2, 3, 2, WATER[0]);
  for (let i = 0; i < 6; i++) R(g, 8 + i, -3 - i, 1 + (i < 4 ? 1 : 0), 2, i < 2 ? INK : PAPER[2]);
  g.restore();
}

export function bookcase(g: Ctx, side: boolean) {
  if (side) {
    R(g, -7, -50, 14, 50, INK);
    R(g, -6, -49, 12, 47, BARK[0]);
    for (let j = 0; j < 3; j++) shelf(g, -6, -31 + j * 13, 12, j + 15);
    R(g, -5, -49, 4, 47, oak);
    R(g, -5, -49, 1, 47, rim);
  } else {
    R(g, -15, -32, 30, 32, INK);
    R(g, -14, -31, 28, 30, oak);
    R(g, -12, -29, 24, 27, BARK[0]);
    R(g, -12, -29, 24, 2, SKY[0]);
    for (const [j, y] of [-17, -4].entries()) shelf(g, -12, y, 24, 43 + j * 11);
    for (const x of [-14, 12]) {
      R(g, x, -31, 2, 30, oak);
      R(g, x, -31, 1, 30, rim);
    }
    R(g, -16, -34, 32, 5, INK);
    R(g, -15, -33, 30, 3, oak);
    R(g, -15, -33, 30, 1, BARK[4]);
    R(g, -14, -2, 28, 2, BARK[0]);
  }
}

export function trolley(g: Ctx, side: boolean, on: boolean) {
  const w = side ? 16 : 32;
  table(g, w, side ? 32 : 16);
  for (const a of [4 - w / 2, w / 2 - 4]) {
    ell(g, a, -2, 3, 3, INK);
    ell(g, a, -2, 1, 1, GOLD[0]);
  }
  g.save();
  if (side) g.translate(4, -11);
  for (const a of [-10, -4]) {
    R(g, a, -14, 5, 5, INK);
    R(g, a + 1, -13, 3, 3, CREAM);
    R(g, a + 1, -13, 3, 1, on ? "#933e23" : "#d59350");
    R(g, a + 4, -13, 2, 2, GOLD[2]);
  }
  g.translate(side ? -12 : 0, side ? -6 : 0);
  ell(g, 8, -14, 6, 5, INK);
  ell(g, 8, -14, 5, 4, "#4b928b");
  R(g, 3, -15, 9, 1, GOLD[2]);
  R(g, 5, -19, 6, 2, GOLD[0]);
  R(g, 7, -20, 2, 2, GOLD[1]);
  R(g, 1, -17, 3, 3, "#60a795");
  R(g, 2, -18, 2, 1, CREAM);
  g.restore();
}
