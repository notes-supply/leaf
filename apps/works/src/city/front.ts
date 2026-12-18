import { frontOf } from "@sequoia-leaf/core/places.ts";
import { signOffset } from "@sequoia-leaf/country/city/green.ts";
import { BARK, CREAM, GOLD, GREEN, INK, PAPER, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { type Building, shop } from "@sequoia-leaf/world/city";

import { ashlar, house } from "../art/country/sprites.ts";
import { arch, planks, stones } from "../art/machines.ts";
import { DARK, spr, type Sprite } from "../art/pal.ts";
import { displayAt, entrance, shopWindow, thresholdDoor } from "./shopfront.ts";
import { hanging } from "./signs.ts";
import { bar, dial, line, planter, type Ramp, roof, roofOf } from "./woodwork.ts";

function pane(g: Ctx, x: number, y: number, w: number, h: number, lit: boolean, shutters = false) {
  R(g, x - 1, y - 2, w + 2, h + 4, BARK[0]);
  R(g, x, y, w, h, lit ? GOLD[0] : DARK);
  R(g, x, y, w, Math.floor(h * 0.55), lit ? GOLD[2] : WATER[0]);
  R(g, x + 1, y + 1, w - 2, 1, lit ? CREAM : STONE[0]);
  R(g, x + Math.floor(w / 2), y, 1, h, BARK[1]);
  R(g, x, y + Math.floor(h / 2), w, 1, BARK[1]);
  if (shutters) {
    for (const u of [x - 5, x + w + 1]) {
      R(g, u, y - 1, 4, h + 1, BARK[0]);
      for (let j = 0; j < h - 1; j += 3) R(g, u + 1, y + j, 2, 2, GREEN[2]);
    }
  }
  R(g, x - 2, y + h + 1, w + 4, 2, BARK[1]);
  R(g, x - 2, y + h + 1, w + 4, 1, BARK[4]);
}
function stack(g: Ctx, x: number, y: number, seed: number) {
  stones(g, x, y, 9, 21, seed);
  R(g, x - 1, y, 11, 3, STONE[0]);
  R(g, x - 1, y, 11, 1, STONE[2]);
  R(g, x + 1, y + 3, 7, 1, INK);
}
function porch(g: Ctx, mid: number, h: number, variant: number) {
  arch(g, mid - 9, h - 24, 18, 24, variant === 1 ? BARK[1] : STONE[2]);
  arch(g, mid - 7, h - 22, 14, 22, DARK);
  planks(g, mid - 5, h - 19, 10, 19, 88);
  R(g, mid - 4, h - 16, 8, 6, BARK[0]);
  R(g, mid - 3, h - 15, 6, 4, variant === 1 ? WATER[1] : PAPER[0]);
  R(g, mid, h - 15, 1, 4, BARK[1]);
  R(g, mid + 2, h - 9, 2, 2, GOLD[1]);
  R(g, mid - 10, h - 1, 20, 2, STONE[1]);
  R(g, mid - 10, h - 1, 20, 1, STONE[3]);
  if (variant === 2) {
    bar(g, mid - 12, h - 25, 24, 4);
    for (const d of [-10, 8]) R(g, mid + d, h - 21, 2, 20, BARK[1]);
  }
}
function gable(g: Ctx, x: number, y: number, c: Ramp, r: number) {
  const rise = r + 2;
  for (let i = 0; i < rise; i++) {
    const w = Math.min(r - 1, i + 1);
    R(g, x - w, y - rise + i, 2 * w + 1, 1, BARK[3]);
    if (i % 3 === 0) R(g, x - w, y - rise + i, 2 * w + 1, 1, BARK[2]);
  }
  for (const d of [-1, 1]) {
    const u = x + d * (r + 1);
    line(g, x - 1, y - rise - 2, u - 1, y - 1, INK, 4);
    line(g, x - 1, y - rise - 3, u - 1, y - 2, c[3], 3);
    line(g, x, y - rise - 1, u, y, c[1], 2);
  }
  R(g, x - r, y + 1, r * 2 + 1, 2, BARK[0]);
  pane(g, x - 4, y - 8, 8, 8, true);
}
export const styleOf = (l: Building) => (l.look >> 1) % 3;

export function elevation(l: Building) {
  const w = l.w * 16;
  const f = frontOf(l.use);
  const trade = shop(l);
  const base = trade ? 39 : 31;
  const row = trade ? 24 : 21;
  const lift = base + (l.floors - 1) * row;
  const height = trade ? 34 : 24;
  const start = f.wing === "left" ? 22 : 0;
  const end = f.wing === "right" ? w - Math.round(w * 0.23) : w;
  const peak = lift + height;
  const chimney = f.flue ? Math.floor(w * f.flue) : start + Math.floor((end - start) * 0.18);
  return { start, end, base, row, lift, height, peak, chimney };
}

export function front(l: Building): Sprite {
  const spec = frontOf(l.use);
  if (spec.detached) return house(l.look % 6);
  const c = roofOf(l),
    trade = shop(l),
    w = l.w * 16;
  const { start, end, lift, height, peak, base, row, chimney } = elevation(l);
  const h = peak + 13,
    mid = w / 2,
    y = h - lift;
  const { c: art, g } = makeCanvas(w + 24, h + 5);
  g.translate(12, 0);
  const style = styleOf(l);
  const seed = trade ? l.look : style * 7 + l.w;
  const window = trade ? displayAt(l) : -64;
  if (start || end !== w) {
    const from = start ? 0 : end - 4;
    const span = start ? start + 6 : w - end + 4;
    planks(g, from + 2, h - 46, span - 4, 38, seed);
    stones(g, from + 1, h - 14, span - 2, 7, seed);
    roof(g, from, h - 70, span, 25, c, 47);
    if (window < from || window > from + span) pane(g, from + 6, h - 36, span - 13, 13, true);
    if (!start) stack(g, w - 15, h - 83, 57);
  }
  const halfTimber = style === 1 && !trade && !spec.masonry;
  if (spec.masonry) ashlar(g, start + 3, y, end - start - 6, lift - 5, seed);
  else planks(g, start + 3, y, end - start - 6, lift - 5, seed);
  stones(g, start + 1, h - 9, end - start - 2, 9, seed + 3);
  for (const x of [start + 2, end - 6]) bar(g, x, y, 4, lift - 7);
  const spans = Math.max(2, Math.floor((end - start) / (trade ? 26 : 24)));
  const dx = (end - start) / spans;
  const sill = h - base;
  for (let j = 1; j < l.floors; j++) {
    const a = sill - j * row;
    if (halfTimber) {
      R(g, start + 5, a, end - start - 10, row, PAPER[0]);
      R(g, start + 5, a, end - start - 10, 6, "#542a1f42");
    }
    for (let i = 0; i < spans; i++) {
      const x0 = Math.floor(start + dx * i);
      const x = Math.floor(x0 + dx / 2);
      if (i > 0) bar(g, x0 - 1, a, 3, row);
      if (halfTimber && dx >= 28) {
        line(g, x0 + 4, a + 4, x - 7, a + row - 3, BARK[1], 2);
        line(g, x + 6, a + row - 3, x0 + Math.floor(dx) - 5, a + 4, BARK[1], 2);
      }
      pane(g, x - 5, a + 6, 10, trade ? 12 : 10, (i * 3 + j * 2 + seed) % 5 > 1, style === 2 && dx >= 26);
    }
    bar(g, start + 1, a + row - 1, end - start - 2, 4);
    if ((style === 0 || trade) && j === 1 && dx >= 25 && !spec.industrial) {
      const u = Math.floor(start + dx * (spans - 0.5));
      planter(g, u - 8, a + row - 2, 16);
    }
  }
  for (const d of [-1, 1]) {
    const a = d < 0 ? start + 6 : mid + (trade ? 22 : 11);
    const b = d < 0 ? mid - (trade ? 22 : 11) : end - 6;
    const width = b - a;
    if (width < 12) continue;
    const x = Math.floor((a + b) / 2);
    if (Math.abs(x - window) < 26 || (trade && Math.abs(x - signOffset(l)) < 15)) continue;
    const wide = width >= 26 && style !== 2 ? 18 : 10;
    pane(g, x - wide / 2, h - 25, wide, 12, (seed + d + 2) % 4 !== 2, width >= 24 && wide === 10);
    if (style === 0 && width >= 21) planter(g, x - 8, h - 10, 16);
  }
  roof(g, start, y - height, end - start, height, c, seed);
  stack(g, chimney, h - peak - 9, seed);
  if (spec.dormer) {
    const x = mid + 5;
    planks(g, x - 12, y - 19, 24, 19, 28);
    for (const u of [x - 12, x + 9]) bar(g, u, y - 19, 3, 19);
    roof(g, x - 15, y - 32, 30, 14, c, 24);
    pane(g, x - 6, y - 15, 12, 11, true);
  } else if (spec.dial) dial(g, mid, y - 9);
  else if (style === 2 && !spec.industrial && end - start >= 58)
    gable(g, Math.floor(start + (end - start) * 0.62), y - 3, c, 13);
  if (trade) {
    shopWindow(g, l, h);
    entrance(g, mid, h);
    hanging(g, signOffset(l), h - 34, l.use);
    R(g, mid - 16, h, 32, 3, STONE[1]);
    R(g, mid - 16, h, 32, 1, STONE[3]);
    g.drawImage(thresholdDoor(0, 0).c, mid - 20, h - 22);
  } else porch(g, mid, h, style);
  return spr(art, mid + 12, h);
}
