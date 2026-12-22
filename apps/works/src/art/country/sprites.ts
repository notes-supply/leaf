import { BARK, CREAM, EARTH, GOLD, GREEN, INK, PAPER, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, R, shingles } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, hash, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { arch, crate, lantern, planks, PURPLE, stones, workshop } from "../machines.ts";
import { CLAY, DARK, spr, type Sprite } from "../pal.ts";

/** The roofs a house may have: the town's purple, fired clay, and moss. */
export const ROOFS = [PURPLE, [CLAY[0], CLAY[0], CLAY[1], CLAY[2]], [GREEN[0], GREEN[1], GREEN[2], GREEN[3]]] as const;

/** A house: plank walls on a stone foot under a shingled roof, a door, a lit window and a chimney. */
function house(look: number): Sprite {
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
function well(): Sprite {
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
function sign(): Sprite {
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
function lamp(): Sprite {
  const { c, g } = makeCanvas(7, 22);
  R(g, 3, 6, 1, 16, BARK[1]);
  R(g, 2, 20, 3, 2, STONE[1]);
  lantern(g, 1, 0, GOLD[2], CREAM);
  return spr(c, 3, 22);
}

/** A stack of the Works' crates: two side by side and one stood on them. */
function crates(): Sprite {
  const [big, small, open] = [crate(true, false), crate(false, false), crate(false, true)];
  const { c, g } = makeCanvas(30, 30);
  g.drawImage(big.c, 0, 30 - big.c.height);
  g.drawImage(open.c, 15, 30 - open.c.height);
  g.drawImage(small.c, 6, 30 - big.c.height - small.c.height + 6);
  return { c, ax: 15, ay: 29 };
}

function banner(g: Ctx, x: number, y: number, h: number): void {
  R(g, x - 1, y, 7, 1, BARK[0]);
  for (const end of [x - 1, x + 5]) R(g, end, y, 1, 1, GOLD[1]);
  R(g, x, y + 1, 5, h - 2, CLAY[0]);
  R(g, x, y + 1, 1, h - 2, CLAY[1]);
  R(g, x, y + 3, 5, 1, GOLD[0]);
  R(g, x + 2, y + 6, 1, 4, GOLD[1]);
  R(g, x + 1, y + 7, 3, 2, GOLD[1]);
  R(g, x, y + h - 1, 2, 1, CLAY[0]);
  R(g, x + 3, y + h - 1, 2, 1, CLAY[0]);
}

function townHall(): Sprite {
  const { c, g } = makeCanvas(64, 96);
  ashlar(g, 25, 24, 14, 14, 221);
  ell(g, 32, 30, 5, 5, GOLD[0]);
  ell(g, 32, 30, 4, 4, CREAM);
  R(g, 31, 27, 1, 4, INK);
  R(g, 32, 30, 3, 1, INK);
  R(g, 24, 22, 16, 2, PAPER[2]);
  R(g, 24, 23, 16, 1, EARTH[0]);
  for (const x of [26, 36]) {
    R(g, x, 13, 2, 9, PAPER[1]);
    R(g, x, 13, 1, 9, PAPER[2]);
  }
  arch(g, 28, 13, 8, 9, DARK);
  R(g, 31, 15, 2, 1, GOLD[0]);
  R(g, 30, 16, 4, 3, GOLD[0]);
  R(g, 29, 19, 6, 1, GOLD[0]);
  R(g, 28, 20, 8, 1, GOLD[1]);
  R(g, 30, 16, 1, 3, GOLD[2]);
  R(g, 31, 21, 2, 1, BARK[0]);
  for (let y = 3; y < 13; y++) {
    const half = 1 + Math.round(((y - 3) * 7) / 9);
    R(g, 32 - half, y, half, 1, (y - 3) % 3 === 2 ? PURPLE[0] : PURPLE[2]);
    R(g, 32, y, half, 1, (y - 3) % 3 === 2 ? PURPLE[0] : PURPLE[1]);
  }
  R(g, 23, 12, 18, 1, BARK[1]);
  R(g, 31, 0, 1, 3, BARK[0]);
  R(g, 32, 0, 6, 1, CLAY[1]);
  R(g, 32, 1, 4, 1, CLAY[0]);
  R(g, 32, 2, 2, 1, CLAY[0]);
  shingles(g, 0, 36, 64, 20, (r) => Math.round((20 - r) * 0.5), PURPLE, 213);
  R(g, 9, 34, 46, 2, BARK[1]);
  R(g, 9, 34, 46, 1, BARK[3]);
  ashlar(g, 3, 57, 58, 30, 211);
  R(g, 1, 55, 62, 2, PAPER[2]);
  R(g, 1, 57, 62, 1, EARTH[0]);
  for (const x of [3, 59]) for (let y = 58; y < 86; y += 4) R(g, x, y, 2, 3, PAPER[2]);
  for (const x of [11, 46]) {
    arch(g, x - 1, 63, 9, 17, EARTH[0]);
    arch(g, x, 64, 7, 15, GOLD[1]);
    R(g, x, 64, 7, 5, GOLD[2]);
    R(g, x + 3, 64, 1, 15, BARK[1]);
    R(g, x, 71, 7, 1, BARK[1]);
    R(g, x - 1, 79, 9, 1, PAPER[2]);
  }
  banner(g, 4, 58, 19);
  banner(g, 55, 58, 19);
  for (let y = 45; y < 60; y++) {
    const half = y - 44;
    R(g, 32 - half, y, half * 2, 1, PAPER[0]);
    R(g, 32 - half, y, 1, 1, PAPER[2]);
    R(g, 31 + half, y, 1, 1, EARTH[2]);
  }
  R(g, 16, 59, 32, 2, PAPER[2]);
  R(g, 16, 61, 32, 1, EARTH[0]);
  R(g, 30, 50, 4, 5, GOLD[0]);
  R(g, 31, 49, 2, 7, GOLD[1]);
  arch(g, 25, 66, 14, 21, PAPER[2]);
  arch(g, 26, 67, 12, 20, "#3a1a1f");
  R(g, 27, 74, 10, 13, CLAY[0]);
  R(g, 27, 79, 10, 8, SKY[5]);
  R(g, 28, 83, 8, 4, GOLD[1]);
  R(g, 29, 86, 6, 1, GOLD[2]);
  for (const x of [26, 36]) R(g, x, 70, 2, 17, BARK[2]);
  for (const x of [19, 41]) {
    R(g, x - 1, 62, 6, 2, PAPER[2]);
    R(g, x, 64, 4, 23, PAPER[1]);
    R(g, x, 64, 1, 23, PAPER[2]);
    R(g, x + 3, 64, 1, 23, EARTH[2]);
    R(g, x - 1, 85, 6, 2, PAPER[1]);
  }
  stones(g, 1, 87, 62, 9, 217);
  for (const [y, inset] of [
    [87, 6],
    [90, 4],
    [93, 2],
  ] as const) {
    R(g, 18 + inset, y, 28 - inset * 2, 3, STONE[2]);
    R(g, 18 + inset, y, 28 - inset * 2, 1, STONE[3]);
  }
  return spr(c, 32, 96);
}

export const townPictures = {
  hall: [townHall],
  house: [0, 1, 2].map((look) => () => house(look)),
  shed: [() => workshop(true, 0)],
  lamp: [lamp],
  crates: [crates],
  well: [well],
  sign: [sign],
  board: [board],
};
