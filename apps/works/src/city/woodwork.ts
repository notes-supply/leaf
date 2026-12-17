/** Repeated details for a street front and the room behind it. Each brush works in art pixels. */
import { BARK, CORAL, CREAM, GOLD, GREEN, INK, PAPER, SKY } from "@sequoia-leaf/kit/palette.ts";
import { ell, R, shingles } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, rng } from "@sequoia-leaf/kit/util.ts";
import type { Building } from "@sequoia-leaf/world/city";

import { ROOFS } from "../art/country/sprites.ts";
import { CLAY, IRON, LILAC, STEEL } from "../art/pal.ts";

export const WOOD = [...BARK, GOLD[0]] as const;
export type Ramp = readonly [string, string, string, string];
const [purple, tile, moss] = ROOFS;
const slate = [STEEL[0], STEEL[1], STEEL[2], STEEL[3]] as const;
export function roofOf(lot: Building): Ramp {
  switch (lot.use) {
    case "kitchen":
    case "bakery":
    case "mill":
      return tile;
    case "garden":
    case "tailor":
      return moss;
    case "inn":
    case "books":
      return purple;
    case "garage":
    case "clock":
    case "loft":
      return slate;
    case "cottage":
    case "terrace":
    case "tower":
      return [moss, slate, tile, purple][(lot.ward + (lot.look % 2)) % 4] ?? tile;
  }
}
export function roof(g: Ctx, x: number, y: number, w: number, h: number, c: Ramp, seed: number) {
  const cut = Math.round(h * 0.32);
  shingles(g, x, y, w, h, (j) => Math.round(cut * (1 - j / h)), c, seed);
  R(g, x + cut, y - 2, w - 2 * cut, 2, BARK[1]);
  R(g, x + cut, y - 2, w - 2 * cut, 1, BARK[3]);
  R(g, x, y + h, w, 2, BARK[0]);
}
export function line(g: Ctx, x: number, y: number, u: number, v: number, colour: string, width = 1): void {
  const n = Math.max(Math.abs(u - x), Math.abs(v - y), 1);
  for (let i = 0; i <= n; i++)
    R(g, Math.round(x + (i * (u - x)) / n), Math.round(y + (i * (v - y)) / n), width, width, colour);
}
export function bar(g: Ctx, x: number, y: number, w: number, h: number): void {
  R(g, x, y, w, h, WOOD[0]);
  R(g, x + 1, y + 1, w - 2, h - 2, WOOD[2]);
  if (w > h) R(g, x + 1, y + 1, w - 2, 1, WOOD[4]);
  else R(g, x + 1, y + 1, 1, h - 2, WOOD[4]);
}
export function boards(g: Ctx, x: number, y: number, w: number, h: number, wide = 5): void {
  const roll = rng(774 + x + y);
  R(g, x, y, w, h, WOOD[1]);
  for (let i = 0; i < h; i += wide) {
    const dh = Math.min(h - i, wide);
    for (let j = 0; j < w;) {
      const size = Math.min(w - j, 18 + Math.floor(43 * roll()));
      const light = roll() > 0.6;
      R(g, x + j, y + i, size - 1, dh - 1, light ? WOOD[3] : WOOD[2]);
      R(g, x + j, y + i, size - 1, 1, light ? WOOD[4] : WOOD[3]);
      R(g, x + j + 1, y + i + 2, 1, 1, WOOD[1]);
      if (size > 12) R(g, x + j + 5, y + i + 2, Math.floor(size / 3), 1, light ? WOOD[2] : WOOD[3]);
      j += size;
    }
  }
}
export function pool(g: Ctx, x: number, y: number, r: number): void {
  const light = g.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, "#ffd47863");
  light.addColorStop(0.38, "#ffb74a30");
  light.addColorStop(1, "#ffac4000");
  g.fillStyle = light;
  g.fillRect(x - r, y - r, 2 * r, 2 * r);
}
export function lamp(g: Ctx, x: number, y: number): void {
  R(g, x - 1, y - 7, 3, 12, INK);
  R(g, x - 4, y - 4, 9, 2, INK);
  R(g, x - 3, y - 3, 7, 9, WOOD[0]);
  R(g, x - 2, y - 2, 5, 6, GOLD[1]);
  R(g, x - 1, y - 1, 3, 4, CREAM);
  R(g, x - 2, y + 5, 5, 1, GOLD[0]);
  R(g, x - 2, y - 5, 5, 1, GOLD[0]);
  pool(g, x, y + 1, 20);
}
export function planter(g: Ctx, x: number, y: number, w: number): void {
  const roll = rng(43 + x * y);
  R(g, x, y, w, 7, WOOD[0]);
  R(g, x + 1, y + 1, w - 2, 4, CLAY[1]);
  R(g, x - 1, y, w + 2, 2, CLAY[2]);
  for (let i = 2; i < w - 1; i += 3) {
    const j = y - Math.floor(roll() * 4);
    ell(g, x + i, j, 3, 3, GREEN[0]);
    R(g, x + i - 2, j - 1, 4, 2, GREEN[2]);
    R(g, x + i - 1, j - 3, 3, 2, GREEN[3]);
    if (roll() > 0.3) {
      R(g, x + i, j - 4, 3, 3, roll() > 0.6 ? CORAL : GOLD[1]);
      R(g, x + i + 1, j - 4, 1, 2, CREAM);
    }
    if (roll() > 0.65) line(g, x + i, j, x + i - 1, j + 6, GREEN[2], 2);
  }
}
export function windowPane(g: Ctx, x: number, y: number, w: number, h: number, lit: boolean): void {
  R(g, x - 2, y - 2, w + 4, h + 5, WOOD[0]);
  R(g, x - 1, y - 1, w + 2, h + 2, WOOD[3]);
  R(g, x, y, w, h, lit ? GOLD[0] : LILAC[1]);
  R(g, x + 1, y + 2, w - 2, h - 4, lit ? GOLD[1] : STEEL[1]);
  R(g, x + 1, y + 4, w - 2, Math.floor(h / 2), lit ? GOLD[2] : STEEL[2]);
  for (let i = 1; i < w - 3; i += 8) {
    R(g, x + i, y + 4, 2, h - 8, lit ? "#fff0c1a8" : "#97bfd04a");
    if (i > 1) R(g, x + i - 1, y, 1, h, WOOD[1]);
  }
  for (const d of [0, 1]) {
    for (let i = 0; i < 5; i++) {
      const n = 6 - i;
      const a = d ? x + w - i - 1 : x + i;
      R(g, a, y, 1, n, CLAY[0]);
      R(g, a, y + h - n + 2, 1, n - 2, CLAY[0]);
    }
  }
  R(g, x, y + Math.floor(h / 2), w, 1, WOOD[0]);
  R(g, x + Math.floor(w / 2), y, 1, h, WOOD[1]);
  R(g, x - 3, y + h + 1, w + 6, 3, WOOD[0]);
  R(g, x - 3, y + h + 1, w + 6, 1, WOOD[5]);
  if (lit) pool(g, x + w / 2, y + h / 2, w * 0.68);
}
export function bookshelf(g: Ctx, x: number, y: number, w: number): void {
  const rand = rng(x + y + 84);
  R(g, x, y, w, 32, INK);
  for (let i = 0; i < 2; i++) {
    const by = y + 14 + i * 14;
    for (let dx = 3; dx < w - 4; dx += 3) {
      const h = 5 + Math.floor(rand() * 7);
      const c = [SKY[4], LILAC[3], PAPER[0], GREEN[2], CLAY[1], STEEL[2]][Math.floor(rand() * 6)] ?? WOOD[3];
      R(g, x + dx, by - h, 2, h, c);
      R(g, x + dx, by - h + 2, 2, 1, PAPER[1]);
    }
    bar(g, x, by, w, 4);
  }
  bar(g, x, y, w, 4);
  bar(g, x, y, 4, 32);
  bar(g, x + w - 4, y, 4, 32);
}
export function dial(g: Ctx, x: number, y: number): void {
  for (const [d, c] of [
    [15, INK],
    [13, GOLD[0]],
    [11, WOOD[0]],
    [10, PAPER[1]],
  ] as const)
    ell(g, x, y, d, d, c);
  for (let i = 0; i < 12; i++) {
    const t = (i * Math.PI) / 6;
    R(g, x + Math.round(8 * Math.cos(t)), y + Math.round(8 * Math.sin(t)), 1, 1, BARK[2]);
  }
  line(g, x, y, x + 2, y - 6, IRON[0]);
  line(g, x, y, x - 5, y + 1, IRON[0]);
  R(g, x - 1, y - 1, 3, 3, CLAY[1]);
}
