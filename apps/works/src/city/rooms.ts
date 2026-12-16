/** A room is painted from the same footprint the walker tests. Coordinates start at the back wall. */
import { CREAM, GOLD, GREEN, INK, PAPER, SKY } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { Shop } from "@sequoia-leaf/world/city";

import { CLAY, IRON, type Sprite } from "../art/pal.ts";
import {
  bar,
  boards,
  bookshelf,
  dial,
  lamp,
  line,
  planter,
  pool,
  type Ramp,
  roofOf,
  windowPane,
  WOOD,
} from "./woodwork.ts";

function runner(g: Ctx, x: number, y: number, w: number, h: number, r: Ramp): void {
  R(g, x - 1, y + 1, w + 2, h + 1, WOOD[1]);
  R(g, x, y, w, h, r[1]);
  R(g, x + 2, y + 2, w - 4, h - 4, PAPER[0]);
  R(g, x + 3, y + 3, w - 6, h - 6, r[0]);
  R(g, x + 5, y + 5, w - 10, h - 10, r[2]);
  for (let i = 1; i < w; i += 3) {
    R(g, x + i, y - 2, 1, 2, PAPER[0]);
    R(g, x + i, y + h, 1, 2, PAPER[0]);
  }
  for (const d of [-1, 1]) {
    const a = x + w / 2 + d * 11,
      b = y + Math.floor(h / 2);
    line(g, x + w / 2, b - 9, a, b, r[3], 2);
    line(g, x + w / 2, b + 9, a, b, r[3], 2);
    ell(g, x + w / 2, b, 4, 3, r[1]);
    R(g, x + w / 2 - 1, b - 1, 3, 3, GOLD[1]);
  }
}

function fire(g: Ctx, x: number, y: number): void {
  R(g, x - 17, y - 30, 34, 32, INK);
  for (let i = 0; i < 5; i++) {
    R(g, x - 16, y - 29 + i * 6, 32, 5, IRON[3]);
    R(g, x + (i % 2 ? 7 : -9), y - 29 + i * 6, 1, 5, IRON[1]);
  }
  R(g, x - 11, y - 20, 22, 22, WOOD[0]);
  bar(g, x - 20, y - 29, 40, 5);
  for (let i = 0; i < 4; i++) {
    ell(g, x - 7 + i * 5, y - 6, 4, 5 + (i % 2) * 4, CLAY[1]);
    ell(g, x - 6 + i * 5, y - 5, 3, 3 + (i % 2) * 3, GOLD[1]);
    R(g, x - 6 + i * 5, y - 5, 2, 4, CREAM);
  }
  R(g, x - 18, y, 36, 3, IRON[2]);
  pool(g, x, y - 5, 37);
}
function stair(g: Ctx, w: number, up: boolean): void {
  const x = w - 45;
  R(g, x, 3, 39, 75, INK);
  for (let i = 0; i < 10; i++) {
    const y = 5 + i * 7;
    R(g, x + 2, y, 34, 6, i < 4 ? WOOD[2] : WOOD[3]);
    R(g, x + 2, y, 34, 1, WOOD[5]);
    R(g, x + 6, y, 25, 3, up ? "#793440" : "#354056");
    R(g, x + 7, y, 23, 1, PAPER[0]);
  }
  for (const u of [x, x + 34]) {
    bar(g, u, 3, 4, 73);
    for (const v of [3, 67]) {
      R(g, u - 1, v, 6, 9, WOOD[0]);
      R(g, u, v + 1, 4, 2, GOLD[0]);
    }
  }
  for (const i of [-1, 1]) {
    const y = up ? 41 : 49;
    line(g, x + 18, y, x + 18 + i * 5, y + (up ? 4 : -4), GOLD[2], 2);
  }
}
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
function goods(g: Ctx, x: number, y: number, use: Shop["use"]): void {
  switch (use) {
    case "inn":
      for (let i = 0; i < 3; i++) {
        R(g, x + 2 + i * 9, y - 4, 7, 6, PAPER[0]);
        R(g, x + i * 9, y - 6, 8, 6, CREAM);
        R(g, x + i * 9 + 1, y - 5, 6, 2, WOOD[3]);
      }
      R(g, x + 33, y - 1, 14, 4, GOLD[0]);
      ell(g, x + 40, y - 2, 5, 4, GOLD[1]);
      R(g, x + 39, y - 8, 2, 4, INK);
      break;
    case "tailor":
      for (let i = 0; i < 4; i++) {
        const c = [CLAY[2], PAPER[0], GREEN[3], SKY[4]][i] ?? INK;
        R(g, x + 2 * i, y - i * 3, 19, 3, c);
        R(g, x + 4 + 2 * i, y - i * 3, 2, 3, PAPER[1]);
      }
      line(g, x + 35, y - 6, x + 46, y + 1, IRON[4], 2);
      line(g, x + 46, y - 6, x + 35, y + 1, IRON[4], 2);
      break;
    case "kitchen":
    case "bakery":
      meal(g, x + 6, y);
      meal(g, x + 35, y);
      break;
    case "garden":
      planter(g, x + 4, y - 2, 36);
      break;
    case "clock":
      dial(g, x + 18, y - 8);
      break;
    default:
      R(g, x, y - 3, 26, 6, CLAY[0]);
      R(g, x + 1, y - 4, 12, 6, PAPER[1]);
      R(g, x + 14, y - 4, 11, 6, PAPER[0]);
      for (let j = 0; j < 3; j++) R(g, x + 4, y - 3 + j * 2, 6, 1, WOOD[4]);
  }
}

export function room(l: Shop, floor: number, supper: boolean): Sprite {
  const w = l.w * 16,
    h = l.h * 16,
    mid = w / 2,
    r = roofOf(l);
  const { c, g } = makeCanvas(w + 16, h + 30);
  g.translate(8, 18);
  R(g, -3, -5, w + 6, h + 9, "#1b0c209e");
  R(g, -2, -13, w + 4, h + 16, INK);
  boards(g, 3, -11, w - 6, h + 10, 7);
  R(g, 3, -4, w - 6, 49, "#270d265e");
  // The actual cut line is under the joists. Sides rise to match the rear wall.
  for (const x of [1, w - 7]) {
    bar(g, x, -12, 6, h + 13);
    R(g, x + 1, -9, 2, h + 8, WOOD[4]);
    for (let i = 24; i < h; i += 38) bar(g, x - 2, i, 10, 7);
  }
  bar(g, 0, -13, w, 7);
  bar(g, 5, 34, w - 10, 6);
  for (const x of [10, mid - 27, mid + 16, w - 51]) bar(g, x, -7, 6, 44);
  const hearth = l.use === "inn" || l.use === "bakery" || l.use === "kitchen";
  if (hearth && !floor) fire(g, mid, 36);
  else if (l.use === "clock" || floor === 2) dial(g, mid, 15);
  else windowPane(g, mid - 14, 0, 28, 26, false);
  if (l.use === "garden") {
    windowPane(g, 18, -2, mid - 51, 25, false);
    planter(g, 17, 26, mid - 48);
  } else bookshelf(g, 16, -1, mid - 45);
  if (w > 166) windowPane(g, mid + 28, 2, w - mid - 83, 22, false);
  lamp(g, mid - 24, 12);
  lamp(g, mid + 19, 12);
  stair(g, w, floor + 1 < l.floors);
  if (!floor) {
    runner(g, mid - 23, 80, 46, h - 84, r);
    bench(g, mid - 49, 59, 61);
    goods(g, mid - 42, 62, l.use);
    bench(g, 11, h - 47, 26);
    if (l.use === "kitchen" && supper) meal(g, 23, h - 45);
    else planter(g, 15, h - 48, 16);
    for (const d of [-1, 1]) {
      const x = d === -1 ? 1 : mid + 13;
      bar(g, x, h - 11, mid - 13, 12);
      bar(g, x, h - 14, mid - 13, 5);
      lamp(g, mid + d * 19, h - 13);
    }
    R(g, mid - 13, h - 8, 26, 8, WOOD[3]);
    R(g, mid - 13, h - 8, 26, 1, GOLD[0]);
    pool(g, mid, h - 11, 27);
  } else {
    runner(g, mid - 18, 62, 54, h - 84, r);
    if (l.use === "inn" && floor === 1) {
      R(g, 13, 39, 44, 41, INK);
      R(g, 15, 37, 40, 36, PAPER[0]);
      R(g, 18, 39, 34, 10, CREAM);
      R(g, 15, 51, 40, 20, r[2]);
      R(g, 16, 54, 38, 2, r[3]);
      bar(g, 12, 69, 46, 8);
    } else {
      bench(g, 14, 59, 44);
      if (floor === 2) windowPane(g, 16, 37, 39, 23, false);
      else goods(g, 15, 60, l.use);
    }
    bar(g, 0, h - 10, w, 10);
    for (let i = 14; i < w - 36; i += 36) windowPane(g, i, h - 13, 20, 9, false);
  }
  return { c, ax: mid + 8, ay: h + 18 };
}
