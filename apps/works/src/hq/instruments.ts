import type { Decor } from "@sequoia-leaf/core/interiors.ts";
import { BARK, CREAM, GOLD, GREEN, INK, PAPER, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import { glow } from "../art/glow.ts";
import { CLAY, IRON, LILAC, TEAL } from "../art/pal.ts";
import { worktop } from "./quarters.ts";

const copper = BARK[4],
  brass = GOLD[0],
  blue = IRON[3],
  light = TEAL;

function foot(g: Ctx, r: number) {
  R(g, -r, -5, r * 2, 5, INK);
  R(g, 1 - r, -4, r * 2 - 2, 2, copper);
  R(g, 2 - r, -4, r * 2 - 4, 1, brass);
}

export function bottles(g: Ctx, w: number, h: number, on: boolean) {
  worktop(g, w, h);
  const side = h > w;
  for (const [i, colour] of [GREEN[4], SKY[4], LILAC[4]].entries()) {
    const x = side ? 0 : 14 * (i - 1),
      y = side ? i * 14 - 48 : -16;
    const r = i === 1 ? 6 : 4;
    ell(g, x, y, r + 1, r + 1, INK);
    R(g, x - 3, y - 13, 7, 10, INK);
    ell(g, x, y, r, r, TEAL);
    R(g, x - 2, y - 12, 5, 9, WATER[2]);
    R(g, x - 3, y - 13, 7, 2, light);
    R(g, x - 1, y - 11, 1, 8, CREAM);
    ell(g, x, y + 1, r - 1, r - 2, on ? colour : WATER[1]);
    R(g, x - r + 1, y - 2, 2, 3, GOLD[3]);
    R(g, x, y, 2, 1, CREAM);
    if (i === 1) {
      R(g, x - 2, y - 15, 5, 3, copper);
      R(g, x - 1, y - 15, 3, 1, brass);
    }
  }
  if (!side) {
    for (let i = 0; i < 14; i++) {
      const y = -29 - Math.round(Math.sin((Math.PI * i) / 14) * 4);
      R(g, i, y, 1, 3, INK);
      R(g, i, y + 1, 1, 1, GOLD[0]);
    }
  }
}

export function telescope(g: Ctx, side: boolean, up: boolean) {
  const y = side ? -28 : -16;
  for (const dir of [-1, 1])
    for (let i = 0; i < -y; i++) {
      const x = Math.floor(i * 0.51) * dir;
      R(g, x - 2, y + i, 5, 2, INK);
      R(g, x - 1, y + i, 2, 1, copper);
      R(g, x, y + i, 1, 1, brass);
    }
  R(g, -2, y, 4, -y - 5, INK);
  R(g, -1, y, 1, -y - 5, brass);
  ell(g, 0, y, 5, 5, INK);
  ell(g, 0, y, 4, 4, copper);
  const m = up ? 0.74 : 0.22;
  for (let i = -12; i <= 14; i++) {
    const x = side ? Math.round(i * 0.56) : i,
      b = y - 4 - Math.round(i * m);
    const r = i < 0 ? 2 : i < 10 ? 4 : 5;
    R(g, x, b - r - 1, 2, 2 * r + 3, INK);
    R(g, x, b - r, 1, 2 * r + 1, i % 10 === 0 || i === 13 ? brass : copper);
    R(g, x, b - r + 1, 1, 2, GOLD[1]);
  }
  const end = side ? 8 : 14;
  ell(g, end, y - 4 - Math.round(14 * m), 2, 5, INK);
  ell(g, end, y - 4 - Math.round(14 * m), 1, 4, light);
}

export function orrery(g: Ctx) {
  foot(g, 12);
  for (let i = 0; i < 3; i++) {
    ell(g, 0, -6 - i * 3, 10 - i * 3, 4, INK);
    ell(g, 0, -7 - i * 3, 9 - i * 3, 3, copper);
    R(g, 2 * i - 6, -8 - i * 3, 8 - i * 2, 1, brass);
  }
  R(g, -2, -25, 5, 14, INK);
  R(g, -1, -25, 2, 14, brass);
  ell(g, 0, -25, 15, 15, INK);
  ell(g, 0, -25, 14, 14, copper);
  ell(g, 0, -25, 13, 13, LILAC[0]);
  for (let i = 0; i < 70; i++) {
    const x = Math.round(15 * Math.cos(i * 0.09)),
      y = Math.round(7 * Math.sin(i * 0.09));
    R(g, x, y - 25 - Math.floor(x / 3), 2, 1, i % 3 ? brass : CREAM);
    R(g, x, -25 - y + Math.floor(x / 3), 1, 1, BARK[4]);
  }
  ell(g, 0, -25, 6, 6, INK);
  ell(g, 0, -25, 5, 5, GOLD[0]);
  ell(g, -1, -26, 4, 4, GOLD[2]);
  R(g, -2, -28, 2, 2, CREAM);
  glow(g, 0, -25, 12, SKY[6] + "63");
}

export function standard(g: Ctx) {
  foot(g, 6);
  R(g, -2, -33, 5, 30, INK);
  R(g, -1, -33, 2, 29, copper);
  R(g, 0, -33, 1, 29, brass);
  R(g, -10, -31, 21, 4, INK);
  R(g, -9, -30, 19, 2, brass);
  for (let i = -7; i <= 7; i++) {
    const h = 21 - Math.floor(Math.abs(i) * 0.7);
    R(g, i, -29, 1, h + 1, INK);
    R(g, i, -29, 1, h, CLAY[0]);
    R(g, i, -28, 1, h - 3, Math.abs(i) % 5 ? CLAY[1] : CLAY[0]);
    R(g, i, -29 + h - 2, 1, 1, brass);
  }
  for (let i = 0; i < 5; i++) {
    R(g, -i, -24 + i, 1 + i * 2, 1, brass);
    R(g, -i, -16 - i, 1 + i * 2, 1, GOLD[2]);
  }
  R(g, 0, -22, 1, 5, copper);
}

export function parade(g: Ctx) {
  foot(g, 8);
  R(g, -3, -25, 7, 21, INK);
  for (const d of [-1, 1]) {
    ell(g, d * 5, -17, 5, 5, INK);
    ell(g, d * 5, -18, 4, 3, blue);
    R(g, d * 5 - 2, -20, 4, 1, light);
    R(g, d * 5 - 3, -16, 7, 1, brass);
    R(g, d * 4 - 2, -14, 4, 9, INK);
    R(g, d * 4 - 1, -14, 2, 7, STONE[2]);
  }
  for (let i = -5; i <= 5; i++) {
    const b = -9 - Math.floor(Math.abs(i) / 2);
    R(g, i, -20, 1, b + 21, INK);
    R(g, i, -19, 1, b + 19, i < 0 ? STONE[3] : IRON[4]);
    R(g, i, b - 1, 1, 1, brass);
  }
  R(g, -3, -17, 2, 4, light);
  ell(g, 0, -25, 6, 6, INK);
  ell(g, 0, -25, 5, 5, blue);
  R(g, -4, -27, 3, 4, light);
  R(g, -5, -25, 11, 3, INK);
  R(g, -4, -25, 9, 1, GOLD[1]);
  R(g, 0, -28, 1, 8, brass);
  ell(g, 3, -32, 5, 3, CLAY[0]);
  R(g, 0, -34, 6, 2, SKY[5]);
  R(g, -1, -32, 3, 3, SKY[5]);
}

export function screen(g: Ctx, w: number, h: number) {
  const count = w > h ? 3 : 1;
  for (let i = 0; i < count; i++) {
    const x = 16 * i - w / 2,
      y = -h - 15 + (i % 2) * 3;
    R(g, x, y, 16, -y - 2, INK);
    R(g, x + 1, y + 1, 14, -y - 4, copper);
    R(g, x + 2, y + 2, 12, -y - 9, PAPER[0]);
    R(g, x + 3, y + 3, 10, -y - 12, i % 2 ? STONE[0] : STONE[1]);
    for (let j = 0; j < -y - 12; j++) {
      const p = x + 8 + Math.round(3 * Math.sin(j / 6 + i)),
        a = -10 - j;
      R(g, p, a, 1, 2, BARK[1]);
      if (j % 5 === 3) {
        ell(g, p + 2, a, 2, 2, CLAY[3]);
        R(g, p + 1, a - 1, 2, 1, CREAM);
      }
    }
  }
}

export function longcase(g: Ctx) {
  foot(g, 7);
  R(g, -6, -26, 13, 23, INK);
  R(g, -5, -24, 11, 20, copper);
  R(g, -3, -19, 7, 14, SKY[0]);
  ell(g, 0, -26, 9, 9, INK);
  ell(g, 0, -26, 8, 8, BARK[3]);
  ell(g, 0, -26, 7, 7, brass);
  ell(g, 0, -26, 6, 6, PAPER[2]);
  R(g, 0, -30, 1, 5, INK);
  R(g, 0, -26, 4, 1, INK);
  for (const d of [-1, 1]) R(g, d * 5, -26, 1, 1, copper);
}

export function lantern(g: Ctx, on: boolean) {
  foot(g, 6);
  R(g, -2, -23, 5, 21, INK);
  R(g, -1, -23, 2, 19, brass);
  R(g, -6, -23, 13, 13, INK);
  R(g, -5, -22, 11, 10, on ? GOLD[0] : IRON[2]);
  if (on) {
    R(g, -4, -21, 9, 8, GOLD[2]);
    R(g, -3, -20, 7, 6, CREAM);
  }
  for (const d of [-1, 1]) R(g, d * 3, -23, 1, 13, copper);
  for (let i = 0; i < 5; i++) {
    R(g, -7 + i, -23 - i, 15 - 2 * i, 1, INK);
    R(g, -6 + i, -24 - i, 13 - 2 * i, 1, i % 2 ? blue : STONE[0]);
  }
  R(g, -7, -24, 15, 1, GOLD[1]);
  R(g, -4, -11, 9, 1, GOLD[1]);
  if (on) glow(g, 0, -17, 14, SKY[6] + "87");
}

export function moving(g: Ctx, kind: Decor, side: boolean, on: boolean, t: number) {
  if (kind === "orrery") {
    for (const [i, colour] of [WATER[3], SKY[5], LILAC[4]].entries()) {
      const a = i * 4 + (on ? t * (1 + i * 0.7) : 0);
      const x = Math.round(15 * Math.cos(a));
      const y = Math.round(7 * Math.sin(a)) - 25 - Math.floor(x / 3);
      ell(g, x, y, 3, 3, INK);
      ell(g, x, y, 2, 2, colour);
      R(g, x - 1, y - 1, 1, 1, CREAM);
    }
  }
  if (kind === "clock") {
    const x = on ? Math.round(2 * Math.sin(t * 5)) : 0;
    R(g, 0, -18, 1, 6, brass);
    ell(g, x, -10, 2, 3, GOLD[1]);
    R(g, x - 1, -12, 1, 2, CREAM);
  }
  if (kind === "flasks" && on) {
    for (let i = 0; i < 3; i++) {
      const y = Math.floor(t * 9 + 4 * i) % 12;
      R(
        g,
        (side ? 0 : 14 * (i - 1)) + Math.floor(Math.sin(y * 0.75)),
        (side ? i * 14 - 61 : -29) - y,
        2,
        2,
        WATER[3] + "b0",
      );
    }
  }
}
