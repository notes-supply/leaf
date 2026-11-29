/**
 * Belts. A belt tile is a wooden bed of slats between two rails, made of arms: one from the middle
 * of the tile out to each side it joins. Slats march along every arm the way things travel on it,
 * and a chevron rides the main run, so a belt says which way it goes even when it is empty. A line
 * a player has coloured wears the paint on its rails and along the edge of its bed, where nothing
 * else is said. A way out that a player has shut has no arm, and a bar across that side of the tile.
 * Each tile is drawn once for every step of the march and kept.
 */

import { ACROSS, CARRY, type Dir } from "@sequoia-leaf/factory";
import { BARK, CREAM, GOLD, GREEN, INK, SKY, WATER } from "@sequoia-leaf/kit/palette.ts";
import { paint, rgb } from "@sequoia-leaf/kit/pix.ts";
import { clamp } from "@sequoia-leaf/kit/util.ts";

import { CLAY, IRON, LILAC } from "./pal.ts";

export const TILE = 16;
/** How many steps the march has before it comes round: a chevron every tile, a slat every four pixels. */
export const STEPS = 16;
/** How far across its tile a thing moves in a tick on a belt, tunnel, splitter, joiner or sorter of each grade. */
export const ALONG = CARRY.map((pace) => pace / ACROSS);
/** Visual slat march speed per grade: exact up to 1 tile/tick, smoothly compressed above to prevent strobing. */
export const MARCH = ALONG.map((a) => (a <= 1 ? a : 1 + Math.log2(a) * 0.2));

/** For each side of a tile (east, south, west, north): no arm, an arm things come in along, one they leave by, or a way out that is shut. */
export type Arm = 0 | 1 | 2 | 3;
/** A tile's four arms in one number, two bits a side, east lowest: 0 for a tile with none (`arms`). */
export type Arms = number;
/** The arms of the four sides, east, south, west and north, as one number. */
export const arms = (e: Arm, s: Arm, w: Arm, n: Arm): Arms => e | (s << 2) | (w << 4) | (n << 6);
/** The arm on one side. */
export const armAt = (a: Arms, side: number): Arm => {
  const v = (a >> ((side & 3) * 2)) & 3;
  return v === 1 ? 1 : v === 2 ? 2 : v === 3 ? 3 : 0;
};
/** The arms with one side's set. */
export const withArm = (a: Arms, side: number, arm: Arm): Arms =>
  (a & ~(3 << ((side & 3) * 2))) | (arm << ((side & 3) * 2));

interface Wood {
  bed: string;
  slat: string;
  mark: string;
  rail: string;
  railLit: string;
  /** How many pixels apart its slats are: 4, or 8 for plates wide enough not to seem to run backwards at a tile a tick. */
  every: number;
}
/**
 * Belt materials across all 9 grades (plus index 1 for the button picture of grade 1):
 * 0: G1 plain wood slats; 1: G1 button icon; 2: G5 iron rollers + brass rails;
 * 3: G3 waxed pale wood; 4: G8 Star dark iron + lilac; 5: G2 oiled oak rollers;
 * 6: G4 geared dark timber + brass; 7: G6 copper-wound iron; 8: G7 tarred varnished steel;
 * 9: G9 charged pale steel + launch green chevron. Grades 5..9 use `every: 8` plates so fast
 * lines read smoothly without strobing.
 */
export const WOODS: readonly Wood[] = [
  { bed: BARK[0], slat: BARK[1], mark: BARK[3], rail: BARK[2], railLit: BARK[3], every: 4 },
  { bed: BARK[0], slat: BARK[2], mark: GOLD[0], rail: BARK[3], railLit: BARK[4], every: 4 },
  { bed: IRON[1], slat: IRON[3], mark: GOLD[1], rail: GOLD[0], railLit: GOLD[1], every: 8 },
  { bed: BARK[1], slat: BARK[3], mark: GOLD[1], rail: BARK[4], railLit: GOLD[0], every: 4 },
  { bed: IRON[0], slat: IRON[2], mark: LILAC[3], rail: IRON[2], railLit: LILAC[2], every: 8 },
  { bed: BARK[0], slat: BARK[2], mark: GOLD[1], rail: BARK[2], railLit: GOLD[0], every: 4 },
  { bed: BARK[1], slat: GOLD[0], mark: GOLD[2], rail: GOLD[0], railLit: GOLD[2], every: 4 },
  { bed: IRON[0], slat: CLAY[2], mark: GOLD[2], rail: CLAY[1], railLit: CLAY[3], every: 8 },
  { bed: INK, slat: IRON[2], mark: GOLD[1], rail: IRON[1], railLit: GOLD[0], every: 8 },
  { bed: IRON[0], slat: IRON[3], mark: GREEN[4], rail: IRON[3], railLit: CREAM, every: 8 },
];
const WOOD_BY_GRADE = [0, 0, 5, 3, 6, 2, 7, 8, 4, 9] as const;
/** What a belt, splitter, joiner or sorter of a grade is drawn in, in the yard: `tier` for `beltTile`. */
export const woodOf = (grade: number): number => WOOD_BY_GRADE[clamp(grade, 0, WOOD_BY_GRADE.length - 1)] ?? 0;
/** How many marks (0 for grade 1, 1..8 for grades 2..9) a carrier wears in the top-left corner of its tile. */
export const marksOf = (grade: number): number => Math.max(0, Math.min(8, grade - 1));
const STUD_STYLES = [
  { count: 0, hi: GOLD[1], lo: GOLD[0] },
  { count: 1, hi: GOLD[1], lo: GOLD[0] },
  { count: 2, hi: GOLD[1], lo: GOLD[0] },
  { count: 3, hi: GOLD[1], lo: GOLD[0] },
  { count: 1, hi: CLAY[3], lo: CLAY[2] },
  { count: 2, hi: CLAY[3], lo: CLAY[2] },
  { count: 3, hi: CLAY[3], lo: CLAY[2] },
  { count: 2, hi: LILAC[3], lo: LILAC[2] },
  { count: 3, hi: GREEN[4], lo: GREEN[3] },
] as const;
/**
 * Visual stud specification for `marks` (1..8, grades 2..9): 1..3 brass studs for grades 2..4,
 * 1..3 copper-gold studs for grades 5..7, 2 lilac studs for grade 8, and 3 charged-green studs for grade 9.
 */
export const studStyle = (marks: number): { readonly count: number; readonly hi: string; readonly lo: string } =>
  STUD_STYLES[clamp(marks, 0, STUD_STYLES.length - 1)] ?? STUD_STYLES[0];
/**
 * Where each of a grade's studs stands in its mark, from its corner, as many as the grade has above
 * the first: side by side for the second and third, and the fourth's third under the first, so that
 * the mark is no wider than the third's and hides no more of a gatherer's hat.
 */
export const STUDS_AT: readonly (readonly [number, number])[] = [
  [0, 0],
  [3, 0],
  [0, 3],
];
function studPixel(lx: number, ly: number, hi: string, lo: string): string {
  if (lx === 0 || ly === 0 || lx === 3 || ly === 3) return INK;
  return lx === 1 && ly === 1 ? hi : lo;
}
/** The colour of a pixel of a mark (`marks` 1..8), from its corner: undefined where no stud is. */
function studAt(x: number, y: number, marks: number): string | undefined {
  const { count, hi, lo } = studStyle(marks);
  for (let k = count - 1; k >= 0; k--) {
    const [sx = 0, sy = 0] = STUDS_AT[k] ?? [];
    const [lx, ly] = [x - sx, y - sy];
    if (lx >= 0 && ly >= 0 && lx <= 3 && ly <= 3) return studPixel(lx, ly, hi, lo);
  }
  return undefined;
}

/**
 * The paint a player can give a line, by its `tint`, 1 to 6: where the yard's light falls on it and
 * out of the light. Each is lighter or darker than the others as well as another colour, and the
 * green is bluer and darker than the grass's, so that an eye that cannot tell red from green still
 * tells it from the red and from bare wood.
 */
export const PAINTS = [
  { name: "Red", lit: CLAY[3], dim: CLAY[2] },
  { name: "Yellow", lit: GOLD[2], dim: GOLD[1] },
  { name: "Green", lit: "#5fb890", dim: "#2a6a50" },
  { name: "Blue", lit: WATER[3], dim: WATER[2] },
  { name: "Purple", lit: "#a565b8", dim: SKY[3] },
  { name: "White", lit: CREAM, dim: "#e9d8b8" },
] as const;

const HALF = 5;

/** How far along its own run a pixel is, counted the way things travel there. */
const along = (x: number, y: number, way: number): number =>
  way === 0 ? x : way === 1 ? y : way === 2 ? 15 - x : 15 - y;
/** How far a point `k` of the way out to a side is from the middle of the tile, across and down. */
const edge = (side: number, k: number): number => (side === 0 ? 8 * k : side === 2 ? -8 * k : 0);
const edgeY = (side: number, k: number): number => (side === 1 ? 8 * k : side === 3 ? -8 * k : 0);
const cache = new Map<number, HTMLCanvasElement>();

/**
 * A belt tile. `main` is the way the middle of the tile carries things; `step` is how far the
 * march has come, 0 to 15; `tier` is the wood it is drawn in (`WOODS`, `woodOf`); `tint` is the
 * line's colour, or 0; `marks` is how many of the grade's studs it wears in its top-left corner. The
 * tiles kept are at most seven times those of a yard with no colour in it, and a splitter's are at
 * most eight times those of one with no way shut.
 */
export function beltTile(a: Arms, main: Dir, step: number, tier: number, tint = 0, marks = 0): HTMLCanvasElement {
  const key = ((((a * 4 + main) * STEPS + step) * WOODS.length + tier) * 7 + tint) * 9 + marks;
  const had = cache.get(key);
  if (had) return had;
  const design = designOf(a, main, tier, tint, marks);
  const wood = WOODS[tier] ?? WOODS[0];
  if (!wood) throw new Error("no belt wood");
  const tile = paint(TILE, TILE, (x, y) => {
    const offset = (y * TILE + x) * 4;
    const pixel = design.bytes[offset + 3] ?? 0;
    if (pixel === 0) return null;
    if (pixel === 255) return design.fixed[y * TILE + x] ?? null;
    const way = (pixel - 1) & 3;
    const k = (along(x, y, way) - step + STEPS) % STEPS;
    const across = Math.abs(((way & 1) === 0 ? y : x) - 7.5);
    if (pixel > 4 && across < 3 && (k === 2 - Math.floor(across) || (across < 1 && k === 3))) return wood.mark;
    return k % wood.every === 0 ? wood.slat : wood.bed;
  });
  cache.set(key, tile);
  return tile;
}

interface Design {
  /** RGB and 255 for a fixed pixel, 0 for clear. A moving pixel's fourth byte is 1 + direction, plus 4 for a chevron. */
  bytes: Uint8Array;
  fixed: (string | null)[];
}
const designs = new Map<number, Design>();
export const designKey = (a: Arms, main: Dir, tier: number, tint: number, marks: number): number =>
  (((a * 4 + main) * WOODS.length + tier) * 7 + tint) * 9 + marks;

/** The bed's shape and stationary colours, shared by the screen's shader and the dock's single still. */
export function designOf(a: Arms, main: Dir, tier: number, tint: number, marks: number): Design {
  const key = designKey(a, main, tier, tint, marks);
  const had = designs.get(key);
  if (had) return had;
  const wood = WOODS[tier] ?? WOODS[0];
  if (!wood) throw new Error("no belt wood");
  const hue = PAINTS[tint - 1];
  const arm = (side: number): boolean => armAt(a, side) === 1 || armAt(a, side) === 2;
  // Which arm, if any, a pixel's bed belongs to: 0 to 3 for a side, 4 for the middle, -1 for none.
  const part = (x: number, y: number): number => {
    const u = x - 7.5;
    const v = y - 7.5;
    if (Math.abs(u) <= HALF && Math.abs(v) <= HALF) return 4;
    if (Math.abs(v) <= HALF) return u > 0 ? (arm(0) ? 0 : -1) : arm(2) ? 2 : -1;
    if (Math.abs(u) <= HALF) return v > 0 ? (arm(1) ? 1 : -1) : arm(3) ? 3 : -1;
    return -1;
  };
  /**
   * The bar across a side that is shut: as long as the bed is wide, two pixels thick, inked all
   * round, with red ends and a pale middle so that no paint on the rails beside it is its colour.
   */
  const bar = (x: number, y: number): string | null => {
    for (let side = 0; side < 4; side++) {
      if (armAt(a, side) !== 3) continue;
      const depth = side === 0 ? 15 - x : side === 1 ? 15 - y : side === 2 ? x : y;
      const across = Math.abs((side % 2 === 0 ? y : x) - 7.5);
      if (depth > 3 || across > HALF) continue;
      if (depth === 0 || depth === 3 || across > HALF - 1) return INK;
      return across > 2 ? CLAY[2] : CREAM;
    }
    return null;
  };
  const bed = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < TILE && y < TILE && part(x, y) >= 0;
  const near = (x: number, y: number, r: number): boolean => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (bed(x + dx, y + dy)) return true;
    return false;
  };
  /** Whether a pixel of the bed lies along its edge. An arm runs on past the side of the tile it goes out by. */
  const brim = (x: number, y: number): boolean => {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (part(clamp(x + dx, 0, 15), clamp(y + dy, 0, 15)) < 0) return true;
    return false;
  };
  const colourAt = (x: number, y: number): string | number | null => {
    // The grade's studs, in the corner: over the rail there, whichever way the belt runs.
    const stud = studAt(x, y, marks);
    if (stud !== undefined) return stud;
    const shut = bar(x, y);
    if (shut) return shut;
    const p = part(x, y);
    if (p < 0) {
      if (near(x, y, 1)) {
        // Paint is lit along the top and the left of the bed, whichever way the belt runs.
        if (hue) return bed(x + 1, y) || bed(x, y + 1) || bed(x + 1, y + 1) ? hue.lit : hue.dim;
        return x + y < 15 ? wood.railLit : wood.rail;
      }
      return near(x, y, 2) ? INK : null;
    }
    if (hue && brim(x, y)) return hue.dim;
    // An arm that things come in along runs the other way from the side it is on.
    const way = p === 4 ? main : armAt(a, p) === 1 ? (p + 2) % 4 : p;
    return 1 + way + (p === 4 || way === main ? 4 : 0);
  };
  const bytes = new Uint8Array(TILE * TILE * 4);
  const fixed: (string | null)[] = [];
  for (let i = 0; i < TILE * TILE; i++) {
    const pixel = colourAt(i % TILE, Math.floor(i / TILE));
    if (typeof pixel === "number") bytes[i * 4 + 3] = pixel;
    else if (pixel) {
      bytes.set(rgb(pixel), i * 4);
      bytes[i * 4 + 3] = 255;
      fixed[i] = pixel;
    }
  }
  const made = { bytes, fixed };
  designs.set(key, made);
  return made;
}

/**
 * Where on a tile a carried thing is, in the tile's own pixels: in from one side to the middle,
 * then out by another. It says how far across the tile, or with `down` how far down it.
 */
export function ride(from: number, to: number, prog: number, down: boolean): number {
  const p = prog < 0 ? 0 : prog > 1 ? 1 : prog;
  const side = p < 0.5 ? from : to;
  const k = p < 0.5 ? 1 - p * 2 : (p - 0.5) * 2;
  return 8 + (down ? edgeY(side, k) : edge(side, k));
}
