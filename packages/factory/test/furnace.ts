/**
 * Tier 9's yards for the tests (`thefurnace.test.ts`, `founded.test.ts`, `parity.test.ts`): bare land
 * with every goal below tier 10 done (all of tier 9 known), pieces set down by commands off the wire,
 * and a blast furnace fed by crates, as a line would feed it.
 */
import * as F from "../src/index.ts";
import { type At, bareYard, crate, fill, put, pylons } from "./launch.ts";

export const COAL = F.item("coal");
export const OXYGEN = F.item("oxygen");
export const STEEL = F.item("steel");
export const ANNEALED = F.item("annealed");
export const SLAG = F.item("slag");
export const INGOT = F.item("ingot");
export const COPPER = F.item("copper");
export const AIRWORKS = F.kind("airworks");
export const FURNACE = F.kind("furnace");

/** A furnace's own tile facing east, and the tiles ahead of its two ways out: the metal's (middle) and the slag's (right). */
export const AT: At = [14, 10];
export const METAL_OUT: At = [16, 10];
export const SLAG_OUT: At = [16, 11];

/**
 * A bare yard 30 by 20 with all of tier 9 known (its depot's middle at [26, 16]), and a blast furnace
 * facing east at `AT` at a grade, a shut crate ahead of its metal's way out, and with `slagCrate` one
 * ahead of its slag's (shut, so that all it takes stays counted in it); and pylons over the tiles left
 * free, so that power reaches it. Its tile.
 */
export function furnaceYard(grade = 1, slagCrate = true): { y: F.Yard; i: number } {
  const y = bareYard(30, 20, [26, 16], 10);
  const i = put(y, "furnace", AT, 0, grade);
  crate(y, METAL_OUT, 0, STEEL, 0, true);
  if (slagCrate) crate(y, SLAG_OUT, 0, SLAG, 0, true);
  pylons(y);
  return { y, i };
}

/** Feeds a furnace the parts of `n` steel, as its lines would have handed them in. */
export function feedSteel(y: F.Yard, i: number, n: number): void {
  fill(y, i, INGOT, 2 * n);
  fill(y, i, F.item("coal"), 2 * n);
  fill(y, i, OXYGEN, n);
}

/** How many of a thing the crate on a tile holds. */
export const inCrate = (y: F.Yard, at: At, n: F.Item): number =>
  F.held(y.holders, F.holderOf(y, F.at(y, at[0], at[1])), n);
