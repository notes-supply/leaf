import { booths } from "@sequoia-leaf/core/places.ts";
import { BARK, CREAM, EARTH, GOLD, GREEN, INK, PAPER, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, R, shingles } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, hash, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { brush } from "../brush.ts";
import { arch, crate, lantern, planks, PURPLE, stones, workshop } from "../machines.ts";
import { CLAY, DARK, spr, type Sprite } from "../pal.ts";

/** The roofs a house may have: the town's purple, fired clay, and moss. */
export const ROOFS = [PURPLE, [CLAY[0], CLAY[0], CLAY[1], CLAY[2]], [GREEN[0], GREEN[1], GREEN[2], GREEN[3]]] as const;

/** A house: plank walls on a stone foot under a shingled roof, a door, a lit window and a chimney. */
export function house(look: number): Sprite {
  const w = 40 + (look % 2) * 8;
  const { c, g } = makeCanvas(w, 46);
  planks(g, 2, 24, w - 4, 18, 61 + look);
  stones(g, 1, 40, w - 2, 6, 63 + look);
  R(g, 2, 24, w - 4, 2, BARK[0]);
  for (const x of [1, w - 4]) {
    R(g, x, 24, 3, 18, BARK[1]);
    R(g, x, 24, 1, 18, BARK[3]);
  }
  const door = Math.floor(w / 2) - 4 + (look === 1 ? 8 : 0);
  arch(g, door, 29, 9, 17, STONE[2]);
  arch(g, door + 1, 30, 7, 16, BARK[0]);
  R(g, door + 2, 33, 5, 13, BARK[2]);
  R(g, door + 5, 39, 1, 1, GOLD[1]);
  const pane = look === 1 ? 6 : w - 14;
  R(g, pane, 28, 8, 8, BARK[0]);
  R(g, pane + 1, 29, 6, 6, GOLD[1]);
  R(g, pane + 1, 29, 6, 2, GOLD[2]);
  R(g, pane + 4, 29, 1, 6, BARK[1]);
  shingles(g, 0, 6, w, 19, (r) => Math.round((19 - r) * 0.34), ROOFS[look % ROOFS.length] ?? PURPLE, 67 + look);
  R(g, 6, 4, w - 12, 2, BARK[1]);
  R(g, 0, 24, w, 1, SKY[0]);
  const chimney = look === 2 ? 6 : w - 12;
  stones(g, chimney, 0, 6, 12, 69);
  R(g, chimney - 1, 0, 8, 2, STONE[0]);
  return spr(c, w / 2, 46);
}

/** Dressed sandstone in courses of blocks, each course set half a block on from the one under it, lit along its tops. */
export function ashlar(g: Ctx, x: number, y: number, w: number, h: number, seed: number): void {
  R(g, x, y, w, h, EARTH[1]);
  for (let r = 0; r * 4 < h; r++) {
    const by = y + r * 4;
    const bh = Math.min(3, y + h - by);
    for (let bx = x - (r % 2) * 4; bx < x + w; bx += 8) {
      const [x0, x1] = [Math.max(x, bx), Math.min(x + w, bx + 7)];
      if (x1 <= x0) continue;
      const pale = hash(bx, r, seed) > 0.75;
      R(g, x0, by, x1 - x0, bh, pale ? PAPER[1] : PAPER[0]);
      R(g, x0, by, x1 - x0, 1, pale ? PAPER[2] : PAPER[1]);
    }
  }
}

/** The well: a ring of stone with a little roof over its rope. */
export function well(): Sprite {
  const { c, g } = makeCanvas(22, 30);
  R(g, 3, 6, 2, 18, BARK[2]);
  R(g, 17, 6, 2, 18, BARK[2]);
  shingles(g, 0, 0, 22, 8, (r) => Math.round((8 - r) * 0.5), PURPLE, 71);
  R(g, 10, 8, 1, 10, BARK[4]);
  R(g, 9, 17, 3, 3, BARK[1]);
  stones(g, 1, 19, 20, 11, 73);
  ell(g, 11, 20, 8, 2.4, DARK);
  ell(g, 11, 20.5, 6, 1.4, WATER[1]);
  return spr(c, 11, 30);
}

/** A signpost: two boards on a post, pointing down two of the roads. */
export function sign(): Sprite {
  const { c, g } = makeCanvas(20, 26);
  R(g, 9, 2, 2, 24, BARK[2]);
  R(g, 9, 2, 1, 24, BARK[4]);
  R(g, 8, 0, 4, 2, GOLD[0]);
  R(g, 2, 5, 14, 5, BARK[3]);
  R(g, 0, 7, 2, 1, BARK[3]);
  R(g, 4, 7, 9, 1, CREAM);
  R(g, 5, 13, 14, 5, BARK[3]);
  R(g, 19, 15, 1, 1, BARK[3]);
  R(g, 7, 15, 9, 1, CREAM);
  R(g, 7, 24, 6, 2, STONE[1]);
  return spr(c, 10, 26);
}

/** A town's notice board: planks between two posts under a little shingled roof, with notices pinned to it. */
function board(): Sprite {
  const { c, g } = makeCanvas(28, 28);
  for (const x of [4, 22]) {
    R(g, x, 6, 2, 22, BARK[2]);
    R(g, x, 6, 1, 22, BARK[4]);
    R(g, x - 1, 26, 4, 2, STONE[1]);
  }
  R(g, 5, 9, 18, 12, BARK[3]);
  R(g, 5, 9, 18, 1, BARK[4]);
  R(g, 5, 20, 18, 1, BARK[1]);
  R(g, 7, 11, 5, 7, CREAM);
  for (const y of [13, 15]) R(g, 8, y, 3, 1, BARK[1]);
  R(g, 14, 11, 4, 4, CREAM);
  R(g, 15, 12, 2, 1, BARK[1]);
  R(g, 14, 16, 7, 3, CREAM);
  R(g, 15, 17, 4, 1, BARK[1]);
  R(g, 19, 11, 2, 2, GOLD[1]);
  shingles(g, 1, 0, 26, 7, (r) => Math.round((7 - r) * 0.5), PURPLE, 79);
  return spr(c, 14, 28);
}

/** A lamp on a post: the Works' lantern, lit. */
export function lamp(): Sprite {
  const { c, g } = makeCanvas(7, 22);
  R(g, 3, 6, 1, 16, BARK[1]);
  R(g, 2, 20, 3, 2, STONE[1]);
  lantern(g, 1, 0, GOLD[2], CREAM);
  return spr(c, 3, 22);
}

/** A stack of the Works' crates: two side by side and one stood on them. */
export function crates(): Sprite {
  const [big, small, open] = [crate(true, false), crate(false, false), crate(false, true)];
  const { c, g } = makeCanvas(30, 30);
  g.drawImage(big.c, 0, 30 - big.c.height);
  g.drawImage(open.c, 15, 30 - open.c.height);
  g.drawImage(small.c, 6, 30 - big.c.height - small.c.height + 6);
  return { c, ax: 15, ay: 29 };
}

function stall({ seller, angled }: (typeof booths)[number], look: number): Sprite {
  const { c, g } = makeCanvas(32, 44);
  const kit = brush(g);
  const cloth = seller.stripe(kit);
  const tilt = (x: number) => (angled ? Math.floor((31 - x) / 8) : 0);
  for (const x of [3, 27]) {
    R(g, x - 1, 9, 4, 32, BARK[0]);
    R(g, x, 9, 2, 32, BARK[2]);
    R(g, x, 9, 1, 32, BARK[4]);
  }
  for (let x = 0; x < 32; x++) {
    const y = 1 + tilt(x);
    const shade = (x + (angled ? 1 : 0)) % 8 < 4;
    const wave = Number(x % 4 === 1 || x % 4 === 2);
    R(g, x, y, 1, 9 + wave, BARK[0]);
    R(g, x, y + 1, 1, 7 + wave, shade ? cloth : PAPER[1]);
    R(g, x, y + 1, 1, 1, shade ? GOLD[0] : PAPER[2]);
    R(g, x, y + 6, 1, 2 + wave, shade ? cloth : CREAM);
    R(g, x, y + 5, 1, 1, shade ? BARK[2] : PAPER[0]);
  }
  const lampX = angled ? 25 : 3;
  R(g, lampX + 2, 9, 1, 5, INK);
  lantern(g, lampX, 13, GOLD[0], CREAM);
  planks(g, 2, 27, 28, 14, 151 + look);
  R(g, 1, 26, 30, 3, BARK[0]);
  R(g, 1, 26, 30, 1, PAPER[0]);
  R(g, 2, 27, 28, 1, BARK[4]);
  R(g, 2, 40, 28, 2, DARK);
  for (const x of [3, 26]) {
    R(g, x, 29, 3, 11, BARK[1]);
    R(g, x, 29, 1, 11, BARK[4]);
    R(g, x + 1, 30, 1, 1, GOLD[0]);
  }
  for (const [x, goods] of [
    [7, seller.goods[0]],
    [25, seller.goods[1]],
  ] as const) {
    kit.save();
    kit.translate(x, 25 + (x === 7 && angled ? 1 : 0));
    goods(kit);
    kit.restore();
  }
  R(g, 11, 29, 10, 7, BARK[0]);
  R(g, 12, 29, 8, 6, cloth);
  R(g, 13, 31, 6, 1, PAPER[1]);
  R(g, 15, 30, 2, 4, CREAM);
  R(g, 13, 34, 6, 1, GOLD[1]);
  return spr(c, 16, 43);
}

/** A handcart: a plank bed on two spoked wheels, its handles down, sacks or crates on it. */
function cart(look: number): Sprite {
  const { c, g } = makeCanvas(32, 26);
  planks(g, 2, 10, 24, 7, 161 + look);
  R(g, 2, 10, 24, 1, BARK[4]);
  R(g, 26, 14, 6, 2, BARK[2]);
  if (look % 2 === 0) {
    for (const [x, y] of [
      [4, 5],
      [11, 4],
      [18, 5],
    ] as const) {
      ell(g, x + 3, y + 3, 3.5, 3, PAPER[0]);
      R(g, x + 2, y, 3, 1, PAPER[1]);
    }
  } else {
    const box = crate(false, false);
    g.drawImage(box.c, 4, 10 - box.c.height + 2);
    g.drawImage(box.c, 14, 10 - box.c.height + 2);
  }
  for (const x of [8, 20]) {
    ell(g, x, 20, 5, 5, BARK[1]);
    ell(g, x, 20, 3, 3, BARK[3]);
    R(g, x - 3, 20, 7, 1, BARK[1]);
    R(g, x, 17, 1, 7, BARK[1]);
  }
  return spr(c, 16, 25);
}

/** A bench seen from behind, facing away: its back nearest, the seat beyond it. */
function benchBack(): Sprite {
  const { c, g } = makeCanvas(28, 14);
  R(g, 1, 2, 26, 3, BARK[3]);
  R(g, 1, 2, 26, 1, BARK[4]);
  R(g, 2, 6, 24, 4, BARK[2]);
  for (let x = 4; x < 26; x += 4) R(g, x, 6, 1, 4, BARK[1]);
  for (const x of [3, 22]) {
    R(g, x, 10, 3, 4, STONE[1]);
    R(g, x, 10, 3, 1, STONE[2]);
  }
  return spr(c, 14, 13);
}

/** A bench seen side on, facing east (`east`) or west: its seat a short plank, its back upright on one side. */
function benchSide(east: boolean): Sprite {
  const { c, g } = makeCanvas(12, 16);
  const back = east ? 1 : 8;
  R(g, back, 1, 3, 9, BARK[2]);
  R(g, back, 1, 1, 9, BARK[4]);
  R(g, 1, 7, 10, 3, BARK[3]);
  R(g, 1, 7, 10, 1, BARK[4]);
  for (const x of [1, 8]) {
    R(g, x, 10, 3, 6, STONE[1]);
    R(g, x, 10, 3, 1, STONE[2]);
  }
  return spr(c, 6, 15);
}

/** A bench: a plank seat and back on two stone feet. */
export function bench(): Sprite {
  const { c, g } = makeCanvas(28, 14);
  R(g, 2, 2, 24, 3, BARK[2]);
  R(g, 2, 2, 24, 1, BARK[4]);
  R(g, 1, 7, 26, 3, BARK[3]);
  R(g, 1, 7, 26, 1, BARK[4]);
  for (const x of [3, 22]) {
    R(g, x, 5, 3, 2, BARK[1]);
    R(g, x, 10, 3, 4, STONE[1]);
    R(g, x, 10, 3, 1, STONE[2]);
  }
  return spr(c, 14, 13);
}

/** A stone trough, water standing in it. */
function trough(): Sprite {
  const { c, g } = makeCanvas(30, 14);
  stones(g, 1, 3, 28, 10, 171);
  R(g, 4, 5, 22, 4, WATER[0]);
  R(g, 4, 5, 22, 1, WATER[2]);
  R(g, 6, 6, 6, 1, WATER[3]);
  return spr(c, 15, 13);
}

export const townPictures = {
  house: [0, 1, 2].map((look) => () => house(look)),
  shed: [() => workshop(true, 0)],
  lamp: [lamp],
  crates: [crates],
  well: [well],
  sign: [sign],
  board: [board],
  stall: booths.map((booth, i) => () => stall(booth, i)),
  cart: [() => cart(0), () => cart(1)],
  bench: [bench, benchBack, () => benchSide(true), () => benchSide(false)],
  trough: [trough],
};
