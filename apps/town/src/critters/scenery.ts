/**
 * Where critters are: each habitat as strips that repeat every `TILE` pixels and pass at their own pace
 * (far, middle, ground, near) under a dusk sky, painted the way the Grove's stage is, from the town's own
 * colours and props. The hollow is in `hollowart.ts`.
 */
import type { Habitat } from "@sequoia-leaf/critters/shapes.ts";
import { FIGURE_PAL } from "@sequoia-leaf/figures/pal.ts";
import { BARK, CREAM, EARTH, GOLD, GREEN, INK, PAPER, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, outlined, paint, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, hash, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { DEEP, drawFern, paintTrunk } from "../ground.ts";
import { at, type Sprite, type Sprites } from "../sprites.ts";

// In pixels.
export const TILE = 240;

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const dither = (x: number, y: number): number => ((BAYER[(y & 3) * 4 + (x & 3)] ?? 0) + 0.5) / 16;
const wrap = (i: number, n: number): number => ((i % n) + n) % n;
const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Noise that comes round again every `cols` cells along x: `cell` must divide the strip it is used on. */
export function pnoise(x: number, y: number, cell: number, cols: number, seed: number): number {
  // Asked for every pixel of a strip, so it makes nothing: no lists to take apart, no function per call.
  const fx = x / cell;
  const fy = y / cell;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = smooth(fx - ix);
  const ty = smooth(fy - iy);
  const i0 = wrap(ix, cols);
  const i1 = wrap(ix + 1, cols);
  const a = hash(i0, iy, seed);
  const b = hash(i0, iy + 1, seed);
  const top = a + (hash(i1, iy, seed) - a) * tx;
  const low = b + (hash(i1, iy + 1, seed) - b) * tx;
  return top + (low - top) * ty;
}

const STOPS = [0, 0.3, 0.47, 0.6, 0.73, 0.85, 0.94, 1.2];
function band(x: number, y: number, horizon: number, lift: number): number {
  const v = y / horizon + lift;
  let b = 0;
  while (b < STOPS.length - 2 && v >= (STOPS[b + 1] ?? 9)) b++;
  const t = (v - (STOPS[b] ?? 0)) / ((STOPS[b + 1] ?? 1) - (STOPS[b] ?? 0));
  return t > 0.55 && dither(x, y) < (t - 0.55) / 0.45 ? b + 1 : b;
}

/** The dusk sky down to the horizon, the sun going down at `sunX`; over the sea it is lower and wider. */
export function paintSky(w: number, horizon: number, sunX: number): HTMLCanvasElement {
  return paint(w, horizon, (x, y) => {
    const sun = Math.hypot(x - sunX, (y - horizon) * 1.05);
    if (sun < 11) return CREAM;
    if (sun < 18) return GOLD[2];
    if (y < horizon * 0.5 && hash(x, y, 70) > 0.9985) return CREAM;
    const cloud = pnoise(x, y * 3.2, 24, 4096, 69);
    if (y > horizon * 0.38 && y < horizon * 0.8 && cloud > 0.74) return at(SKY, band(x, y, horizon, 0) - 1);
    return at(SKY, band(x, y, horizon, Math.max(0, 1 - sun / 110) * 0.16));
  });
}

type Far = (x: number, y: number, horizon: number) => string | null;

/** A row of far trunks: `n` to a tile, each `thin` to `fat` wide, flaring at the foot. */
function trunks(x: number, y: number, horizon: number, n: number, thin: number, fat: number, seed: number): boolean {
  const spacing = TILE / n;
  const flare = Math.max(0, y - (horizon - 12)) * 0.4;
  const k0 = Math.floor(x / spacing);
  for (let k = k0 - 1; k <= k0 + 1; k++) {
    const j = wrap(k, n);
    if (hash(j, seed, 61) < 0.18) continue;
    const cx = k * spacing + hash(j, seed, 62) * spacing * 0.6;
    if (Math.abs(x - cx) < (thin + hash(j, seed, 63) * (fat - thin)) / 2 + flare) return true;
  }
  return false;
}

export const farWoods: Far = (x, y, horizon) => {
  const canopy =
    horizon * 0.1 +
    pnoise(x, 0, 30, 8, 64) * horizon * 0.2 +
    pnoise(x, 1, 10, 24, 65) * 10 +
    hash(x >> 1, y >> 1, 66) * 3;
  if (y < canopy) return SKY[0];
  if (trunks(x, y, horizon, 4, 12, 22, 2)) return SKY[0];
  if (y < canopy + 9 + pnoise(x, 2, 6, 40, 67) * 8) return SKY[1];
  if (y > horizon - 5 - pnoise(x, 4, 40, 6, 68) * 9) return SKY[1];
  return trunks(x, y, horizon, 6, 5, 11, 1) ? SKY[1] : null;
};

/** A ridge line: how far above the horizon the land stands at `x`. */
const ridge = (x: number, cell: number, tall: number, seed: number): number =>
  pnoise(x, 0, cell, TILE / cell, seed) * tall + pnoise(x, 1, cell / 4, (TILE / cell) * 4, seed + 1) * tall * 0.25;

const farFields: Far = (x, y, horizon) => {
  const up = horizon - y;
  const near = ridge(x, 60, 9, 11) + 3;
  if (up < near) return up > near - 2 && hash(x >> 1, 3, 12) > 0.6 ? SKY[2] : SKY[1];
  // A round tree or two on the far ridge.
  const k = Math.floor(x / 80);
  const cx = k * 80 + 30 + hash(wrap(k, 3), 5, 13) * 30;
  const base = ridge(cx, 60, 9, 11) + 3;
  if (Math.hypot((x - cx) * 0.9, up - base - 6) < 7) return SKY[1];
  return up < ridge(x, 120, 14, 15) + 7 ? SKY[2] : null;
};

/** The far town's two rows of houses: how many to a tile, how tall, their seed and colour. */
const ROWS = [
  [6, 30, 21, SKY[0]],
  [5, 46, 22, SKY[1]],
] as const;
const farTown: Far = (x, y, horizon) => {
  const up = horizon - y;
  for (const [n, tall, seed, col] of ROWS) {
    const spacing = TILE / n;
    const k = Math.floor(x / spacing);
    const j = wrap(k, n);
    const wide = spacing * (0.62 + hash(j, seed, 1) * 0.3);
    const dx = x - k * spacing - (spacing - wide) / 2;
    const wall = tall * (0.45 + hash(j, seed, 2) * 0.4);
    if (dx < 0 || dx >= wide) continue;
    const roof = wall + Math.max(0, Math.min(dx, wide - dx) * 0.8);
    if (up >= Math.min(roof, wall + wide * 0.4)) continue;
    // A window or two, lit.
    const wx = Math.floor(dx / 6);
    const wy = Math.floor(up / 7);
    const lit = up < wall - 3 && up > 4 && dx % 6 >= 2 && dx % 6 < 4 && up % 7 >= 2 && up % 7 < 5;
    if (lit && hash(wx + j * 9, wy, seed) > 0.62) return col === SKY[0] ? GOLD[1] : GOLD[0];
    return col;
  }
  return null;
};

const farPond: Far = (x, y, horizon) => {
  const up = horizon - y;
  const line = 6 + pnoise(x, 0, 12, 20, 31) * 9 + pnoise(x, 1, 4, 60, 32) * 3;
  if (up < line) return up > line - 3 ? SKY[1] : SKY[0];
  return up < 12 + ridge(x, 80, 14, 33) ? SKY[2] : null;
};

// How far above the horizon the sea is seen.
const SEA = 18;
const farShore: Far = (x, y, horizon) => {
  const up = horizon - y;
  if (up < SEA) {
    // The sea, lighter toward the sky, with the low sun on it.
    if (wrap(up + (wrap(x, TILE) >> 3), 5) === 0 && hash(wrap(x, TILE) >> 2, up, 42) > 0.5)
      return up > 9 ? GOLD[1] : WATER[3];
    return up > 13 ? WATER[2] : up > 6 ? (dither(x, y) < 0.5 ? WATER[2] : WATER[1]) : WATER[1];
  }
  // A headland at one side of the tile, with a light on it.
  const land = SEA + 22 - Math.abs(wrap(x, TILE) - 196) * 0.34 + pnoise(x, 0, 8, 30, 41) * 4;
  if (up < land) return SKY[1];
  const dx = wrap(x, TILE) - 204;
  if (dx >= 0 && dx < 4 && up < SEA + 36) return up >= SEA + 32 ? GOLD[2] : SKY[0];
  return null;
};

const farMarsh: Far = (x, y, horizon) => {
  const up = horizon - y;
  if (up < 6 + pnoise(x, 0, 20, 12, 51) * 8) return SKY[0];
  // Bare trees: a stem, and boughs that fork off it.
  const k = Math.floor(x / 48);
  const j = wrap(k, 5);
  const cx = k * 48 + 12 + hash(j, 2, 52) * 24;
  const tall = 44 + hash(j, 3, 52) * 26;
  const dx = x - cx;
  if (Math.abs(dx) < 1.5 + Math.max(0, 8 - up) * 0.3 && up < tall) return SKY[0];
  for (let b = 0; b < 3; b++) {
    const from = tall * (0.45 + b * 0.18);
    const side = hash(j, b, 53) > 0.5 ? 1 : -1;
    const along = dx * side;
    if (along > 0 && along < 14 - b * 3 && Math.abs(up - from - along * 0.7) < 1) return SKY[0];
  }
  // Mist lying in bands.
  const mist = pnoise(x, y * 4, 30, 8, 54);
  return up > 10 && up < 34 && mist > 0.6 && dither(x, y) < (mist - 0.6) * 2.2 ? SKY[3] : null;
};

const farHills: Far = (x, y, horizon) => {
  const up = horizon - y;
  const near = 14 + ridge(x, 40, 34, 71);
  if (up < near) return up > near - 3 && pnoise(x, 2, 6, 40, 72) > 0.55 ? SKY[2] : SKY[1];
  const peak = 30 + ridge(x, 80, 62, 73);
  if (up < peak) return up > peak - 2 && peak > 70 ? SKY[3] : SKY[2];
  return null;
};

type Ground = (x: number, d: number) => string;

/** A forest floor as the Grove's is: patches in three greens, darker under the trees, grass in ticks. */
function floor(x: number, d: number, greens: readonly string[], seed: number): string {
  if (d < 2) return at(DEEP, d + hash(x >> 1, d, 71) * 0.8);
  const n = pnoise(x, d * 5, 30, 8, seed);
  let idx = n > 0.68 ? 3 : n < 0.3 ? 1 : 2;
  if (d < 5) idx -= 1;
  const gx = Math.floor(x / 12);
  const gy = Math.floor(d / 5);
  const dx = wrap(x, TILE) - (wrap(gx, 20) * 12 + 1 + Math.floor(hash(wrap(gx, 20), gy, 32) * 8));
  const dy = d - (gy * 5 + 1 + Math.floor(hash(wrap(gx, 20), gy, 33) * 3));
  const tuft = hash(wrap(gx, 20), gy, 31) > 0.6;
  if (tuft && dy === 0 && (dx === 0 || dx === 2)) idx -= 1;
  if (tuft && dy === -1 && dx === 1) idx += 1;
  return at(greens, idx);
}

/** A way trodden along the ground, between rows `from` and `to` under the horizon. */
function way(x: number, d: number, from: number, to: number, tones: readonly [string, string, string]): string | null {
  const wob = Math.round(pnoise(x, 0, 20, 12, 44) * 3);
  const a = from + wob;
  const b = to + wob + Math.round(pnoise(x, 1, 30, 8, 45) * 2);
  if (d < a || d > b) return null;
  if (d === a || d === b) return hash(x >> 1, d, 46) > 0.35 ? tones[2] : null;
  if (hash(x >> 1, d, 43) > 0.985) return tones[2];
  return pnoise(x, d * 4, 15, 16, 41) > 0.62 ? tones[0] : tones[1];
}

const DIRT = [EARTH[2], EARTH[1], EARTH[0]] as const;
const GREENS = [GREEN[0], GREEN[1], GREEN[2], GREEN[3]] as const;
// Where the party walks, in rows under the horizon.
export const WAY = { from: 9, to: 21, feet: 16 } as const;

const groundWoods: Ground = (x, d) => way(x, d, WAY.from, WAY.to, DIRT) ?? floor(x, d, GREENS, 3);
const groundFields: Ground = (x, d) => {
  const track = way(x, d, WAY.from, WAY.to, DIRT);
  if (track) return track;
  // Corn standing behind the way, and ploughed rows before it.
  if (d < WAY.from - 1)
    return d === 0 ? GOLD[2] : wrap(x, 3) === 0 ? GOLD[0] : hash(x, d, 82) > 0.86 ? GOLD[2] : GOLD[1];
  if (d < WAY.to + 5) return floor(x, d, GREENS, 6);
  const row = wrap(d - WAY.to, 6);
  if (row === 0) return EARTH[0];
  return row < 3 && wrap(x + Math.floor(d / 6) * 5, 9) < 2 ? GREEN[3] : row === 1 ? EARTH[2] : EARTH[1];
};
const groundTown: Ground = (x, d) => {
  if (d >= WAY.from - 2 && d <= WAY.to + 2) {
    // Setts: stones in rows, each row half a stone along from the last.
    const row = Math.floor(d / 4);
    const along = wrap(x + (row % 2) * 4, 8);
    if (d % 4 === 0 || along === 0) return STONE[0];
    return hash(wrap(Math.floor((x + (row % 2) * 4) / 8), 30), row, 91) > 0.7 ? STONE[2] : STONE[1];
  }
  return floor(x, d, GREENS, 5);
};
const groundPond: Ground = (x, d) => {
  if (d >= WAY.to + 5) {
    if (d < WAY.to + 7) return WATER[0];
    const ripple = wrap(d + Math.floor(pnoise(x, d, 20, 12, 101) * 3), 6) === 0;
    if (ripple && hash(wrap(x, TILE) >> 3, d, 102) > 0.6)
      return hash(wrap(x, TILE) >> 3, d, 104) > 0.7 ? WATER[3] : WATER[2];
    return WATER[1];
  }
  return way(x, d, WAY.from, WAY.to, DIRT) ?? floor(x, d, GREENS, 7);
};
const SAND = [PAPER[1], PAPER[0], EARTH[2]] as const;
const groundShore: Ground = (x, d) => {
  // The sea's edge comes and goes behind the walkers; sand under them.
  const edge = 3 + Math.round(pnoise(x, 0, 40, 6, 111) * 3);
  if (d < edge) return d === edge - 1 ? CREAM : WATER[2];
  if (d < edge + 2) return EARTH[2];
  if (hash(x, d, 113) > 0.988) return STONE[2];
  if (pnoise(x, d * 4, 12, 20, 114) > 0.72) return SAND[0];
  return hash(x >> 1, d, 115) > 0.95 ? SAND[2] : SAND[1];
};
const MIRE = ["#141f1c", GREEN[0], GREEN[1], GREEN[2]] as const;
const groundMarsh: Ground = (x, d) => {
  const pool = pnoise(x, d * 2.5, 40, 6, 121);
  if ((d < WAY.from - 2 || d > WAY.to + 2) && pool > 0.6) return pool > 0.66 ? WATER[0] : WATER[1];
  // Boards laid over the wet.
  if (d >= WAY.from + 2 && d <= WAY.to - 2) return wrap(x, 10) === 0 ? BARK[0] : d === WAY.from + 2 ? BARK[3] : BARK[2];
  return floor(x, d, MIRE, 9);
};
const groundHills: Ground = (x, d) => {
  const track = way(x, d, WAY.from, WAY.to, [STONE[3], STONE[2], STONE[1]]);
  if (track) return track;
  const rock = pnoise(x, d * 3, 24, 10, 131);
  return rock > 0.72 ? (rock > 0.8 ? STONE[2] : STONE[1]) : floor(x, d, GREENS, 11);
};

type Put = (sp: Sprite | undefined, x: number, y: number) => void;
type Mid = (put: Put, s: Sprites, g: Ctx, horizon: number) => void;

const midWoods: Mid = (put, s, g, horizon) => {
  for (const [x, hw, seed] of [
    [38, 13, 3],
    [168, 9, 5],
  ] as const) {
    const t = paintTrunk(hw, horizon + 7, seed, 60);
    g.drawImage(t.c, x - t.ax, horizon + 6 - t.ay);
  }
  put(s.bushes[0], 92, horizon + 5);
  put(s.bushes[2], 214, horizon + 4);
  put(s.ferns[0], 12, horizon + 6);
  put(s.ferns[1], 136, horizon + 5);
  put(s.mushroom, 66, horizon + 6);
  put(s.mushlet, 196, horizon + 7);
  put(s.flowers[0], 120, horizon + 7);
};
const midFields: Mid = (put, s, g, horizon) => {
  // A rail fence along the far side of the way.
  for (let x = 0; x < TILE; x += 24) {
    R(g, x + 2, horizon + 1, 2, 7, BARK[1]);
    R(g, x + 2, horizon + 1, 2, 1, BARK[3]);
  }
  R(g, 0, horizon + 3, TILE, 1, BARK[2]);
  R(g, 0, horizon + 6, TILE, 1, BARK[1]);
  put(s.bushes[1], 150, horizon + 4);
  put(s.flowers[1], 58, horizon + 8);
  put(s.flowers[0], 204, horizon + 8);
  put(s.crate, 96, horizon + 7);
};
const midTown: Mid = (put, s, _g, horizon) => {
  put(s.post, 30, horizon + 7);
  put(s.post, 150, horizon + 7);
  put(s.barrel, 78, horizon + 6);
  put(s.crate, 90, horizon + 7);
  put(s.bench, 200, horizon + 7);
  put(s.bushes[1], 118, horizon + 4);
  put(s.flowers[1], 226, horizon + 8);
};
const midPond: Mid = (put, s, _g, horizon) => {
  put(s.bushes[2], 40, horizon + 4);
  put(s.bushes[0], 186, horizon + 5);
  put(s.reeds, 96, horizon + 6);
  put(s.reeds, 142, horizon + 5);
  put(s.rocks[0], 70, horizon + 7);
  put(s.flowers[0], 228, horizon + 8);
  put(s.lily, 30, horizon + WAY.to + 14);
  put(s.lilyBloom, 118, horizon + WAY.to + 19);
  put(s.lily, 176, horizon + WAY.to + 12);
  put(s.reeds, 214, horizon + WAY.to + 9);
};
const midShore: Mid = (put, s, _g, horizon) => {
  put(s.rocks[1], 40, horizon + 9);
  put(s.rocks[0], 58, horizon + 10);
  put(s.shortLog, 150, horizon + 10);
  put(s.rocks[2], 214, horizon + 9);
};
const midMarsh: Mid = (put, s, _g, horizon) => {
  put(s.reeds, 20, horizon + 6);
  put(s.reeds, 34, horizon + 7);
  put(s.stump, 88, horizon + 6);
  put(s.reeds, 132, horizon + 5);
  put(s.mushlet, 100, horizon + 8);
  put(s.reeds, 190, horizon + 7);
  put(s.rocks[0], 222, horizon + 7);
};
const PINE = [
  ".....d.....",
  "....dDd....",
  "....DDd....",
  "...dDgDd...",
  "...DDgDd...",
  "..dDDgDDd..",
  "...dDgDd...",
  "..dDDgDDd..",
  ".dDDggDDDd.",
  "..dDDgDDd..",
  ".dDDDgDDDd.",
  "dDDDggDDDDd",
  ".ddDDDDDdd.",
  "....bBb....",
  "....bBb....",
];
const pine = (): Sprite => ({ c: outlined(bitmap(PINE, FIGURE_PAL), INK), ax: 6, ay: 16 });
const midHills: Mid = (put, s, _g, horizon) => {
  const tree = pine();
  put(tree, 28, horizon + 5);
  put(tree, 40, horizon + 7);
  put(s.rocks[1], 84, horizon + 7);
  put(tree, 132, horizon + 4);
  put(s.rocks[2], 164, horizon + 8);
  put(s.bushes[0], 206, horizon + 5);
  put(s.flowers[1], 60, horizon + 8);
};

type Near = (g: Ctx, h: number) => void;
const ferns =
  (seed: number, every: number, size: number): Near =>
  (g, h) => {
    for (let x = every / 2; x < TILE; x += every) {
      const big = size + hash(x, 3, seed) * size * 0.5;
      for (const dx of [0, TILE, -TILE]) drawFern(g, x + dx, h + 3, big, [DEEP[1], DEEP[2]], seed + x);
    }
  };
/** Blades standing along the near edge: grass, corn or reeds by their tones and height. */
const blades =
  (seed: number, tall: number, tones: readonly string[], heads: string | null = null): Near =>
  (g, h) => {
    for (let x = 0; x < TILE; x += 2) {
      const clump = pnoise(x, 0, 20, 12, seed);
      if (clump < 0.42) continue;
      const up = Math.round((clump - 0.3) * tall * (0.7 + hash(x, 1, seed) * 0.6));
      R(g, x, h - up, 1, up, at(tones, hash(x, 2, seed) * tones.length - 0.5));
      if (heads && hash(x, 4, seed) > 0.55) R(g, x, h - up - 2, 1, 2, heads);
    }
  };

interface Recipe {
  readonly far: Far;
  readonly ground: Ground;
  readonly mid: Mid;
  readonly near: Near;
}
const RECIPES: Readonly<Record<Habitat, Recipe>> = {
  woods: { far: farWoods, ground: groundWoods, mid: midWoods, near: ferns(100, 40, 17) },
  fields: { far: farFields, ground: groundFields, mid: midFields, near: blades(140, 26, [GOLD[0], GOLD[1]], GOLD[2]) },
  town: { far: farTown, ground: groundTown, mid: midTown, near: blades(150, 12, [DEEP[1], DEEP[2], GREEN[0]]) },
  pond: { far: farPond, ground: groundPond, mid: midPond, near: blades(160, 30, [DEEP[2], GREEN[0]], BARK[1]) },
  shore: { far: farShore, ground: groundShore, mid: midShore, near: blades(170, 14, [EARTH[1], GREEN[1], PAPER[0]]) },
  marsh: { far: farMarsh, ground: groundMarsh, mid: midMarsh, near: blades(180, 34, [DEEP[0], DEEP[1]], BARK[0]) },
  hills: { far: farHills, ground: groundHills, mid: midHills, near: blades(190, 10, [DEEP[2], GREEN[0], GREEN[1]]) },
};

/** A habitat's strips, each `TILE` wide. The middle one stands `MID_UP` above the horizon and reaches under it. */
export interface Strips {
  readonly far: HTMLCanvasElement;
  readonly mid: HTMLCanvasElement;
  readonly ground: HTMLCanvasElement;
  readonly near: HTMLCanvasElement;
  readonly horizon: number;
}
// In pixels.
export const NEAR_TALL = 40;

/** Paints one habitat for a view `h` tall whose horizon is at `horizon`; `pause` lets a frame go by between strips. */
export async function paintHabitat(
  habitat: Habitat,
  s: Sprites,
  horizon: number,
  h: number,
  pause: () => Promise<void>,
): Promise<Strips> {
  const recipe = RECIPES[habitat];
  const far = paint(TILE, horizon, (x, y) => recipe.far(x, y, horizon));
  await pause();
  const ground = paint(TILE, Math.max(1, h - horizon), (x, d) => recipe.ground(x, d));
  await pause();
  const mid = makeCanvas(TILE, h);
  const things: { c: HTMLCanvasElement; x: number; y: number }[] = [];
  recipe.mid(
    (sp, x, y) => {
      if (sp) things.push({ c: sp.c, x: Math.round(x) - sp.ax, y: Math.round(y) - sp.ay });
    },
    s,
    mid.g,
    horizon,
  );
  things.sort((a, b) => a.y + a.c.height - (b.y + b.c.height));
  // Whatever stands across the strip's seam is drawn at both of its ends.
  for (const t of things) for (const dx of [0, TILE, -TILE]) mid.g.drawImage(t.c, t.x + dx, t.y);
  await pause();
  const near = makeCanvas(TILE, NEAR_TALL);
  recipe.near(near.g, NEAR_TALL);
  return { far, mid: mid.c, ground, near: near.c, horizon };
}

export const farOf = (habitat: Habitat): Far => RECIPES[habitat].far;
export const groundOf = (habitat: Habitat): Ground => RECIPES[habitat].ground;

// Moonlight on the land, from its shade to its shine: how light a colour is picks its place among them.
const NIGHT = ["#11122a", "#1a1d40", "#262e5c", "#36447a", "#4c5f96"] as const;
const nights = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();

/** A picture as it is by moonlight: every colour by how light it is, in the night's blues. Kept once made. */
export function nightOf(src: HTMLCanvasElement): HTMLCanvasElement {
  const had = nights.get(src);
  if (had) return had;
  const { c, g } = makeCanvas(src.width, src.height);
  g.drawImage(src, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const tones = NIGHT.map((hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)));
  for (let i = 0; i < d.length; i += 4) {
    if ((d[i + 3] ?? 0) < 40) continue;
    const light = (0.3 * (d[i] ?? 0) + 0.55 * (d[i + 1] ?? 0) + 0.15 * (d[i + 2] ?? 0)) / 255;
    const tone = tones[Math.min(tones.length - 1, Math.floor(light ** 0.8 * tones.length))];
    if (!tone) continue;
    [d[i], d[i + 1], d[i + 2]] = [tone[0] ?? 0, tone[1] ?? 0, tone[2] ?? 0];
  }
  g.putImageData(img, 0, 0);
  nights.set(src, c);
  return c;
}

/** The sky on a moonlit night: the moon up at `moonX`, a ring of light round it, and stars. */
export function paintNightSky(w: number, horizon: number, moonX: number): HTMLCanvasElement {
  const moonY = Math.round(horizon * 0.3);
  return paint(w, horizon, (x, y) => {
    const far = Math.hypot(x - moonX, y - moonY);
    if (far < 9) {
      // Seas on the moon's face.
      const sea = Math.hypot(x - moonX + 3, y - moonY + 2) < 2.6 || Math.hypot(x - moonX - 3, y - moonY - 3) < 2;
      return sea ? "#8faad6" : far > 7.6 && x > moonX ? "#b9cdea" : "#d3e6ff";
    }
    if (far < 14 && dither(x, y) < (14 - far) / 7) return NIGHT[4];
    if (far < 26 && dither(x, y) < (26 - far) / 26) return NIGHT[3];
    if (hash(x, y, 70) > 0.996) return hash(x, y, 72) > 0.5 ? "#d3e6ff" : "#8faad6";
    const v = y / horizon;
    return dither(x, y) < (v * 2.6) % 1 && v < 0.77
      ? at(NIGHT, Math.floor(v * 2.6) + 1)
      : at(NIGHT, Math.floor(v * 2.6));
  });
}
