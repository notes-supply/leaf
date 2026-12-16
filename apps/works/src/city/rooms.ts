import { type Plan, plan } from "@sequoia-leaf/country/city/plan.ts";
/** A room is painted from the same footprint the walker tests. Coordinates start at the back wall. */
import { CREAM, GOLD, GREEN, INK, PAPER, SKY, STONE } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas, rng } from "@sequoia-leaf/kit/util.ts";
import type { Shop } from "@sequoia-leaf/world/city";

import { CLAY, HULL, IRON, type Sprite, STEEL, TEAL } from "../art/pal.ts";
import type { Age } from "./ages.ts";
import { fitting, loaf, pigeon } from "./fittings.ts";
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
function stair(g: Ctx, p: Plan, up: boolean, down: boolean, r: Ramp): void {
  const x = p.stairs;
  // The ten steps and both newels finish before the landing. The runner lives on the treads.
  R(g, x - 18, 2, 36, 73, INK);
  for (let i = 0; i < 10; i++) {
    const y = 4 + i * 7;
    R(g, x - 14, y, 28, 6, i < 4 ? WOOD[2] : WOOD[3]);
    R(g, x - 14, y, 28, 2, WOOD[4]);
    R(g, x - 8, y, 16, 6, r[1]);
    R(g, x - 8, y, 16, 2, r[2]);
    for (const d of [-7, 6]) R(g, x + d, y, 1, 6, PAPER[0]);
  }
  for (const u of [x - 17, x + 13]) {
    bar(g, u, 0, 4, 73);
    for (const v of [0, 65]) {
      bar(g, u - 1, v, 6, 9);
      R(g, u - 1, v + 1, 6, 2, WOOD[5]);
    }
  }
  for (const s of [-1, 1]) {
    if (up) line(g, x - 1, 18, x + s * 4, 22, CREAM, 2);
    if (down) line(g, x - 1, 66, x + s * 4, 62, CREAM, 2);
  }
  R(g, x - 13, 74, 26, 1, WOOD[5]);
}
function rear(g: Ctx, b: Shop, floor: number, p: Plan) {
  const end = p.w - 44;
  const mid = Math.floor(end / 2) + 4;
  const window = (x: number, w: number) => windowPane(g, x, -2, w, 27, false);
  const beam = (x: number) => bar(g, x, -9, 5, 46);
  beam(end - 2);
  beam(10);
  switch (b.use) {
    case "inn":
      if (floor === 0) {
        fire(g, mid, 36);
        for (let i = 0; i < 3; i++) {
          const y = i * 10;
          bar(g, 16, y, 23, 3);
          for (let j = 0; j < 3; j++) {
            const x = 19 + j * 7;
            R(g, x, y + 3, 1, 5, GOLD[1]);
            R(g, x - 1, y + 6, 3, 2, GOLD[0]);
          }
        }
        window(end - 26, 20);
      } else if (floor === 1) {
        window(25, 27);
        for (const x of [18, 50]) {
          R(g, x, -5, 9, 38, CLAY[0]);
          R(g, x + 2, -5, 3, 38, CLAY[1]);
          R(g, x - 1, 17, 11, 3, GOLD[0]);
        }
        window(end - 38, 29);
      } else {
        window(27, end - 48);
        R(g, 29, 0, end - 52, 16, "#1d224085");
        for (let i = 0; i < 7; i++) R(g, 32 + i * 8, ((i * 7) % 12) + 1, 1, 1, CREAM);
        line(g, 9, 25, mid, -10, WOOD[2], 4);
        line(g, end - 6, 25, mid, -10, WOOD[2], 4);
      }
      break;
    case "tailor":
      for (let i = 0; i < 6; i++) {
        const c = [CLAY[1], GREEN[2], PAPER[0], SKY[4], STEEL[2], GOLD[0]][i] ?? INK;
        const x = 18 + i * 9;
        R(g, x, -3, 8, 33 - (i % 3) * 3, INK);
        R(g, x + 1, -2, 6, 31 - (i % 3) * 3, c);
        R(g, x + 2, 0, 1, 19, PAPER[1]);
        R(g, x + 1, 14, 6, 4, WOOD[3]);
      }
      bar(g, 15, -5, end - 19, 4);
      if (floor) window(21, 24);
      break;
    case "kitchen":
    case "bakery":
      if (!floor) {
        fire(g, mid + 11, 36);
        bar(g, 12, 12, 29, 4);
        for (let i = 0; i < 3; i++) {
          if (b.use === "bakery") loaf(g, 24, 10 + i * 10);
          else {
            R(g, 16 + i * 9, 0, 2, 13, IRON[2]);
            ell(g, 17 + i * 9, 14 + (i % 2) * 4, 5, 6, IRON[1]);
            ell(g, 16 + i * 9, 13 + (i % 2) * 4, 3, 4, IRON[3]);
          }
        }
      } else {
        window(19, end - 28);
        if (b.use === "kitchen") planter(g, 19, 28, 35);
        else bar(g, 14, 26, end - 15, 5);
      }
      break;
    case "books":
      bookshelf(g, 14, -3, end - 14);
      if (floor) {
        window(mid - 22, 44);
        R(g, mid - 23, 24, 49, 3, GOLD[0]);
      }
      break;
    case "garden":
      for (let i = 0; i < 3; i++) window(16 + i * 32, 28);
      if (!floor) planter(g, 17, 28, end - 24);
      else for (let j = 0; j < 4; j++) planter(g, 16 + j * 23, 27, 18);
      break;
    case "clock":
      for (const x of [21, end - 9]) {
        R(g, x, 0, 2, 25, GOLD[0]);
        ell(g, x + 1, 24, 4, 5, GOLD[1]);
      }
      if (floor === 2) window(mid - 17, 34);
      else dial(g, mid, 14);
      break;
    case "loft":
      window(17, end - 27);
      for (let i = 0; i < 3; i++) pigeon(g, 25 + i * 28, 26);
      break;
  }
  lamp(g, end - 5, 10);
  lamp(g, 12, 11);
}
export function room(b: Shop, floor: number, supper: boolean, age: Age): Sprite {
  const p = plan(b, floor);
  const { w, h } = p,
    mid = w / 2,
    r = roofOf(b);
  const { c, g } = makeCanvas(w + 16, h + 30);
  g.translate(8, 18);
  if (p.mirror) {
    g.translate(w, 0);
    g.scale(-1, 1);
  }
  R(g, -3, -5, w + 6, h + 9, "#1b0c209e");
  R(g, -2, -13, w + 4, h + 16, INK);
  boards(g, 3, -11, w - 6, h + 10, 7);
  const stone = (!floor && (b.use === "kitchen" || b.use === "bakery")) || b.use === "clock" || b.use === "garden";
  if (stone) {
    const rand = rng(b.look + 10 * floor);
    const col = b.use === "garden" ? GREEN : b.use === "clock" ? STEEL : STONE;
    R(g, 6, 32, w - 12, h - 32, col[0]);
    for (let y = 34; y < h - 5; y += 8)
      for (let i = 7; i < w - 9;) {
        const size = Math.min(w - 8 - i, 10 + Math.floor(rand() * 12));
        const lit = rand() < 0.23;
        R(g, i, y, size - 1, 7, col[1]);
        R(g, i + 1, y + 1, size - 3, 1, lit ? col[2] : col[1]);
        R(g, i, y + 1, 1, 6, col[1]);
        R(g, i + 2, y + 5, 3, 1, lit ? "#fff1c316" : "#27162b24");
        i += size;
      }
    R(g, 6, 33, w - 12, h - 33, "#311b2a57");
  }
  R(g, 5, -11, w - 10, 46, b.use === "inn" ? "#54202683" : r[0] + "b0");
  R(g, 5, 34, w - 10, 11, "#220d2852");
  R(g, 5, 40, 9, h - 42, "#220d2835");
  for (const x of [1, w - 7]) {
    bar(g, x, -12, 6, h + 13);
    R(g, x + 1, -9, 2, h + 8, WOOD[4]);
    for (let i = 24; i < h; i += 38) bar(g, x - 2, i, 10, 7);
  }
  bar(g, 5, 34, w - 10, 6);
  rear(g, b, floor, p);
  bar(g, 0, -13, w, 7);
  if (floor === 0 && !stone) runner(g, mid - 19, 84, 38, h - 99, r);
  if (b.use === "inn" && floor === 1) runner(g, mid - 15, 66, 36, h - 85, r);
  if (b.use === "inn" && floor === 2) runner(g, mid - 27, 81, 48, h - 99, r);
  if (b.use === "books" && floor === 1) runner(g, mid - 8, 63, 34, h - 80, r);
  if (b.use === "garden" || b.use === "loft" || (b.use === "inn" && floor)) {
    // Reflected sky falls across the floor in the shape of the panes.
    for (let j = 0; j < 68; j++) {
      const offset = 14 + Math.floor(j * 0.52);
      const alpha = 0.11 * (1 - j / 68);
      for (const x of [0, 20, 46, 66]) {
        if (x + offset > w - 42 || j === 30 || j === 31) continue;
        R(g, x + offset, 41 + j, 17, 1, "rgba(255,230,173," + alpha + ")");
      }
    }
  }
  for (const item of p.fittings) fitting(g, b, item, supper);
  stair(g, p, floor + 1 < b.floors, floor > 0, r);
  if (age > 0) {
    // Retrofit the stair and mullions, keeping the useful old furniture and the view.
    const trim = age === 3 ? HULL : age === 2 ? STEEL : WOOD;
    const glow = age === 3 ? TEAL : GOLD[1];
    const end = w - 44;
    for (const x of [1, p.stairs - 17, p.stairs + 13, w - 6]) {
      const outside = x < 8 || x > w - 10;
      R(g, x, -6, 4, outside ? h : 79, trim[1]);
      R(g, x, -6, 2, outside ? h : 79, trim[2]);
      R(g, x + 1, 1, 1, outside ? h - 3 : 71, age === 1 ? GOLD[0] : trim[3]);
    }
    R(g, 0, -13, w, 7, trim[1]);
    R(g, 1, -12, w - 2, 2, trim[3]);
    R(g, 9, -7, end - 10, 1, glow);
    if (age >= 2) {
      for (const u of [16, end - 30]) {
        R(g, u, -6, 18, 3, trim[0]);
        R(g, u + 2, -5, 14, 2, glow);
        pool(g, u + 8, -2, 18);
      }
    }
    if (age === 3) {
      for (let j = 0; j < 10; j++) R(g, p.stairs - 12, 4 + j * 7, 24, 1, TEAL);
      if (floor === 2) planter(g, 10, h - 20, 31);
    }
  }
  if (!floor) {
    for (const d of [-1, 1]) {
      const x = d === -1 ? 1 : mid + 13;
      bar(g, x, h - 11, mid - 13, 12);
      bar(g, x, h - 14, mid - 13, 5);
    }
    R(g, mid - 13, h - 8, 26, 8, WOOD[3]);
    R(g, mid - 13, h - 8, 26, 1, GOLD[0]);
    for (const x of [mid - 19, mid + 19]) R(g, x - 1, h - 9, 3, 3, GOLD[1]);
  } else {
    bar(g, 0, h - 10, w, 10);
    for (let i = 14; i < w - 36; i += 36) windowPane(g, i, h - 13, 20, 9, false);
  }
  return { c, ax: mid + 8, ay: h + 18 };
}
