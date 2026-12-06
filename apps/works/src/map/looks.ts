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

/** A tile's crown's middle across or down (whole pixels from the grid's corner, `k` a tile), set off by its hash so a wood is no grid. */
function crownOf(tx: number, ty: number, k: number, down: boolean): number {
  const h = tileHash(tx, ty, 71);
  const jitter = Math.max(1, Math.floor(k / 3));
  const off = ((down ? h >> 5 : h) % (2 * jitter + 1)) - jitter;
  return (down ? ty : tx) * k + k / 2 + off;
}

/** The nearest crown to a pixel so far, worked out without making anything a pixel. */
const nearest = { x: 0, y: 0, d: 0 };

/** Weighs the crown of the tile at (`tx`, `ty`) for the pixel at (`px`, `py`). */
function weigh(tx: number, ty: number, k: number, px: number, py: number): void {
  const [x, y] = [crownOf(tx, ty, k, false), crownOf(tx, ty, k, true)];
  const d = Math.hypot(px - x, py - y);
  if (d >= nearest.d) return;
  nearest.x = x;
  nearest.y = y;
  nearest.d = d;
}

/**
 * Woods as a canopy of crowns that overlap: each pixel is of the nearest crown among its tile's and the
 * woods beside it, lit toward the north-west of that crown, in shade toward its south-east, its top
 * picked out; where no crown reaches, the dark floor between.
 */
function woods(t: TileAt, tx: number, ty: number, u: number, v: number, k: number): number {
  const [px, py] = [tx * k + u + 0.5, ty * k + v + 0.5];
  nearest.d = Infinity;
  weigh(tx, ty, k, px, py);
  if (t.n === G.trees) weigh(tx, ty - 1, k, px, py);
  if (t.e === G.trees) weigh(tx + 1, ty, k, px, py);
  if (t.s === G.trees) weigh(tx, ty + 1, k, px, py);
  if (t.w === G.trees) weigh(tx - 1, ty, k, px, py);
  const r = k * 0.72;
  if (nearest.d > r) return C.under;
  const lean = (px - nearest.x + (py - nearest.y)) / r;
  if (lean < -0.75 && nearest.d > r * 0.35) return C.crownTop;
  if (lean < -0.2) return C.crownLit;
  if (lean > 0.55 || nearest.d > r * 0.85) return C.canopy;
  return C.crown;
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

/** Whether a meadow flower stands at pixel `u`, `v` of a tile (its hash `h`): from 6 pixels a tile, on one tile in sixteen. */
const flowerAt = (h: number, u: number, v: number, k: number): boolean =>
  k >= 6 && h % 16 === 1 && u === 1 + ((h >> 6) % (k - 2)) && v === 1 + ((h >> 10) % (k - 2));

/** A tuft of grass, `l` its lit blades over `d` their shade: one blade at 3 and 4 pixels a tile, three from 5. */
const TUFTS: readonly (readonly string[])[] = [
  ["l", "d"],
  ["l.l", "dld"],
];

/** Grass: plain green, a tuft on one tile in four (one in five at the smallest sizes), and from 6 pixels now and then a meadow flower. */
function grass(tx: number, ty: number, u: number, v: number, k: number): number {
  const h = tileHash(tx, ty, 81);
  const ground = meadow(tx, ty);
  if (flowerAt(h, u, v, k)) return [C.flowerCream, C.flowerGold, C.flowerCoral][(h >> 14) % 3] ?? ground;
  if (k <= 2 || h % (k <= 3 ? 5 : 4) !== 0) return ground;
  const tuft = TUFTS[k >= 5 ? 1 : 0] ?? [];
  const [w, rows] = [tuft[0]?.length ?? 1, tuft.length];
  const [x0, y0] = [(h >> 4) % (k - w + 1), (h >> 8) % (k - rows + 1)];
  const ch = tuft[v - y0]?.[u - x0];
  return ch === "l" ? C.blade : ch === "d" ? C.grassDark : ground;
}

/** A road that runs one way (across or down): its way; none where it turns or meets another. */
function runs(t: TileAt): "across" | "down" | null {
  const [across, down] = [isRoad(t.e) || isRoad(t.w), isRoad(t.n) || isRoad(t.s)];
  return across === down ? null : across ? "across" : "down";
}

/** A road over water both sides: a bridge, across the way the road runs; over shallows, a ford. */
function crossing(t: TileAt): { over: "bridge" | "ford"; across: boolean } | null {
  const ns = isWater(t.n) && isWater(t.s);
  const ew = isWater(t.e) && isWater(t.w);
  if (!ns && !ew) return null;
  const shallow = ns ? t.n === G.shallows && t.s === G.shallows : t.e === G.shallows && t.w === G.shallows;
  return { over: shallow ? "ford" : "bridge", across: ns };
}

/** A bridge's planks across the way, a rail along each side over the water; a ford's stones in shallows. */
function overWater(c: { over: "bridge" | "ford"; across: boolean }, u: number, v: number, k: number): number {
  const [along, side] = c.across ? [u, v] : [v, u];
  if (c.over === "ford") return along % 2 === 0 && side > 0 && side < k - 1 ? C.boulder : C.shallow;
  if (side === 0 || side === k - 1) return C.rail;
  return k >= 4 && along % 2 === 1 ? C.seam : C.plank;
}

/** Water: deep, a pale edge along the land, shallows lighter, and here and there a ripple. */
function water(t: TileAt, tx: number, ty: number, u: number, v: number, k: number): number {
  if (onEdge(t, u, v, k, (g) => !isWater(g))) return C.edge;
  const shallow = t.ground === G.shallows;
  const h = tileHash(tx, ty, 9);
  // A ripple: on a third of the tiles, two pixels lighter (one at the smallest sizes).
  const [rx, ry] = [h % Math.max(1, k - 2), (h >> 4) % k];
  if (h % 3 === 0 && v === ry && u >= rx && u < rx + (k >= 4 ? 2 : 1)) return shallow ? C.edge : C.water;
  return shallow ? C.shallow : C.deep;
}

/** The square's setts, laid in courses. */
function setts(tx: number, ty: number, u: number, v: number, k: number): number {
  if (k <= 2) return (tx + ty) % 2 === 0 ? C.sett : C.mortar;
  const course = Math.floor((ty * k + v) / 2);
  const across = (tx * k + u + (course % 2) * 2) % 4;
  if ((ty * k + v) % 2 === 1 || across === 0) return C.mortar;
  return tileHash(tx * k + u, ty * k + v, 5) % 6 === 0 ? C.settLight : C.sett;
}

/** Whether a stone lies on a road at pixel `u`, `v` of a tile (its hash `h`): on one tile in four. */
const pebbleAt = (h: number, u: number, v: number, k: number): boolean =>
  h % 4 === 0 && u === 1 + ((h >> 3) % Math.max(1, k - 2)) && v === 1 + ((h >> 7) % Math.max(1, k - 2));

/** A road or a lane: earth with a verge of earth and grass where it meets other ground, its ruts, a stone or two; a bridge or ford over water; the square, setts laid in courses. */
function road(t: TileAt, tx: number, ty: number, u: number, v: number, k: number): number {
  if (t.square) return setts(tx, ty, u, v, k);
  const c = crossing(t);
  if (c !== null) return overWater(c, u, v, k);
  if (k >= 4 && onEdge(t, u, v, k, (g) => !isRoad(g))) return C.verge;
  const way = runs(t);
  if (k >= 5 && way !== null) {
    const at = way === "across" ? v : u;
    const third = Math.floor(k / 3);
    if (at === third || at === k - 1 - third) return C.rut;
  }
  return pebbleAt(tileHash(tx, ty, 6), u, v, k) ? C.roadFleck : C.road;
}

/** A boulder or two on stony ground: lit at its top left, in shade at its bottom right; at the smallest sizes a speck. */
function stones(base: number, tx: number, ty: number, u: number, v: number, k: number, every: number): number {
  const h = tileHash(tx, ty, 61);
  if (h % every !== 0) return base;
  if (k < 4) return u === (h >> 4) % k && v === (h >> 8) % k ? C.speck : base;
  const w = k >= 5 ? 3 : 2;
  const [bx, by] = [(h >> 4) % (k - w + 1), (h >> 8) % (k - 1)];
  const [du, dv] = [u - bx, v - by];
  if (du < 0 || dv < 0 || du >= w || dv >= 2) return base;
  return du === 0 && dv === 0 ? C.boulderLit : du === w - 1 || dv === 1 ? C.boulderShade : C.boulder;
}

/** A mark of another colour, a pixel or two, on one tile in `every`: sand's specks, clay's cracks, marsh's pools and reeds. */
function marked(
  base: number,
  mark: number,
  tx: number,
  ty: number,
  u: number,
  v: number,
  k: number,
  every: number,
): number {
  const h = tileHash(tx, ty, 63);
  if (h % every !== 0) return base;
  const [mx, my] = [(h >> 4) % Math.max(1, k - 1), (h >> 8) % Math.max(1, k - 1)];
  return v === my && (u === mx || (k >= 4 && u === mx + 1)) ? mark : base;
}

/** A rock face: bands of stone, the top one lit where the face begins. */
function face(t: TileAt, v: number, k: number): number {
  if (v === 0 && t.n !== G.face) return C.faceLit;
  return k >= 3 && v % 2 === 1 ? C.faceDark : C.face;
}

/**
 * The colour of pixel `u`, `v` of a tile `k` pixels a side (`t`, at `tx`, `ty`): a cell of its ground
 * drawn at those pixels, as an overworld is: a flat ground with its marks whole, never a speckle of
 * pixels; land beside water edged with its bank.
 */
export function tilePixel(t: TileAt, tx: number, ty: number, u: number, v: number, k: number): number {
  const g = t.ground;
  if (isWater(g)) return water(t, tx, ty, u, v, k);
  if (isRoad(g)) return road(t, tx, ty, u, v, k);
  if (k >= 3 && onEdge(t, u, v, k, isWater)) return C.bank;
  if (g === G.trees) return woods(t, tx, ty, u, v, k);
  if (g === G.sand) return marked(C.sand, C.sandFleck, tx, ty, u, v, k, 2);
  if (g === G.marsh) return marked(C.marsh, (tx + ty) % 2 === 0 ? C.pool : C.canopy, tx, ty, u, v, k, 2);
  if (g === G.clay) return marked(C.clay, C.clayFleck, tx, ty, u, v, k, 3);
  if (g === G.stone) return stones(C.stone, tx, ty, u, v, k, 3);
  if (g === G.rock) return stones(C.rock, tx, ty, u, v, k, 2);
  if (g === G.face) return face(t, v, k);
  return grass(tx, ty, u, v, k);
}
