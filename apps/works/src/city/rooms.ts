import { floorAt, type Room, type Wall } from "@sequoia-leaf/core/places.ts";
import { type Plan, plan } from "@sequoia-leaf/country/city/plan.ts";
/** A room is painted from the same footprint the walker tests. Coordinates start at the back wall. */
import { GOLD, GREEN, INK, PAPER, STONE } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas, rng } from "@sequoia-leaf/kit/util.ts";
import type { Shop } from "@sequoia-leaf/world/city";

import { brush } from "../art/brush.ts";
import { CLAY, HULL, STEEL, TEAL } from "../art/pal.ts";
import type { Age } from "./ages.ts";
import { animation, detail, fitting, type Layer, type RoomArt } from "./fittings.ts";
import { bannisters, stair } from "./stairs.ts";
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
  R(g, x, y, w, h, r[0]);
  R(g, x + 1, y + 1, w - 2, h - 2, r[2]);
  R(g, x + 3, y + 3, w - 6, h - 6, PAPER[0]);
  R(g, x + 4, y + 4, w - 8, h - 8, r[1]);
  R(g, x + 5, y + 5, w - 10, h - 10, r[2]);
  for (let i = 1; i < w; i += 3) {
    R(g, x + i, y - 2, 1, 2, PAPER[0]);
    R(g, x + i, y + h, 1, 2, PAPER[0]);
    R(g, x + i, y + 1, 1, 2, r[0]);
    R(g, x + i, y + h - 3, 1, 2, r[0]);
    R(g, x + i, y + 5, 1, h - 10, "#21092114");
  }
  for (let i = 4; i < h - 4; i += 4) {
    R(g, x + 1, y + i, 2, 1, r[3]);
    R(g, x + w - 3, y + i, 2, 1, r[3]);
  }
  const u = x + Math.floor(w / 2),
    v = y + Math.floor(h / 2);
  const a = Math.min(12, Math.floor(w / 2) - 7),
    b = Math.min(11, Math.floor(h / 2) - 7);
  for (const s of [-1, 1]) {
    for (const d of [-1, 1]) {
      line(g, u, v + d * b, u + s * a, v, r[0], 2);
      line(g, u, v + d * (b - 2), u + s * (a - 2), v, r[3]);
      R(g, u + s * (a - 3), v + d * (b - 2), 2, 2, r[1]);
      R(g, u + s * 3, v + d * 2, 2, 1, PAPER[0]);
    }
  }
  if (h > w) {
    for (let i = 0; i < 5; i++) {
      const t = ((i + 1) * Math.PI * 2) / 5;
      ell(g, u + Math.round(Math.sin(t) * 3), v + Math.round(Math.cos(t) * 3), 2, 2, r[3]);
    }
  } else {
    ell(g, u, v, 3, 3, r[1]);
    R(g, u - 5, v, 11, 1, r[3]);
    R(g, u, v - 4, 1, 9, r[3]);
  }
  R(g, u - 1, v - 1, 3, 3, GOLD[1]);
  R(g, u, v, 1, 1, GOLD[3]);
}

function glow(g: Ctx, p: Plan, panes: readonly [number, number][], age: Age) {
  const skew = p.mirror ? -0.37 : 0.37;
  const cool = age > 1;
  for (const [at, width] of panes) {
    const lens = Math.max(3, Math.floor((width - 8) / 2));
    for (let i = 0; i < 68; i++) {
      if (i === 28 || i === 29) continue;
      const shift = Math.round(skew * i);
      g.globalAlpha = 0.13 * (1 - i / 68);
      for (const left of [at + 3, at + 5 + lens]) {
        const x = Math.max(7, left + shift);
        const edge = Math.min(left + shift + lens, i < 34 ? p.stairs - 19 : p.w - 8);
        if (edge > x) R(g, x, 41 + i, edge - x, 1, cool ? HULL[4] : GOLD[2]);
      }
    }
  }
  g.globalAlpha = 1;
}
function flooring(g: Ctx, p: Plan, age: Age) {
  const { w, h } = p;
  if (age > 1) {
    const trim = age === 3 ? HULL : STEEL;
    for (let y = 41; y < h - 12; y += 18) {
      const size = Math.min(18, h - 11 - y);
      for (let x = 6; x < w - 7; x += 23) {
        const span = Math.min(23, w - 6 - x);
        R(g, x, y, span, size, trim[0]);
        R(g, x, y, span - 1, size - 1, trim[1]);
        R(g, x + 1, y, span - 2, 1, trim[2]);
        R(g, x + 1, y + 1, 1, 1, trim[0]);
        if (span > 10) R(g, x + span - 4, y + 2, 2, 1, trim[0]);
      }
    }
    R(g, 6, 40, w - 12, h - 50, age === 3 ? "#2423464c" : "#27162b69");
    if (age === 3) {
      R(g, 7, 40, w - 50, 2, TEAL);
      for (const x of [7, w - 10]) {
        R(g, x, 41, 2, h - 55, trim[3]);
        for (let i = 0; i < 5; i++) R(g, x, 41 + i * 14, 2, 9, TEAL);
      }
    }
  }
  R(g, 6, 40, w - 12, 5, "#220d2852");
  R(g, 6, 40, 4, h - 47, "#220d2835");
  R(g, w - 10, 40, 4, h - 47, "#220d2835");
  R(g, 6, h - 15, w - 12, 7, "#180b2435");
  for (const x of [13, p.w - 49]) pool(g, x, 37, 29);
}
function rear(g: Ctx, spec: Room, p: Plan, layers: Layer[]) {
  const end = p.w - 44;
  bar(g, end - 2, -9, 5, 46);
  bar(g, 10, -9, 5, 46);
  const span = spec.backdrop.reduce((total, d) => total + d.span, 0);
  const panes: [number, number][] = [];
  let columns = 0;
  const edge = () => 16 + Math.round(((end - 23) * columns) / span);
  for (const display of spec.backdrop) {
    const start = edge();
    columns += display.span;
    const width = edge() - start,
      mid = Math.floor(width / 2);
    g.save();
    g.translate(start, 0);
    const wall: Wall = {
      ...brush(g),
      w: width,
      mid,
      metal: STEEL,
      clay: CLAY,
      books: () => bookshelf(g, 1, -2, width - 2),
      clock: () => dial(g, mid, 14),
      mantle: (x, y, w, h) => bar(g, x, y, w, h),
      window: () => {
        windowPane(g, 3, -2, width - 6, 27, false);
        panes.push([start, width]);
      },
      plants: (x, y, w) => planter(g, x, y, w),
      light: (x, y, r) => pool(g, x, y, r),
      animation: animation(p, layers, 35, start),
    };
    display.paint(wall);
    g.restore();
  }
  lamp(g, end - 5, 10);
  lamp(g, 12, 11);
  return panes;
}
export function room(b: Shop, floor: number, supper: boolean, age: Age, stage: number = age): RoomArt {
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
  if (stone && age < 2) {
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
  if (age === 3) {
    R(g, 6, -6, w - 12, 44, HULL[0]);
    for (let i = 8; i < w - 10; i += 16) {
      const size = Math.min(15, w - i - 7);
      R(g, i, -5, size, 37, HULL[1]);
      R(g, i, -5, 1, 37, HULL[2]);
      R(g, i + 2, -4, size - 4, 2, HULL[0]);
    }
  }
  flooring(g, p, age);
  for (const x of [1, w - 7]) {
    bar(g, x, -12, 6, h + 13);
    R(g, x + 1, -9, 2, h + 8, WOOD[4]);
    for (let i = 24; i < h; i += 38) bar(g, x - 2, i, 10, 7);
  }
  if (age === 3) {
    R(g, 5, 34, w - 10, 6, HULL[0]);
    R(g, 7, 35, w - 14, 4, HULL[2]);
    R(g, 7, 36, w - 14, 1, TEAL);
  } else bar(g, 5, 34, w - 10, 6);
  const layers: Layer[] = [];
  const panes = rear(g, spec, p, layers);
  bar(g, 0, -13, w, 7);
  if (spec.rug) {
    const [dx, y, width, margin] = spec.rug;
    runner(g, mid + dx, y, width, h - y - margin, r);
  } else if (!floor && !stone) runner(g, mid - 19, 84, 38, h - 99, r);
  if (spec.sun) glow(g, p, panes, age);
  for (const item of p.fittings) fitting(p, layers, item, supper, r, stage);
  stair(g, p, floor + 1 < b.floors, floor > 0, r, age, spec.looseStep);
  const left = p.stairs - 21;
  const rail = detail(p, left, 0, 42, 78, (railBrush) => {
    railBrush.translate(-left, 0);
    bannisters(railBrush, p.stairs, age);
  });
  layers.push({ feet: 75, hz: 0, frames: [rail] });
  if (age > 0) {
    const trim = age === 3 ? HULL : age === 2 ? STEEL : WOOD;
    const light = age === 3 ? TEAL : GOLD[1];
    const end = w - 44;
    for (const x of [1, w - 6]) {
      R(g, x, -6, 4, h, trim[1]);
      R(g, x, -6, 2, h, trim[2]);
      R(g, x + 1, 1, 1, h - 3, age === 1 ? GOLD[0] : trim[3]);
    }
    R(g, 0, -13, w, 7, trim[1]);
    R(g, 1, -12, w - 2, 2, trim[3]);
    R(g, 9, -7, end - 10, 1, light);
    if (age >= 2) {
      for (const u of [16, end - 30]) {
        R(g, u, -6, 18, 3, trim[0]);
        R(g, u + 2, -5, 14, 2, light);
        if (age === 3) {
          const strip = animation(p, layers, 35);
          strip(u - 1, -5, 20, 3, 7, 4, (pixels, n) => {
            const dx = n < 4 ? n : 6 - n;
            pixels.rect(4 + dx * 3, 0, 4, 1, HULL[4]);
          });
        } else pool(g, u + 8, -2, 18);
      }
    }
    if (age === 1) {
      for (const x of [3, w - 4]) {
        R(g, x, 1, 2, h - 15, WOOD[1]);
        R(g, x, 1, 1, h - 15, GOLD[0]);
        for (let j = 7; j < h - 13; j += 23) {
          R(g, x - 1, j, 4, 4, WOOD[0]);
          R(g, x - 1, j, 4, 2, GOLD[1]);
        }
      }
    }
  }
  if (age === 3) {
    for (const x of [1, mid + 13]) {
      R(g, x, h - 11, mid - 13, 12, HULL[0]);
      R(g, x + 1, h - 10, mid - 15, 9, HULL[1]);
      R(g, x, h - 12, mid - 13, 3, HULL[2]);
      R(g, x + 1, h - 11, mid - 15, 1, HULL[4]);
      for (let u = x + 6; u < x + mid - 20; u += 10) R(g, u, h - 7, 5, 2, TEAL);
    }
    R(g, mid - 13, h - 8, 26, 8, HULL[1]);
    R(g, mid - 13, h - 8, 26, 1, TEAL);
    if (floor) windowPane(g, mid - 10, h - 13, 20, 9, false);
  } else if (!floor) {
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
  return { base: { c, ax: mid + 8, ay: h + 18 }, layers: layers.toSorted((near, far) => near.feet - far.feet) };
}
