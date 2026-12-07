import { hash, hashU, vnoise } from "@sequoia-leaf/core/plane.ts";
/**
 * The colours of a map of the country, in the Works' hand: each ground's rough colour from the country's
 * ground art (`art/country/looks.ts`), under the yard's own dusk (`dusk`), so a map is the same place at
 * the same hour as the yard beside it. The far
 * map's texels (`texelColours`) and the land's own tiles (`tilePixel`) take the same colours, so a step
 * from one to the other does not change what the land is.
 *
 * Near in each ground has its own grain, worked out a pixel at a time from where it lies (a hash, the
 * same everywhere): woods as a canopy of crowns, water deep with a pale edge and a bank, roads and
 * lanes as earth edged darker, the square as setts, marsh with pools. A small thing (a flower, a rock,
 * a sett) is drawn at a rung only where it has two pixels of its own there, its size in the near view
 * scaled to the rung (`ownSize`); smaller, it is not drawn, and what it adds goes into its tile's
 * colour in patches several tiles across: a drift of flowers a warmer green, a stony field a greyer.
 */
import { SEED } from "@sequoia-leaf/country/ground";
import { BARK, CORAL, CREAM, EARTH, GOLD, GREEN, INK, PAPER, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { LIT, mapGrounds, STARTER, TEXEL } from "@sequoia-leaf/land";

import { DRIFT, driftAt, driftKind, flowersAt } from "../art/country/dressing.ts";
import { COVER, ROUGH } from "../art/country/looks.ts";
import { pack } from "../art/ground.ts";
import { DEEP } from "../art/pal.ts";
import { DUSK } from "../lamplight.ts";
import { CROSS } from "./crossings.ts";
import { STAND } from "./stands.ts";

/** One channel of a packed colour. */
const channel = (c: number, s: number): number => (c >> s) & 255;

/** Two packed colours mixed: `t` of the way from the first to the second. */
export function mixPacked(col: number, to: number, t: number): number {
  const one = (s: number): number => Math.round(channel(col, s) + (channel(to, s) - channel(col, s)) * t) << s;
  return (0xff000000 | one(0) | one(8) | one(16)) >>> 0;
}

/**
 * A colour as the yard's dusk shows it (`lamplight.ts`, `DUSK`: the art at half under a deep violet),
 * so the map is lit by the same hour as the yard beside it, and lamplight on it means something.
 */
export function dusk(hex: string): number {
  const c = pack(hex);
  const keep = 1 - (DUSK[3] ?? 0);
  const one = (s: number, over: number): number => Math.round(channel(c, s) * keep + over * 255) << s;
  return (0xff000000 | one(0, DUSK[0]) | one(8, DUSK[1]) | one(16, DUSK[2])) >>> 0;
}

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
  /** Its cover where it is grass (`COVER`: a meadow, heath), which its flowers go by. */
  readonly cover: number;
  /** What the land laid crossing water on it (`CROSS`: a bridge, a ford, or none), and whether that runs east and west. */
  readonly crossing: number;
  readonly across: boolean;
  /** What stands on it as the near view has it (`STAND`), and which of it and the four round it have a redwood's trunk (bits: itself, north, east, south, west). */
  readonly stand: number;
  readonly trunks: number;
  /** The way it is on (`WAY`: a road three tiles wide, a lane, or none), and which of the four round it are on one (bits: north, east, south, west). */
  readonly way: number;
  readonly ways: number;
}

/** Each ground's colours at dusk: its own, and its grain's lighter and darker. */
export const COLOURS = {
  grass: dusk(GREEN[2]),
  grassLight: dusk(GREEN[3]),
  grassDark: dusk(GREEN[1]),
  lawn: mixPacked(dusk(GREEN[2]), dusk(GREEN[1]), 0.45),
  flowerCream: dusk(CREAM),
  flowerGold: dusk(GOLD[2]),
  flowerCoral: dusk(CORAL),
  canopy: dusk(GREEN[0]),
  crown: dusk(GREEN[1]),
  crownLit: dusk(GREEN[2]),
  crownTop: dusk(GREEN[3]),
  under: dusk(DEEP[2] ?? GREEN[0]),
  blade: dusk(GREEN[4]),
  deep: dusk(WATER[0]),
  water: dusk(WATER[1]),
  shallow: dusk(WATER[2]),
  edge: dusk(WATER[3]),
  bank: dusk(EARTH[1]),
  road: dusk(EARTH[1]),
  roadEdge: dusk(EARTH[0]),
  roadFleck: dusk(EARTH[2]),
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
  boulder: dusk(STONE[2]),
  boulderLit: dusk(STONE[3]),
  boulderShade: dusk(STONE[0]),
  face: dusk(STONE[0]),
  faceLit: dusk(STONE[1]),
  faceDark: mixPacked(dusk(STONE[0]), dusk(INK), 0.5),
  plank: dusk(BARK[2]),
  seam: dusk(BARK[1]),
  rail: dusk(BARK[0]),
} as const;
const C = COLOURS;

const G = SEED;
const isWater = (g: number): boolean => g === G.water || g === G.shallows;
const isRoad = (g: number): boolean => g === G.road;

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

/** A tile's own hash: the same for every pixel of it, so a mark on it is whole. */
const tileHash = (tx: number, ty: number, salt: number): number => hashU(tx, ty, salt);

/** The near view's pixels a tile: a thing's size there, scaled to a rung's, is how many pixels of its own it has. */
const NEAR = 16;

/**
 * A thing `w` by `h` of the near view's pixels as a rung of `k` pixels a tile has it: its pixels across
 * and down, at least two in all; null where it has fewer than two pixels of its own there, and so is
 * not drawn.
 */
export function ownSize(w: number, h: number, k: number): readonly [number, number] | null {
  const [a, b] = [(w * k) / NEAR, (h * k) / NEAR];
  if (a * b < 2) return null;
  const [x, y] = [Math.max(1, Math.round(a)), Math.max(1, Math.round(b))];
  return x * y >= 2 ? [x, y] : a >= b ? [2, y] : [x, 2];
}

/** The near view's sizes of the small things, in its pixels (`art/ground.ts` FLOWERS, `art/country/pix.ts` rocks, `floors.ts` setts). */
const FLOWER = [5, 6] as const;
const ROCK = [9, 7] as const;
const SETT = [7, 5] as const;

/** How far a tile lies in one of `salt`'s patches, 0 to 1: patches several tiles across, soft at their edge, as the near ground's own. */
const patchOf = (tx: number, ty: number, salt: number): number =>
  Math.min(1, Math.max(0, (vnoise(tx / 6, ty / 6, salt) - 0.5) * 3));

/** A rock (`w` by `h` pixels) on a tile of hash `h`, where it lies on it: lit at its top left, its bottom row in shade; null where pixel `u`, `v` is not of it. */
function rockAt(hh: number, [w, h]: readonly [number, number], u: number, v: number, k: number): number | null {
  const [du, dv] = [u - ((hh >>> 4) % (k - w + 1)), v - ((hh >>> 8) % (k - h + 1))];
  if (du < 0 || dv < 0 || du >= w || dv >= h) return null;
  if (h >= 2 && dv === h - 1) return C.boulderShade;
  return du === 0 && dv === 0 ? C.boulderLit : C.boulder;
}

/** A tile's crown's middle across or down (whole pixels from the grid's corner, `k` a tile), set off by its hash so a wood is no grid: within its tile. */
export function crownOf(tx: number, ty: number, k: number, down: boolean): number {
  const h = tileHash(tx, ty, 71);
  // Up to a third of a tile either way; none at 2 pixels a tile, where one would put it on the next tile's edge.
  const jitter = Math.floor(k / 3);
  const off = ((down ? h >>> 5 : h) % (2 * jitter + 1)) - jitter;
  return (down ? ty : tx) * k + k / 2 + off;
}

/** The nearest crown to a pixel so far, worked out without making anything a pixel. */
const nearest = { x: 0, y: 0, d: 0 };

/** The middles of the crowns a tile's pixels may be of (its own and the four round it, where trunks stand), kept while its pixels are drawn. */
const crownTile = { tx: Number.NaN, ty: Number.NaN, k: 0, trunks: 0, at: new Float64Array(10) };
const AROUND = [0, 0, 0, -1, 1, 0, 0, 1, -1, 0] as const;
function crownsOf(t: TileAt, tx: number, ty: number, k: number): Float64Array {
  if (crownTile.tx !== tx || crownTile.ty !== ty || crownTile.k !== k || crownTile.trunks !== t.trunks) {
    Object.assign(crownTile, { tx, ty, k, trunks: t.trunks });
    for (let n = 0; n < 5; n++) {
      const [dx, dy] = [AROUND[n * 2] ?? 0, AROUND[n * 2 + 1] ?? 0];
      crownTile.at[n * 2] = crownOf(tx + dx, ty + dy, k, false);
      crownTile.at[n * 2 + 1] = crownOf(tx + dx, ty + dy, k, true);
    }
  }
  return crownTile.at;
}

/** Weighs a crown at (`x`, `y`) for the pixel at (`px`, `py`). */
function weigh(x: number, y: number, px: number, py: number): void {
  const d = Math.hypot(px - x, py - y);
  if (d >= nearest.d) return;
  nearest.x = x;
  nearest.y = y;
  nearest.d = d;
}

/**
 * Woods as the near view has them: a redwood's crown where a trunk stands, overlapping its
 * neighbours', lit toward the north-west, in shade toward the south-east, its top picked out; where no
 * crown reaches, the dark floor of the wood.
 */
function woods(t: TileAt, tx: number, ty: number, u: number, v: number, k: number): number {
  if (k === 1) return woodsFar(t, tx, ty);
  const [px, py] = [tx * k + u + 0.5, ty * k + v + 0.5];
  nearest.d = Infinity;
  // A crown only where the near view has a redwood's trunk: its own tile's, or one beside it whose crown reaches over.
  const at = crownsOf(t, tx, ty, k);
  for (let n = 0; n < 5; n++) if ((t.trunks & (1 << n)) !== 0) weigh(at[n * 2] ?? 0, at[n * 2 + 1] ?? 0, px, py);
  const r = k * 0.95;
  if (nearest.d > r) return t.stand === STAND.growth ? growth(tx, ty, u, v, k) : C.under;
  // Below 4 pixels a tile a crown's lit side and its shade have fewer than two pixels each: the crowns lighter and darker in patches.
  if (k < 4) return vnoise(tx / 5, ty / 5, 79) > 0.5 ? C.crown : C.canopy;
  const lean = (px - nearest.x + (py - nearest.y)) / r;
  if (lean < -0.75 && nearest.d > r * 0.35) return C.crownTop;
  if (lean < -0.2) return C.crownLit;
  if (lean > 0.55 || nearest.d > r * 0.85) return C.canopy;
  return C.crown;
}

/**
 * A site's wild plot's undergrowth, a bush a tile across as the near view lays it (`STAND.growth`):
 * the whole tile, its top lit toward the north-west and in shade below, its corners cut where a tile has room
 * (from 5 pixels); below 4 pixels, lighter and darker in patches a few tiles across.
 */
function growth(tx: number, ty: number, u: number, v: number, k: number): number {
  if (k < 4) return vnoise(tx / 3, ty / 3, 83) > 0.5 ? C.crown : C.canopy;
  const last = k - 1;
  if (k >= 5 && (u === 0 || u === last) && (v === 0 || v === last)) return C.under;
  if (u + v <= 1) return C.crownLit;
  return u + v < k >> 1 ? C.crown : C.canopy;
}

/** A wood's crowns at a pixel a tile, where neither their lit sides and shade nor the floor between them can be drawn: lighter and darker in patches a few tiles across, the floor in the darkest, so a wood stays darker than the grass. */
function crownPatch(tx: number, ty: number): number {
  const lit = vnoise(tx / 5, ty / 5, 79);
  return lit > 0.62 ? C.crown : lit < 0.36 ? C.under : C.canopy;
}

/**
 * Woods at a pixel a tile, where a crown is a pixel or so and trunks stand every tile or two: the
 * wood's crowns, lit in patches, to its edge; a tree alone in the open (fewer than two of the four
 * round its tile wooded) has fewer than two pixels of its own, and darkens its grass.
 */
function woodsFar(t: TileAt, tx: number, ty: number): number {
  const wooded = [t.n, t.e, t.s, t.w].filter((g) => g === G.trees).length;
  return wooded < 2 ? mixPacked(meadow(tx, ty), C.crown, 0.4) : crownPatch(tx, ty);
}

/** Meadow and lawn: the grass a shade darker in patches a few tiles across, as the land lies, whole tiles at a time. */
const meadowCell = (x: number, y: number): number => tileHash(x, y, 77) % 100;

function meadow(tx: number, ty: number): number {
  const cell = meadowCell;
  const [gx, gy] = [Math.floor(tx / 6), Math.floor(ty / 6)];
  const [fx, fy] = [(tx % 6) / 6, (ty % 6) / 6];
  const top = cell(gx, gy) * (1 - fx) + cell(gx + 1, gy) * fx;
  const bottom = cell(gx, gy + 1) * (1 - fx) + cell(gx + 1, gy + 1) * fx;
  return top * (1 - fy) + bottom * fy > 62 ? C.lawn : C.grass;
}

/** The near view's flowers by their kind (`FLOWERS`, `art/ground.ts`): pink, white, yellow. */
const FLOWERING = [C.flowerCoral, C.flowerCream, C.flowerGold] as const;

/**
 * The tile last asked of grass at a size, kept while its pixels are drawn (a tile is drawn a pixel at a
 * time): its hash, its green (warmer in a drift of flowers where they are too small to draw), whether its
 * meadow patch's edge runs along its north or its west (lit there), the kind of flower on it as the near
 * view has it (-1 for none, or too small to draw), and whether a rock lies on it.
 */
const grassTile = {
  tx: Number.NaN,
  ty: Number.NaN,
  k: 0,
  h: 0,
  ground: 0,
  rimN: false,
  rimW: false,
  flower: -1,
  stone: false,
};
function grassOf(t: TileAt, tx: number, ty: number, k: number): typeof grassTile {
  if (grassTile.tx === tx && grassTile.ty === ty && grassTile.k === k) return grassTile;
  const h = tileHash(tx, ty, 81);
  const patch = meadow(tx, ty);
  const lawn = patch === C.lawn;
  const blooms = ownSize(FLOWER[0], FLOWER[1], k) !== null;
  // The near view's flowers where they have two pixels of their own, thinned by a quarter so a drift has no grid.
  const flower = !blooms || (h >>> 20) % 4 === 0 ? -1 : (flowersAt(tx, ty, hash(tx, ty, 71), t.cover)?.n ?? -1);
  // Lit rims from 2 pixels a tile: at 1, a rim would be a whole tile.
  const rims = k >= 2 && lawn;
  return Object.assign(grassTile, {
    tx,
    ty,
    k,
    h,
    ground: blooms ? patch : drifted(patch, tx, ty, t.cover),
    rimN: rims && meadow(tx, ty - 1) !== C.lawn,
    rimW: rims && meadow(tx - 1, ty) !== C.lawn,
    flower,
    stone: flower < 0 && h % 31 === 7,
  });
}

/** A meadow's green in a drift of flowers too small to draw: warmer toward the drift's kind as the drift deepens. */
function drifted(green: number, tx: number, ty: number, cover: number): number {
  if (cover !== COVER.meadow) return green;
  const deep = Math.min(1, (driftAt(tx, ty) - DRIFT) / 0.25);
  return deep <= 0 ? green : mixPacked(green, FLOWERING[driftKind(tx, ty)] ?? green, deep * 0.12);
}

/** Grass as a cell, as the others are (`CELLS`). */
const grassCell = (t: TileAt, tx: number, ty: number, u: number, v: number, k: number): number =>
  grass(t, tx, ty, u, v, k);

/** A grass tile's flower or rock at pixel `u`, `v`; null where neither is. */
function lying(g: typeof grassTile, u: number, v: number, k: number): number | null {
  if (g.flower >= 0) return bloomAt(g, u, v, k);
  const rock = g.stone ? ownSize(ROCK[0], ROCK[1], k) : null;
  return rock === null ? null : rockAt(g.h, rock, u, v, k);
}

/** A flower where it stands on its tile: its bloom along its top row, its stem under the bloom's left. */
function bloomAt(g: typeof grassTile, u: number, v: number, k: number): number | null {
  const [w, h] = ownSize(FLOWER[0], FLOWER[1], k) ?? [0, 0];
  const [du, dv] = [u - ((g.h >>> 6) % (k - w + 1)), v - ((g.h >>> 10) % (k - h + 1))];
  if (du < 0 || dv < 0 || du >= w || dv >= h) return null;
  if (dv === 0) return FLOWERING[g.flower] ?? null;
  return du === 0 ? C.grassDark : null;
}

/**
 * Grass as the near ground has it, at the rung's own pixels: meadow patches lit along their north-west
 * rim, flowers where the near view's stand and have two pixels of their own (in drifts of one kind in
 * the meadows, now and then one alone; smaller, the drift a warmer green), a rock here and there.
 */
function grass(t: TileAt, tx: number, ty: number, u: number, v: number, k: number): number {
  const g = grassOf(t, tx, ty, k);
  const small = lying(g, u, v, k);
  if (small !== null) return small;
  return (g.rimN && v === 0) || (g.rimW && u === 0) ? C.grassLight : g.ground;
}

/**
 * Water: deep, a pale edge along the land, shallows lighter. Its ripples are too small to draw at any
 * far rung; at a pixel a tile its edge (a pixel or two of the near view's sixteen) is too, and only
 * lightens the tile along the land a little.
 */
function water(t: TileAt, u: number, v: number, k: number): number {
  const body = t.ground === G.shallows ? C.shallow : C.deep;
  if (!onEdge(t, u, v, k, (g) => !isWater(g))) return body;
  return k === 1 ? mixPacked(body, C.edge, 0.2) : C.edge;
}

/** The square's grey from far out, its setts and joints as one, where a sett has fewer than two pixels of its own. */
const SETTS_FAR = mixPacked(C.sett, C.mortar, 0.3);

/** The square's setts, laid in courses, some lit; from far out, one grey. */
function setts(tx: number, ty: number, u: number, v: number, k: number): number {
  if (ownSize(SETT[0], SETT[1], k) === null) return SETTS_FAR;
  const course = Math.floor((ty * k + v) / 2);
  const along = tx * k + u + (course % 2) * 2;
  if ((ty * k + v) % 2 === 1 || along % 4 === 0) return C.mortar;
  return tileHash(Math.floor(along / 4), course, 5) % 3 === 0 ? C.settLight : C.sett;
}

/** Which sides of a tile on a way lead off it (bits: north, east, south, west). */
const offWay = (t: TileAt): number => ~t.ways & 15;

/** A crossing of water, as the land lays it: a bridge's planks across the way it runs, a rail along each outer side over the water; a ford's stones in the shallows. */
function overWater(t: TileAt, u: number, v: number, k: number): number {
  const [along, side] = t.across ? [u, v] : [v, u];
  if (t.crossing === CROSS.ford) return along % 2 === 0 && side > 0 && side < k - 1 ? C.boulder : C.shallow;
  return railed(t, t.across, side, k) ? C.rail : k >= 4 && along % 2 === 1 ? C.seam : C.plank;
}

/** Whether a bridge's pixel `side` pixels across it is its rail: at a side that leads off the way. */
function railed(t: TileAt, across: boolean, side: number, k: number): boolean {
  const off = offWay(t);
  const [first, last] = across ? [(off & 1) !== 0, (off & 4) !== 0] : [(off & 8) !== 0, (off & 2) !== 0];
  return (side === 0 && first) || (side === k - 1 && last);
}

/** A road (three tiles wide) or a lane: earth with a verge of earth and grass where it meets other ground; over water a bridge or a ford; the square, setts. */
function road(t: TileAt, tx: number, ty: number, u: number, v: number, k: number): number {
  if (t.square) return setts(tx, ty, u, v, k);
  if (t.crossing !== CROSS.none) return overWater(t, u, v, k);
  const off = offWay(t);
  const band = k >= 6 ? 2 : 1;
  if (
    k >= 4 &&
    (((off & 1) !== 0 && v < band) ||
      ((off & 2) !== 0 && u >= k - band) ||
      ((off & 4) !== 0 && v >= k - band) ||
      ((off & 8) !== 0 && u < band))
  )
    return C.verge;
  return C.road;
}

/** A rock on stony ground on one tile in `every`, where a rock has two pixels of its own; smaller, the ground a little greyer (`fold`) in patches. */
function stones(
  base: number,
  fold: number,
  tx: number,
  ty: number,
  u: number,
  v: number,
  k: number,
  every: number,
): number {
  const rock = ownSize(ROCK[0], ROCK[1], k);
  if (rock === null) return mixPacked(base, fold, 0.4 * patchOf(tx, ty, 87));
  const h = tileHash(tx, ty, 61);
  return h % every === 0 ? (rockAt(h, rock, u, v, k) ?? base) : base;
}

/** A ground whose flecks (two of the near view's pixels a side) are too small to draw at any far rung: a little toward them in patches. */
const flecked = (base: number, fleck: number, tx: number, ty: number, salt: number): number =>
  mixPacked(base, fleck, 0.35 * patchOf(tx, ty, salt));

/**
 * Marsh: its pools as the near view lays them, a pool where the pixel's middle is in one, but none
 * beside the river or lake (the near view keeps them two tiles off); below 4 pixels a tile, where a
 * pool has two pixels or fewer, the marsh wetter in patches.
 */
function marsh(t: TileAt, tx: number, ty: number, u: number, v: number, k: number): number {
  if ([t.n, t.e, t.s, t.w].some(isWater)) return C.marsh;
  if (k < 4) return mixPacked(C.marsh, C.pool, 0.4 * patchOf(tx, ty, 89));
  const wet = vnoise(((tx + (u + 0.5) / k) * NEAR) / 30, ((ty + (v + 0.5) / k) * NEAR) / 20, 11);
  return wet > 0.78 ? C.pool : C.marsh;
}

/** A rock face: bands of stone, the top one lit where the face begins. */
function face(t: TileAt, v: number, k: number): number {
  if (v === 0 && t.n !== G.face) return C.faceLit;
  return k >= 3 && v % 2 === 1 ? C.faceDark : C.face;
}

/** Where what grows on a tile stands in it, a pixel of its cell: as the near view puts it, scaled. */
const spotOf = (tx: number, ty: number, k: number): { x: number; y: number } => ({
  x: Math.min(k - 1, Math.floor(((3 + (tileHash(tx, ty, 121) % 10)) / 16) * k)),
  y: Math.min(k - 1, Math.floor(((6 + (tileHash(tx, ty, 122) % 8)) / 16) * k)),
});

/** What grows on a tile, drawn smaller than near (from 3 pixels a tile): undergrowth a small crown darker than grass and lighter than a wood's floor, reeds two dark strokes, boulders a lit stone; null where the pixel is not of it. */
function standPixel(stand: number, tx: number, ty: number, u: number, v: number, k: number): number | null {
  const at = spotOf(tx, ty, k);
  return (STOOD[stand] ?? none)(u - at.x, v - at.y, k);
}

const none = (): number | null => null;

/** Each thing that grows, drawn from its spot (`du`, `dv` pixels from it). */
const STOOD: Readonly<Record<number, (du: number, dv: number, k: number) => number | null>> = {
  // A bush: two pixels square, lit at its top left; from 5 pixels a tile three, its corners cut.
  [STAND.under]: (du, dv, k) => {
    const w = k >= 5 ? 3 : 2;
    const corner = w === 3 && (du === 0 || du === 2) && (dv === 0 || dv === 2);
    if (du < 0 || dv < 0 || du >= w || dv >= w || corner) return null;
    return du + dv <= (w === 3 ? 1 : 0) ? C.crown : C.canopy;
  },
  // Reeds: dark strokes, two pixels tall.
  [STAND.reeds]: (du, dv, k) => ((du === 0 || (k >= 5 && du === 2)) && dv >= -1 && dv <= 0 ? C.canopy : null),
  // Boulders: a stone lit at its top left.
  [STAND.boulders]: (du, dv, k) => {
    if (du < 0 || du > 1 || dv < 0 || dv > (k >= 5 ? 1 : 0)) return null;
    return du === 0 && dv === 0 ? C.boulderLit : C.boulder;
  },
};

/** Each ground's cell but grass, water and ways' (`tilePixel`). */
const CELLS: Readonly<Record<number, (t: TileAt, tx: number, ty: number, u: number, v: number, k: number) => number>> =
  {
    [G.trees]: woods,
    [G.sand]: (_t, tx, ty) => flecked(C.sand, C.sandFleck, tx, ty, 83),
    [G.marsh]: marsh,
    [G.clay]: (_t, tx, ty) => flecked(C.clay, C.clayFleck, tx, ty, 85),
    [G.stone]: (_t, tx, ty, u, v, k) => stones(C.stone, C.boulder, tx, ty, u, v, k, 3),
    [G.rock]: (_t, tx, ty, u, v, k) => stones(C.rock, C.speck, tx, ty, u, v, k, 2),
    [G.face]: (t, _tx, _ty, _u, v, k) => face(t, v, k),
  };

/**
 * The colour of pixel `u`, `v` of a tile `k` pixels a side (`t`, at `tx`, `ty`): a cell of its ground
 * drawn at those pixels, as an overworld is: a flat ground with its marks whole, never a speckle of
 * pixels (nothing smaller than two pixels of its own); land beside water edged with its bank.
 */
export function tilePixel(t: TileAt, tx: number, ty: number, u: number, v: number, k: number): number {
  const g = t.ground;
  // On a road or lane of the plan, or a road of the land's own; a rock face is never one, nor water the land laid no crossing on.
  if ((t.way > 0 && g !== G.face && !isWater(g)) || isRoad(g)) return road(t, tx, ty, u, v, k);
  if (isWater(g)) return water(t, u, v, k);
  if (k >= 3 && onEdge(t, u, v, k, isWater)) return C.bank;
  const stood = k >= 3 && t.stand > STAND.trunk ? standPixel(t.stand, tx, ty, u, v, k) : null;
  if (stood !== null) return stood;
  return (CELLS[g] ?? grassCell)(t, tx, ty, u, v, k);
}
