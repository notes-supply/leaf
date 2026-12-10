/**
 * The towns' end of a cart route (`routes.ts`): a route from a loading dock in the player's home to a
 * town's square, along the world's roads. Leaf tells the yard how long the road is from its home's
 * gate to each town (`Towns.ways`, from `Ctx.world`) as it opens the yard, and a route keeps the length
 * it was joined at: the rules never read the world. A cart reaching a town's square gives the town all
 * it carries, and the town takes each thing as the depot does (`deliver`): at the depot's worth, and
 * toward whatever in the yard wants it.
 */
import type { Ctx } from "@sequoia-leaf/core";

import { first, ORDER, ringSize, type Route, shift } from "./kinds/rings.ts";
import { deliver } from "./orders.ts";
import type { Yard } from "./yard.ts";

/** What Leaf tells a yard of the world's towns, by each town's place: its name, and the road's length from the home's gate to it, in tiles (null where no road joins them). */
export interface Towns {
  readonly names: readonly string[];
  readonly ways: readonly (number | null)[];
}
/** A yard told nothing of the towns: on no site, or not opened by Leaf since it was read. */
export const NO_TOWNS: Towns = { names: [], ways: [] };
/** The most towns, and the longest name, a page is told of. */
const TOWNS_MOST = 64;
const NAME_MOST = 40;

/** The routes to towns a player may have at once. */
export const TOWN_ROUTES = 8;

/** What Leaf tells the yard as it opens it (`advance`): the towns as it says them, else as the yard was told before. */
export const townsFrom = (y: Yard, ctx: Ctx): Towns =>
  ctx.world === undefined ? y.towns : { names: ctx.world.names, ways: ctx.world.ways };

/** What a yard's owner's page is told of the towns, read back (`Keep.towns`); none for anything else. */
export function townsRead(v: unknown): Towns {
  if (typeof v !== "object" || v === null) return NO_TOWNS;
  const names: unknown = Reflect.get(v, "names");
  const ways: unknown = Reflect.get(v, "ways");
  if (!Array.isArray(names) || !Array.isArray(ways) || names.length !== ways.length || names.length > TOWNS_MOST)
    return NO_TOWNS;
  const named = names.every((n): n is string => typeof n === "string" && n.length <= NAME_MOST);
  const measured = ways.every((w): w is number | null => w === null || (Number.isSafeInteger(w) && w > 0));
  return named && measured ? { names, ways } : NO_TOWNS;
}

/** The road's length from the home's gate to town `town`, as Leaf told it; null where it told none. */
export const wayTo = (home: Yard, town: number): number | null => home.towns.ways[town] ?? null;

/** Cart `c` of a town's route reaches the square: it gives the town all it carries if its load was taken first of those aboard, else nothing. */
export function atTown(home: Yard, r: Route, c: number): void {
  if (ringSize(r, ORDER) === 0 || first(r, ORDER) !== c) return;
  while (ringSize(r, 1 + c) > 0) deliver(home, shift(r, 1 + c), 1);
  shift(r, ORDER);
}
