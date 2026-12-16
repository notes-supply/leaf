/**
 * The pictures of what stands on the country's land (`standing.ts`), drawn by code once when asked
 * for (`countryPictures`): trees of four kinds and young ones, reeds, boulders and fallen trunks, and
 * a town's houses, well, signpost, notice board, lamp and crates, and the capital's town hall. Where the Works has a
 * picture it is the Works' own: its bushes and ferns are the undergrowth, its workshop a shed, its crates the crates
 * and its lantern the lamp's. The rest are Outworks' (`art/nature.ts`,
 * `art/town.ts` at `eff89a0`), drawn as the Works draws: its palette, its dark edge, its shingles.
 */

import { BARK, CREAM, EARTH, GOLD, GREEN, INK, PAPER, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, outlined, R, shingles } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, hash, makeCanvas, vnoise } from "@sequoia-leaf/kit/util.ts";

import { atOnce } from "../../steps.ts";
import { arch, crate, lantern, planks, PURPLE, stones, workshop } from "../machines.ts";
import { rock } from "../nature.ts";
import { CLAY, DARK, DEEP, spr, type Sprite } from "../pal.ts";
import { tree, woodPictures } from "../woods.ts";
import type { Stand, StandList } from "./standing.ts";

/** A clump of reeds at the water's edge: stems of several heights, a few with brown heads. */
function reeds(seed: number): Sprite {
  const w = 9 + Math.floor(hash(seed, 1, 3) * 4);
  const h = 11 + Math.floor(hash(seed, 2, 3) * 4);
  const { c, g } = makeCanvas(w, h);
  for (let x = 1; x < w - 1; x++) {
    if (hash(x, seed, 4) < 0.35) continue;
    const top = Math.floor(hash(x, seed, 5) * (h * 0.55)) + (Math.abs(x - w / 2) > w / 3 ? 3 : 0);
    const lean = hash(x, seed, 6) < 0.5 ? 0 : x < w / 2 ? -1 : 1;
    for (let y = top; y < h; y++) R(g, x + (y < top + 3 ? lean : 0), y, 1, 1, (x + y) % 4 === 0 ? GREEN[2] : GREEN[3]);
    if (hash(x, seed, 7) < 0.3) R(g, x + lean, top, 1, 3, BARK[2]);
  }
  return { c: outlined(c, DEEP[1]), ax: Math.round(w / 2) + 1, ay: h };
}

/** A boulder, lit from the upper left, moss on its top now and then. */
function boulder(w: number, h: number, seed: number): Sprite {
  const c = rock(w, h, seed);
  const g = c.getContext("2d");
  if (g && hash(seed, 9, 1) < 0.5) {
    const solid = g.getImageData(0, 0, w, h).data;
    for (let x = 0; x < w; x++)
      for (let y = 0; y < Math.ceil(h * 0.4); y++)
        if ((solid[(y * w + x) * 4 + 3] ?? 0) !== 0 && vnoise(x / 2, y / 2, seed + 3) > 0.55)
          R(g, x, y, 1, 1, GREEN[1]);
  }
  return spr(c, Math.round(w / 2), h);
}

/** A fallen trunk lying in the wood, its cut end pale; its spot its middle. */
function fallen(seed: number): Sprite {
  const w = 14 + Math.floor(hash(seed, 1, 1) * 8);
  const { c, g } = makeCanvas(w, 5);
  R(g, 0, 1, w, 3, BARK[2]);
  R(g, 0, 1, w, 1, BARK[3]);
  R(g, 0, 3, w, 1, BARK[1]);
  for (let x = 2; x < w - 2; x += 3 + Math.floor(hash(x, seed, 2) * 3)) R(g, x, 2, 1, 1, BARK[1]);
  if (hash(seed, 2, 1) < 0.6)
    for (let x = 1; x < w - 3; x++) if (vnoise(x / 3, 0, seed) > 0.62) R(g, x, 1, 1, 1, GREEN[1]);
  R(g, w - 2, 1, 2, 3, PAPER[0]);
  R(g, w - 1, 2, 1, 1, BARK[2]);
  const edged = outlined(c, INK);
  return { c: edged, ax: edged.width >> 1, ay: edged.height >> 1 };
}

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

/** A banner hung from a rod: the town's red with a gold band and leaf, its foot cut in two tails. */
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

/**
 * Guild Town's hall, the largest building on its square: sandstone walls on a stone plinth under the town's purple
 * shingles, a porch of two columns under a pediment and the doors standing open on the light inside, tall lit windows,
 * a banner either side, and on the ridge a clock tower with its bell in an open belfry, a pennant flying from its spire.
 */
function townHall(): Sprite {
  const { c, g } = makeCanvas(64, 96);
  // The tower first, the roof's ridge over its foot: the clock, the belfry and its bell, the spire and its pennant.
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
  // The roof, its ridge, and under its eave a cornice along the walls.
  shingles(g, 0, 36, 64, 20, (r) => Math.round((20 - r) * 0.5), PURPLE, 213);
  R(g, 9, 34, 46, 2, BARK[1]);
  R(g, 9, 34, 46, 1, BARK[3]);
  ashlar(g, 3, 57, 58, 30, 211);
  R(g, 1, 55, 62, 2, PAPER[2]);
  R(g, 1, 57, 62, 1, EARTH[0]);
  for (const x of [3, 59]) for (let y = 58; y < 86; y += 4) R(g, x, y, 2, 3, PAPER[2]);
  // Tall arched windows, lit, and a banner either side.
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
  // The porch: a pediment on two columns, the doors standing open on the warm light inside.
  for (let y = 45; y < 60; y++) {
    const half = y - 44;
    R(g, 32 - half, y, half * 2, 1, PAPER[0]);
    R(g, 32 - half, y, 1, 1, PAPER[2]);
    R(g, 31 + half, y, 1, 1, EARTH[2]);
  }
  R(g, 16, 59, 32, 2, PAPER[2]);
  R(g, 16, 61, 32, 1, EARTH[0]);
  // A leaf cut into the stone over the hall doors.
  R(g, 29, 51, 6, 4, EARTH[1]);
  R(g, 31, 50, 5, 3, GREEN[1]);
  R(g, 29, 52, 5, 3, GREEN[2]);
  for (let i = 0; i < 5; i++) R(g, 29 + i, 56 - i, 2, 1, GOLD[1]);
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
  // The plinth, and the steps up to the doors.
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

/** The cloths a market stall's awning may have: muted, as the town's roofs are. */
const CLOTHS = [
  [CLAY[0], PAPER[1]],
  [GREEN[1], PAPER[1]],
  [PURPLE[1] ?? CLAY[0], PAPER[0]],
] as const;

/** A market stall: a plank counter between two posts under a striped awning, its goods heaped on the counter. */
function stall(look: number): Sprite {
  const { c, g } = makeCanvas(32, 44);
  const [cloth, pale] = CLOTHS[look % CLOTHS.length] ?? CLOTHS[0];
  for (const x of [3, 27]) {
    R(g, x, 10, 2, 32, BARK[2]);
    R(g, x, 10, 1, 32, BARK[4]);
  }
  // The awning: stripes across, its front edge cut in scallops.
  for (let x = 0; x < 32; x++) {
    const col = Math.floor(x / 4) % 2 === 0 ? cloth : pale;
    R(g, x, 2, 1, 9 + (x % 4 === 1 || x % 4 === 2 ? 1 : 0), col);
  }
  R(g, 0, 2, 32, 1, BARK[1]);
  planks(g, 2, 28, 28, 12, 151 + look);
  R(g, 2, 28, 28, 2, BARK[4]);
  // What is for sale, heaped along the counter.
  const goods = [GOLD[0], GREEN[2], CLAY[1], PAPER[0], GOLD[1]];
  for (let i = 0; i < 7; i++) {
    const gx = 4 + i * 4 + (hash(i, look, 153) > 0.5 ? 1 : 0);
    const col = goods[(i + look) % goods.length] ?? GOLD[0];
    R(g, gx, 25, 3, 3, col);
    R(g, gx, 25, 3, 1, CREAM);
    R(g, gx, 27, 3, 1, BARK[0]);
  }
  R(g, 2, 40, 28, 2, DARK);
  return spr(c, 16, 43);
}

/** A market stall turned side on: its awning sloping down to the front, its counter seen end on. */
function stallTurned(look: number): Sprite {
  const { c, g } = makeCanvas(20, 44);
  const [cloth, pale] = CLOTHS[look % CLOTHS.length] ?? CLOTHS[0];
  for (const x of [2, 16]) {
    R(g, x, 12 - (x > 8 ? 4 : 0), 2, 30 + (x > 8 ? 4 : 0), BARK[2]);
    R(g, x, 12 - (x > 8 ? 4 : 0), 1, 30 + (x > 8 ? 4 : 0), BARK[4]);
  }
  // The awning from the side: a sloped band, its stripes running down it.
  for (let x = 0; x < 20; x++) {
    const top = 10 - Math.floor(x * 0.45);
    R(g, x, top, 1, 6, Math.floor(x / 3) % 2 === 0 ? cloth : pale);
    R(g, x, top - 1, 1, 1, BARK[1]);
  }
  planks(g, 3, 28, 14, 12, 157 + look);
  R(g, 3, 28, 14, 2, BARK[4]);
  for (let i = 0; i < 3; i++) R(g, 5 + i * 4, 25, 3, 3, [GOLD[0], GREEN[2], CLAY[1]][(i + look) % 3] ?? GOLD[0]);
  R(g, 3, 40, 14, 2, DARK);
  return spr(c, 10, 43);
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

/** Each list's pictures, in its order. */
export type Pictures = Readonly<Record<StandList, readonly Sprite[]>>;

/** Every picture of what stands on the country's land, drawn now. */
export function countryPictures(): Pictures {
  return {
    ...woodPictures(),
    saplings: [10, 11, 9].map((size, i) => tree(size, 601 + i * 13)),
    reeds: [0, 1, 2].map((i) => reeds(701 + i * 3)),
    boulders: [
      [14, 10],
      [11, 8],
      [17, 12],
      [9, 7],
    ].map(([w = 10, h = 8], i) => boulder(w, h, 731 + i * 5)),
    fallen: [0, 1].map((i) => fallen(791 + i)),
    ...atOnce(townPictures()),
  };
}

/** A town atlas uses only the buildings and market. The trees have an atlas of their own. */
export function* townPictures() {
  const hall = [townHall()];
  yield;
  const houses = [];
  for (let i = 0; i < 3; i++) {
    houses.push(house(i));
    yield;
  }
  const fittings = {
    shed: [workshop(true, 0)],
    lamp: [lamp()],
    crates: [crates()],
    well: [well()],
    sign: [sign()],
    board: [board()],
  };
  yield;
  const stalls = [...[0, 1, 2].map(stall), ...[0, 1, 2].map(stallTurned)];
  yield;
  return {
    hall,
    house: houses,
    ...fittings,
    stall: stalls,
    cart: [0, 1].map(cart),
    bench: [bench(), benchBack(), benchSide(true), benchSide(false)],
    trough: [trough()],
  };
}

/** A thing's picture. */
export const pictureOf = (pics: Pictures, s: Stand): Sprite | undefined => {
  const list = pics[s.list];
  return list[s.n % list.length];
};
