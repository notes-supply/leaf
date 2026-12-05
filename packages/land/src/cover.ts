/**
 * What one tile of the land is, decided from what is known of the place (`Spot`): which part of the
 * land (the rules read that, as a ground), which resource lies on it, and what more the page reads
 * to draw it (`more`). Every rule here is a sum of fields over the place: nothing is drawn by hand,
 * and nothing names a ground of the content.
 */
import { apart, hash, hashU, ramp, sine, unit, vnoise, vnoiseSlope } from "./noise.ts";
import { STEP } from "./relief.ts";
import type { LandPlace, ResourceData } from "./starter.ts";
import type { LakeNear, Near } from "./waters.ts";

/** By the number the land works in. */
export const P = { open: 0, wood: 1, water: 2, shallows: 3, shore: 4, road: 5, bank: 6, rock: 7, face: 8 } as const;

export interface Spot {
  x: number;
  y: number;
  /** And how it changes a tile east and a tile south. */
  h: number;
  gx: number;
  gy: number;
  /** Without the ground's small rise and fall: what a rock face follows. */
  sh: number;
  sx: number;
  sy: number;
  /** And how firmly the lake holds it (`lakeHold`). */
  river: Near;
  lake: LakeNear;
  hold: number;
  /** `isStill`: no river carves it. */
  still: boolean;
  /** Tiles: the river's `u` is from the bank as set, its depth from the channel's own edge. */
  aside: number;
  /** Tiles from the region's middle. */
  far: number;
  /** And how wooded it must be for wood to stand. */
  wood: number;
  line: number;
  /** By their place in `LOW`: read every few tiles and drawn straight between. */
  lo: Float64Array;
  /** `Land.sketch`: no single trees. */
  sketched: boolean;
  /** As the land has decided (`Land`'s `#face`). */
  face: boolean;
  /**
   * Whether it is a single tile of water among land (`ALONE.water`: it is land) or of land among water
   * (`ALONE.land`: it is water), as the land has decided by the four tiles beside it; else `ALONE.not`.
   */
  alone: number;
}

/** `Spot.alone`. */
export const ALONE = { not: 0, water: 1, land: 2 } as const;

/**
 * The fields that change slowly over the land, each a noise of its own scale: what the land reads at
 * every lattice point (`lowAt`) and draws straight between, so that each tile need not read them.
 * `wood` is the wooded field's broad part, the rest one noise each.
 */
export const LOW = {
  wood: 0,
  faceMin: 1,
  lean: 2,
  bankWet: 3,
  sandy: 4,
  rock: 5,
  wet: 6,
  pine: 7,
  wetKind: 8,
  old: 9,
  cover: 10,
  heath: 11,
} as const;
export const LOW_COUNT = 12;
/** In order from `faceMin`, the wood aside. */
const LOW_NOISE: readonly (readonly [scale: number, seed: number])[] = [
  [300, 40],
  [3000, 41],
  [60, 43],
  [90, 44],
  [400, 45],
  [220, 46],
  [300, 47],
  [260, 48],
  [500, 49],
  [350, 54],
  [900, 55],
];

/** In the order of `LOW`. */
export function lowAt(x: number, y: number, seed: number, out: Float64Array, at: number): void {
  out[at] =
    vnoise(x / 700, y / 700, seed + 60) * 0.42 +
    vnoise(x / 2100, y / 2100, seed + 61) * 0.18 +
    vnoise(x / 170, y / 170, seed + 62) * 0.27;
  for (let k = 0; k < LOW_NOISE.length; k++) {
    const [scale, off] = LOW_NOISE[k] ?? [1, 0];
    out[at + 1 + k] = vnoise(x / scale, y / scale, seed + off);
  }
}

/** The very number `lowAt` writes there, for whoever reads one field and not the twelve. */
export function lowOf(x: number, y: number, seed: number, k: number): number {
  if (k === LOW.wood)
    return (
      vnoise(x / 700, y / 700, seed + 60) * 0.42 +
      vnoise(x / 2100, y / 2100, seed + 61) * 0.18 +
      vnoise(x / 170, y / 170, seed + 62) * 0.27
    );
  const [scale, off] = LOW_NOISE[k - 1] ?? [1, 0];
  return vnoise(x / scale, y / scale, seed + off);
}

export const spot = (river: Near, lake: LakeNear): Spot => ({
  x: 0,
  y: 0,
  h: 0,
  gx: 0,
  gy: 0,
  sh: 0,
  sx: 0,
  sy: 0,
  river,
  lake,
  hold: 0,
  still: false,
  aside: 0,
  far: 0,
  wood: 0,
  line: 1,
  lo: new Float64Array(LOW_COUNT),
  sketched: false,
  face: false,
  alone: ALONE.not,
});

/** 0 to 1, from its broad part (`LOW.wood`) and the ragged edges of both, read at the tile. */
export const woodField = (x: number, y: number, broadWood: number, seed: number): number =>
  broadWood + vnoise(x / 40, y / 40, seed + 63) * 0.13;

/** More woods further out, open meadow by the town, none high up. */
export function woodLine(far: number, h: number): number {
  return 0.6 - 0.13 * ramp(far, 700, 7000) + 0.03 * (1 - ramp(far, 300, 1100)) + 0.5 * ramp(h, 0.44, 0.58);
}

/**
 * Whether a place could be a rock face, by the land's own smooth height `sm` and how it falls a tile
 * east and south (`gx`, `gy`), before any river carves it: where the ground is steep enough
 * (`faceMin`, a share of `LOW`'s) and falls toward the south as `lean` turns it (so its face is seen),
 * but where a way up is left, in a band just below a level's edge. A rock face is more than this:
 * a run of such places, clear of rivers (`Land`'s `#face`).
 */
export function couldFace(
  x: number,
  y: number,
  sm: number,
  gx: number,
  gy: number,
  faceMin: number,
  lean: number,
  seed: number,
): boolean {
  const slope = apart(gx, gy);
  if (slope < 0.0004 + faceMin * 0.0004) return false;
  const turn = (lean * 2 - 1) * 1.1;
  const facing = (-gx * turn - gy) / (slope * apart(turn, 1));
  if (facing < 0.5 || vnoise(x / 40, y / 40, seed + 42) < 0.28) return false;
  const top = (Math.floor(sm / STEP) + 1) * STEP;
  return (top - sm) / slope < 2.4;
}

/** `lakeHold`. */
const RAGGED = 60;

/**
 * How firmly a place is held by the lake it lies in or beside, 0 to 1: none at a ragged line short of
 * the edge of the lake's squares and beyond it, where none of the lake's water, marsh or beach is,
 * and wholly well inside. So a lake's water ends where the land rises, or else at that ragged line,
 * and never along a line of the squares. With `out`, how the hold changes a tile east and a tile
 * south, the lake's share of the squares and its raggedness both.
 */
export function lakeHold(lake: LakeNear, x: number, y: number, seed: number, out?: { gx: number; gy: number }): number {
  if (Number.isNaN(lake.level)) return 0;
  // Never more than 0.09 either way, so that the hold is none wherever the lake's squares end; and broad, so that no small rise and fall of it breaks a lake's edge into pools.
  const ragged = (vnoise(x / RAGGED, y / RAGGED, seed + 56) - 0.5) * 0.16;
  const r = lake.inside - 0.09 + ragged;
  if (out !== undefined) {
    const t = unit(r / 0.3);
    // The ramp's own slope, by how the share and the raggedness change.
    const steep = (6 * t * (1 - t)) / 0.3;
    vnoiseSlope(x / RAGGED, y / RAGGED, seed + 56, out);
    out.gx = steep * (lake.gx + (out.gx * 0.16) / RAGGED);
    out.gy = steep * (lake.gy + (out.gy * 0.16) / RAGGED);
  }
  return ramp(r, 0, 0.3);
}

/**
 * How a lake's water's edge falls at a place, a tile east and a tile south, into `out`: how the
 * ground's height there (whose slope is `gx`, `gy`) falls below what the lake's water must stand over
 * (`underLake`), the lake holding it `hold` firmly, its hold changing by `hx`, `hy`.
 */
export function lakeEdgeSlope(
  lake: LakeNear,
  gx: number,
  gy: number,
  hold: number,
  hx: number,
  hy: number,
  out: { gx: number; gy: number },
): void {
  const loose = looseSlope(hold);
  out.gx = gx - 0.004 * lake.gx - loose * hx;
  out.gy = gy - 0.004 * lake.gy - loose * hy;
}

/**
 * How far below the lake's level the land must lie for something of the lake's to be there, where it
 * holds a place `hold` firmly: much further where it barely holds it, and further still as its hold
 * runs out, so that a lake's water ends where the land rises above that and not where the hold ends.
 */
const looseBy = (hold: number): number => {
  const less = 1 - hold;
  return less * 0.04 + less * less * less * less * 0.06;
};

/** `looseBy`'s slope, turned. */
const looseSlope = (hold: number): number => {
  const less = 1 - hold;
  return 0.04 + 0.24 * less * less * less;
};

/** The height a place must lie below for a lake's own water to stand on it, held by its lake `hold` firmly: below its level, by less the nearer the edge of its squares. */
export const lakeLine = (lake: LakeNear, hold: number): number =>
  lake.level + (lake.inside - 0.5) * 0.004 - looseBy(hold);

/** Before any river carves it (`lakeLine`). */
export function underLake(h: number, lake: LakeNear, hold: number): boolean {
  return hold > 0 && h < lakeLine(lake, hold);
}

/**
 * Whether a lake's or the sea's own water stands at a place: the sea's where its height before any
 * river carves it, `h`, is below the sea's level; a lake's by its smooth height `sm` alone (the
 * ground's small rise and fall left out), taken `aside` higher (`shoreAside`), so that where a lake's
 * water ends is a line that the small rise and fall never breaks into pools and islets. Then no river
 * carves it, and its water is still.
 */
export const isStill = (h: number, sm: number, lake: LakeNear, hold: number, aside: number): boolean =>
  h < 0 || underLake(sm + aside, lake, hold);

/**
 * A wave along one way of the land, `p` tiles along it and `q` across it, -1.25 to 1.25: a bay and a
 * point every 6 to 9 tiles, each of its own length (the wave's phase drifts by a noise of its own
 * along the way) and its own depth (its reach does, 0.85 to 1.25), so that no rhythm can be counted
 * along an edge; along any 9 tiles it swings from one side to the other; and no bay or point is
 * sharper than a tile across, so none is drawn as tiles cut off from it. It changes slowly across the
 * way (by noises 47 tiles and more across).
 */
function along(p: number, q: number, seed: number): number {
  const phase = (p / 7.3) * Math.PI * 2 + 4 * vnoise(p / 36, q / 60, seed);
  return (0.85 + 0.4 * vnoise(p / 17, q / 47, seed + 1)) * sine(phase);
}

/**
 * How far an edge of water is set out or in at a place by bays and points a few tiles long, -1.25 to
 * 1.25, the edge running the way `ux`, `uy` (a unit step): a wave along each way (`along`), weighed by
 * the fourth power of how nearly the edge runs that way. An edge that runs along a row is moved by the
 * wave along the row alone, swinging from one side to the other within every 9 tiles, so it runs
 * straight for no more than 8; and across any edge the waves change by under three quarters of a tile
 * a tile (along a diagonal each counts a quarter), so they never hold an edge in place or break the
 * water up.
 */
function shortWave(x: number, y: number, ux: number, uy: number, seed: number): number {
  const [wx, wy] = [ux * ux * ux * ux, uy * uy * uy * uy];
  // A wave weighed at under a hundredth is left out: it would move an edge by under a sixtieth of a tile.
  return (wx < 0.01 ? 0 : wx * along(x, y, seed)) + (wy < 0.01 ? 0 : wy * along(y, x, seed + 2));
}

/** Bays and points tens of tiles long and of differing depths, -1 to 1: a noise 38 tiles across and a finer one 17 across, which changes by under an eighth of its reach a tile. */
function longWave(x: number, y: number, seed: number): number {
  return (vnoise(x / 38, y / 38, seed) - 0.5) * 1.4 + (vnoise(x / 17, y / 17, seed + 1) - 0.5) * 0.6;
}

/**
 * How far a river's bank is set by its waves at most, in tiles, by how wide the river is (`half`
 * tiles either side of its middle): the short wave out (`out`) and in (`in`), and the long one. A
 * brook is set in by little, so that it is never narrower than a tile and a half and its water is
 * never broken, and out by not much more, so that it stays about 2 tiles across, but enough that its
 * bank swings by about a tile within every 9 tiles. A broad river has bays of a few tiles more.
 */
function bankReach(half: number): { readonly out: number; readonly in: number; readonly long: number } {
  return { out: bankOut(half), in: bankIn(half), long: bankLong(half) };
}

/** `bankReach`. */
const bankOut = (half: number): number => 1 + 0.15 * ramp(half, 1.4, 3);
const bankIn = (half: number): number => Math.max(0.45, Math.min(0.85, 0.45 + 0.3 * (half - 1.4)));
const bankLong = (half: number): number => Math.min(3, 0.45 * Math.max(0, half - 1.5));

/**
 * The furthest a river's bank is ever set out from its channel's edge, in tiles: the most of the short
 * wave out, and half the most of the long one (`bankAside`). Whatever keeps clear of a river's water
 * keeps this much further from its channel.
 */
export const BANK_OUT_MOST =
  1.25 * bankReach(Number.POSITIVE_INFINITY).out + 0.5 * bankReach(Number.POSITIVE_INFINITY).long;

/** Tiles; `half` tiles either side of its middle. */
export function bankFar(half: number): number {
  const most = 1.25 * Math.max(bankOut(half), bankIn(half)) + bankLong(half);
  return most + 5 + 2 * most;
}

/**
 * How far a river's bank is set out (more than 0) or in at a place `u` tiles from the channel's edge,
 * in tiles, the place lying the way `nx`, `ny` from the river's middle line, on the bank `side` (0 or
 * 1, by which way the water runs past it), the river `half` tiles either side of its middle: by bays
 * and points a few tiles long and tens of tiles long (`shortWave`, `longWave`), each bank its own, as
 * far as the river's width allows (`bankReach`); the long wave sets a bank out by half as much as in,
 * so that two channels kept apart stay apart. Never so far in that a river's middle is not its water.
 * In full near the edge, fading out beyond it slowly enough that the bank, as set, still moves away
 * from the middle as a place does (`u` less the setting grows with `u`), so the bank is never broken
 * into pools.
 */
export function bankAside(
  u: number,
  x: number,
  y: number,
  nx: number,
  ny: number,
  side: number,
  half: number,
  seed: number,
): number {
  const reach = bankReach(half);
  const most = 1.25 * Math.max(reach.out, reach.in) + reach.long;
  const near = most + 1;
  const far = bankFar(half);
  const off = Math.abs(u);
  if (off >= far) return 0;
  const short = shortWave(x, y, -ny, nx, seed + 58 + side * 3);
  const long = reach.long * longWave(x, y, seed + 70 + side * 3);
  const aside = short * (short > 0 ? reach.out : reach.in) + (long > 0 ? long * 0.5 : long);
  if (off <= near) return aside;
  const t = (far - off) / (far - near);
  return aside * t * t * (3 - 2 * t);
}

/**
 * How much higher a place is taken to be when its lake's water is looked for (`isStill`), its water's
 * edge falling `gx`, `gy` a tile there (`lakeEdgeSlope`): the edge set out or in by bays and points a
 * few tiles long (by up to 1.1 tiles, `shortWave`) and tens of tiles long (by up to 2, `longWave`),
 * so that no shore runs straight or in an even scallop.
 */
export function shoreAside(x: number, y: number, gx: number, gy: number, seed: number): number {
  const steep = apart(gx, gy);
  if (steep <= 0) return 0;
  return steep * (0.9 * shortWave(x, y, -gy / steep, gx / steep, seed + 60) + 2 * longWave(x, y, seed + 64));
}

/** Low wet ground beside a lake or a river, or in a wet hollow. */
function isBank(s: Spot, slope: number): boolean {
  if (slope > 0.0005) return false;
  const wet = s.lo[LOW.bankWet] ?? 0;
  // Beside a lake, fading out with its hold so that no edge of its squares shows.
  const lake = s.lake;
  if (
    s.hold > 0 &&
    s.h < lake.level + (0.0016 * wet - 0.0004) * lake.inside * 2 - (1 - lake.inside) * 0.004 - looseBy(s.hold)
  )
    return true;
  const r = s.river;
  return r.found && r.u < 2 + 8 * wet && s.h < r.level + 0.003 && wet > 0.35;
}

/** A beach: low and gentle by the sea, or a sandy stretch of a lake's shore. */
function isShore(s: Spot, slope: number): boolean {
  const sandy = s.lo[LOW.sandy] ?? 0;
  if (s.h < 0.0012 + sandy * 0.0016 && slope < 0.0009) return true;
  return s.hold > 0 && s.h < s.lake.level + 0.0012 * s.lake.inside - looseBy(s.hold) && sandy > 0.62 && slope < 0.0008;
}

/**
 * Water: a lake's or the sea's own, still; a river's channel; or land carved below the sea. But a
 * single tile of land among water is water (shallow as its river is), and a single tile of water
 * among land is land (`Spot.alone`): no islet or pool is a tile across.
 */
export function waterPart(s: Spot): number {
  if (s.alone === ALONE.water) return -1;
  if (s.alone === ALONE.land) return s.river.found && s.river.shallow ? P.shallows : P.water;
  if (s.still) return P.water;
  const r = s.river;
  if (r.found && r.u < 0) return r.shallow ? P.shallows : P.water;
  return s.h < 0 ? P.water : -1;
}

/** Before anything is laid over it or a resource put on it. */
export function partOf(s: Spot, seed: number): number {
  const water = waterPart(s);
  if (water >= 0) return water;
  if (s.face) return P.face;
  const slope = apart(s.gx, s.gy);
  if (isShore(s, slope)) return P.shore;
  if (isBank(s, slope)) return P.bank;
  if (s.h > 0.52 + ((s.lo[LOW.rock] ?? 0) - 0.5) * 0.14 || (slope > 0.0026 && s.h > 0.2)) return P.rock;
  if (s.wood > s.line || (!s.sketched && lone(s, seed))) return P.wood;
  return P.open;
}

/** Two tiles. */
export const TREE_SQUARE = 32;

/** How far a row of trees' squares is set aside, in pixels (even, under a square): so the trees of one row never stand in line with the next's. */
export const rowAside = (row: number, seed: number): number => (hashU(row, 7, seed + 29) & 15) << 1;

/**
 * Where the tree of a square would stand, the squares being two tiles a side in rows each set aside
 * by its own amount (`rowAside`): its trunk's foot in pixels of the region (even, from 6 to 22 across
 * its square and 8 to 26 down it), and the rolls that say whether it does. Two trunks are never
 * nearer than 14 pixels, room for a figure to pass between; and two squares' feet are never on one
 * tile (a row's feet are 16 pixels apart at least, and a row's tiles are its own), so the trunk a tile
 * holds is the one tree whose foot can be on it.
 */
export function treeOf(sx: number, sy: number, seed: number): { fx: number; fy: number; roll: number; lone: number } {
  const h = hashU(sx, sy, seed + 30);
  return {
    fx: sx * TREE_SQUARE + rowAside(sy, seed) + 6 + ((h & 15) % 9) * 2,
    fy: sy * TREE_SQUARE + 8 + (((h >>> 4) & 15) % 10) * 2,
    roll: (h >>> 8) & 255,
    lone: (h >>> 16) & 1023,
  };
}

/** Pixels of the region. */
export function squareAt(x: number, y: number, seed: number): readonly [number, number] {
  const sy = Math.floor(y / TREE_SQUARE);
  return [Math.floor((x - rowAside(sy, seed)) / TREE_SQUARE), sy];
}

/** There is never more than one (`treeOf`). */
export function squareOn(tx: number, ty: number, seed: number): readonly [number, number] | null {
  const sy = ty >> 1;
  const aside = rowAside(sy, seed);
  for (let sx = Math.floor((tx * 16 - aside - 22) / TREE_SQUARE); sx * TREE_SQUARE + aside <= tx * 16 + 15; sx++) {
    const t = treeOf(sx, sy, seed);
    if (t.fx >> 4 === tx && t.fy >> 4 === ty) return [sx, sy];
  }
  return null;
}

/** Whether a tile is a single tree's, standing in open ground near a wood's edge or alone in a meadow. */
function lone(s: Spot, seed: number): boolean {
  const [sx, sy] = squareAt(s.x * 16 + 8, s.y * 16 + 8, seed);
  const t = treeOf(sx, sy, seed);
  if (t.fx >> 4 !== s.x || t.fy >> 4 !== s.y) return false;
  const near = unit((s.wood - (s.line - 0.07)) / 0.07);
  return t.lone < 240 * near + 3 && s.h < 0.4;
}

/** 0 to 255: thin at a wood's edge, thick inside, and every single tree. */
export function density(s: Spot): number {
  if (s.wood <= s.line) return 255;
  return Math.round(255 * Math.min(0.92, 0.3 + (s.wood - s.line) / 0.07));
}

/** By what is known of a tile and its part. */
const PLACES: Readonly<Record<LandPlace, (s: Spot, part: number) => boolean>> = {
  "by-water": (s) =>
    (s.river.found && s.river.u < 6) ||
    (s.hold > 0 && s.h < s.lake.level + 0.003 * s.lake.inside - looseBy(s.hold)) ||
    s.h < 0.0025,
  "high-ground": (s, part) => s.h > 0.24 && part !== P.shore && part !== P.bank,
  woodland: (_, part) => part === P.wood,
  "open-country": (_, part) => part === P.open,
  "sea-edge": (s, part) => s.h < 0.006 && part !== P.rock,
};

/** On land (not water, a road or a rock face), and of its kind. */
function isPlace(s: Spot, part: number, place: LandPlace): boolean {
  const land = part === P.open || part === P.wood || part === P.bank || part === P.shore || part === P.rock;
  return land && PLACES[place](s, part);
}

/** One to a square, set unevenly in it, each about the resource's size. */
function inPatch(x: number, y: number, r: ResourceData): boolean {
  const side = r.size * Math.sqrt(0.7854 / r.share);
  const [i, j] = [Math.floor(x / side), Math.floor(y / side)];
  const room = (side - r.size) * 0.45;
  const cx = (i + 0.5) * side + (hash(i, j, r.seed) - 0.5) * 2 * room;
  const cy = (j + 0.5) * side + (hash(i, j, r.seed + 1) - 0.5) * 2 * room;
  const most = (side * 0.5 - Math.max(Math.abs(cx - (i + 0.5) * side), Math.abs(cy - (j + 0.5) * side))) / 1.6;
  const radius = Math.min(most, r.size * (0.38 + hash(i, j, r.seed + 2) * 0.24));
  // Lobed and ragged, never a round blob: a broad wobble the patch's own size, and a fine one.
  const lobes =
    (vnoise(x / (r.size * 0.35), y / (r.size * 0.35), r.seed + 4) - 0.5) * 0.6 +
    (vnoise(x / (r.size * 0.13), y / (r.size * 0.13), r.seed + 5) - 0.5) * 0.35;
  return apart(x - cx, y - cy) / radius + lobes + (vnoise(x / 4, y / 4, r.seed + 3) - 0.5) * 0.3 < 1;
}

/**
 * What the land asks of the region's towns when it places a resource (`resourceOf`), and keeps its
 * answer in: how far a place's nearest town is (`town` fills it).
 */
export interface ResourceRoom {
  far: number;
  readonly town: (x: number, y: number) => void;
}

/**
 * The resource that lies on a tile, by its ground, or -1: the first of the content's that lies there,
 * where its kind of place is, in one of its patches, and at least as far from the nearest town as it
 * begins. Near a town, where it lies of its own accord is all; each home parcel is given its own
 * small deposits besides (`deposits.ts`).
 */
export function resourceOf(s: Spot, part: number, resources: readonly ResourceData[], room: ResourceRoom): number {
  for (const r of resources) {
    if (!isPlace(s, part, r.in) || !inPatch(s.x, s.y, r)) continue;
    if (r.from > 0) {
      room.town(s.x, s.y);
      if (room.far < r.from) continue;
    }
    return r.ground;
  }
  return -1;
}

/** The bit it starts at, and how many bits it is. */
export interface MoreField {
  readonly at: number;
  readonly bits: number;
}

/**
 * How the page reads a tile beyond its ground: four bytes, laid out here and nowhere else (the page's
 * reading and the shaders' constants are made from this table, `apps/page/src/draw/glsl.ts`).
 *
 * - Bytes `height` and the one after: the tile's height, the high byte first, from `HEIGHT_FLOOR` up
 *   in steps of `HEIGHT_UNIT` (so a level, `STEP`, is 64 of them).
 * - Byte `kind`: what more the tile is, by what it is. On land (`land`): the kind of wood (`wood`),
 *   how wet it is, how high its cover is (`cover`), and whether it is deep in a wood. On a road
 *   (`road`): whether it crosses water there on a bridge, or at a ford. On water (`water`): how deep,
 *   which way it runs (as `DIRS`), whether it runs (a river's), and whether it is the sea's. A bit
 *   that means one thing on a road and another on water has a name for each.
 * - Byte `tree`: the trunk standing on the tile (`trunk`): its foot across and down the tile, each
 *   halved, whether a trunk stands at all, and whether it is a great tree's.
 */
export const MORE = {
  bytes: 4,
  height: 0,
  kind: 2,
  tree: 3,
  land: { wood: { at: 0, bits: 2 }, wet: { at: 2, bits: 2 }, cover: { at: 4, bits: 2 }, deep: 128 },
  road: { bridge: 64, ford: 128 },
  water: { depth: { at: 0, bits: 3 }, run: { at: 3, bits: 3 }, river: 64, sea: 128 },
  trunk: { fx: { at: 0, bits: 3 }, fy: { at: 3, bits: 3 }, here: 64, great: 128 },
  wood: { broad: 0, pine: 1, wet: 2, old: 3 },
  cover: { meadow: 0, heath: 1, high: 2, tops: 3 },
} as const;

export const fieldOf = (byte: number, field: MoreField): number => (byte >> field.at) & ((1 << field.bits) - 1);

export const inField = (value: number, field: MoreField): number => (value & ((1 << field.bits) - 1)) << field.at;
/** And how much each of its steps is. */
export const HEIGHT_FLOOR = -0.25;
export const HEIGHT_UNIT = STEP / 64;
/** In the order `more` numbers them: east, then round clockwise. */
export const DIRS = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
] as const;

/** 0 to 1. */
function wetness(s: Spot): number {
  const river = s.river.found ? 1 - Math.max(0, s.river.u) / 120 : 0;
  const lake = Number.isNaN(s.lake.level) ? 0 : s.lake.inside;
  return unit(0.6 * river + 0.5 * lake + 0.25 * (1 - ramp(s.h, 0.02, 0.25)) + ((s.lo[LOW.wet] ?? 0) - 0.5) * 0.6);
}

/** The kind of wood a place grows: pine high up, wet woods by the water, old woods far out, broadleaf else. */
function woodKind(s: Spot, wet: number): number {
  if (s.h > 0.24 + ((s.lo[LOW.pine] ?? 0) - 0.5) * 0.12) return MORE.wood.pine;
  if (wet > 0.62 || (s.far < 1600 && (s.lo[LOW.wetKind] ?? 0) > 0.62)) return MORE.wood.wet;
  if (s.far > 6500 && s.wood - s.line > 0.05 && (s.lo[LOW.old] ?? 0) > 0.42) return MORE.wood.old;
  return MORE.wood.broad;
}

/** How high a place's cover is: meadow, heath, high ground, the pale tops. */
function coverOf(s: Spot): number {
  const n = ((s.lo[LOW.cover] ?? 0) - 0.5) * 0.1;
  if (s.h > 0.7 + n) return MORE.cover.tops;
  if (s.h > 0.42 + n) return MORE.cover.high;
  if (s.h > 0.24 + n || (s.far > 9000 && (s.lo[LOW.heath] ?? 0) > 0.66)) return MORE.cover.heath;
  return MORE.cover.meadow;
}

/** As one of `DIRS`. */
function dirOf(dx: number, dy: number): number {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ay < ax * 0.4142) return dx > 0 ? 0 : 4;
  if (ax < ay * 0.4142) return dy > 0 ? 2 : 6;
  return dx > 0 ? (dy > 0 ? 1 : 7) : dy > 0 ? 3 : 5;
}

/** A river's channel, where no lake's or sea's own water stands. */
const runs = (s: Spot): boolean => !s.still && s.river.found && s.river.u < 0;

/** 0 to 7. */
function depthOf(s: Spot, part: number): number {
  const r = s.river;
  // A river is deeper toward its middle, by its channel's own edge: where its bank is set aside the water there is shallowest.
  if (runs(s))
    return part === P.shallows ? 0 : Math.min(7, Math.max(0, Math.round((-(r.u + s.aside) / Math.max(1, r.half)) * 6)));
  if (s.h < 0 && !underLake(s.h, s.lake, s.hold)) return Math.min(7, Math.round(-s.h / 0.0015));
  return Math.min(7, Math.max(0, Math.round((s.lake.level - s.h) / 0.002)));
}

/** The trunk is written later, by its square. */
export function writeMore(s: Spot, part: number, out: Uint8Array, at: number): void {
  const hh = Math.max(0, Math.min(65535, Math.round((s.h - HEIGHT_FLOOR) / HEIGHT_UNIT)));
  out[at + MORE.height] = hh >> 8;
  out[at + MORE.height + 1] = hh & 255;
  const { water, land } = MORE;
  if (part === P.water || part === P.shallows) {
    const r = s.river;
    const running = runs(s);
    out[at + MORE.kind] =
      inField(depthOf(s, part), water.depth) |
      (running ? inField(dirOf(r.dx, r.dy), water.run) | water.river : 0) |
      (s.h < 0 && !running && !underLake(s.h, s.lake, s.hold) ? water.sea : 0);
    return;
  }
  const wet = wetness(s);
  out[at + MORE.kind] =
    inField(woodKind(s, wet), land.wood) |
    inField(Math.min(3, Math.floor(wet * 4)), land.wet) |
    inField(coverOf(s), land.cover) |
    (part === P.wood && s.wood - s.line > 0.05 ? land.deep : 0);
}
