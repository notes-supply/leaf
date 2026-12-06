/**
 * The pictures of what stands on the country's land (`standing.ts`), drawn by code once when asked
 * for (`countryPictures`): trees of four kinds and young ones, reeds, boulders and fallen trunks, and
 * a town's houses, well, signpost, notice board, lamp and crates. Where the Works has a picture it is
 * the Works' own: its bushes and ferns are the undergrowth, its depot the hall, its workshop a shed,
 * its crates the crates and its lantern the lamp's. The rest are Outworks' (`art/nature.ts`,
 * `art/town.ts` at `eff89a0`), drawn as the Works draws: its palette, its dark edge, its shingles.
 */

import { BARK, CREAM, GOLD, GREEN, INK, PAPER, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, outlined, paint, R, shingles } from "@sequoia-leaf/kit/pix.ts";
import { hash, makeCanvas, vnoise } from "@sequoia-leaf/kit/util.ts";

import { arch, crate, depot, lantern, planks, PURPLE, stones, workshop } from "../machines.ts";
import { bush, rock, undergrowthPictures } from "../nature.ts";
import { CLAY, DARK, DEEP, spr, type Sprite, tone } from "../pal.ts";
import type { Stand, StandList } from "./standing.ts";

/** A crown drawn into a picture from a bush's (`bush`), without its edge's outermost row and column, as Outworks lays it. */
function crownOf(size: number, crownH: number, seed: number, ramp: readonly string[]): HTMLCanvasElement {
  const { c, g } = makeCanvas(size, crownH);
  g.drawImage(bush(size, crownH, seed, ramp).c, 1, 1, size, crownH, 0, 0, size, crownH);
  return c;
}

/** A tree seen from above and a little to the south: a round crown on a short trunk with its foot in the ground. */
function tree(size: number, seed: number, ramp: readonly string[] = GREEN): Sprite {
  const crownH = Math.round(size * 0.86);
  const trunkH = 6 + Math.floor(hash(seed, 2, 7) * 3);
  const h = crownH + trunkH - 2;
  const { c, g } = makeCanvas(size, h);
  const tx = Math.round(size / 2) - 2;
  R(g, tx, crownH - 4, 4, trunkH + 2, BARK[2]);
  R(g, tx, crownH - 4, 1, trunkH + 2, BARK[3]);
  R(g, tx + 3, crownH - 4, 1, trunkH + 2, BARK[1]);
  R(g, tx - 1, h - 1, 6, 1, BARK[1]);
  g.drawImage(crownOf(size, crownH, seed, ramp), 0, 0);
  return spr(c, Math.round(size / 2), h);
}

/** A pine: tiers of drooping boughs narrowing to a point, on a short trunk. `w` is its widest. */
function pine(w: number, h: number, seed: number): Sprite {
  const trunkH = 4 + Math.floor(hash(seed, 1, 9) * 2);
  const crownH = h - trunkH + 2;
  const { c, g } = makeCanvas(w, h);
  const tx = Math.round(w / 2) - 1;
  R(g, tx, crownH - 3, 3, trunkH + 1, BARK[1]);
  R(g, tx, crownH - 3, 1, trunkH + 1, BARK[2]);
  const tiers = Math.max(3, Math.round(crownH / 6));
  const cx = w / 2;
  const crown = paint(w, crownH, (x, y) => {
    // Each tier widens downward, then steps back in: the boughs droop.
    const tier = Math.floor((y / crownH) * tiers);
    const inTier = (y / crownH) * tiers - tier;
    const reach = (w / 2) * (0.25 + (0.75 * (tier + 0.35 + inTier * 0.65)) / tiers);
    const ragged = (vnoise(x / 2, y / 2, seed) - 0.5) * 1.6;
    if (Math.abs(x + 0.5 - cx) > reach + ragged || y < 1 - (Math.abs(x + 0.5 - cx) < 1 ? 1 : 0)) return null;
    const lit = (-(x - cx) / w) * 2.2 - inTier * 1.4 + (hash(x >> 1, y, seed) - 0.5) * 0.8;
    return tone([DEEP[2], GREEN[0], GREEN[1], GREEN[2]], 1.3 + lit * 1.6);
  });
  g.drawImage(crown, 0, 0);
  return spr(c, Math.round(w / 2), h);
}

/** A birch or an alder of the wet woods: a pale trunk with dark marks, under a small, light, open crown. */
function birch(size: number, seed: number): Sprite {
  const crownH = Math.round(size * 0.8);
  const trunkH = 7 + Math.floor(hash(seed, 2, 7) * 3);
  const h = crownH + trunkH - 3;
  const { c, g } = makeCanvas(size, h);
  const tx = Math.round(size / 2) - 1;
  R(g, tx, crownH - 5, 2, trunkH + 3, PAPER[2]);
  R(g, tx + 1, crownH - 5, 1, trunkH + 3, PAPER[0]);
  for (let y = crownH - 4; y < h; y += 2 + Math.floor(hash(seed, y, 8) * 2)) R(g, tx + (y & 1), y, 1, 1, INK);
  const crown = crownOf(size, crownH, seed, [GREEN[1], GREEN[2], GREEN[3], GREEN[4]]);
  // An open crown: the ground shows through its top here and there (not its lower half, where the pale trunk would).
  const k = crown.getContext("2d");
  for (let y = 0; y < crownH * 0.5; y++)
    for (let x = 0; x < size; x++) if (vnoise(x / 2.2, y / 2.2, seed + 5) < 0.2) k?.clearRect(x, y, 1, 1);
  g.drawImage(crown, 0, 0);
  return spr(c, Math.round(size / 2), h);
}

/** A great old tree: a crown of several lobes, dark at its heart, on a thick trunk that spreads into roots. */
function giant(size: number, seed: number): Sprite {
  const crownH = Math.round(size * 0.82);
  const trunkH = 8 + Math.floor(hash(seed, 3, 7) * 3);
  const h = crownH + trunkH - 3;
  const { c, g } = makeCanvas(size, h);
  const tw = Math.max(5, Math.round(size / 6));
  const tx = Math.round(size / 2 - tw / 2);
  R(g, tx, crownH - 6, tw, trunkH + 5, BARK[2]);
  R(g, tx, crownH - 6, 1, trunkH + 5, BARK[3]);
  R(g, tx + tw - 1, crownH - 6, 1, trunkH + 5, BARK[1]);
  R(g, tx - 2, h - 2, tw + 4, 2, BARK[1]);
  R(g, tx - 1, h - 3, tw + 2, 1, BARK[2]);
  const lobes = [
    [0.5, 0.42, 0.42],
    [0.3, 0.55, 0.3],
    [0.7, 0.55, 0.3],
    [0.42, 0.28, 0.28],
    [0.62, 0.3, 0.26],
  ] as const;
  const crown = paint(size, crownH, (x, y) => {
    let best = 9;
    for (const [lx, ly, lr] of lobes)
      best = Math.min(best, Math.hypot((x - lx * size) / (lr * size), (y - ly * crownH) / (lr * crownH)));
    if (best > 1 + (vnoise(x / 3, y / 3, seed) - 0.5) * 0.25) return null;
    const lit = (-(x - size / 2) / size - (y - crownH / 2) / crownH) * 1.5;
    const shade = 1.6 + lit * 1.8 - best * 0.6 + (vnoise(x / 4, y / 3, seed + 1) - 0.5) * 1.6;
    return tone([DEEP[2], GREEN[0], GREEN[1], GREEN[2], GREEN[3]], shade);
  });
  g.drawImage(crown, 0, 0);
  return spr(c, Math.round(size / 2), h);
}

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
const ROOFS = [PURPLE, [CLAY[0], CLAY[0], CLAY[1], CLAY[2]], [GREEN[0], GREEN[1], GREEN[2], GREEN[3]]] as const;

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

/** Each list's pictures, in its order. */
export type Pictures = Readonly<Record<StandList, readonly Sprite[]>>;

/** Every picture of what stands on the country's land, drawn now. */
export function countryPictures(): Pictures {
  return {
    broad: [22, 26, 24, 30, 23, 32].map((size, i) =>
      tree(size, 401 + i * 13, i % 3 === 2 ? [GREEN[0], GREEN[1], GREEN[2], GREEN[3]] : GREEN),
    ),
    pines: [
      [14, 30],
      [16, 34],
      [13, 28],
      [18, 38],
      [15, 32],
    ].map(([w = 14, h = 30], i) => pine(w, h, 501 + i * 11)),
    birches: [16, 19, 14, 18].map((size, i) => birch(size, 551 + i * 7)),
    giants: [38, 44, 34].map((size, i) => giant(size, 571 + i * 5)),
    saplings: [10, 11, 9].map((size, i) => tree(size, 601 + i * 13)),
    under: undergrowthPictures(),
    reeds: [0, 1, 2].map((i) => reeds(701 + i * 3)),
    boulders: [
      [14, 10],
      [11, 8],
      [17, 12],
      [9, 7],
    ].map(([w = 10, h = 8], i) => boulder(w, h, 731 + i * 5)),
    fallen: [0, 1].map((i) => fallen(791 + i)),
    hall: [depot()],
    house: [0, 1, 2].map(house),
    shed: [workshop(true, 0)],
    lamp: [lamp()],
    crates: [crates()],
    well: [well()],
    sign: [sign()],
    board: [board()],
  };
}

/** A thing's picture. */
export const pictureOf = (pics: Pictures, s: Stand): Sprite | undefined => {
  const list = pics[s.list];
  return list[s.n % list.length];
};
