/**
 * Sites drawn for one member (`docs/COUNTRY.md` 8): a few of the best few, so that members arriving
 * together are rarely offered the same ones and one member is offered the same ones each time. Their
 * id seeds the draw. The page's suggestions draw with it (`apps/works/src/home/suggest.ts`), and so
 * does the rehearsal of opening day (`apps/api/test/rehearse.ts`), as a member would press them.
 */
import { mix, shuffled } from "@sequoia-leaf/core";

/** How many of the free home sites nearest the square a member is offered, and from how many of the nearest they are drawn. */
export const NEAREST = 3;
export const NEAREST_FROM = 12;
/** How many of the best by water, wood or room one is drawn from. */
export const FEW = 4;

/** The seed a member's draws are made with: their id, folded into a number. */
export function seedOf(id: string): number {
  let seed = 0;
  for (let i = 0; i < id.length; i++) seed = mix(seed, id.charCodeAt(i));
  return seed;
}

/**
 * `n` of `from`, drawn with `seed` (the same seed, the same ones), in the order drawn: so the first
 * of a member's is any of `from` alike, not the nearest of their few, which all would press first.
 */
export function drawnOf<T>(from: readonly T[], n: number, seed: number): T[] {
  return shuffled({ rng: seed }, from).slice(0, n);
}
