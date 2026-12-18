import type { Room } from "@sequoia-leaf/core/places.ts";
import type { Fixture } from "@sequoia-leaf/country/city/plan.ts";
/** The stock, tools and furniture of the public rooms. Every piece has a footprint in the plan. */
import { CREAM, GOLD, GREEN, INK, PAPER, SKY } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import { CLAY, IRON, LILAC, STEEL } from "../art/pal.ts";
import { bar, boards, bookshelf, dial, lamp, line, planter, type Ramp, WOOD } from "./woodwork.ts";

function meal(g: Ctx, x: number, y: number): void {
  ell(g, x + 1, y + 2, 8, 4, WOOD[1]);
  ell(g, x, y, 8, 4, PAPER[1]);
  ell(g, x, y - 1, 6, 3, CLAY[1]);
  R(g, x - 2, y - 2, 3, 2, GOLD[1]);
  R(g, x + 1, y - 1, 2, 1, GREEN[3]);
  R(g, x + 10, y - 4, 1, 7, IRON[4]);
}
function bench(g: Ctx, x: number, y: number, w: number): void {
  R(g, x - 2, y + 2, w + 5, 16, "#160d1e65");
  R(g, x, y, w, 16, INK);
  boards(g, x + 1, y + 1, w - 2, 14, 4);
  R(g, x - 1, y + 6, w + 2, 2, WOOD[0]);
  R(g, x - 1, y + 6, w + 2, 1, WOOD[5]);
  for (const i of [x, x + w - 5]) bar(g, i, y + 6, 5, 10);
}
function goods(g: Ctx, x: number, y: number, use: Room["table"]): void {
  switch (use) {
    case undefined:
      return;
    case "keys":
      for (let i = 0; i < 3; i++) {
        R(g, x + 2 + i * 9, y - 4, 7, 6, PAPER[0]);
        R(g, x + i * 9, y - 6, 8, 6, CREAM);
        R(g, x + i * 9 + 1, y - 5, 6, 2, WOOD[3]);
      }
      R(g, x + 33, y - 1, 14, 4, GOLD[0]);
      ell(g, x + 40, y - 2, 5, 4, GOLD[1]);
      R(g, x + 39, y - 8, 2, 4, INK);
      break;
    case "cloth":
      for (let i = 0; i < 4; i++) {
        const c = [CLAY[2], PAPER[0], GREEN[3], SKY[4]][i] ?? INK;
        R(g, x + 2 * i, y - i * 3, 19, 3, c);
        R(g, x + 4 + 2 * i, y - i * 3, 2, 3, PAPER[1]);
      }
      line(g, x + 35, y - 6, x + 46, y + 1, IRON[4], 2);
      line(g, x + 46, y - 6, x + 35, y + 1, IRON[4], 2);
      break;
    case "meal":
      meal(g, x + 6, y);
      meal(g, x + 35, y);
      break;
    case "pots":
      planter(g, x + 4, y - 2, 36);
      break;
    case "dial":
      // A watch under repair, small enough to lie flat on the workbench.
      R(g, x + 3, y - 2, 24, 7, WOOD[1]);
      R(g, x + 4, y - 2, 22, 6, STEEL[1]);
      ell(g, x + 14, y, 6, 4, INK);
      ell(g, x + 14, y, 5, 3, GOLD[1]);
      ell(g, x + 14, y, 4, 2, PAPER[1]);
      line(g, x + 14, y, x + 16, y - 1, IRON[0]);
      R(g, x + 13, y, 2, 1, CLAY[1]);
      R(g, x + 32, y - 1, 11, 1, INK);
      R(g, x + 38, y - 2, 5, 2, CLAY[3]);
      R(g, x + 30, y + 1, 3, 2, GOLD[1]);
      break;
    case "ledger":
      R(g, x, y - 3, 26, 6, CLAY[0]);
      R(g, x + 1, y - 4, 12, 6, PAPER[1]);
      R(g, x + 14, y - 4, 11, 6, PAPER[0]);
      for (let j = 0; j < 3; j++) R(g, x + 4, y - 3 + j * 2, 6, 1, WOOD[4]);
  }
}

export function pigeon(g: Ctx, x: number, y: number): void {
  R(g, x - 4, y, 8, 2, INK);
  ell(g, x, y - 3, 6, 3, STEEL[1]);
  R(g, x - 7, y - 4, 9, 3, STEEL[2]);
  R(g, x + 1, y - 7, 5, 6, GREEN[1]);
  R(g, x + 1, y - 9, 6, 5, STEEL[3]);
  R(g, x + 5, y - 8, 1, 1, INK);
  R(g, x + 7, y - 6, 2, 1, GOLD[1]);
}
export function loaf(g: Ctx, x: number, y: number): void {
  ell(g, x, y, 8, 3, WOOD[1]);
  ell(g, x, y - 2, 7, 4, GOLD[0]);
  for (let i = -4; i <= 4; i += 4) line(g, x + i - 1, y - 4, x + i + 1, y - 2, PAPER[1], 1);
}
function gear(g: Ctx, x: number, y: number, r: number): void {
  for (let a = 0; a < 6.28; a += Math.PI / 6) {
    const u = Math.round(Math.cos(a) * r),
      v = Math.round(Math.sin(a) * r);
    R(g, x + u - 2, y + v - 2, 5, 5, GOLD[0]);
    if (u > 0 || v > 0) line(g, x - u, y - v, x + u, y + v, GOLD[0], 2);
  }
  ell(g, x, y, r, r, WOOD[1]);
  ell(g, x, y, r - 2, r - 2, GOLD[1]);
  ell(g, x, y, r - 4, r - 4, IRON[1]);
  R(g, x - 1, y - 1, 3, 3, IRON[4]);
}
function sack(g: Ctx, x: number, y: number): void {
  ell(g, x, y - 5, 8, 8, WOOD[1]);
  ell(g, x, y - 7, 7, 8, PAPER[0]);
  ell(g, x, y - 9, 6, 6, PAPER[1]);
  R(g, x - 4, y - 17, 9, 4, PAPER[0]);
  R(g, x - 5, y - 14, 10, 2, WOOD[3]);
  R(g, x - 2, y - 9, 5, 5, CLAY[1]);
}
export function fitting(g: Ctx, b: Room, f: Fixture, supper: boolean, r: Ramp): void {
  const { x, y, w, h } = f;
  const a = x + Math.floor(w / 2),
    v = y + h;
  R(g, x - 1, y + 4, w + 4, h - 1, "#1b0e2545");
  switch (f.kind) {
    case "desk":
      bench(g, x, y, w);
      goods(g, x + 5, y + 2, b.table);
      break;
    case "bed":
      bar(g, x - 1, y - 8, w + 2, h + 6);
      R(g, x + 2, y, w - 4, h - 3, PAPER[0]);
      R(g, x + 5, y + 1, w - 10, 9, CREAM);
      R(g, a - 1, y + 1, 2, 9, PAPER[1]);
      R(g, x + 2, y + 12, w - 4, h - 16, r[1]);
      R(g, x + 3, y + 13, w - 6, h - 20, r[2]);
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < 5; i++) {
          const by = y + 14 + j * 6,
            bx = x + 4 + i * 7;
          if ((i + j) % 2 === 0) R(g, bx, by, 6, 5, r[3]);
          else R(g, bx + 2, by + 2, 2, 1, PAPER[0]);
        }
      bar(g, x - 2, v - 7, w + 4, 7);
      break;
    case "organ":
      for (let i = 0; i < 10; i++) {
        const tall = 23 - Math.abs(5 - i) * 3;
        R(g, x + i * 4 + 3, y - tall, 4, tall, IRON[0]);
        R(g, x + i * 4 + 4, y - tall + 1, 2, tall - 1, GOLD[0]);
        R(g, x + i * 4 + 4, y - tall + 2, 1, tall - 4, PAPER[1]);
      }
      bench(g, x, y, w);
      for (let i = 0; i < 19; i++) {
        R(g, x + 4 + i * 2, y + 2, 2, 7, CREAM);
        R(g, x + 4 + i * 2, y + 2, 1, i % 3 === 0 ? 7 : 4, INK);
      }
      break;
    case "loom":
      R(g, x + 3, y - 9, w - 6, h + 5, WOOD[1]);
      for (let i = 5; i < w - 3; i += 2) R(g, x + i, y - 7, 1, h - 2, PAPER[0]);
      R(g, x + 4, y + 2, w - 8, h - 8, LILAC[2]);
      for (let i = 5; i < h - 8; i += 5) R(g, x + 4, y + i, w - 8, 2, i % 2 ? PAPER[0] : SKY[4]);
      for (const u of [x, x + w - 5]) bar(g, u, y - 15, 5, h + 15);
      for (const j of [y - 12, y + 5, v - 8]) bar(g, x - 1, j, w + 2, 5);
      break;
    case "rack":
      bar(g, x, y - 11, w, 4);
      for (let i = 0; i < 3; i++) {
        const u = x + i * 7;
        R(g, u, y - 7, 6, 19, INK);
        R(g, u + 1, y - 6, 4, 16, [CLAY[1], GOLD[0], GREEN[2]][i] ?? INK);
        R(g, u + 2, y - 5, 1, 9, PAPER[1]);
      }
      bar(g, x - 1, v - 4, w + 2, 4);
      break;
    case "stove":
      bench(g, x, y, w);
      R(g, x + 1, y - 2, 24, 12, IRON[1]);
      ell(g, x + 13, y, 11, 7, IRON[4]);
      ell(g, x + 13, y - 3, 9, 4, IRON[0]);
      ell(g, x + 13, y - 2, 8, 3, CLAY[1]);
      line(g, x + 13, y - 2, x + 18, y - 12, WOOD[4], 2);
      meal(g, x + 39, y + 4);
      break;
    case "table":
      for (let j = 0; j < h - 9; j += 20) {
        bar(g, x - 3, y + j, 7, 10);
        bar(g, x + w - 3, y + j + 2, 7, 10);
      }
      bar(g, x, y - 3, w, h + 1);
      boards(g, x + 1, y - 2, w - 2, h - 4);
      R(g, a - 4, y - 2, 8, h - 4, CLAY[0]);
      if (h > 30) for (let j = 0; j < 3; j++) meal(g, a + (j % 2 ? 5 : -5), y + 5 + j * 16);
      else if (supper) meal(g, a, y + 4);
      else lamp(g, a, y + 1);
      break;
    case "bookcase":
      for (let j = 0; j < h - 8; j += 18) bookshelf(g, x, y + j - 7, w);
      break;
    case "chart":
      bar(g, x, y - 1, w, h);
      R(g, x + 2, y + 1, w - 4, h - 6, PAPER[0]);
      R(g, x + 5, y + 3, w - 10, h - 10, PAPER[1]);
      for (let i = 0; i < w - 11; i++) {
        const j = y + 10 + Math.round(Math.sin(i / 8) * 4);
        R(g, x + i + 5, j, 1, 3, STEEL[2]);
        if (i % 4 === 0) R(g, x + i + 5, j + 7, 2, 2, CLAY[0]);
      }
      R(g, x + 6, y + 3, 4, h - 9, CREAM);
      R(g, x + w - 10, y + 3, 4, h - 9, CREAM);
      break;
    case "pot":
    case "tree":
      R(g, x + 2, v - 11, w - 4, 11, CLAY[0]);
      R(g, x + 3, v - 10, w - 7, 8, CLAY[1]);
      R(g, x, v - 12, w, 3, CLAY[2]);
      if (f.kind === "pot") planter(g, x, v - 12, w);
      else {
        bar(g, a - 2, v - 30, 5, 18);
        for (let i = 0; i < 5; i++) {
          const u = a + Math.round(Math.cos(i * 1.25) * 8),
            z = v - 34 + Math.round(Math.sin(i * 1.25) * 5);
          ell(g, u, z, 8, 7, GREEN[0]);
          ell(g, u - 2, z - 2, 6, 4, GREEN[2]);
          R(g, u, z, 3, 4, GOLD[1]);
        }
      }
      break;
    case "seedlings":
      bench(g, x, y, w);
      planter(g, x + 2, y, w - 4);
      for (let i = 10; i < w - 3; i += 12) R(g, x + i, y - 10, 2, 6, PAPER[1]);
      break;
    case "flour":
      sack(g, a - 4, y + 7);
      sack(g, a + 5, y + 11);
      if (h > 20) {
        sack(g, a - 8, v - 1);
        sack(g, a + 7, v - 2);
      }
      break;
    case "bread":
      bench(g, x, y, w);
      for (let i = 0; i < 3; i++) loaf(g, x + 11 + i * 19, y + 3);
      break;
    case "pendulum":
      bar(g, x, y - 17, w, 33);
      R(g, a - 3, y - 7, 7, 19, INK);
      R(g, a, y - 6, 1, 13, GOLD[0]);
      ell(g, a, y + 6, 3, 3, GOLD[1]);
      dial(g, a, y - 14);
      break;
    case "gears":
      bar(g, x, y, w, h);
      R(g, x + 3, y + 3, w - 6, h - 6, IRON[1]);
      gear(g, a - 5, y + 6, 10);
      gear(g, a + 7, y + 20, 7);
      break;
    case "bells":
      for (let i = 0; i < 3; i++) {
        const u = x + 5 + i * 11;
        R(g, u, y - 10, 1, 32, WOOD[5]);
        ell(g, u, y + 5 + i * 4, 4, 6, GOLD[0]);
        R(g, u - 5, y + 7 + i * 4, 11, 3, GOLD[1]);
        R(g, u - 1, y + 11 + i * 4, 3, 3, INK);
      }
      bar(g, x - 2, y - 10, w + 4, 5);
      for (const u of [x - 2, x + w - 3]) bar(g, u, y - 10, 5, h + 10);
      break;
    case "roost":
      bar(g, x, y - 6, w, h + 6);
      for (let j = 0; j < 2; j++)
        for (let i = 0; i < 3; i++) {
          const u = x + 3 + i * 15,
            row = y - 3 + j * 16;
          R(g, u, row, 13, 13, INK);
          if ((i + j) % 2 === 0) pigeon(g, u + 6, row + 11);
          else ell(g, u + 6, row + 10, 5, 2, PAPER[0]);
        }
      break;
    case "telescope":
      for (const d of [-1, 1]) line(g, a, y - 6, a + d * 13, v, WOOD[4], 3);
      line(g, x, y + 1, x + w - 4, y - 16, IRON[0], 8);
      line(g, x + 2, y + 1, x + w - 3, y - 15, GOLD[0], 5);
      R(g, x + w - 6, y - 19, 7, 13, STEEL[0]);
      R(g, x + w - 3, y - 18, 3, 10, STEEL[3]);
      break;
    case "stool":
      bench(g, x, y, w);
      R(g, x + 3, y - 2, w - 6, 7, r[2]);
      break;
    case "parcels":
      for (const j of [v - 32, v - 16]) {
        bar(g, x, j, w, 15);
        R(g, x + 6, j + 1, 3, 13, PAPER[0]);
        R(g, x + 2, j + 6, w - 4, 2, PAPER[0]);
        R(g, x + 14, j + 2, 6, 5, CREAM);
      }
      break;
  }
}
