/** The gnomes' hats: each gatherer's by what it gathers and its grade, the gate's visitors', Pipwick's. */
import { ALL_ITEMS, isRaw, type Item, type ItemName, itemName } from "@sequoia-leaf/factory";
import { CREAM, GOLD, GREEN, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";

import { CLAY, IRON, LILAC } from "./pal.ts";

/** A hat's colours: where the light falls on it, its brim in shade, and the pixel at its tip. */
export type Hat = readonly [lit: string, shade: string, tip: string];

/**
 * The gnome's hats: a gatherer's by its grade (`gathererHat`), five for the gnomes who come to the
 * gate (the fifth, blue, is Pipwick's, as in town), and the fourth grade's: iron, with the Star
 * era's lilac along its brim and, where it shows, a lilac light at its tip.
 */
export const HATS: readonly Hat[] = [
  [CLAY[2], CLAY[1], CLAY[2]],
  [GOLD[1], GOLD[0], GOLD[1]],
  [SKY[4], SKY[3], SKY[4]],
  [GREEN[4], GREEN[3], GREEN[4]],
  [WATER[3], WATER[2], WATER[3]],
  [IRON[4], LILAC[2], LILAC[4]],
];
/** Which of `HATS` is Pipwick's. */
export const PIPWICK_HAT = 4;
/** Which of `HATS` a gatherer wears at each grade, the first first: clay red, then green, then gold, then dark iron. */
const GATHERER_HATS = [0, 3, 1, 5] as const;
/** The hat a gatherer of a grade wears with nothing under him (his slot in the dock), so that each grade can be told at a glance. */
export const gathererHat = (grade: number): number => GATHERER_HATS[Math.max(0, grade - 1)] ?? GATHERER_HATS[0];

/** The things a gatherer may stand on, each with hats of its own (`thingHat`), in the rules' order. */
export const GATHERED: readonly Item[] = ALL_ITEMS.filter(isRaw);
/** The grades a gatherer has, first first. */
export const GATHERER_GRADES = [1, 2, 3, 4] as const;

/**
 * The colour of a gatherer's hat by what he gathers: each its own and clear of the others, a hint of the thing where one
 * reads (leaves for deadfall, chalk for stone, the sea for sand, lilac for star crystal), and bright or pale enough to
 * stand out on the ground it lies in, as the thing's own colour on a plan would not (a stone hat grey on grey stone).
 */
const THING_HAT: Readonly<Partial<Record<ItemName, string>>> = {
  deadfall: GREEN[4],
  stone: CREAM,
  ore: GOLD[0],
  clay: CLAY[3],
  sand: WATER[3],
  resin: GOLD[2],
  salvage: SKY[4],
  tar: IRON[4],
  crystal: LILAC[4],
  coal: STONE[3],
};

/**
 * A gatherer's hat on the land: its cone and tip in the colour of what he gathers (`THING_HAT`), so which gatherer is on
 * what is seen at a glance; its brim his grade's, as the grade's own hat's brim was.
 */
export function thingHat(thing: Item, grade: number): Hat {
  const own = THING_HAT[itemName(thing)] ?? CREAM;
  const band = HATS[gathererHat(grade)]?.[1] ?? CLAY[1];
  return [own, band, own];
}
