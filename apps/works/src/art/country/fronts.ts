import { BARK, CORAL, CREAM, GOLD, GREEN, INK, PAPER, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, R, shingles } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas, rng } from "@sequoia-leaf/kit/util.ts";
import { FRONT_LOOKS, frontWidth } from "@sequoia-leaf/world/sprawl";

import { arch, planks, stones } from "../machines.ts";
import { drawFern } from "../nature.ts";
import { CLAY, DARK, spr, type Sprite, STEEL } from "../pal.ts";
import { birch, pine, tree } from "../woods.ts";
import { ashlar, ROOFS } from "./sprites.ts";

type Ramp = readonly [string, string, string, string];
const WOOD = [...BARK, GOLD[0]] as const;
const [plum, tile, moss] = ROOFS;
const RAMPS: readonly Ramp[] = [moss, STEEL, tile, plum];

function roof(g: Ctx, x: number, y: number, w: number, h: number, c: Ramp, seed: number) {
  const cut = Math.round(h * 0.32);
  shingles(g, x, y, w, h, (j) => Math.round(cut * (1 - j / h)), c, seed);
  R(g, x + cut, y - 2, w - 2 * cut, 2, BARK[1]);
  R(g, x + cut, y - 2, w - 2 * cut, 1, BARK[3]);
  R(g, x, y + h, w, 2, BARK[0]);
}
function line(g: Ctx, x: number, y: number, u: number, v: number, colour: string, width = 1): void {
  const n = Math.max(Math.abs(u - x), Math.abs(v - y), 1);
  for (let i = 0; i <= n; i++)
    R(g, Math.round(x + (i * (u - x)) / n), Math.round(y + (i * (v - y)) / n), width, width, colour);
}
function bar(g: Ctx, x: number, y: number, w: number, h: number): void {
  R(g, x, y, w, h, WOOD[0]);
  R(g, x + 1, y + 1, w - 2, h - 2, WOOD[2]);
  if (w > h) R(g, x + 1, y + 1, w - 2, 1, WOOD[4]);
  else R(g, x + 1, y + 1, 1, h - 2, WOOD[4]);
}
function planter(g: Ctx, x: number, y: number, w: number): void {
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
  }
}
function pane(g: Ctx, x: number, y: number, w: number, h: number, lit: boolean, shutters = false) {
  R(g, x - 1, y - 2, w + 2, h + 4, BARK[0]);
  R(g, x, y, w, h, lit ? GOLD[0] : DARK);
  R(g, x, y, w, Math.floor(h * 0.55), lit ? GOLD[2] : WATER[0]);
  R(g, x + 1, y + 1, w - 2, 1, lit ? CREAM : STONE[0]);
  R(g, x + Math.floor(w / 2), y, 1, h, BARK[1]);
  R(g, x, y + Math.floor(h / 2), w, 1, BARK[1]);
  if (shutters)
    for (const u of [x - 5, x + w + 1]) {
      R(g, u, y - 1, 4, h + 1, BARK[0]);
      for (let j = 0; j < h - 1; j += 3) R(g, u + 1, y + j, 2, 2, GREEN[2]);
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
function porch(g: Ctx, mid: number, h: number, style: number) {
  arch(g, mid - 9, h - 24, 18, 24, style === 1 ? BARK[1] : STONE[2]);
  arch(g, mid - 7, h - 22, 14, 22, DARK);
  planks(g, mid - 5, h - 19, 10, 19, 88);
  R(g, mid - 4, h - 16, 8, 6, BARK[0]);
  R(g, mid - 3, h - 15, 6, 4, style === 1 ? WATER[1] : PAPER[0]);
  R(g, mid, h - 15, 1, 4, BARK[1]);
  R(g, mid + 2, h - 9, 2, 2, GOLD[1]);
  R(g, mid - 10, h - 1, 20, 2, STONE[1]);
  R(g, mid - 10, h - 1, 20, 1, STONE[3]);
  if (style === 2) {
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

export function front(look: number): Sprite {
  const w = frontWidth(look) * 16,
    k = look % FRONT_LOOKS;
  const floors = 1 + (k % 3),
    style = Math.floor(k / 3) % 3,
    masonry = k === 11 && w > 64;
  const c = RAMPS[(Math.floor(k / 3) + Math.floor(look / FRONT_LOOKS)) % RAMPS.length] ?? tile;
  const [base, row, height] = [31, 21, 24];
  const lift = base + (floors - 1) * row,
    peak = lift + height;
  const h = peak + 13,
    mid = w / 2,
    y = h - lift;
  const { c: art, g } = makeCanvas(w + 24, h + 5);
  g.translate(12, 0);
  const seed = style * 7 + look;
  const halfTimber = style === 1 && !masonry;
  if (masonry) ashlar(g, 3, y, w - 6, lift - 5, seed);
  else planks(g, 3, y, w - 6, lift - 5, seed);
  stones(g, 1, h - 9, w - 2, 9, seed + 3);
  for (const x of [2, w - 6]) bar(g, x, y, 4, lift - 7);
  const spans = Math.max(2, Math.floor(w / 24));
  const dx = w / spans;
  const sill = h - base;
  for (let j = 1; j < floors; j++) {
    const a = sill - j * row;
    if (halfTimber) {
      R(g, 5, a, w - 10, row, PAPER[0]);
      R(g, 5, a, w - 10, 6, "#542a1f42");
    }
    for (let i = 0; i < spans; i++) {
      const x0 = Math.floor(dx * i);
      const x = Math.floor(x0 + dx / 2);
      if (i > 0) bar(g, x0 - 1, a, 3, row);
      if (halfTimber && dx >= 28) {
        line(g, x0 + 4, a + 4, x - 7, a + row - 3, BARK[1], 2);
        line(g, x + 6, a + row - 3, x0 + Math.floor(dx) - 5, a + 4, BARK[1], 2);
      }
      pane(g, x - 5, a + 6, 10, 10, (i * 3 + j * 2 + seed) % 5 > 1, style === 2 && dx >= 26);
    }
    bar(g, 1, a + row - 1, w - 2, 4);
    if (style === 0 && j === 1 && dx >= 25) planter(g, Math.floor(dx * (spans - 0.5)) - 8, a + row - 2, 16);
  }
  for (const d of [-1, 1]) {
    const a = d < 0 ? 6 : mid + 11;
    const b = d < 0 ? mid - 11 : w - 6;
    if (b - a < 12) continue;
    const x = Math.floor((a + b) / 2);
    const wide = b - a >= 26 && style !== 2 ? 18 : 10;
    pane(g, x - wide / 2, h - 25, wide, 12, (seed + d + 2) % 4 !== 2, b - a >= 24 && wide === 10);
    if (style === 0 && b - a >= 21) planter(g, x - 8, h - 10, 16);
  }
  roof(g, 0, y - height, w, height, c, seed);
  stack(g, Math.floor(w * 0.18), h - peak - 9, seed);
  if (style === 2 && w >= 96) gable(g, Math.floor(w * 0.62), y - 3, c, 13);
  porch(g, mid, h, style);
  return spr(art, mid + 12, h);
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
function bed(seed: number): Sprite {
  const { c, g } = makeCanvas(72, 52);
  const rand = rng(seed * 39 + 138);
  ell(g, 37, 32, 28, 8, "#1b192a4a");
  ell(g, 41, 33, 24, 7, "#100e203b");
  leaves(g, 34, 32, 26, rand, seed % 2 ? PAPER[1] : GOLD[1]);
  drawFern(g, 24, 36, 13, [GREEN[1], GREEN[3], GREEN[2]], seed + 685);
  return { c, ax: 36, ay: 31 };
}

export const streetTrees: readonly (() => Sprite)[] = [
  () => tree(57, 18),
  () => birch(46, 27),
  () => tree(41, 49),
  () => tree(78, 36),
  () => pine(44, 76, 15),
  () => pine(55, 92, 44),
  () => bed(1),
  () => bed(2),
];
