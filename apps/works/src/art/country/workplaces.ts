/** At cart distance the roof and the machinery give each stop away. At the door you can see what is being loaded. */
import { BARK, EARTH, GOLD, GREEN, INK, PAPER, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { emblem } from "../../city/signs.ts";
import { bar, lamp, line, planter, roof, windowPane } from "../../city/woodwork.ts";
import { arch, gear, planks, stones } from "../machines.ts";
import { bush, drawFern } from "../nature.ts";
import { CLAY, DARK, IRON, spr, type Sprite, STEEL } from "../pal.ts";
import { birch, pine, tree } from "../woods.ts";
import { ashlar, ROOFS } from "./sprites.ts";

const [plum, brick, moss] = ROOFS;
const slate = [STEEL[0], STEEL[1], STEEL[2], STEEL[3]] as const;
const floor = 108;

function hatch(g: Ctx, mid: number, y: number, w: number, h: number) {
  arch(g, mid - w / 2 - 2, y - h - 2, w + 4, h + 2, BARK[0]);
  arch(g, mid - w / 2, y - h, w, h, DARK);
  for (const x of [mid - w / 2 - 1, mid + w / 2 - 4]) {
    planks(g, x, y - h + 5, 5, h - 5, 10);
    for (const dy of [6, h - 9]) R(g, x, y - dy, 5, 2, IRON[1]);
  }
  bar(g, mid - w / 2 - 3, y - 3, w + 6, 3);
}

function barrel(g: Ctx, x: number, y: number) {
  ell(g, x, y - 9, 8, 10, INK);
  R(g, x - 6, y - 16, 13, 16, BARK[2]);
  R(g, x - 4, y - 15, 4, 14, BARK[4]);
  for (const i of [-5, 0, 4]) R(g, x + i, y - 15, 1, 14, BARK[1]);
  for (const k of [3, 13]) {
    R(g, x - 7, y - k - 1, 15, 2, IRON[1]);
    R(g, x - 6, y - k - 1, 12, 1, IRON[4]);
  }
  ell(g, x, y - 16, 7, 3, BARK[4]);
  ell(g, x, y - 16, 5, 2, BARK[0]);
  R(g, x - 3, y - 17, 5, 1, WATER[2]);
}

function log(g: Ctx, x: number, y: number) {
  R(g, x + 3, y - 5, 26, 10, BARK[0]);
  for (let n = 0; n < 3; n++) R(g, x + 5, y - 4 + n * 3, 23 - (n === 1 ? 4 : 0), 2, n === 0 ? BARK[4] : BARK[2]);
  ell(g, x, y, 6, 6, INK);
  ell(g, x, y, 5, 5, EARTH[2]);
  ell(g, x - 1, y - 1, 4, 4, PAPER[0]);
  ell(g, x, y, 3, 3, EARTH[1]);
  ell(g, x, y, 2, 2, PAPER[0]);
  R(g, x, y, 1, 1, BARK[0]);
}
function logs(g: Ctx, x: number, y: number) {
  for (const [a, b] of [
    [6, -15],
    [0, -5],
    [12, -5],
  ] as const)
    log(g, x + a, y + b);
}

function sack(g: Ctx, x: number, y: number) {
  ell(g, x, y - 5, 7, 6, EARTH[0]);
  ell(g, x - 1, y - 6, 6, 6, PAPER[0]);
  ell(g, x - 2, y - 6, 4, 5, PAPER[1]);
  R(g, x - 3, y - 13, 6, 3, PAPER[0]);
  R(g, x - 3, y - 12, 7, 2, BARK[2]);
  R(g, x - 3, y - 15, 5, 3, PAPER[2]);
  R(g, x - 1, y - 7, 1, 5, EARTH[2]);
  for (const i of [0, 2]) line(g, x - 3, y - 9 + i, x + 1, y - 7 + i, EARTH[2]);
}
function bread(g: Ctx, x: number, y: number) {
  bar(g, x, y - 5, 25, 5);
  for (const d of [4, 12, 20]) {
    ell(g, x + d, y - 7, 4, 6, BARK[1]);
    ell(g, x + d, y - 8, 3, 5, GOLD[0]);
    for (const n of [8, 11]) line(g, x + d - 2, y - n, x + d + 1, y - n - 1, GOLD[2]);
  }
  R(g, x, y - 6, 25, 2, BARK[4]);
}

function tackle(g: Ctx, x: number, y: number, hook: number, bottom: number) {
  const high = hook > x ? x + 5 : x - 5;
  line(g, x + 2, y + 26, hook, y - 7, BARK[0], 4);
  line(g, x + 2, y + 26, hook, y - 7, BARK[3], 2);
  bar(g, x - 1, y - 10, 6, bottom - y + 10);
  line(g, high, y - 8, hook, y - 8, BARK[0], 5);
  line(g, high, y - 8, hook, y - 8, BARK[4], 2);
  ell(g, hook + 1, y - 6, 4, 4, IRON[1]);
  ell(g, hook + 1, y - 6, 2, 2, GOLD[0]);
  R(g, hook, y - 4, 2, 33, BARK[0]);
  R(g, hook, y - 4, 1, 32, EARTH[2]);
  for (const n of [-1, 1]) line(g, hook, y + 26, hook + n * 10, y + 38, EARTH[2], 2);
  R(g, x - 2, y, 8, 3, IRON[2]);
  R(g, x - 2, bottom - 5, 8, 4, IRON[2]);
}

function wharf(g: Ctx) {
  planks(g, 2, 98, 108, 11, 45);
  for (const x of [4, 19, 88, 103]) {
    bar(g, x, 85, 5, 25);
    for (const k of [88, 90]) R(g, x - 1, k, 7, 1, PAPER[0]);
  }
  // The loft over the net shed, with a boarded end and net floats drying on the eaves.
  planks(g, 8, 49, 56, 50, 24);
  roof(g, 4, 25, 64, 23, slate, 5);
  windowPane(g, 17, 53, 14, 13, true);
  windowPane(g, 41, 53, 14, 13, false);
  hatch(g, 37, 100, 26, 24);
  bar(g, 4, 70, 64, 4);
  for (const x of [9, 56]) bar(g, x, 73, 4, 25);
  for (let i = 0; i < 11; i++) {
    const x = 10 + i * 5,
      y = 74 + Math.round(Math.sin(i * 0.32) * 4);
    R(g, x, y, 5, 1, EARTH[2]);
    if (i % 2 === 0) ell(g, x + 1, y + 1, 2, 2, i % 4 === 0 ? CLAY[1] : PAPER[0]);
  }
  tackle(g, 68, 29, 94, 105);
  // Fish on the slings.
  planks(g, 82, 66, 24, 12, 77);
  for (const y of [65, 68]) {
    ell(g, 94, y, 6, 2, WATER[2]);
    R(g, 87, y - 1, 3, 3, STEEL[3]);
    R(g, 97, y, 1, 1, INK);
  }
  for (const x of [83, 102]) R(g, x, 66, 3, 12, BARK[0]);
  barrel(g, 14, 108);
  barrel(g, 79, 107);
}

function mason(g: Ctx) {
  // A block slung between the arch and the cutting shed.
  ashlar(g, 6, 62, 47, 44, 12);
  for (const x of [4, 41]) stones(g, x, 44, 15, 64, x + 22);
  for (const x of [2, 39]) ashlar(g, x, 40, 19, 6, 29);
  arch(g, 13, 49, 35, 57, STONE[0]);
  arch(g, 16, 52, 29, 54, STONE[2]);
  arch(g, 20, 56, 21, 50, DARK);
  R(g, 27, 48, 7, 11, PAPER[1]);
  ashlar(g, 58, 56, 46, 51, 81);
  roof(g, 53, 35, 55, 21, plum, 77);
  windowPane(g, 82, 63, 15, 18, true);
  hatch(g, 70, 108, 18, 30);
  tackle(g, 56, 28, 30, 106);
  stones(g, 19, 65, 24, 16, 25);
  R(g, 20, 65, 23, 2, STONE[3]);
  for (const x of [22, 36]) R(g, x, 64, 2, 17, BARK[1]);
  for (const y of [97, 103]) stones(g, 4, y, 31, 6, y);
  stones(g, 85, 92, 24, 16, 80);
}

function mill(g: Ctx) {
  // A low grain room behind the whitewashed tower. The sails are drawn across the tapered wall.
  planks(g, 59, 69, 46, 37, 42);
  roof(g, 55, 47, 54, 23, moss, 24);
  windowPane(g, 86, 80, 11, 11, true);
  stones(g, 74, 99, 31, 9, 92);
  for (let y = 29; y <= 107; y++) {
    const r = 15 + Math.floor((y - 29) / 7);
    R(g, 44 - r, y, 2 * r, 1, EARTH[1]);
    R(g, 46 - r, y, 2 * r - 6, 1, PAPER[0]);
    R(g, 51 - r, y, r - 2, 1, PAPER[1]);
    if (y % 7 === 0) {
      R(g, 50 - r + (y % 3) * 3, y, 6, 1, PAPER[0]);
      R(g, 44 + r - 10, y, 6, 1, EARTH[2]);
    }
  }
  roof(g, 19, 12, 50, 21, brick, 72);
  for (const y of [64, 69]) bar(g, 16, y, 57, 4);
  for (let x = 19; x < 73; x += 8) R(g, x, 61, 2, 11, BARK[2]);
  for (const x of [23, 62]) line(g, x, 73, x + (x < 44 ? 7 : -7), 81, BARK[1], 3);
  hatch(g, 44, 109, 22, 28);
  sack(g, 21, 108);
  sack(g, 12, 110);
  sack(g, 80, 108);
  // One fixed vane centre. Wind is turned by the townsfolk pass.
  ell(g, 44, 45, 7, 7, BARK[0]);
  ell(g, 44, 45, 5, 5, GOLD[0]);
}
const canvasSails = new Map<number, HTMLCanvasElement>();
export function sails(t: number): HTMLCanvasElement {
  // Four equal canvas vanes. Only a quarter turn is needed, shared between every pass.
  const frame = Math.floor(t * 8) % 32;
  const kept = canvasSails.get(frame);
  if (kept) return kept;
  const { c, g } = makeCanvas(90, 90);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI * (0.16 + 0.5 * (k + frame / 32));
    const dx = Math.cos(a),
      dy = Math.sin(a);
    const at = (d: number, side: number) =>
      [Math.round(44 + d * dx - side * dy), Math.round(44 + d * dy + side * dx)] as const;
    for (let i = 12; i <= 42; i++) {
      const w = i < 18 ? 5 : 8;
      line(g, ...at(i, 1), ...at(i, w), i % 5 === 2 ? EARTH[2] : i % 5 === 3 ? PAPER[0] : PAPER[1], 2);
    }
    line(g, ...at(0, 0), ...at(43, 0), BARK[0], 3);
    line(g, ...at(0, 0), ...at(43, 0), BARK[4]);
    line(g, ...at(17, 8), ...at(42, 8), BARK[1]);
  }
  ell(g, 45, 45, 6, 6, BARK[0]);
  ell(g, 45, 45, 4, 4, GOLD[0]);
  ell(g, 45, 45, 2, 2, IRON[1]);
  const out = spr(c, 45, 45).c;
  canvasSails.set(frame, out);
  return out;
}

function stack(g: Ctx, x: number, y: number) {
  stones(g, x, y, 10, 46, 89);
  R(g, x - 1, y, 12, 4, IRON[1]);
  R(g, x - 1, y, 12, 1, STEEL[3]);
  for (const k of [8, 29]) R(g, x, y + k, 10, 3, IRON[2]);
}
function sawmill(g: Ctx) {
  stack(g, 85, 11);
  stack(g, 72, 23);
  planks(g, 5, 64, 100, 42, 11);
  R(g, 8, 66, 95, 32, DARK);
  for (const x of [5, 38, 71]) {
    for (let i = 0; i < 30; i++) {
      const n = Math.round(i * 0.91);
      R(g, x + i, 34 + n, 2, 29 - n, STEEL[1]);
      if (i < 14 && i % 4 !== 0) R(g, x + i, 41 + n, 2, 20 - n, WATER[1]);
    }
    line(g, x, 33, x + 32, 60, IRON[0], 5);
    line(g, x, 33, x + 32, 60, STEEL[3], 2);
    bar(g, x, 35, 4, 28);
  }
  bar(g, 3, 62, 104, 5);
  for (const x of [6, 45, 99]) bar(g, x, 66, 6, 42);
  for (const x of [13, 52]) line(g, x + 9, 66, x, 80, BARK[3], 3);
  windowPane(g, 20, 71, 16, 13, true);
  gear(g, 73, 84, 15, 12, 0, STEEL[3], IRON[2]);
  ell(g, 73, 84, 4, 4, IRON[1]);
  ell(g, 73, 84, 2, 2, GOLD[0]);
  for (const y of [89, 95, 101]) bar(g, 41, y, 69, 6);
  logs(g, 6, 106);
}

function granary(g: Ctx) {
  for (const [x, y] of [
    [5, 34],
    [66, 20],
  ] as const) {
    for (let i = 0; i < 40; i++) {
      const n = Math.abs(i - 16);
      R(g, x + i, y, 1, floor - y, n > 17 ? EARTH[0] : i % 4 === 0 ? BARK[1] : n < 9 ? BARK[4] : BARK[3]);
    }
    for (let j = y + 10; j < 103; j += 16) {
      R(g, x - 1, j, 42, 3, IRON[1]);
      R(g, x, j, 35, 1, STEEL[2]);
    }
    for (let i = 0; i <= 19; i++) {
      const r = Math.ceil(i * 1.17);
      R(g, x + 20 - r, y - 16 + i, 2 * r + 1, 1, CLAY[0]);
      R(g, x + 20 - r, y - 16 + i, r + 6, 1, CLAY[1]);
      if (i % 3 === 0) R(g, x + 20 - r, y - 16 + i, r + 6, 1, BARK[2]);
    }
    bar(g, x + 15, y - 16, 11, 3);
  }
  planks(g, 34, 41, 44, 65, 58);
  roof(g, 28, 21, 56, 22, moss, 36);
  windowPane(g, 47, 48, 18, 14, true);
  hatch(g, 56, 109, 30, 34);
  for (const x of [18, 85]) {
    planks(g, x, 75, 11, 32, x);
    for (const dy of [0, 7, 14, 21, 28]) R(g, x, 75 + dy, 11, 2, BARK[0]);
  }
  sack(g, 14, 109);
  sack(g, 23, 107);
  sack(g, 94, 108);
}

function bakery(g: Ctx) {
  stack(g, 85, 10);
  ashlar(g, 5, 50, 67, 58, 8);
  roof(g, 0, 21, 79, 31, brick, 42);
  planks(g, 24, 28, 29, 25, 11);
  roof(g, 19, 15, 39, 14, plum, 35);
  windowPane(g, 32, 34, 13, 12, true);
  windowPane(g, 14, 63, 22, 19, true);
  hatch(g, 54, 108, 20, 34);
  for (const x of [7, 41, 64]) bar(g, x, 53, 4, 55);
  planter(g, 11, 86, 28);
  ell(g, 87, 81, 21, 26, CLAY[0]);
  stones(g, 65, 85, 45, 22, 32);
  for (let i = 0; i < 4; i++) {
    const w = 12 + i * 4;
    R(g, 87 - w, 61 + 6 * i, w * 2, 5, CLAY[1]);
    R(g, 87 - w, 61 + 6 * i, w * 2, 1, CLAY[2]);
  }
  arch(g, 73, 76, 28, 23, BARK[0]);
  arch(g, 76, 79, 22, 17, INK);
  for (let i = 0; i < 8; i++) {
    const h = (i * 17) % 10;
    R(g, 79 + i * 2, 91 - h, 2, h + 6, CLAY[2]);
    R(g, 79 + i * 2, 94 - Math.floor(h / 2), 2, Math.floor(h / 2) + 4, GOLD[2]);
  }
  bar(g, 69, 97, 37, 4);
  bread(g, 13, 107);
}

export const lanterns = [
  [54, 83],
  [49, 77],
  [60, 88],
  [47, 75],
  [73, 79],
  [43, 69],
] as const;
const stops = [wharf, mason, mill, sawmill, granary, bakery];

function supplies(n: number): Sprite {
  const { c, g } = makeCanvas(48, 48);
  if (n === 0) {
    barrel(g, 11, 42);
    barrel(g, 31, 37);
    barrel(g, 26, 46);
  } else if (n === 1) {
    for (const y of [35, 24]) stones(g, 4, y, 39, 11, y);
    stones(g, 11, 13, 22, 12, 93);
    for (const x of [14, 29]) R(g, x, 13, 2, 33, BARK[1]);
  } else if (n === 2 || n === 4) {
    for (let i = 0; i < (n === 2 ? 3 : 2); i++) sack(g, 13 + i * 11, 33);
    if (n === 4) {
      for (let i = 0; i < 12; i++) {
        const x = 31 + ((i * 7) % 13);
        const y = 12 + ((i * 13) % 11);
        line(g, x, y, 37, 44, EARTH[2]);
        ell(g, x, y, 2, 4, GOLD[0]);
      }
      R(g, 31, 27, 13, 2, BARK[2]);
    }
    sack(g, 9, 43);
    sack(g, 21, 47);
  } else if (n === 3) logs(g, 6, 43);
  else if (n === 5) {
    bar(g, 9, 24, 4, 22);
    bar(g, 34, 24, 4, 22);
    bread(g, 11, 44);
    bread(g, 11, 31);
  } else {
    const tuft = bush(27 + n, 14 + n, n * 5, GREEN);
    g.drawImage(tuft.c, n % 2 ? 7 : 1, 15);
    for (const x of [9, 20, 39]) drawFern(g, x, 44, 8 + ((x * n) % 11), GREEN, n * 13 + x);
  }
  return spr(c, 24, 47);
}

/** A folded canvas roof, the shop mark and a counter packed for market day. */
function canopy(n: number): Sprite {
  const { c, g } = makeCanvas(64, 64);
  const cloth = n === 0 ? moss : n === 1 ? brick : plum;
  ell(g, 31, 58, 31, 5, "#20121c82");
  for (const x of [6, 53]) {
    bar(g, x, 13, 5, 48);
    R(g, x - 1, 58, 7, 4, STONE[0]);
    R(g, x, 58, 5, 2, STONE[2]);
  }
  planks(g, 9, 24, 46, 26, 333 + n);
  R(g, 10, 26, 44, 21, "#24152094");
  bar(g, 7, 37, 49, 4);
  planks(g, 4, 47, 56, 14, 349 + n);
  bar(g, 2, 45, 60, 5);
  for (const x of [5, 51]) bar(g, x, 49, 6, 12);
  for (let i = 0; i < 16; i++) {
    const dx = Math.round(6 * (1 - i / 15));
    const wd = 62 - 2 * dx;
    R(g, 1 + dx, i + 6, wd, 1, BARK[0]);
    for (let j = 0; j < 7; j++) {
      const a = 2 + dx + Math.round((j * (wd - 2)) / 7);
      const b = 2 + dx + Math.round(((j + 1) * (wd - 2)) / 7);
      const tint = j % 2 === 0 ? cloth : PAPER;
      R(g, a, i + 6, b - a, 1, i < 3 ? tint[1] : tint[2]);
      R(g, a, i + 6, 1, 1, tint[1]);
      if (i === 15) {
        R(g, a, 22, b - a, 4, tint[0]);
        R(g, a + 1, 22, b - a - 2, 5, tint[1]);
        R(g, a + 1, 22, b - a - 2, 2, tint[2]);
      }
    }
  }
  bar(g, 5, 3, 54, 4);
  bar(g, 22, 6, 20, 16);
  R(g, 24, 8, 16, 12, BARK[1]);
  g.drawImage(emblem(n === 0 ? "garden" : n === 1 ? "bakery" : "books"), 26, 9);
  lamp(g, 8, 32);
  if (n === 0) {
    for (const [x, y] of [
      [17, 44],
      [44, 41],
      [54, 59],
      [6, 59],
    ] as const) {
      R(g, x - 4, y - 8, 8, 9, CLAY[0]);
      R(g, x - 2, y - 7, 5, 7, CLAY[1]);
      R(g, x - 5, y - 9, 10, 3, GOLD[0]);
      drawFern(g, x, y - 9, 11, GREEN, x * 7);
      for (const d of [-3, 2]) ell(g, x + d, y - 16 + d, 2, 2, d < 0 ? GOLD[2] : PAPER[2]);
    }
    planter(g, 29, 44, 27);
  } else if (n === 1) {
    bread(g, 13, 46);
    bread(g, 32, 45);
    sack(g, 6, 61);
    for (const x of [18, 31, 44]) ell(g, x, 35, 5, 2, GOLD[1]);
  } else {
    for (let i = 0; i < 12; i++) {
      const x = 14 + i * 3;
      const col = [moss, brick, slate, plum][(i * 7) % 4] ?? brick;
      const h = 7 + ((i * 3) % 5);
      R(g, x, 37 - h, 3, h, col[1]);
      R(g, x, 38 - h, 1, h - 2, col[3]);
      R(g, x, 35, 2, 1, GOLD[1]);
    }
    for (const [a, b] of [
      [12, 45],
      [40, 45],
      [48, 61],
    ] as const)
      for (let j = 0; j < 3; j++) {
        R(g, a + (j % 2), b - j * 4 - 4, 14, 4, j % 2 ? brick[1] : moss[1]);
        R(g, a + 2, b - j * 4 - 3, 11, 2, PAPER[1]);
      }
  }
  return spr(c, 32, 63);
}

export function* loadingBays() {
  const workplace: Sprite[] = [],
    stock: Sprite[] = [];
  for (const [i, draw] of stops.entries()) {
    const { c, g } = makeCanvas(112, 112);
    draw(g);
    const fixture = lanterns[i];
    if (fixture) lamp(g, fixture[0], fixture[1]);
    workplace.push(spr(c, 56, 110));
    yield;
  }
  for (let i = 0; i < stops.length + 3; i++) {
    stock.push(supplies(i));
    yield;
  }
  const grove: Sprite[] = [];
  for (const draw of [
    () => tree(57, 18),
    () => birch(46, 27),
    () => tree(41, 49),
    () => tree(78, 36),
    () => pine(44, 76, 15),
    () => pine(55, 92, 44),
  ]) {
    grove.push(draw());
    yield;
  }
  return { workplace, stock, grove, pavilion: [canopy(0), canopy(1), canopy(2)] };
}
