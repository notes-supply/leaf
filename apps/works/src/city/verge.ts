/** At street level the surfaces meet irregularly. The middle of a doorstep is worn smooth,
 * stones disappear into the grass at its ends, and the corner under the eaves stays damp. */
import { BARK, CREAM, GOLD, GREEN, INK, PAPER, SKY, STONE } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas, rng } from "@sequoia-leaf/kit/util.ts";
import { type Building, shop } from "@sequoia-leaf/world/city";

import { drawFern } from "../art/nature.ts";
import { HULL, IRON, type Sprite, TEAL } from "../art/pal.ts";
import { pool } from "./woodwork.ts";

function stone(g: Ctx, x: number, y: number, w: number, h: number, tone: number) {
  const c = tone < 0.24 ? "#836853" : tone < 0.65 ? "#96816a" : "#a08b72";
  R(g, x + 1, y + 2, w - 1, h - 1, "#38293394");
  R(g, x, y + 1, w, h - 2, c);
  R(g, x + 1, y, w - 2, h, c);
  R(g, x + 1, y, w - 3, 1, "#ffe2a931");
  if (w > 6) R(g, x + 4, y + h - 2, w - 6, 1, "#3d292d35");
}

function leaves(g: Ctx, x: number, y: number, size: number, check: () => number, colour: string) {
  for (let i = 0; i < size; i++) {
    const u = x + Math.round((check() + check() - 1) * size);
    const v = y + Math.round((check() - 0.5) * size * 0.45);
    const r = 2 + Math.floor(check() * 5);
    ell(g, u + 2, v + 2, r + 1, 3, "#1b202565");
    ell(g, u, v, r, 3, check() < 0.35 ? GREEN[0] : GREEN[1]);
    R(g, u - 2, v - 2, 4, 1, GREEN[2]);
    for (let j = 0; j < 4; j++) {
      const a = u + Math.round(check() * 6) - 3;
      const b = v - Math.floor(check() * 6);
      R(g, a, b, 1, v - b + 1, GREEN[check() > 0.5 ? 2 : 3]);
      R(g, a - 1, b - 1, 1, 1, GREEN[3]);
      if (check() < 0.09) {
        R(g, a - 1, b - 3, 3, 2, colour);
        R(g, a, b - 3, 1, 1, CREAM);
      }
    }
  }
}

export function verge(l: Building): Sprite {
  const rand = rng(l.w * 553 + (l.look % 4) * 982);
  const mid = l.w * 8 + 14;
  const { c, g } = makeCanvas(mid * 2, 53);
  const street = shop(l);
  const colour = [GOLD[1], SKY[5], PAPER[1], GREEN[4]][l.look % 4] ?? GOLD[1];
  // The stones follow the door, never the map axes. Wedge-shaped gaps open between successive fans.
  const rows = street ? 6 : 2;
  for (let n = 0; n < rows; n++) {
    const r = 8 + n * 6;
    const count = Math.floor((2.5 * r) / 8);
    for (let i = 0; i < count; i++) {
      const a = 1.28 * ((2 * (i + 0.5)) / count - 1);
      const x = mid + Math.round(Math.sin(a) * r * 1.35);
      const y = 15 + Math.round(Math.cos(a) * r * 0.74);
      if (rand() < ((n * n) / (rows * rows)) * 0.63) continue;
      stone(g, x - 4, y - 2, 5 + Math.floor(rand() * 5), 3 + Math.floor(rand() * 3), rand());
    }
  }
  for (const sign of [-1, 1]) {
    const x = mid + sign * (l.w * 8 - 12);
    if (street || rand() > 0.33) leaves(g, x, 17, street ? 23 : 11, rand, colour);
    if (street) {
      drawFern(g, x - sign * 12, 19, 10, [GREEN[2], GREEN[3], GREEN[2]], sign + 387);
      for (let j = 0; j < 12; j++) {
        const u = x - Math.floor(rand() * 24) * sign;
        const v = 22 + Math.floor(rand() * 17);
        R(g, u, v, 3, 1, "#2b1d2766");
        R(g, u, v - 1, 2, 1, rand() > 0.5 ? "#c4a46e85" : "#d5a75580");
      }
    }
  }
  if (street) {
    // The light thins across the sloping step and dies before the next row of setts.
    for (let j = 0; j < 22; j++) {
      const dx = Math.round(7 + j * 0.38);
      R(g, mid - dx, 15 + j, dx * 2, 1, "rgba(255,195,107," + (22 - j) * 0.012 + ")");
    }
  }
  return { c, ax: mid, ay: 15 };
}

export function bed(seed: number): Sprite {
  const { c, g } = makeCanvas(72, 52);
  const rand = rng(seed * 39 + 138);
  ell(g, 37, 32, 28, 8, "#1b192a4a");
  ell(g, 41, 33, 24, 7, "#100e203b");
  leaves(g, 34, 32, 26, rand, seed % 2 ? PAPER[1] : GOLD[1]);
  drawFern(g, 24, 36, 13, [GREEN[1], GREEN[3], GREEN[2]], seed + 685);
  return { c, ax: 36, ay: 31 };
}

export function streetLamp(stage: number): Sprite {
  const { c, g } = makeCanvas(48, 52);
  const modern = stage > 1;
  const metal = modern ? HULL : IRON;
  const x = 24,
    y = 19;
  ell(g, x + 3, 41, 9, 3, "#1b192a59");
  ell(g, x, 40, 4, 2, INK);
  R(g, x - 1, y + 4, 3, 17, metal[0]);
  R(g, x - 1, y + 4, 1, 16, metal[3]);
  R(g, x - 2, 36, 5, 4, metal[1]);
  R(g, x - 3, 39, 7, 2, STONE[0]);
  R(g, x - 2, 36, 4, 1, STONE[2]);
  R(g, x - 2, y + 5, 5, 2, GOLD[0]);
  R(g, x - 4, y - 5, 9, 10, INK);
  R(g, x - 3, y - 4, 7, 8, stage === 3 ? TEAL : GOLD[0]);
  R(g, x - 2, y - 3, 5, 6, GOLD[2]);
  R(g, x - 1, y - 2, 3, 4, CREAM);
  if (modern) {
    R(g, x - 5, y - 6, 11, 2, metal[2]);
    R(g, x - 3, y - 7, 7, 1, metal[3]);
  } else {
    R(g, x - 5, y - 5, 11, 2, BARK[0]);
    R(g, x - 3, y - 7, 7, 2, metal[2]);
    R(g, x - 3, y - 7, 7, 1, metal[3]);
    R(g, x - 1, y - 9, 3, 2, GOLD[0]);
  }
  pool(g, x, y, 17);
  return { c, ax: x, ay: 41 };
}

export function flagstones(): Sprite {
  const { c, g } = makeCanvas(89, 52);
  const rand = rng(43);
  for (let i = 0; i < 4; i++) {
    const r = 13 + i * 8,
      n = 9 + i * 6;
    for (let j = 0; j < n; j++) {
      const a = (2 * Math.PI * (j + i * 0.4)) / n;
      if (rand() < i * 0.09) continue;
      stone(g, 40 + Math.round(r * Math.cos(a)), 24 + Math.round(r * 0.59 * Math.sin(a)), 8, 5, rand());
    }
  }
  ell(g, 46, 26, 15, 7, "#1a0e238c");
  return { c, ax: 44, ay: 26 };
}
