import { floorAt, type Room, type Wall } from "@sequoia-leaf/core/places.ts";
import { type Plan, plan } from "@sequoia-leaf/country/city/plan.ts";
/** A room is painted from the same footprint the walker tests. Coordinates start at the back wall. */
import { GOLD, GREEN, INK, PAPER, STONE } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas, rng } from "@sequoia-leaf/kit/util.ts";
import type { Shop } from "@sequoia-leaf/world/city";

import { brush } from "../art/brush.ts";
import { CLAY, HULL, type Sprite, STEEL, TEAL } from "../art/pal.ts";
import type { Age } from "./ages.ts";
import { fitting, loaf } from "./fittings.ts";
import { stair } from "./stairs.ts";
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

export interface RoomArt {
  base: Sprite;
  moving: { hz: number; frames: Sprite[] }[];
}

function rear(g: Ctx, spec: Room, p: Plan, moving: RoomArt["moving"]) {
  const end = p.w - 44;
  bar(g, end - 2, -9, 5, 46);
  bar(g, 10, -9, 5, 46);
  const span = spec.backdrop.reduce((total, d) => total + d.span, 0);
  let columns = 0;
  const edge = () => 16 + Math.round(((end - 23) * columns) / span);
  for (const display of spec.backdrop) {
    const x = edge();
    columns += display.span;
    const w = edge() - x,
      mid = Math.floor(w / 2);
    g.save();
    g.translate(x, 0);
    const wall: Wall = {
      ...brush(g),
      w,
      mid,
      metal: STEEL,
      clay: CLAY,
      books: () => bookshelf(g, 1, -2, w - 2),
      clock: () => dial(g, mid, 14),
      mantle: (x, y, w, h) => bar(g, x, y, w, h),
      window: () => windowPane(g, 3, -2, w - 6, 27, false),
      plants: (x, y, w) => planter(g, x, y, w),
      light: (x, y, r) => pool(g, x, y, r),
      loaf: (x, y) => loaf(g, x, y),
      animation(u, v, width, height, count, hz, draw) {
        const left = x + u;
        const ax = p.w / 2 - (p.mirror ? p.w - left - width : left);
        const ay = p.h - v;
        const frames = Array.from({ length: count }, (_, i) => {
          const { c, g: canvas } = makeCanvas(width, height);
          if (p.mirror) {
            canvas.translate(width, 0);
            canvas.scale(-1, 1);
          }
          draw(brush(canvas), i);
          return { c, ax, ay };
        });
        moving.push({ hz, frames });
      },
    };
    display.paint(wall);
    g.restore();
  }
  lamp(g, end - 5, 10);
  lamp(g, 12, 11);
}
export function room(b: Shop, floor: number, supper: boolean, age: Age): RoomArt {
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
  const spec = floorAt(b.use, floor);
  const stone = spec.finish;
  if (stone) {
    const rand = rng(b.look + 10 * floor);
    const col = stone === "patina" ? GREEN : stone === "steel" ? STEEL : STONE;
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
  R(g, 5, -11, w - 10, 46, spec.wash ?? r[0] + "b0");
  R(g, 5, 34, w - 10, 11, "#220d2852");
  R(g, 5, 40, 9, h - 42, "#220d2835");
  for (const x of [1, w - 7]) {
    bar(g, x, -12, 6, h + 13);
    R(g, x + 1, -9, 2, h + 8, WOOD[4]);
    for (let i = 24; i < h; i += 38) bar(g, x - 2, i, 10, 7);
  }
  bar(g, 5, 34, w - 10, 6);
  const moving: RoomArt["moving"] = [];
  rear(g, spec, p, moving);
  bar(g, 0, -13, w, 7);
  if (spec.rug) {
    const [dx, y, width, margin] = spec.rug;
    runner(g, mid + dx, y, width, h - y - margin, r);
  } else if (!floor && !stone) runner(g, mid - 19, 84, 38, h - 99, r);
  if (spec.sun) {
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
  for (const item of p.fittings) fitting(g, spec, item, supper, r);
  stair(g, p, floor + 1 < b.floors, floor > 0, r, age, spec.looseStep);
  if (age > 0) {
    // Retrofit the stair and mullions, keeping the useful old furniture and the view.
    const trim = age === 3 ? HULL : age === 2 ? STEEL : WOOD;
    const glow = age === 3 ? TEAL : GOLD[1];
    const end = w - 44;
    for (const x of [1, w - 6]) {
      R(g, x, -6, 4, h, trim[1]);
      R(g, x, -6, 2, h, trim[2]);
      R(g, x + 1, 1, 1, h - 3, age === 1 ? GOLD[0] : trim[3]);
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
    if (age === 3 && floor === 2) planter(g, 10, h - 20, 31);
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
  return { base: { c, ax: mid + 8, ay: h + 18 }, moving };
}
