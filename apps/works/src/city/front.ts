import { signOffset } from "@sequoia-leaf/country/city/green.ts";
/** The same plank, stone foot, lantern, roof and ink rim as the houses round Guild Green. */
import { BARK, CREAM, GOLD, INK, PAPER, STONE } from "@sequoia-leaf/kit/palette.ts";
import { R, shingles } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { type Building, shop } from "@sequoia-leaf/world/city";

import { ashlar, house } from "../art/country/sprites.ts";
import { arch, lantern, planks, stones } from "../art/machines.ts";
import { DARK, spr, type Sprite } from "../art/pal.ts";
import { hanging } from "./signs.ts";
import { dial, type Ramp, roofOf } from "./woodwork.ts";

function pane(g: Ctx, x: number, y: number, w: number, h: number, lit: boolean): void {
  R(g, x - 1, y - 1, w + 2, h + 2, BARK[0]);
  R(g, x, y, w, h, lit ? GOLD[1] : DARK);
  R(g, x, y, w, Math.floor(h * 0.4), lit ? GOLD[2] : STONE[0]);
  R(g, x + Math.floor(w / 2), y, 1, h, BARK[1]);
  R(g, x, y + Math.floor(h / 2), w, 1, BARK[1]);
  R(g, x - 2, y + h + 1, w + 4, 2, BARK[2]);
  R(g, x - 2, y + h + 1, w + 4, 1, BARK[4]);
}
function roof(g: Ctx, x: number, y: number, w: number, h: number, c: Ramp, seed: number) {
  const cut = Math.round(h * 0.32);
  shingles(g, x, y, w, h, (j) => Math.round(cut * (1 - j / h)), c, seed);
  R(g, x + cut, y - 2, w - 2 * cut, 2, BARK[1]);
  R(g, x + cut, y - 2, w - 2 * cut, 1, BARK[3]);
  R(g, x, y + h, w, 2, BARK[0]);
}
function stack(g: Ctx, x: number, y: number, seed: number) {
  stones(g, x, y, 9, 21, seed);
  R(g, x - 1, y, 11, 3, STONE[0]);
  R(g, x - 1, y, 11, 1, STONE[2]);
}
function door(g: Ctx, mid: number, h: number, trade: boolean): void {
  const r = trade ? 13 : 7,
    tall = trade ? 30 : 22;
  arch(g, mid - r - 2, h - tall - 2, r * 2 + 4, tall + 2, STONE[2]);
  arch(g, mid - r, h - tall, r * 2, tall, DARK);
  if (trade) {
    arch(g, mid - r + 2, h - tall + 2, r * 2 - 4, tall - 2, BARK[0]);
    R(g, mid - 6, h - 21, 12, 21, INK);
    for (const dx of [-11, 7]) {
      planks(g, mid + dx, h - 23, 4, 23, 37);
      for (const y of [5, 17]) R(g, mid + dx, h - y, 4, 1, INK);
    }
    R(g, mid - 5, h - 3, 10, 3, GOLD[0]);
    for (const d of [-1, 1]) lantern(g, mid + d * 19 - 2, h - 23, GOLD[2], CREAM);
  } else {
    planks(g, mid - r + 2, h - tall + 3, r * 2 - 4, tall - 3, 88);
    R(g, mid + 2, h - 10, 2, 2, GOLD[1]);
  }
}
export function front(l: Building): Sprite {
  if (l.use === "cottage") return house(l.look % 6);
  const c = roofOf(l),
    trade = shop(l),
    w = l.w * 16;
  const h = trade ? 130 : l.use === "tower" ? 125 : l.floors === 2 ? 78 : 95;
  const { c: art, g } = makeCanvas(w + 24, h + 5);
  g.translate(12, 0);
  const mid = w / 2;
  const masonry = l.use === "books" || l.use === "clock" || l.use === "tower";
  const lift = trade ? (l.floors === 3 ? 74 : 58) : l.floors * 18 + 5;
  const y = h - lift;
  const annex = l.use === "inn" || l.use === "bakery" || l.use === "mill";
  const end = annex ? w - Math.round(w * 0.23) : w;
  const start = l.use === "tailor" || l.use === "loft" ? 22 : 0;
  // A rear wing and a lower bakehouse give each building its own outline against the trees.
  if (start || annex) {
    const from = start ? 0 : end - 4;
    const span = start ? start + 6 : w - end + 4;
    planks(g, from + 2, h - 46, span - 4, 36, l.look);
    stones(g, from + 1, h - 14, span - 2, 7, l.look);
    roof(g, from, h - 70, span, 25, c, 47);
    pane(g, from + 6, h - 36, span - 13, 13, true);
    if (annex) stack(g, w - 15, h - 83, 57);
  }
  if (masonry) ashlar(g, start + 3, y, end - start - 6, lift - 5, l.look);
  else planks(g, start + 3, y, end - start - 6, lift - 5, l.look);
  stones(g, start + 1, h - 9, end - start - 2, 9, l.look + 3);
  for (const x of [start + 2, end - 6]) {
    R(g, x, y, 4, lift - 7, BARK[1]);
    R(g, x, y, 1, lift - 7, BARK[3]);
  }
  const spans = trade ? Math.max(3, Math.floor((end - start) / 25)) : 3;
  const dx = (end - start) / spans;
  for (let i = 0; i < spans; i++) {
    const x = Math.floor(start + dx * (i + 0.5));
    if (Math.abs(x - mid) > 24) pane(g, x - 6, h - 28, 12, 14, (l.look + i) % 4 !== 2);
    if (lift >= 52) pane(g, x - 5, y + 9, 10, 12, (l.look + i * 3) % 5 > 0);
  }
  if (lift >= 52) {
    R(g, start + 1, y + 25, end - start - 2, 3, BARK[0]);
    R(g, start + 1, y + 25, end - start - 2, 1, BARK[3]);
  }
  door(g, mid, h, trade);
  const height = trade ? 39 : 25;
  roof(g, start, y - height, end - start, height, c, l.look);
  stack(g, start + Math.floor((end - start) * 0.18), y - height - 9, l.look);
  if (l.use === "inn" || l.use === "loft") {
    const x = mid + 5;
    planks(g, x - 12, y - 23, 24, 22, 28);
    roof(g, x - 15, y - 37, 30, 15, c, 24);
    pane(g, x - 7, y - 18, 14, 12, true);
  } else if (l.use === "clock" || l.use === "tower") dial(g, mid, y - 9);
  if (trade) {
    if (l.use === "kitchen" || l.use === "tailor") {
      const x = l.use === "kitchen" ? 6 : mid + 23;
      for (let j = 0; j < 6; j++) {
        R(g, x + 6 * j, h - 38, 6, 9, j % 2 ? PAPER[1] : c[2]);
        R(g, x + 6 * j, h - 30, 6, 3, j % 2 ? PAPER[0] : c[1]);
      }
    }
    hanging(g, signOffset(l), h - 34, l.use);
    R(g, mid - 16, h, 32, 3, STONE[1]);
    R(g, mid - 16, h, 32, 1, STONE[3]);
  }
  return spr(art, mid + 12, h);
}
