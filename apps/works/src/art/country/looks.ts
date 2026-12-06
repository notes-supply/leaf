/**
 * The country's grounds as the page paints them: the land's eleven grounds by number, what its more
 * says of a tile, and the palette packed as pixels. Every colour here is the Works' own (`art/pal.ts`,
 * the kit's palette), packed once as `pack` packs it, so a pixel is a number and never a string.
 */

import { BARK, CREAM, EARTH, GREEN, INK, PAPER, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { groundNumber, MORE } from "@sequoia-leaf/land";

import { pack } from "../ground.ts";
import { CLAY, DEEP } from "../pal.ts";

/** The land's grounds, by the numbers its chunks hold. */
export const G = {
  grass: groundNumber("grass"),
  trees: groundNumber("trees"),
  clay: groundNumber("clay"),
  stone: groundNumber("stone"),
  water: groundNumber("water"),
  road: groundNumber("road"),
  sand: groundNumber("sand"),
  shallows: groundNumber("shallow-water"),
  marsh: groundNumber("marsh"),
  rock: groundNumber("bare-rock"),
  face: groundNumber("rock-face"),
} as const;

/** The bits of a tile's more the art reads (`MORE` in the land). */
export const M = {
  deep: MORE.land.deep,
  bridge: MORE.road.bridge,
  ford: MORE.road.ford,
  river: MORE.water.river,
  sea: MORE.water.sea,
  trunk: MORE.trunk.here,
  great: MORE.trunk.great,
} as const;

/** A tile's wood (`MORE.wood`), wetness (0 to 3), cover (`MORE.cover`) and water's depth (0 to 7), from its kind byte. */
export const woodOf = (kind: number): number => kind & 3;
export const wetOf = (kind: number): number => (kind >> 2) & 3;
export const coverOf = (kind: number): number => (kind >> 4) & 3;
export const depthOf = (kind: number): number => kind & 7;
export const { wood: WOOD, cover: COVER } = MORE;

/** Tiles: a land tile is the Works' tile, sixteen art pixels a side. */
export const SHIFT = 4;

const ramp = (cols: readonly string[]): Uint32Array => Uint32Array.from(cols.map(pack));

/** The palette's ramps, packed, darkest first. */
export const P = {
  green: ramp(GREEN),
  stone: ramp(STONE),
  water: ramp(WATER),
  earth: ramp(EARTH),
  deep: ramp(DEEP),
  clay: ramp(CLAY),
  paper: ramp(PAPER),
  bark: ramp(BARK),
  sky: ramp(SKY),
  /** The floor of a wood, darkest first: the forest's deep floor into its greens. */
  woods: ramp([...DEEP, GREEN[0], GREEN[1], GREEN[2]]),
  /** The high tops: stone into pale paper. */
  high: ramp([STONE[1], STONE[2], STONE[3], PAPER[1], PAPER[2]]),
  cream: pack(CREAM),
  ink: pack(INK),
} as const;

/** A step of a packed ramp, by a number that may fall between or beyond its steps (as `tone` picks). */
export function at(r: Uint32Array, i: number): number {
  const k = Math.floor(i + 0.5);
  return r[k < 0 ? 0 : k >= r.length ? r.length - 1 : k] ?? 0;
}

/** The flat colour of each ground where it is not painted yet, by its number: what most of its pixels are. */
export const ROUGH: Readonly<Record<number, string>> = {
  [G.grass]: GREEN[2],
  [G.trees]: DEEP[2],
  [G.clay]: BARK[2],
  [G.stone]: STONE[1],
  [G.water]: WATER[0],
  [G.road]: EARTH[1],
  [G.sand]: PAPER[1],
  [G.shallows]: WATER[2],
  [G.marsh]: GREEN[1],
  [G.rock]: STONE[2],
  [G.face]: STONE[0],
};
