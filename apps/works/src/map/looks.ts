import { hashU } from "@sequoia-leaf/core/plane.ts";
/**
 * The colours of a map of the country, in the Works' hand: each ground's rough colour from the country's
 * ground art (`art/country/looks.ts`), at dusk as the yard's plan has its grass (`plan.ts`: a little of
 * the sky's deepest mixed in), so a map looks like a page of the same game as the yard under it. The far
 * map's texels (`texelColours`) and the land's own tiles (`tilePixel`) take the same colours, so a step
 * from one to the other does not change what the land is.
 *
 * Near in each ground has its own grain, worked out a pixel at a time from where it lies (a hash, the
 * same everywhere): grass flecked, woods as a canopy of crowns, water deep with a pale edge and a bank,
 * roads and lanes as earth edged darker, the square as setts, marsh with pools, rock and sand speckled.
 */
import { SEED } from "@sequoia-leaf/country/ground";
import { BARK, CORAL, CREAM, EARTH, GOLD, GREEN, INK, PAPER, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { LIT, mapGrounds, STARTER, TEXEL } from "@sequoia-leaf/land";

import { ROUGH } from "../art/country/looks.ts";
import { pack } from "../art/ground.ts";
import { DEEP } from "../art/pal.ts";

/** One channel of a packed colour. */
const channel = (c: number, s: number): number => (c >> s) & 255;

/** Two packed colours mixed: `t` of the way from the first to the second. */
export function mixPacked(col: number, to: number, t: number): number {
  const one = (s: number): number => Math.round(channel(col, s) + (channel(to, s) - channel(col, s)) * t) << s;
  return (0xff000000 | one(0) | one(8) | one(16)) >>> 0;
}

/** A colour at dusk, as the plan has the yard's grass: a little over a fifth of the sky's deepest mixed in. */
export const dusk = (hex: string): number => mixPacked(pack(hex), pack(SKY[0]), 0.22);

/** A packed colour as a canvas is filled with it. */
export const cssOf = (c: number): string =>
  `#${[c & 255, (c >> 8) & 255, (c >> 16) & 255].map((n) => n.toString(16).padStart(2, "0")).join("")}`;

/** Each far map texel's colour, packed: its ground's rough colour at dusk, darker in shade and lighter in the light. */
export function texelColours(): Uint32Array {
  const grounds = mapGrounds(STARTER.land.parts);
  const out = new Uint32Array(256);
  for (let t = 0; t < 256; t++) {
    const g = grounds[t & TEXEL.parts] ?? SEED.grass;
    const base = dusk(ROUGH[g] ?? GREEN[2]);
    const lit = (t >> TEXEL.lit) & TEXEL.lights;
    out[t] =
      lit === LIT.shade
        ? mixPacked(base, pack(INK), 0.28)
        : lit === LIT.light
          ? mixPacked(base, pack(CREAM), 0.12)
          : base;
  }
  return out;
}

/** A tile's own grounds and the four round it, as the land says them, and whether it is a town's square. */
export interface TileAt {
  readonly ground: number;
  readonly n: number;
  readonly e: number;
  readonly s: number;
  readonly w: number;
  readonly square: boolean;
}

/** Each ground's colours at dusk: its own, and its grain's lighter and darker. */
const C = {
  grass: dusk(GREEN[2]),
  grassLight: dusk(GREEN[3]),
  grassDark: dusk(GREEN[1]),
  tuft: dusk(GREEN[4]),
  flowerCream: dusk(CREAM),
  flowerGold: dusk(GOLD[2]),
  flowerCoral: dusk(CORAL),
  canopy: dusk(GREEN[0]),
  crown: dusk(GREEN[1]),
  crownLit: dusk(GREEN[2]),
  under: dusk(DEEP[1] ?? GREEN[0]),
  deep: dusk(WATER[0]),
  water: dusk(WATER[1]),
  shallow: dusk(WATER[2]),
  edge: dusk(WATER[3]),
  bank: dusk(EARTH[1]),
  road: dusk(EARTH[1]),
  roadEdge: dusk(EARTH[0]),
  roadFleck: dusk(EARTH[2]),
  rut: dusk(EARTH[0]),
  verge: mixPacked(dusk(EARTH[1]), dusk(GREEN[1]), 0.55),
  sett: dusk(STONE[2]),
  settLight: dusk(STONE[3]),
  mortar: dusk(STONE[1]),
  sand: dusk(PAPER[1]),
  sandFleck: dusk(PAPER[0]),
  marsh: dusk(GREEN[1]),
  pool: dusk(WATER[1]),
  clay: dusk(BARK[2]),
  clayFleck: dusk(BARK[1]),
  stone: dusk(STONE[1]),
  rock: dusk(STONE[2]),
  speck: dusk(STONE[1]),
  face: dusk(STONE[0]),
  faceDark: dusk(INK),
} as const;

const G = SEED;
const isWater = (g: number): boolean => g === G.water || g === G.shallows;
const isRoad = (g: number): boolean => g === G.road;

/** A number from 0 to 255 for a pixel `u`, `v` of the tile at `tx`, `ty` (`k` pixels a tile), and a salt: the same everywhere. */
const grain = (tx: number, ty: number, u: number, v: number, k: number, salt: number): number =>
  hashU(tx * k + u, ty * k + v, salt) & 255;

/** Whether pixel `u`, `v` of `k` lies on the edge of the tile toward a neighbour that `differs`. */
function onEdge(t: TileAt, u: number, v: number, k: number, differs: (g: number) => boolean): boolean {
  const band = k >= 6 ? 2 : 1;
  return (
    (v < band && differs(t.n)) ||
    (v >= k - band && differs(t.s)) ||
    (u < band && differs(t.w)) ||
    (u >= k - band && differs(t.e))
  );
}

/** Woods as a canopy: a crown on each tile, lit toward the north-west, in shade toward the south-east, dark in the gaps between. */
function woods(tx: number, ty: number, u: number, v: number, k: number): number {
  if (k <= 2) return (tx + ty + u + v) % 2 === 0 ? C.canopy : C.crown;
  const [cx, cy] = [(hashU(tx, ty, 71) % k) * 0.3 + k * 0.35, (hashU(ty, tx, 72) % k) * 0.3 + k * 0.35];
  const [du, dv] = [u + 0.5 - cx, v + 0.5 - cy];
  if (Math.hypot(du, dv) > k * 0.62) return C.under;
  // Fully in, a crown has its lit side, its body and its shade: three greens, as the yard's trees are drawn.
  if (k >= 6 && du + dv < -k * 0.3) return C.crownLit;
  return du + dv < 0 ? C.crown : C.canopy;
}

/** Grass fully in: a tuft here and there (a pixel lighter over two), and now and then a meadow flower. */
function grass(tx: number, ty: number, u: number, v: number, k: number, h: number): number {
  if (k >= 6) {
    // A tuft's foot where the tile's hash puts it: its blade above, and its two sides at its foot.
    const [fx, fy] = [1 + (hashU(tx, ty, 81) % (k - 2)), 2 + (hashU(ty, tx, 82) % (k - 3))];
    if ((u === fx && v === fy - 1) || (v === fy && Math.abs(u - fx) === 1)) return C.tuft;
    // A flower on one tile in eight or so, in one of three colours.
    const flower = hashU(tx, ty, 83) % 24;
    if (flower < 3 && u === hashU(tx, ty, 84) % (k - 1) && v === hashU(ty, tx, 85) % (k - 1))
      return [C.flowerCream, C.flowerGold, C.flowerCoral][flower] ?? C.grass;
    // With tufts, fewer flecks.
    return h < 8 ? C.grassLight : h > 248 ? C.grassDark : C.grass;
  }
  return h < 22 ? C.grassLight : h > 236 ? C.grassDark : C.grass;
}

/** Fully in, two ruts along a road that runs one way (across or down): none where it turns or meets another. */
function rut(t: TileAt, u: number, v: number, k: number): boolean {
  const [across, down] = [isRoad(t.e) || isRoad(t.w), isRoad(t.n) || isRoad(t.s)];
  if (k < 6 || across === down) return false;
  const at = across ? v : u;
  const third = Math.floor(k / 3);
  return at === third || at === k - 1 - third;
}

/** Water: deep, a pale edge along the land, shallows lighter. */
function water(t: TileAt, tx: number, ty: number, u: number, v: number, k: number): number {
  if (onEdge(t, u, v, k, (g) => !isWater(g))) return C.edge;
  if (t.ground === G.shallows) return C.shallow;
  // A ripple here and there, a pixel or two long, lighter.
  return k >= 4 && hashU(Math.floor((tx * k + u) / 2), ty * k + v, 9) % 23 === 0 ? C.water : C.deep;
}

/** A road or a lane, earth edged darker where it meets other ground; the square, setts laid in courses. */
function road(t: TileAt, tx: number, ty: number, u: number, v: number, k: number): number {
  if (t.square) {
    if (k <= 2) return (tx + ty) % 2 === 0 ? C.sett : C.mortar;
    const course = Math.floor((ty * k + v) / 2);
    const across = (tx * k + u + (course % 2) * 2) % 4;
    return (ty * k + v) % 2 === 1 || across === 0 ? C.mortar : grain(tx, ty, u, v, k, 5) < 40 ? C.settLight : C.sett;
  }
  // Fully in, a verge of earth and grass where it meets other ground, and its ruts.
  if (onEdge(t, u, v, k, (g) => !isRoad(g))) return k >= 6 ? C.verge : C.roadEdge;
  if (rut(t, u, v, k)) return C.rut;
  return grain(tx, ty, u, v, k, 6) < 30 ? C.roadFleck : C.road;
}

/** A ground's own colour with a fleck of another, so many in 256. */
const flecked = (base: number, fleck: number, n: number, h: number): number => (h < n ? fleck : base);

/**
 * The colour of pixel `u`, `v` of a tile `k` pixels a side (`t`, at `tx`, `ty`): its ground's colour at
 * dusk and its grain; land beside water edged with its bank.
 */
export function tilePixel(t: TileAt, tx: number, ty: number, u: number, v: number, k: number): number {
  const g = t.ground;
  if (isWater(g)) return water(t, tx, ty, u, v, k);
  if (isRoad(g)) return road(t, tx, ty, u, v, k);
  if (k >= 3 && onEdge(t, u, v, k, isWater)) return C.bank;
  const h = grain(tx, ty, u, v, k, 3);
  if (g === G.trees) return woods(tx, ty, u, v, k);
  if (g === G.sand) return flecked(C.sand, C.sandFleck, 40, h);
  if (g === G.marsh) return flecked(C.marsh, C.pool, 46, h);
  if (g === G.clay) return flecked(C.clay, C.clayFleck, 40, h);
  if (g === G.stone) return flecked(C.stone, C.speck, 30, h);
  if (g === G.rock) return flecked(C.rock, C.speck, 50, h);
  if (g === G.face) return flecked(C.face, C.faceDark, 60, h);
  return grass(tx, ty, u, v, k, h);
}
