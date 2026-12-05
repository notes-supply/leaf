/**
 * Belts. A belt tile is a wooden bed of slats between two rails, made of arms: one from the middle
 * of the tile out to each side it joins. Slats march along every arm the way things travel on it,
 * and a chevron rides the main run, so a belt says which way it goes even when it is empty. A line
 * a player has coloured wears the paint on its rails and along the edge of its bed, where nothing
 * else is said. A way out that a player has shut has no arm, and a bar across that side of the tile.
 * Each tile is drawn once for every step of the march and kept.
 */

import { ACROSS, CARRY, type Dir } from "@sequoia-leaf/factory";
import { BARK, CREAM, GOLD, INK, SKY, WATER } from "@sequoia-leaf/kit/palette.ts";
import { paint } from "@sequoia-leaf/kit/pix.ts";
import { clamp } from "@sequoia-leaf/kit/util.ts";

export { gradedTop, hoodOf } from "./hoods.ts";
import { LINE_LOOKS } from "./line-looks.ts";
import { CLAY, IRON } from "./pal.ts";
import { along, bedIn, chevron, railIn, wayOf } from "./track.ts";

export const TILE = 16;
/** How many steps the march has before it comes round: a chevron every tile, a slat every four pixels. */
export const STEPS = 16;
/** How far across its tile a thing moves in a tick on a belt, tunnel, splitter, joiner or sorter of each grade. */
export const ALONG = CARRY.map((pace) => pace / ACROSS);
/**
 * How far a line's look marches in a tick, in tiles, by grade: as fast as things on it up to grade
 * IV (three quarters of a tile), then a little faster each grade, 0.825 to 1.025 of a tile, so that
 * at 60 frames a second nothing in a look moves more than a third of its own repeat in a frame: its
 * plates and bands (8 pixels) and its travelling dashes (16 pixels, at twice the march) never seem to
 * stand still or run backwards. The things on a line still move at their grade's own pace (`ride`).
 */
export const MARCH = ALONG.map((a, grade) => (grade <= 4 ? a : 0.825 + (grade - 5) * 0.05));
/** Whether the march stands still: as the player has it on this device, which `arrows.ts` tells it; till then it marches. */
export const marching = { still: (): boolean => false };
/**
 * How far along its march each grade's belts are, `t` ticks into the yard's clock (`MARCH`): with
 * the march standing still, every grade at its first step, so its arrows are drawn and do not move.
 */
export const marchAt = (t: number, still = marching.still()): number[] =>
  MARCH.map((pace) => (still ? 0 : Math.floor(t * pace * TILE) % STEPS));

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
 * What lines of grades I to III are drawn in, by `tier` (`woodOf` gives a grade's), kept to the
 * pixel as they were before there were nine grades: 0 plain slats, grade I; 1 the lighter slats of
 * grade I's button; 2 iron rollers on an iron bed between brass rails, grade III; 3 waxed boards,
 * pale, grade II. Past them, `tier` 4 to 9 are grades IV to IX, each a look of its own (`LINE_LOOKS`).
 */
const WOODS: readonly Wood[] = [
  { bed: BARK[0], slat: BARK[1], mark: BARK[3], rail: BARK[2], railLit: BARK[3], every: 4 },
  { bed: BARK[0], slat: BARK[2], mark: GOLD[0], rail: BARK[3], railLit: BARK[4], every: 4 },
  { bed: IRON[1], slat: IRON[3], mark: GOLD[1], rail: GOLD[0], railLit: GOLD[1], every: 4 },
  { bed: BARK[1], slat: BARK[3], mark: GOLD[1], rail: BARK[4], railLit: GOLD[0], every: 4 },
];
/** Every `tier` a line is drawn in: the woods, then the looks. */
const TIERS = WOODS.length + LINE_LOOKS.length;
const WOOD_BY_GRADE = [0, 0, 3, 2, 4, 5, 6, 7, 8, 9] as const;
/** What a belt, splitter, joiner or sorter of a grade is drawn in, in the yard: `tier` for `beltTile`. */
export const woodOf = (grade: number): number => WOOD_BY_GRADE[clamp(grade, 0, WOOD_BY_GRADE.length - 1)] ?? 0;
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

/** How far a point `k` of the way out to a side is from the middle of the tile, across and down. */
const edge = (side: number, k: number): number => (side === 0 ? 8 * k : side === 2 ? -8 * k : 0);
const edgeY = (side: number, k: number): number => (side === 1 ? 8 * k : side === 3 ? -8 * k : 0);
const cache = new Map<number, HTMLCanvasElement>();

/** A pixel of the bed of grades I to III, `k` along from the last slat. */
const slatAt = (wood: Wood, k: number): string => (k === 0 ? wood.slat : wood.bed);

/**
 * A belt tile. `main` is the way the middle of the tile carries things; `step` is how far the
 * march has come, 0 to 15; `tier` is the wood it is drawn in (`WOODS`, `woodOf`); `tint` is the
 * line's colour, or 0. A line wears no mark of its grade: its look says it. The tiles kept are at most seven times those of a yard with no colour in it, and a splitter's are at
 * most eight times those of one with no way shut.
 */
export function beltTile(a: Arms, main: Dir, step: number, tier: number, tint = 0): HTMLCanvasElement {
  const key = (((a * 4 + main) * STEPS + step) * TIERS + tier) * 7 + tint;
  const had = cache.get(key);
  if (had) return had;
  const wood = WOODS[tier] ?? WOODS[0];
  if (!wood) throw new Error("no belt wood");
  const look = LINE_LOOKS[tier - WOODS.length];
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
  const isBed = (x: number, y: number): boolean => part(x, y) >= 0;
  const armOf = (side: number): number => armAt(a, side);
  /** A pixel next to the bed: its rail, or the paint, lit along the top and the left whichever way the belt runs. */
  const edgeAt = (x: number, y: number): string | null => {
    if (!near(x, y, 1)) return near(x, y, 2) ? INK : null;
    if (hue) return bed(x + 1, y) || bed(x, y + 1) || bed(x + 1, y + 1) ? hue.lit : hue.dim;
    if (look) return railIn(look, isBed, x, y, step);
    return x + y < 15 ? wood.railLit : wood.rail;
  };
  const bedAt = (x: number, y: number, p: number): string => {
    if (hue && brim(x, y)) return hue.dim;
    if (look) return bedIn(look, armOf, main, p, x, y, step);
    // An arm that things come in along runs the other way from the side it is on.
    const way = p === 4 ? main : wayOf(armOf, p);
    // The chevron: a small arrowhead, one to a tile, pointing the way of the run.
    if ((p === 4 || way === main) && chevron(x, y, way, step)) return wood.mark;
    return slatAt(wood, (((along(x, y, way) - step) % wood.every) + wood.every) % wood.every);
  };
  const tile = paint(TILE, TILE, (x, y) => {
    const p = part(x, y);
    return bar(x, y) ?? (p < 0 ? edgeAt(x, y) : bedAt(x, y, p));
  });
  cache.set(key, tile);
  return tile;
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
