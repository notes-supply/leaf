import { BARK, CREAM, GOLD, GREEN, INK, SKY, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import { CLAY } from "../art/pal.ts";

const land = GREEN[0];

function pot(g: Ctx, wide: number, y: number) {
  R(g, 1 - wide, y - 8, wide * 2 - 2, 8, INK);
  R(g, 2 - wide, y - 6, wide * 2 - 4, 5, CLAY[1]);
  R(g, 3 - wide, y - 6, wide - 2, 4, SKY[5]);
  R(g, -wide, y - 10, wide * 2, 5, INK);
  R(g, 1 - wide, y - 9, wide * 2 - 2, 3, CLAY[1]);
  R(g, 1 - wide, y - 9, wide * 2 - 2, 1, GOLD[1]);
  R(g, 2 - wide, y - 7, wide * 2 - 4, 1, SKY[5]);
  R(g, 3 - wide, y - 5, 1, 3, GOLD[2]);
}

export function fern(g: Ctx) {
  pot(g, 6, 0);
  for (let i = 0; i < 7; i++) {
    const dir = i % 2 ? -1 : 1;
    const h = 13 - i;
    for (let n = 0; n < h; n++) {
      const a = dir * Math.floor((((i + 1) * n) / h) * 1.7);
      const b = -10 - n + Math.round(0.1 * n * n * i * 0.17);
      R(g, a - 1, b - 1, 4, 3, land);
      R(g, a - 1, b, 3, 2, i % 3 ? GREEN[3] : GREEN[2]);
      R(g, a + dir, b, 1, 1, GREEN[4]);
    }
  }
}

export function citrus(g: Ctx, on: boolean) {
  pot(g, 7, 0);
  R(g, -2, -24, 5, 15, INK);
  R(g, -1, -21, 3, 12, BARK[3]);
  R(g, -1, -19, 1, 9, GOLD[0]);
  for (const [x, y] of [
    [-5, -21],
    [4, -23],
    [-2, -28],
    [0, -19],
  ] as const) {
    ell(g, x, y, 7, 7, INK);
    ell(g, x, y, 6, 6, land);
    ell(g, x, y - 2, 6, 4, GREEN[3]);
    ell(g, x - 2, y - 3, 3, 2, GREEN[4]);
    if (on) {
      ell(g, x + 1, y + 1, 3, 3, CLAY[0]);
      ell(g, x + 1, y, 2, 2, GOLD[0]);
      R(g, x, y - 1, 2, 1, GOLD[2]);
    }
  }
}

export function roses(g: Ctx, side: boolean, on: boolean) {
  for (let i = 0; i < 2; i++) {
    g.save();
    if (side) g.translate(0, -16 + 16 * i);
    else g.translate(-7 + 14 * i, 0);
    pot(g, 8, 0);
    for (let j = 0; j < 4; j++) {
      const x = -6 + 4 * j,
        y = -13 - (j % 2) * 4;
      R(g, x, y, 1, -9 - y, land);
      ell(g, x + 1, y + 3, 3, 2, GREEN[3]);
      R(g, x + 1, y + 2, 2, 1, GOLD[2]);
      if (on) {
        ell(g, x, y - 1, 4, 4, CLAY[0]);
        ell(g, x, y - 2, 3, 3, i ? GOLD[0] : SKY[5]);
        R(g, x - 2, y - 4, 3, 1, GOLD[2]);
        R(g, x, y - 2, 2, 1, CLAY[1]);
      } else R(g, x - 1, y - 1, 2, 3, CLAY[0]);
    }
    g.restore();
  }
}

export function tank(g: Ctx, side: boolean, on: boolean) {
  const x = side ? -7 : -15,
    y = side ? -38 : -22;
  R(g, x, y, -2 * x, -y, INK);
  R(g, x + 1, y + 1, -2 * x - 2, -y - 5, on ? WATER[2] : WATER[1]);
  R(g, x + 1, y + 1, -2 * x - 2, 3, on ? WATER[3] : WATER[2]);
  R(g, x + 2, y + 5, 2, -y - 10, WATER[3] + "4a");
  R(g, x + 3, y + 1, 3, 1, CREAM);
  R(g, x + 1, -4, -2 * x - 2, 3, BARK[3]);
  R(g, x + 1, -4, -2 * x - 2, 1, GOLD[1]);
  for (let i = 0; i < 5; i++) {
    const a = 1 + x + 2 * i;
    for (let j = 0; j <= 4 + i; j++) R(g, a + (j % 2), -5 - j, 2, 1, j % 2 ? GREEN[4] : land);
  }
  for (const a of [-x - 4, x + 5, 0]) R(g, a, -6, 3, 2, GOLD[0]);
}
