/** Wood, velvet and woven carpet. Each piece faces across the room or along it. */
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import { shelf } from "./loft.ts";

const walnut = "#632f30",
  oak = "#a65335",
  rim = "#df8741";

export function carpet(g: Ctx, w: number, h: number, long: boolean) {
  for (const a of [-w / 2, w / 2 - 2]) for (let y = -h + 4; y < -2; y += 3) R(g, a, y, 2, 2, "#f9b760");
  for (const [a, col] of [
    INK,
    GOLD[0],
    long ? "#1b6065" : "#a3373d",
    long ? "#183645" : "#672039",
    GOLD[1],
    long ? "#358a89" : "#c5503e",
  ].entries()) {
    R(g, -w / 2 + 2 + a, -h + 1 + a, w - 4 - 2 * a, h - 2 - 2 * a, col);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      R(g, side * (w / 2 - 9 - i), -h + 7 + i, 1, 1, GOLD[1]);
      R(g, side * (w / 2 - 9 - i), -8 - i, 1, 1, GOLD[1]);
      R(g, side * i, -h / 2 - 6 + i, 1, 1, GOLD[1]);
      R(g, side * i, -h / 2 + 5 - i, 1, 1, GOLD[1]);
    }
  }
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
  R(g, -5, -8, 10, 3, "#953d3a");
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
    R(g, a + 1, -2, 2, 1, GOLD[1]);
  }
  R(g, x, -h - 4, w - 2, h + 1, INK);
  R(g, x + 1, -h - 3, w - 4, h - 1, walnut);
  for (let i = 0; i < h - 4; i += 5) R(g, x + 1, -h - 3 + i, w - 4, 4, oak);
  R(g, x + 1, -h - 3, w - 4, 1, rim);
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
    R(g, -11, -6, 16, 10, "#ffc066");
    R(g, -10, -5, 14, 8, "#377084");
    for (const a of [-9, -3]) {
      R(g, a, -4, 5, 6, "#9ed0d2");
      R(g, a + 1, -3, 3, 4, "#377084");
    }
    R(g, -6, -2, 6, 1, "#dae3c0");
  } else {
    for (let j = 0; j < 3; j++) {
      R(g, -10, -6 + j * 3, 11, 3, walnut);
      R(g, -10, -6 + j * 3, 11, 2, CREAM);
      R(g, -6, -6 + j * 3, 2, 2, "#b13c3f");
    }
  }
  R(g, 7, -2, 5, 5, INK);
  R(g, 8, -2, 3, 2, "#4ab0ac");
  for (let i = 0; i < 6; i++) R(g, 8 + i, -3 - i, 2, 2, CREAM);
  g.restore();
}

export function bookcase(g: Ctx, side: boolean) {
  if (side) {
    R(g, -7, -50, 14, 50, INK);
    R(g, -6, -49, 12, 47, walnut);
    for (let j = 0; j < 3; j++) shelf(g, -6, -31 + j * 13, 12, j + 15);
    R(g, -5, -49, 4, 47, oak);
    R(g, -5, -49, 1, 47, rim);
  } else {
    R(g, -15, -30, 30, 30, INK);
    R(g, -14, -29, 28, 28, oak);
    R(g, -12, -28, 24, 26, "#392134");
    for (const y of [-18, -5]) shelf(g, -13, y, 26, y + 43);
    for (const x of [-14, 12]) R(g, x, -29, 1, 28, rim);
    R(g, -16, -31, 32, 5, INK);
    R(g, -15, -30, 30, 3, oak);
    R(g, -15, -30, 30, 1, GOLD[1]);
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
