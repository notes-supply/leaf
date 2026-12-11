// How a critter grows: its level from its xp on the one curve (`NUMBERS.levels`), and its form from its level.
import { NUMBERS } from "./numbers.ts";
import type { Form, Species, SpeciesId } from "./shapes.ts";

const { most, curve } = NUMBERS.levels;

/** Xp a critter has on reaching a level, from level 1. */
export const xpAt = (level: number): number =>
  Math.round(curve.a * (Math.min(most, Math.max(1, level)) - 1) ** curve.b);

const LADDER: readonly number[] = Array.from({ length: most }, (_, i) => xpAt(i + 1));

/** The xp past which no critter grows: level `most`'s. */
export const XP_MOST = xpAt(most);

export function levelOf(xp: number): number {
  let level = 1;
  while (level < most && (LADDER[level] ?? Infinity) <= xp) level++;
  return level;
}

/** The form a species has at a level: the last it has reached. */
export const formOf = (species: Pick<Species, "forms">, level: number): Form | undefined =>
  species.forms.findLast((f) => f.from <= level);

/** What a critter is called at a level: its form's name, or its species' id for a species these rules no longer know. */
export const formNameOf = (species: Pick<Species, "forms"> | undefined, id: SpeciesId, level: number): string =>
  (species && formOf(species, level)?.name) ?? id;
