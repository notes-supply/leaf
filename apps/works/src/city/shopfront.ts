import { frontOf } from "@sequoia-leaf/core/places.ts";
import { signOffset } from "@sequoia-leaf/country/city/green.ts";
import { BARK, CREAM, GOLD, INK, PAPER, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { Shop } from "@sequoia-leaf/world/city";

import { brush } from "../art/brush.ts";
import { arch, lantern } from "../art/machines.ts";
import { HULL, IRON, spr, type Sprite, STEEL, TEAL } from "../art/pal.ts";
import { bar, line, roofOf } from "./woodwork.ts";

export function displayAt(l: Shop) {
  const f = frontOf(l.use);
  if (f.wing === "right" && signOffset(l) > 16) return l.w * 16 - 18;
  return f.canopy === "counter" || f.wing === "right" ? 28 : l.w * 16 - 26;
}

export function wares(g: Ctx, l: Shop, x: number, y: number) {
  const paint = frontOf(l.use).display;
  if (!paint) return;
  g.save();
  g.translate(x, y);
  paint(brush(g));
  g.restore();
}

export function shopWindow(g: Ctx, l: Shop, h: number) {
  const x = displayAt(l),
    y = h - 11,
    f = frontOf(l.use);
  R(g, x - 18, y - 22, 36, 23, INK);
  R(g, x - 17, y - 21, 34, 21, BARK[4]);
  R(g, x - 16, y - 20, 32, 20, GOLD[1]);
  R(g, x - 16, y - 18, 32, 12, GOLD[2]);
  R(g, x - 16, y - 17, 32, 2, PAPER[0]);
  R(g, x - 16, y - 2, 32, 2, BARK[3]);
  for (const d of [-11, 10]) R(g, x + d, y - 20, 1, 18, GOLD[0]);
  wares(g, l, x, y - 1);
  for (const d of [-16, 15]) R(g, x + d, y - 20, 1, 20, BARK[0]);
  for (const d of [-9, 8]) {
    line(g, x + d, y - 14, x + d - 4, y - 10, "#fff3cf61", 2);
    line(g, x + d + 2, y - 13, x + d, y - 11, "#fff3cf51");
  }
  bar(g, x - 19, y, 38, 4);
  for (const d of [-16, 13]) R(g, x + d, y + 4, 3, 3, BARK[0]);
  if (!f.canopy) {
    bar(g, x - 18, y - 23, 36, 4);
    for (const d of [-10, 9]) R(g, x + d, y - 22, 1, 1, GOLD[1]);
    return;
  }
  const c = roofOf(l);
  R(g, x - 20, y - 25, 40, 9, INK);
  for (let i = 0; i < 7; i++) {
    const dx = x - 21 + i * 6;
    const col = i % 2 ? PAPER : c;
    R(g, dx, y - 28, 6, 9, col[1]);
    R(g, dx, y - 26, 6, 6, col[2]);
    R(g, dx, y - 20, 6, 4, col[1]);
    R(g, dx + 1, y - 16, 4, 1, col[0]);
    R(g, dx, y - 19, 6, 1, col[0]);
  }
  R(g, x - 21, y - 29, 42, 1, BARK[0]);
}

export function entrance(g: Ctx, x: number, y: number) {
  arch(g, x - 16, y - 34, 32, 34, BARK[0]);
  arch(g, x - 15, y - 33, 30, 33, PAPER[0]);
  arch(g, x - 13, y - 31, 26, 31, BARK[2]);
  arch(g, x - 11, y - 29, 22, 29, INK);
  arch(g, x - 10, y - 28, 20, 7, GOLD[1]);
  for (const i of [-7, -2, 2, 7]) line(g, x + i, y - 28, x + Math.round(i / 2), y - 23, BARK[0]);
  R(g, x - 10, y - 23, 20, 2, BARK[0]);
  for (const d of [-1, 1]) {
    const u = x + d * 19;
    R(g, u - 2, y - 24, 5, 10, BARK[0]);
    R(g, u - 1, y - 26, 3, 2, GOLD[0]);
    lantern(g, u - 2, y - 23, GOLD[2], CREAM);
    bar(g, x + d * 14 - 2, y - 24, 5, 23);
  }
}

export function thresholdDoor(open: number, age: number): Sprite {
  const modern = age >= 2;
  const { c, g } = makeCanvas(40, 38);
  const left = 10,
    bottom = 22;
  const edge = modern ? IRON : BARK;
  const shade = modern ? STEEL[1] : BARK[2];
  const light = age === 3 ? TEAL : GOLD[1];
  R(g, left, 1, 20, 21, INK);
  if (open) {
    R(g, left, 1, 20, 20, BARK[1]);
    arch(g, left + 3, 2, 14, 15, GOLD[0]);
    R(g, left + 4, 6, 12, 10, GOLD[1]);
    R(g, left + 6, 3, 8, 11, GOLD[2]);
    for (let i = 0; i < 3; i++) R(g, left + 2 - i, bottom - 7 + i * 2, 16 + i * 2, 2, i === 1 ? GOLD[0] : BARK[4]);
    for (let i = 0; i < 14; i++) {
      const w = 2 * open + Math.floor(i * 0.38);
      R(g, 20 - w, bottom + i, w * 2, 1, GOLD[2] + (125 - 8 * i).toString(16).padStart(2, "0"));
    }
  }
  const w = 10 - open;
  for (const d of [-1, 1]) {
    const x = d < 0 ? left : left + 20 - w;
    R(g, x, 1, w, 21, edge[0]);
    R(g, x + 1, 2, w - 2, 19, shade);
    R(g, x + 1, 2, w - 2, 1, modern ? HULL[3] : BARK[4]);
    if (w < 4) continue;
    R(g, x + 1, 4, w - 2, 7, INK);
    R(g, x + 2, 5, Math.max(1, w - 4), 5, light);
    R(g, x + 2, 5, Math.max(1, w - 4), 2, modern ? WATER[3] : CREAM);
    R(g, x + 1, 13, w - 2, 7, edge[1]);
    if (w > 5) {
      R(g, x + 2, 14, w - 4, 5, shade);
      R(g, x + 2, 14, w - 4, 1, edge[3]);
      R(g, x + Math.floor(w / 2), 4, 1, 7, edge[1]);
    }
    R(g, x + (d < 0 ? w - 3 : 1), 12, 2, 2, GOLD[1]);
  }
  return spr(c, 20, bottom);
}

export function wisp(form: number): Sprite {
  const { c, g } = makeCanvas(17, 14);
  ell(g, 6, 7, 4 + form, 3, PAPER[0]);
  ell(g, 11, 7, 4, 4, PAPER[1]);
  ell(g, 8, 5, 3 + form, 3, PAPER[1]);
  R(g, 6, 2, 5, 1, CREAM);
  return spr(c, 8, 7);
}
